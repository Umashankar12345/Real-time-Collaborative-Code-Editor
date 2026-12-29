const express = require('express');
const axios = require('axios');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/auth');
const checkRole = require('../middleware/rbac');
const Room = require('../models/Room');
const File = require('../models/File');

const router = express.Router();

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

    if (!name) return res.status(400).json({ message: 'File name required' });

    const newFile = new File({
      roomId,
      name,
      type: type || 'file',
      parentId: parentId || null,
      language: language || 'javascript',
      content: ''
    });
    await newFile.save();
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
    res.json(file);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete file
router.delete('/:roomId/files/:fileId', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  try {
    const { roomId, fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    const deleted = await File.findOneAndDelete({ _id: fileId, roomId });
    if (!deleted) return res.status(404).json({ message: 'File not found' });
    res.json({ success: true });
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
