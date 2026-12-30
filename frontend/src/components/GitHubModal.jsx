import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import {
  X, GitBranch, GitCommit, DownloadCloud, UploadCloud, RefreshCw,
  FileDiff, ExternalLink, Lock
} from 'lucide-react';

const GitHubModal = ({ roomId, roomData, setRoomData, setFiles, token, currentUserId, onClose }) => {
  const [ghStatus, setGhStatus] = useState({ connected: false, githubUsername: '', loading: true });
  const [repos, setRepos] = useState([]);
  const [selectedRepo, setSelectedRepo] = useState('');
  const [importBranch, setImportBranch] = useState('');

  const [branches, setBranches] = useState([]);
  const [newBranchName, setNewBranchName] = useState('');
  const [commits, setCommits] = useState([]);
  const [diffs, setDiffs] = useState([]);
  const [commitMessage, setCommitMessage] = useState('');
  const [activeTab, setActiveTab] = useState('changes'); // 'changes' | 'commits' | 'import'
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const members = roomData?.members || [];
  const currentMember = members.find(
    (m) => (m.user?._id || m.user)?.toString() === currentUserId?.toString()
  );
  const canWrite = ['Owner', 'Admin', 'Editor'].includes(currentMember?.role);
  const linkedRepo = roomData?.githubRepo;
  const isRepoLinked = Boolean(linkedRepo?.owner && linkedRepo?.repo);

  const authHeaders = useCallback(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);

  const loadStatusAndRepos = useCallback(async () => {
    try {
      const statusRes = await axios.get(`${API_BASE_URL}/api/github/status`, authHeaders());
      setGhStatus({ ...statusRes.data, loading: false });
      if (statusRes.data.connected) {
        const reposRes = await axios.get(`${API_BASE_URL}/api/github/repos`, authHeaders());
        setRepos(reposRes.data || []);
      }
    } catch {
      setGhStatus({ connected: false, githubUsername: '', loading: false });
    }
  }, [authHeaders]);

  const loadLinkedRepoDetails = useCallback(async () => {
    if (!isRepoLinked || !ghStatus.connected) return;
    try {
      const [brRes, cmRes, dfRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/api/github/rooms/${roomId}/branches`, authHeaders()),
        axios.get(`${API_BASE_URL}/api/github/rooms/${roomId}/commits`, authHeaders()),
        axios.get(`${API_BASE_URL}/api/github/rooms/${roomId}/diff`, authHeaders()),
      ]);
      setBranches(brRes.data.branches || []);
      setCommits(cmRes.data || []);
      setDiffs(dfRes.data.diffs || []);
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to load repo details' });
    }
  }, [isRepoLinked, ghStatus.connected, roomId, authHeaders]);

  useEffect(() => {
    loadStatusAndRepos();
  }, [loadStatusAndRepos]);

  useEffect(() => {
    if (isRepoLinked && ghStatus.connected) {
      loadLinkedRepoDetails();
    } else if (!isRepoLinked) {
      setActiveTab('import');
    }
  }, [isRepoLinked, ghStatus.connected, loadLinkedRepoDetails]);

  const handleImportRepo = async (e) => {
    e.preventDefault();
    if (!selectedRepo || !canWrite) return;
    const [owner, repo] = selectedRepo.split('/');
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/github/rooms/${roomId}/import`,
        { owner, repo, branch: importBranch.trim() || undefined },
        authHeaders()
      );
      setRoomData((prev) => ({ ...prev, githubRepo: res.data.githubRepo }));
      setFiles(res.data.files || []);
      setFeedback({ type: 'success', text: `Imported ${owner}/${repo} (${res.data.githubRepo.branch})` });
      setActiveTab('changes');
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Import failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBranch = async (e) => {
    e.preventDefault();
    if (!newBranchName.trim() || !canWrite) return;
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/github/rooms/${roomId}/branches`,
        { branchName: newBranchName.trim() },
        authHeaders()
      );
      setRoomData((prev) => ({
        ...prev,
        githubRepo: { ...prev.githubRepo, branch: res.data.branch },
      }));
      setNewBranchName('');
      setFeedback({ type: 'success', text: `Switched to new branch ${res.data.branch}` });
      await loadLinkedRepoDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to create branch' });
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchBranch = async (branch) => {
    if (!canWrite) return;
    setBusy(true);
    try {
      await axios.patch(
        `${API_BASE_URL}/api/github/rooms/${roomId}/branches/switch`,
        { branch },
        authHeaders()
      );
      setRoomData((prev) => ({
        ...prev,
        githubRepo: { ...prev.githubRepo, branch },
      }));
      setFeedback({ type: 'success', text: `Switched branch to ${branch}` });
      await loadLinkedRepoDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to switch branch' });
    } finally {
      setBusy(false);
    }
  };

  const handleCommitPush = async (e) => {
    e.preventDefault();
    if (!commitMessage.trim() || !canWrite) return;
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/github/rooms/${roomId}/commit`,
        { message: commitMessage.trim() },
        authHeaders()
      );
      setCommitMessage('');
      setFeedback({
        type: 'success',
        text: `Pushed commit ${res.data.commitSha.slice(0, 7)} to ${res.data.branch}`,
      });
      await loadLinkedRepoDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Commit & push failed' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[1000] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#111115] border border-white/10 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-[#E4E4E7]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#0C0C0F]">
          <div className="flex items-center gap-2.5">
            <GitBranch size={18} className="text-[#8B5CF6]" />
            <h2 className="text-base font-bold text-white">GitHub Repository Integration</h2>
            {ghStatus.connected && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#22C55E]/15 text-[#86EFAC] border border-[#22C55E]/25">
                @{ghStatus.githubUsername}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#71717A] hover:text-white p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">
          {feedback.text && (
            <div
              className={`px-4 py-2.5 rounded-xl text-xs font-medium border ${
                feedback.type === 'error'
                  ? 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FCA5A5]'
                  : 'bg-[#22C55E]/10 border-[#22C55E]/30 text-[#86EFAC]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {ghStatus.loading ? (
            <div className="py-8 text-center text-xs text-[#71717A]">Checking GitHub connection...</div>
          ) : !ghStatus.connected ? (
            <div className="p-6 rounded-xl bg-[#18181D] border border-white/10 text-center space-y-4">
              <Lock size={28} className="mx-auto text-[#8B5CF6]" />
              <div>
                <h3 className="text-sm font-bold text-white">Connect Your GitHub Account</h3>
                <p className="text-xs text-[#A1A1AA] mt-1 max-w-md mx-auto">
                  Authorize GitHub OAuth to import repositories, switch branches, inspect diffs, and push commits from this workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  window.location.href = `${API_BASE_URL}/api/auth/github/login`;
                }}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] hover:opacity-90 cursor-pointer"
              >
                Connect GitHub via OAuth
              </button>
            </div>
          ) : (
            <>
              {/* Linked Repo & Branch Controls */}
              {isRepoLinked && (
                <div className="p-4 rounded-xl bg-[#18181D] border border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-white">
                      {linkedRepo.owner}/{linkedRepo.repo}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={linkedRepo.branch}
                        disabled={!canWrite || busy}
                        onChange={(e) => handleSwitchBranch(e.target.value)}
                        className="bg-[#09090B] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white outline-none"
                      >
                        {branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={loadLinkedRepoDetails}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[#A1A1AA] hover:text-white cursor-pointer"
                        title="Refresh Diff & Commits"
                      >
                        <RefreshCw size={13} />
                      </button>
                    </div>
                  </div>

                  {canWrite && (
                    <form onSubmit={handleCreateBranch} className="flex gap-2">
                      <input
                        type="text"
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="New branch name (e.g. feat/auth)"
                        className="flex-1 bg-[#09090B] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white outline-none focus:border-[#8B5CF6]"
                      />
                      <button
                        type="submit"
                        disabled={busy || !newBranchName.trim()}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 text-[#C4B5FD] border border-[#8B5CF6]/30 disabled:opacity-50 cursor-pointer"
                      >
                        Create Branch
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Tabs */}
              <div className="flex gap-2 border-b border-white/10 pb-2">
                {isRepoLinked && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('changes')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        activeTab === 'changes' ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      Changes &amp; Diff ({diffs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('commits')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        activeTab === 'commits' ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      Commits ({commits.length})
                    </button>
                  </>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('import')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      activeTab === 'import' ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Import Repository
                  </button>
                )}
              </div>

              {/* Tab Content: Changes & Commit/Push */}
              {activeTab === 'changes' && isRepoLinked && (
                <div className="space-y-4">
                  {canWrite && (
                    <form onSubmit={handleCommitPush} className="flex gap-2">
                      <input
                        type="text"
                        value={commitMessage}
                        onChange={(e) => setCommitMessage(e.target.value)}
                        placeholder="Commit message..."
                        required
                        className="flex-1 bg-[#09090B] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-[#8B5CF6]"
                      />
                      <button
                        type="submit"
                        disabled={busy || !commitMessage.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] disabled:opacity-50 cursor-pointer"
                      >
                        <UploadCloud size={14} /> Commit &amp; Push
                      </button>
                    </form>
                  )}

                  {diffs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#71717A] border border-dashed border-white/10 rounded-xl">
                      Working tree matches GitHub branch HEAD ({linkedRepo.branch}).
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {diffs.map((d) => (
                        <div key={d.path} className="rounded-xl border border-white/10 bg-[#0C0C0F] overflow-hidden">
                          <div className="px-3.5 py-2 bg-[#16161B] flex items-center justify-between text-xs">
                            <span className="font-mono text-white flex items-center gap-1.5">
                              <FileDiff size={13} className="text-[#38BDF8]" />
                              {d.path}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                d.status === 'added'
                                  ? 'bg-[#22C55E]/20 text-[#86EFAC]'
                                  : 'bg-[#F59E0B]/20 text-[#FCD34D]'
                              }`}
                            >
                              {d.status}
                            </span>
                          </div>
                          <div className="p-3 font-mono text-[11px] max-h-40 overflow-y-auto space-y-1">
                            {d.remoteContent && (
                              <pre className="text-[#FCA5A5] bg-[#EF4444]/10 p-2 rounded whitespace-pre-wrap">
                                - {d.remoteContent.slice(0, 400)}
                              </pre>
                            )}
                            <pre className="text-[#86EFAC] bg-[#22C55E]/10 p-2 rounded whitespace-pre-wrap">
                              + {d.localContent.slice(0, 400)}
                            </pre>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab Content: Commits */}
              {activeTab === 'commits' && isRepoLinked && (
                <div className="space-y-2">
                  {commits.map((c) => (
                    <div
                      key={c.sha}
                      className="p-3 rounded-xl bg-[#16161B] border border-white/[0.06] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate flex items-center gap-1.5">
                          <GitCommit size={13} className="text-[#8B5CF6] shrink-0" />
                          <span>{c.message}</span>
                        </div>
                        <div className="text-[#71717A] mt-0.5">
                          {c.author} • <span className="font-mono">{c.sha.slice(0, 7)}</span>
                        </div>
                      </div>
                      <a
                        href={c.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#A1A1AA] hover:text-white shrink-0"
                        title="View on GitHub"
                      >
                        <ExternalLink size={14} />
                      </a>
                    </div>
                  ))}
                </div>
              )}

              {/* Tab Content: Import Repository */}
              {activeTab === 'import' && canWrite && (
                <form onSubmit={handleImportRepo} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#A1A1AA] uppercase tracking-wider mb-2">
                      Select Repository
                    </label>
                    <select
                      value={selectedRepo}
                      onChange={(e) => setSelectedRepo(e.target.value)}
                      required
                      className="w-full bg-[#09090B] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#8B5CF6]"
                    >
                      <option value="">-- Choose a GitHub repository --</option>
                      {repos.map((r) => (
                        <option key={r.id} value={r.fullName}>
                          {r.fullName} ({r.private ? 'Private' : 'Public'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#A1A1AA] uppercase tracking-wider mb-2">
                      Branch (optional)
                    </label>
                    <input
                      type="text"
                      value={importBranch}
                      onChange={(e) => setImportBranch(e.target.value)}
                      placeholder="Default branch (e.g. main)"
                      className="w-full bg-[#09090B] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#8B5CF6]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !selectedRepo}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] disabled:opacity-50 cursor-pointer"
                  >
                    <DownloadCloud size={16} />
                    <span>{busy ? 'Importing...' : 'Import Repository into Room'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default GitHubModal;
