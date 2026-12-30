const express = require('express');
const axios = require('axios');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/auth');
const checkRole = require('../middleware/rbac');
const Room = require('../models/Room');
const File = require('../models/File');
const Activity = require('../models/Activity');
const socketHandler = require('../socket');

const router = express.Router();

const logActivity = async ({ roomId, userId, type, message, fileId = null }) => {
  try {
    if (type === 'file_updated' && fileId) {
      const thirtySecondsAgo = new Date(Date.now() - 30000);
      const recent = await Activity.findOne({
        roomId,
        userId,
        type,
        fileId,
        createdAt: { $gte: thirtySecondsAgo },
      });
      if (recent) {
        recent.message = message;
        await recent.save();
        return;
      }
    }
    await Activity.create({ roomId, userId, type, message, fileId });
  } catch (err) {
    console.error('Activity log error:', err.message);
  }
};

// Get authenticated user's dashboard stats, authorized rooms, and recent activity
router.get('/dashboard', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const rooms = await Room.find({
      $or: [{ ownerId: userId }, { 'members.user': userId }],
    })
      .sort({ updatedAt: -1 })
      .populate('members.user', 'username fullName avatar');

    const roomIds = rooms.map(r => r._id);
    const files = roomIds.length > 0
      ? await File.find({ roomId: { $in: roomIds } }).select('roomId language updatedAt').sort({ updatedAt: -1 })
      : [];

    const activeRoomSet = typeof socketHandler.getActiveRoomIds === 'function'
      ? socketHandler.getActiveRoomIds()
      : new Set();

    const uniqueCollaborators = new Set();
    let totalRoomsCreated = 0;
    let activeRooms = 0;

    const languageByRoom = new Map();
    const fileCountByRoom = new Map();
    for (const f of files) {
      const rId = f.roomId.toString();
      fileCountByRoom.set(rId, (fileCountByRoom.get(rId) || 0) + 1);
      if (!languageByRoom.has(rId) && f.language) {
        languageByRoom.set(rId, f.language);
      }
    }

    const formattedRooms = rooms.map((room) => {
      const rId = room._id.toString();
      if (room.ownerId.toString() === userId) {
        totalRoomsCreated += 1;
      }
      if (activeRoomSet.has(rId)) {
        activeRooms += 1;
      }
      let userRole = 'Viewer';
      for (const m of room.members) {
        const memberId = m.user?._id ? m.user._id.toString() : m.user?.toString();
        if (memberId === userId) {
          userRole = m.role;
        } else if (memberId) {
          uniqueCollaborators.add(memberId);
        }
      }
      return {
        _id: room._id,
        name: room.name,
        role: userRole,
        membersCount: room.members.length,
        filesCount: fileCountByRoom.get(rId) || 0,
        language: languageByRoom.get(rId) || null,
        isActive: activeRoomSet.has(rId),
        updatedAt: room.updatedAt,
        createdAt: room.createdAt,
      };
    });

    const recentActivity = roomIds.length > 0
      ? await Activity.find({ roomId: { $in: roomIds } })
          .sort({ createdAt: -1 })
          .limit(15)
          .populate('userId', 'username fullName avatar')
          .populate('roomId', 'name')
      : [];

    res.json({
      stats: {
        totalRoomsCreated,
        activeRooms,
        totalCollaborators: uniqueCollaborators.size,
        filesCreated: files.length,
      },
      rooms: formattedRooms,
      recentActivity: recentActivity.map((a) => ({
        _id: a._id,
        type: a.type,
        message: a.message,
        roomId: a.roomId?._id || a.roomId,
        roomName: a.roomId?.name || 'Room',
        actorName: a.userId?.fullName || a.userId?.username || 'Collaborator',
        actorUsername: a.userId?.username || '',
        createdAt: a.createdAt,
      })),
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ message: 'Failed to load dashboard data' });
  }
});

// Get room details or create if doesn't exist (basic implementation for the interview dashboard)
router.get('/:roomId', authMiddleware, async (req, res) => {
  try {
    const { roomId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(roomId)) {
      return res.status(400).json({ message: 'Invalid room ID' });
    }
    let room = await Room.findById(roomId).populate('members.user', 'username fullName avatar');
    
    // Auto-create room if it doesn't exist (for seamless joining in this demo architecture)
    // In a strict prod environment, we would return 404 and require explicit creation.
    if (!room) {
      return res.status(404).json({ message: 'Room not found' });
    }

    // If user is not yet a member, add them as Viewer
    const isMember = room.members.some(m => m.user && (m.user._id ? m.user._id.toString() : m.user.toString()) === req.user.id);
    if (!isMember) {
      room.members.push({ user: req.user.id, role: 'Viewer' });
      await room.save();
      await logActivity({
        roomId: room._id,
        userId: req.user.id,
        type: 'collaborator_joined',
        message: `Joined room "${room.name}"`,
      });
    }

    res.json(room);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Create Room
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { name } = req.body;
    const room = new Room({
      name: name || 'Untitled Room',
      ownerId: req.user.id,
      members: [{ user: req.user.id, role: 'Owner' }]
    });
    await room.save();
    await logActivity({
      roomId: room._id,
      userId: req.user.id,
      type: 'room_created',
      message: `Created room "${room.name}"`,
    });
    res.status(201).json(room);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Get files for a room
router.get('/:roomId/files', authMiddleware, checkRole(['Owner', 'Admin', 'Editor', 'Viewer']), async (req, res) => {
  try {
    const { roomId } = req.params;
    const files = await File.find({ roomId });
    res.json(files);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Create a file (Requires Admin or Owner or Editor)
router.post('/:roomId/files', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId } = req.params;
    const { name, language, type, parentId } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ message: 'File name required' });

    if (parentId) {
      if (!mongoose.Types.ObjectId.isValid(parentId)) {
        return res.status(400).json({ message: 'Invalid parent folder ID' });
      }
      const parentFolder = await File.findOne({ _id: parentId, roomId, type: 'folder' });
      if (!parentFolder) {
        return res.status(404).json({ message: 'Parent folder not found' });
      }
    }

    const itemType = type === 'folder' ? 'folder' : 'file';
    const newFile = new File({
      roomId,
      name: name.trim(),
      type: itemType,
      parentId: parentId || null,
      language: itemType === 'folder' ? 'plaintext' : (language || 'javascript'),
      content: ''
    });
    await newFile.save();
    await Room.findByIdAndUpdate(roomId, { updatedAt: new Date() });
    await logActivity({
      roomId,
      userId: req.user.id,
      type: 'file_created',
      message: `Created file ${newFile.name}`,
      fileId: newFile._id,
    });
    res.status(201).json(newFile);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Rename file
router.put('/:roomId/files/:fileId/rename', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId, fileId } = req.params;
    const { name } = req.body;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'File name required' });
    }
    
    const file = await File.findOne({ _id: fileId, roomId });
    if (!file) return res.status(404).json({ message: 'File not found' });

    file.name = name.trim();
    await file.save();
    await Room.findByIdAndUpdate(roomId, { updatedAt: new Date() });
    await logActivity({
      roomId,
      userId: req.user.id,
      type: 'file_updated',
      message: `Renamed file to ${file.name}`,
      fileId: file._id,
    });
    res.json(file);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete file or folder (recursively deletes children if folder)
router.delete('/:roomId/files/:fileId', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId, fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    const target = await File.findOne({ _id: fileId, roomId });
    if (!target) return res.status(404).json({ message: 'File not found' });

    const idsToDelete = [target._id.toString()];
    if (target.type === 'folder') {
      const allRoomItems = await File.find({ roomId }).select('_id parentId');
      let added = true;
      while (added) {
        added = false;
        for (const item of allRoomItems) {
          const itemId = item._id.toString();
          const pId = item.parentId ? item.parentId.toString() : null;
          if (pId && idsToDelete.includes(pId) && !idsToDelete.includes(itemId)) {
            idsToDelete.push(itemId);
            added = true;
          }
        }
      }
    }

    await File.deleteMany({ _id: { $in: idsToDelete }, roomId });
    await Room.findByIdAndUpdate(roomId, { updatedAt: new Date() });
    res.json({ success: true, deletedIds: idsToDelete });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Update file content
router.put('/:roomId/files/:fileId/content', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId, fileId } = req.params;
    const { content } = req.body;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    const file = await File.findOne({ _id: fileId, roomId });
    if (!file) return res.status(404).json({ message: 'File not found' });
    file.content = content;
    await file.save();
    await Room.findByIdAndUpdate(roomId, { updatedAt: new Date() });
    await logActivity({
      roomId,
      userId: req.user.id,
      type: 'file_updated',
      message: `Updated ${file.name}`,
      fileId: file._id,
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Update file language
router.put('/:roomId/files/:fileId/language', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId, fileId } = req.params;
    const { language } = req.body;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    const file = await File.findOne({ _id: fileId, roomId });
    if (!file) return res.status(404).json({ message: 'File not found' });
    file.language = language;
    await file.save();
    await Room.findByIdAndUpdate(roomId, { updatedAt: new Date() });
    await logActivity({
      roomId,
      userId: req.user.id,
      type: 'file_updated',
      message: `Changed ${file.name} language to ${language}`,
      fileId: file._id,
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Execute Code via Piston API Sandbox
router.post('/:roomId/files/:fileId/execute', authMiddleware, checkRole(['Owner', 'Admin', 'Editor', 'Viewer']), async (req, res) => {
  try {
    const { roomId, fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    const file = await File.findOne({ _id: fileId, roomId });
    if (!file) return res.status(404).json({ message: 'File not found' });

    const languageMap = {
      'javascript': { language: 'javascript', version: '18.15.0' },
      'python': { language: 'python', version: '3.10.0' },
      'cpp': { language: 'c++', version: '10.2.0' },
      'c': { language: 'c', version: '10.2.0' },
      'java': { language: 'java', version: '15.0.2' },
      'go': { language: 'go', version: '1.16.2' }
    };

    const runConfig = languageMap[file.language];
    if (!runConfig) {
      return res.status(400).json({ message: `Execution not supported for language: ${file.language}` });
    }

    const contentToRun = req.body?.content !== undefined ? req.body.content : file.content;
    const payload = {
      language: runConfig.language,
      version: runConfig.version,
      files: [{ content: contentToRun }]
    };

    const pistonUrl = process.env.PISTON_API_URL || 'https://emkc.org/api/v2/piston/execute';
    const response = await axios.post(pistonUrl, payload, {
      timeout: 10000
    });
    const result = response.data.run;

    res.json({
      stdout: result.stdout,
      stderr: result.stderr,
      code: result.code,
      signal: result.signal
    });
  } catch (err) {
    if (err.code === 'ECONNABORTED') {
      return res.status(504).json({ message: 'Code execution timed out' });
    }
    if (err.response) {
      return res.status(502).json({ message: err.response.data?.message || 'Execution service error' });
    }
    res.status(503).json({ message: 'Execution service unavailable' });
  }
});

module.exports = router;
