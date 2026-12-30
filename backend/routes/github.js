const express = require('express');
const axios = require('axios');
const authMiddleware = require('../middleware/auth');
const checkRole = require('../middleware/rbac');
const User = require('../models/User');
const File = require('../models/File');
const Activity = require('../models/Activity');
const { decryptSecret } = require('../utils/crypto');

const router = express.Router();

const EXT_TO_LANG = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', py: 'python', java: 'java',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp',
  php: 'php', html: 'html', htm: 'html', css: 'css', scss: 'css',
  json: 'json', sql: 'sql', go: 'go', rs: 'rust',
};

const detectLanguage = (name = '') => {
  const ext = name.split('.').pop()?.toLowerCase();
  return EXT_TO_LANG[ext] || 'javascript';
};

const getGithubClient = async (userId) => {
  const user = await User.findById(userId).select('+githubAccessTokenEncrypted githubUsername');
  if (!user || !user.githubAccessTokenEncrypted) {
    return null;
  }
  const token = decryptSecret(user.githubAccessTokenEncrypted);
  if (!token) return null;

  return {
    githubUsername: user.githubUsername,
    api: axios.create({
      baseURL: 'https://api.github.com',
      timeout: 15000,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }),
  };
};

// Build relative file paths for all room files
const buildRoomFilePaths = (files) => {
  const byId = new Map(files.map((f) => [f._id.toString(), f]));
  const resolvePath = (file) => {
    if (file.path) return file.path;
    const parts = [file.name];
    let curr = file.parentId ? byId.get(file.parentId.toString()) : null;
    while (curr) {
      parts.unshift(curr.name);
      curr = curr.parentId ? byId.get(curr.parentId.toString()) : null;
    }
    return parts.join('/');
  };
  return files
    .filter((f) => f.type === 'file')
    .map((f) => ({ file: f, repoPath: resolvePath(f) }));
};

// Check GitHub connection status
router.get('/status', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+githubAccessTokenEncrypted githubUsername');
    res.json({
      connected: Boolean(user?.githubAccessTokenEncrypted),
      githubUsername: user?.githubUsername || '',
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// List authenticated user's GitHub repositories
router.get('/repos', authMiddleware, async (req, res) => {
  try {
    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected. Sign in with GitHub first.' });
    }
    const response = await gh.api.get('/user/repos', {
      params: { sort: 'updated', per_page: 50, affiliation: 'owner,collaborator,organization_member' },
    });
    res.json(
      response.data.map((r) => ({
        id: r.id,
        name: r.name,
        fullName: r.full_name,
        owner: r.owner.login,
        private: r.private,
        defaultBranch: r.default_branch,
        updatedAt: r.updated_at,
      }))
    );
  } catch (err) {
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to fetch GitHub repositories',
    });
  }
});

// Import a GitHub repository into a CodeCollab room
router.post('/rooms/:roomId/import', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId } = req.params;
    const { owner, repo, branch } = req.body;
    if (!owner || !repo) {
      return res.status(400).json({ message: 'Repository owner and name are required' });
    }

    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected.' });
    }

    const repoInfo = (await gh.api.get(`/repos/${owner}/${repo}`)).data;
    const targetBranch = branch || repoInfo.default_branch || 'main';
    const treeRes = await gh.api.get(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(targetBranch)}`, {
      params: { recursive: 1 },
    });

    const treeItems = (treeRes.data?.tree || []).filter(
      (item) =>
        !item.path.startsWith('.git/') &&
        !item.path.includes('node_modules/') &&
        (item.type === 'tree' || (item.type === 'blob' && (item.size || 0) <= 200 * 1024))
    );

    // Clear existing room files before clean import
    await File.deleteMany({ roomId });

    const folderMap = new Map(); // path -> File._id
    const createdItems = [];

    // Create folders first
    const folders = treeItems.filter((i) => i.type === 'tree').slice(0, 40);
    for (const folder of folders) {
      const parts = folder.path.split('/');
      const name = parts.pop();
      const parentPath = parts.join('/');
      const parentId = parentPath ? folderMap.get(parentPath) || null : null;

      const doc = await File.create({
        roomId,
        name,
        type: 'folder',
        parentId,
        language: 'plaintext',
        path: folder.path,
      });
      folderMap.set(folder.path, doc._id);
      createdItems.push(doc);
    }

    // Import up to 50 text files
    const blobs = treeItems.filter((i) => i.type === 'blob').slice(0, 50);
    for (const blob of blobs) {
      const parts = blob.path.split('/');
      const name = parts.pop();
      const parentPath = parts.join('/');
      const parentId = parentPath ? folderMap.get(parentPath) || null : null;

      const blobData = (await gh.api.get(`/repos/${owner}/${repo}/git/blobs/${blob.sha}`)).data;
      const content =
        blobData.encoding === 'base64'
          ? Buffer.from(blobData.content || '', 'base64').toString('utf8')
          : (blobData.content || '');

      const doc = await File.create({
        roomId,
        name,
        type: 'file',
        parentId,
        language: detectLanguage(name),
        content,
        path: blob.path,
        githubSha: blob.sha,
      });
      createdItems.push(doc);
    }

    req.room.githubRepo = { owner, repo, branch: targetBranch };
    await req.room.save();

    await Activity.create({
      roomId,
      userId: req.user.id,
      type: 'room_created',
      message: `Imported ${owner}/${repo} (${targetBranch})`,
    });

    const io = req.app.get('io');
    if (io) {
      for (const item of createdItems) {
        io.to(roomId).emit('file:created', item);
      }
    }

    res.json({
      success: true,
      githubRepo: req.room.githubRepo,
      files: createdItems,
    });
  } catch (err) {
    console.error('GitHub import error:', err.response?.data || err.message);
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to import GitHub repository',
    });
  }
});

// List branches for linked repository
router.get('/rooms/:roomId/branches', authMiddleware, checkRole(['Owner', 'Admin', 'Editor', 'Viewer']), async (req, res) => {
  try {
    const linked = req.room.githubRepo;
    if (!linked?.owner || !linked?.repo) {
      return res.status(400).json({ message: 'No GitHub repository linked to this room' });
    }
    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected.' });
    }
    const response = await gh.api.get(`/repos/${linked.owner}/${linked.repo}/branches`);
    res.json({
      currentBranch: linked.branch,
      branches: response.data.map((b) => ({ name: b.name, sha: b.commit.sha })),
    });
  } catch (err) {
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to list branches',
    });
  }
});

// Create a new branch on GitHub and switch to it
router.post('/rooms/:roomId/branches', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { branchName, fromBranch } = req.body;
    const linked = req.room.githubRepo;
    if (!linked?.owner || !linked?.repo) {
      return res.status(400).json({ message: 'No GitHub repository linked to this room' });
    }
    if (!branchName || !/^[a-zA-Z0-9._/-]+$/.test(branchName)) {
      return res.status(400).json({ message: 'Invalid branch name' });
    }
    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected.' });
    }

    const baseBranch = fromBranch || linked.branch || 'main';
    const refRes = await gh.api.get(`/repos/${linked.owner}/${linked.repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`);
    const baseSha = refRes.data.object.sha;

    await gh.api.post(`/repos/${linked.owner}/${linked.repo}/git/refs`, {
      ref: `refs/heads/${branchName}`,
      sha: baseSha,
    });

    req.room.githubRepo.branch = branchName;
    await req.room.save();
    res.status(201).json({ success: true, branch: branchName });
  } catch (err) {
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to create branch',
    });
  }
});

// Switch active branch metadata
router.patch('/rooms/:roomId/branches/switch', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { branch } = req.body;
    if (!branch) return res.status(400).json({ message: 'Branch name required' });
    if (!req.room.githubRepo?.owner) {
      return res.status(400).json({ message: 'No GitHub repository linked to this room' });
    }
    req.room.githubRepo.branch = branch;
    await req.room.save();
    res.json({ success: true, branch });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// List commit history
router.get('/rooms/:roomId/commits', authMiddleware, checkRole(['Owner', 'Admin', 'Editor', 'Viewer']), async (req, res) => {
  try {
    const linked = req.room.githubRepo;
    if (!linked?.owner || !linked?.repo) {
      return res.status(400).json({ message: 'No GitHub repository linked to this room' });
    }
    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected.' });
    }
    const response = await gh.api.get(`/repos/${linked.owner}/${linked.repo}/commits`, {
      params: { sha: linked.branch, per_page: 15 },
    });
    res.json(
      response.data.map((c) => ({
        sha: c.sha,
        message: c.commit.message,
        author: c.commit.author?.name || c.author?.login || 'Unknown',
        date: c.commit.author?.date,
        url: c.html_url,
      }))
    );
  } catch (err) {
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to fetch commits',
    });
  }
});

// Compute diff between room files and GitHub branch HEAD
router.get('/rooms/:roomId/diff', authMiddleware, checkRole(['Owner', 'Admin', 'Editor', 'Viewer']), async (req, res) => {
  try {
    const linked = req.room.githubRepo;
    if (!linked?.owner || !linked?.repo) {
      return res.status(400).json({ message: 'No GitHub repository linked to this room' });
    }
    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected.' });
    }

    const roomFiles = await File.find({ roomId: req.params.roomId });
    const mapped = buildRoomFilePaths(roomFiles);

    const treeRes = await gh.api.get(
      `/repos/${linked.owner}/${linked.repo}/git/trees/${encodeURIComponent(linked.branch)}`,
      { params: { recursive: 1 } }
    );
    const remoteBlobs = new Map(
      (treeRes.data?.tree || [])
        .filter((i) => i.type === 'blob')
        .map((i) => [i.path, i.sha])
    );

    const diffs = [];
    for (const { file, repoPath } of mapped) {
      const remoteSha = remoteBlobs.get(repoPath);
      if (!remoteSha) {
        diffs.push({
          path: repoPath,
          status: 'added',
          localContent: file.content || '',
          remoteContent: '',
        });
      } else {
        const blobData = (await gh.api.get(`/repos/${linked.owner}/${linked.repo}/git/blobs/${remoteSha}`)).data;
        const remoteContent =
          blobData.encoding === 'base64'
            ? Buffer.from(blobData.content || '', 'base64').toString('utf8')
            : (blobData.content || '');
        if ((file.content || '') !== remoteContent) {
          diffs.push({
            path: repoPath,
            status: 'modified',
            localContent: file.content || '',
            remoteContent,
          });
        }
      }
    }

    res.json({ branch: linked.branch, diffs });
  } catch (err) {
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to compute diff',
    });
  }
});

// Commit & Push room changes to GitHub
router.post('/rooms/:roomId/commit', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { message } = req.body;
    const linked = req.room.githubRepo;
    if (!linked?.owner || !linked?.repo) {
      return res.status(400).json({ message: 'No GitHub repository linked to this room' });
    }
    if (!message || !message.trim()) {
      return res.status(400).json({ message: 'Commit message is required' });
    }
    const gh = await getGithubClient(req.user.id);
    if (!gh) {
      return res.status(400).json({ message: 'GitHub account not connected.' });
    }

    const branch = linked.branch || 'main';
    const refRes = await gh.api.get(`/repos/${linked.owner}/${linked.repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    const latestCommitSha = refRes.data.object.sha;
    const latestCommit = (await gh.api.get(`/repos/${linked.owner}/${linked.repo}/git/commits/${latestCommitSha}`)).data;
    const baseTreeSha = latestCommit.tree.sha;

    const roomFiles = await File.find({ roomId: req.params.roomId });
    const mapped = buildRoomFilePaths(roomFiles);
    if (mapped.length === 0) {
      return res.status(400).json({ message: 'No files in room to commit' });
    }

    const treeEntries = [];
    for (const { file, repoPath } of mapped) {
      const blobRes = await gh.api.post(`/repos/${linked.owner}/${linked.repo}/git/blobs`, {
        content: file.content || '',
        encoding: 'utf-8',
      });
      treeEntries.push({
        path: repoPath,
        mode: '100644',
        type: 'blob',
        sha: blobRes.data.sha,
      });
      file.githubSha = blobRes.data.sha;
      file.path = repoPath;
      await file.save();
    }

    const newTree = (await gh.api.post(`/repos/${linked.owner}/${linked.repo}/git/trees`, {
      base_tree: baseTreeSha,
      tree: treeEntries,
    })).data;

    const newCommit = (await gh.api.post(`/repos/${linked.owner}/${linked.repo}/git/commits`, {
      message: message.trim(),
      tree: newTree.sha,
      parents: [latestCommitSha],
    })).data;

    await gh.api.patch(`/repos/${linked.owner}/${linked.repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
      sha: newCommit.sha,
    });

    await Activity.create({
      roomId: req.params.roomId,
      userId: req.user.id,
      type: 'file_updated',
      message: `Committed "${message.trim()}" to ${linked.owner}/${linked.repo} (${branch})`,
    });

    res.json({
      success: true,
      commitSha: newCommit.sha,
      branch,
      message: message.trim(),
    });
  } catch (err) {
    console.error('GitHub commit/push error:', err.response?.data || err.message);
    res.status(err.response?.status || 502).json({
      message: err.response?.data?.message || 'Failed to commit and push to GitHub',
    });
  }
});

module.exports = router;
