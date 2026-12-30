const express = require('express');
const axios = require('axios');
const crypto = require('crypto');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/auth');
const checkRole = require('../middleware/rbac');
const Room = require('../models/Room');
const File = require('../models/File');
const Activity = require('../models/Activity');
const Invitation = require('../models/Invitation');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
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

    // Private rooms reject arbitrary non-members; public rooms allow joining as Viewer
    const isMember = room.members.some(m => m.user && (m.user._id ? m.user._id.toString() : m.user.toString()) === req.user.id);
    if (!isMember) {
      if (!room.isPublic) {
        return res.status(403).json({ message: 'Access denied: this room is private. Request an invitation.' });
      }
      room.members.push({ user: req.user.id, role: 'Viewer' });
      await room.save();
      await room.populate('members.user', 'username fullName avatar email');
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

// Create Room (private by default unless isPublic: true is explicitly passed)
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { name, isPublic } = req.body;
    const room = new Room({
      name: name || 'Untitled Room',
      ownerId: req.user.id,
      members: [{ user: req.user.id, role: 'Owner' }],
      isPublic: Boolean(isPublic),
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

// Toggle room visibility (Public vs Private)
router.patch('/:roomId/visibility', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const { isPublic } = req.body;
    req.room.isPublic = Boolean(isPublic);
    await req.room.save();
    res.json({ success: true, isPublic: req.room.isPublic });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Update member role (Promote / Demote)
router.patch('/:roomId/members/:memberId', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const { roomId, memberId } = req.params;
    const { role } = req.body;
    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      return res.status(400).json({ message: 'Invalid member ID' });
    }
    if (!['Admin', 'Editor', 'Viewer'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role. Must be Admin, Editor, or Viewer' });
    }

    const room = req.room;
    if (room.ownerId.toString() === memberId) {
      return res.status(400).json({ message: 'Cannot change the role of the room Owner' });
    }
    if (req.memberRole === 'Admin' && role === 'Admin') {
      return res.status(403).json({ message: 'Only the Owner can promote a member to Admin' });
    }

    const targetMember = room.members.find((m) => m.user.toString() === memberId);
    if (!targetMember) {
      return res.status(404).json({ message: 'Member not found in this room' });
    }
    if (req.memberRole === 'Admin' && targetMember.role === 'Admin') {
      return res.status(403).json({ message: 'Admins cannot modify other Admins' });
    }

    targetMember.role = role;
    await room.save();

    await Notification.create({
      userId: memberId,
      type: 'role_changed',
      title: 'Role Updated',
      message: `Your role in "${room.name}" was updated to ${role}.`,
      roomId: room._id,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(roomId).emit('room:member-updated', { userId: memberId, role });
      io.to(`user:${memberId}`).emit('notification:new');
    }

    res.json({ success: true, userId: memberId, role });
  } catch (err) {
    console.error('Update member role error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Remove member from room & revoke access
router.delete('/:roomId/members/:memberId', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const { roomId, memberId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      return res.status(400).json({ message: 'Invalid member ID' });
    }

    const room = req.room;
    if (room.ownerId.toString() === memberId) {
      return res.status(400).json({ message: 'Cannot remove the room Owner' });
    }

    const targetMember = room.members.find((m) => m.user.toString() === memberId);
    if (!targetMember) {
      return res.status(404).json({ message: 'Member not found in this room' });
    }
    if (req.memberRole === 'Admin' && targetMember.role === 'Admin') {
      return res.status(403).json({ message: 'Admins cannot remove other Admins' });
    }

    room.members = room.members.filter((m) => m.user.toString() !== memberId);
    await room.save();

    await Notification.create({
      userId: memberId,
      type: 'member_removed',
      title: 'Removed from Room',
      message: `You were removed from "${room.name}".`,
      roomId: room._id,
    });

    const io = req.app.get('io');
    if (io) {
      if (typeof socketHandler.revokeSocketRoomAccess === 'function') {
        socketHandler.revokeSocketRoomAccess(io, roomId, memberId);
      } else {
        io.to(`user:${memberId}`).emit('room:access-revoked', { roomId });
      }
      io.to(roomId).emit('room:member-removed', { userId: memberId });
      io.to(`user:${memberId}`).emit('notification:new');
    }
    const revokeYjsUserAccess = req.app.get('revokeYjsUserAccess');
    if (typeof revokeYjsUserAccess === 'function') {
      revokeYjsUserAccess(roomId, memberId);
    }

    res.json({ success: true, removedUserId: memberId });
  } catch (err) {
    console.error('Remove member error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

const deliverInvitationEmail = async ({ invitation, roomName, inviteeEmail, inviteRole, rawToken, req }) => {
  const clientUrl = (req.headers.origin || process.env.CLIENT_URL || 'http://localhost:5174').replace(/\/+$/, '');
  const inviteUrl = `${clientUrl}/invite?token=${rawToken}`;

  let emailDelivery;
  try {
    const emailRes = await sendEmail({
      to: inviteeEmail,
      subject: `CodeCollab - Invitation to join "${roomName}"`,
      text: `You have been invited to join "${roomName}" as ${inviteRole}.\n\nAccept invitation:\n${inviteUrl}\n\nThis link expires in 7 days.`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827"><p>You have been invited to join <strong>${roomName}</strong> as <strong>${inviteRole}</strong>.</p><p><a href="${inviteUrl}" style="display:inline-block;padding:10px 18px;background:#7c3aed;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600">Accept Invitation</a></p><p style="font-size:13px;color:#4b5563">Or copy this link: <a href="${inviteUrl}">${inviteUrl}</a></p><p style="font-size:12px;color:#6b7280">This invitation expires in 7 days.</p></div>`,
    });

    if (emailRes?.notConfigured) {
      invitation.emailStatus = 'not_configured';
      invitation.emailError = emailRes.message || 'Email provider not configured.';
      invitation.providerMessageId = '';
      emailDelivery = {
        status: 'not_configured',
        message: invitation.emailError,
      };
    } else {
      invitation.emailStatus = 'sent';
      invitation.emailError = '';
      invitation.providerMessageId = emailRes?.messageId || '';
      invitation.lastSentAt = new Date();
      emailDelivery = {
        status: 'sent',
        messageId: invitation.providerMessageId,
        provider: emailRes?.provider || 'smtp',
        message: `Email sent to ${inviteeEmail}.`,
      };
    }
  } catch (emailErr) {
    invitation.emailStatus = 'failed';
    invitation.emailError = emailErr.message || 'Email delivery failed';
    invitation.providerMessageId = '';
    emailDelivery = {
      status: 'failed',
      message: invitation.emailError,
    };
  }

  await invitation.save();
  return emailDelivery;
};

const serializeInvitation = (invitation, emailDelivery) => ({
  _id: invitation._id,
  inviteeEmail: invitation.inviteeEmail,
  role: invitation.role,
  status: invitation.status,
  emailStatus: invitation.emailStatus,
  emailError: invitation.emailError,
  providerMessageId: invitation.providerMessageId,
  lastSentAt: invitation.lastSentAt,
  expiresAt: invitation.expiresAt,
  createdAt: invitation.createdAt,
  ...(emailDelivery ? { emailDelivery } : {}),
});

// Send email invitation to join room
router.post('/:roomId/invitations', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const { roomId } = req.params;
    const { email, role } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Valid email address required' });
    }
    const inviteRole = ['Admin', 'Editor', 'Viewer'].includes(role) ? role : 'Editor';
    const normalizedEmail = email.trim().toLowerCase();

    const escapedEmail = normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existingInvitee = await User.findOne({
      email: { $regex: new RegExp(`^${escapedEmail}$`, 'i') },
    }).select('_id email');
    if (existingInvitee) {
      const alreadyMember = req.room.members.some(
        (m) => m.user.toString() === existingInvitee._id.toString()
      );
      if (alreadyMember) {
        return res.status(400).json({ message: 'User is already a member of this room' });
      }
    }

    const existingPending = await Invitation.findOne({
      roomId,
      inviteeEmail: normalizedEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    if (existingPending) {
      return res.status(409).json({
        message: `A pending invitation already exists for ${normalizedEmail}. Use Resend or Revoke instead.`,
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invitation = await Invitation.create({
      roomId,
      inviterId: req.user.id,
      inviteeEmail: normalizedEmail,
      role: inviteRole,
      tokenHash,
      expiresAt,
    });

    const emailDelivery = await deliverInvitationEmail({
      invitation,
      roomName: req.room.name,
      inviteeEmail: normalizedEmail,
      inviteRole,
      rawToken,
      req,
    });

    if (existingInvitee) {
      await Notification.create({
        userId: existingInvitee._id,
        type: 'invitation',
        title: 'Room Invitation',
        message: `You were invited to join "${req.room.name}" as ${inviteRole}.`,
        roomId,
        invitationId: invitation._id,
      });

      const io = req.app.get('io');
      if (io) {
        io.to(`user:${existingInvitee._id.toString()}`).emit('notification:new');
      }
    }

    res.status(201).json(serializeInvitation(invitation, emailDelivery));
  } catch (err) {
    console.error('Create invitation error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Resend a pending invitation with a fresh 7-day token
router.post('/:roomId/invitations/:invitationId/resend', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const { roomId, invitationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(invitationId)) {
      return res.status(400).json({ message: 'Invalid invitation ID' });
    }
    const invitation = await Invitation.findOne({ _id: invitationId, roomId });
    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found' });
    }
    if (invitation.status !== 'pending') {
      return res.status(400).json({ message: `Cannot resend an invitation that is ${invitation.status}` });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    invitation.tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    invitation.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const emailDelivery = await deliverInvitationEmail({
      invitation,
      roomName: req.room.name,
      inviteeEmail: invitation.inviteeEmail,
      inviteRole: invitation.role,
      rawToken,
      req,
    });

    res.json(serializeInvitation(invitation, emailDelivery));
  } catch (err) {
    console.error('Resend invitation error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// List invitations for a room
router.get('/:roomId/invitations', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const invitations = await Invitation.find({ roomId: req.params.roomId })
      .select('-tokenHash')
      .sort({ createdAt: -1 })
      .limit(30);
    res.json(invitations);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Revoke a pending invitation
router.delete('/:roomId/invitations/:invitationId', authMiddleware, checkRole(['Owner', 'Admin']), async (req, res) => {
  try {
    const { roomId, invitationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(invitationId)) {
      return res.status(400).json({ message: 'Invalid invitation ID' });
    }
    const invitation = await Invitation.findOne({ _id: invitationId, roomId });
    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found' });
    }
    invitation.status = 'revoked';
    await invitation.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Get persisted chat history for a room
router.get('/:roomId/messages', authMiddleware, checkRole(['Owner', 'Admin', 'Editor', 'Viewer']), async (req, res) => {
  try {
    const messages = await Message.find({ roomId: req.params.roomId })
      .sort({ createdAt: 1 })
      .limit(100);
    res.json(
      messages.map((m) => ({
        id: m._id.toString(),
        _id: m._id.toString(),
        userId: m.userId.toString(),
        username: m.username,
        color: m.color,
        text: m.text,
        timestamp: m.createdAt,
        createdAt: m.createdAt,
      }))
    );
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

// Execute Code via Isolated Piston API Sandbox (Owner, Admin, Editor only)
router.post('/:roomId/files/:fileId/execute', authMiddleware, checkRole(['Owner', 'Admin', 'Editor']), async (req, res) => {
  const abortController = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const { roomId, fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ message: 'Invalid file ID' });
    }
    const file = await File.findOne({ _id: fileId, roomId });
    if (!file) return res.status(404).json({ message: 'File not found' });

    const languageMap = {
      javascript: { language: 'javascript', version: '18.15.0' },
      typescript: { language: 'typescript', version: '5.0.3' },
      python: { language: 'python', version: '3.10.0' },
      java: { language: 'java', version: '15.0.2' },
      c: { language: 'c', version: '10.2.0' },
      cpp: { language: 'c++', version: '10.2.0' },
      csharp: { language: 'csharp', version: '6.12.0' },
      php: { language: 'php', version: '8.2.3' },
      go: { language: 'go', version: '1.16.2' },
      rust: { language: 'rust', version: '1.68.2' },
    };

    const requestedLang = (req.body?.language || file.language || '').toLowerCase();
    const runConfig = languageMap[requestedLang];
    if (!runConfig) {
      return res.status(400).json({ message: `Execution not supported for language: ${requestedLang || file.language}` });
    }

    const contentToRun = req.body?.content !== undefined ? String(req.body.content) : (file.content || '');
    if (!contentToRun.trim()) {
      return res.status(400).json({ message: 'Cannot execute empty code' });
    }
    if (Buffer.byteLength(contentToRun, 'utf8') > 64 * 1024) {
      return res.status(400).json({ message: 'Code payload exceeds maximum size limit (64KB)' });
    }

    const payload = {
      language: runConfig.language,
      version: runConfig.version,
      files: [{ content: contentToRun }],
      compile_timeout: 5000,
      run_timeout: 3000,
      compile_memory_limit: 256 * 1024 * 1024,
      run_memory_limit: 128 * 1024 * 1024,
    };

    const pistonUrl = process.env.PISTON_API_URL || 'https://emkc.org/api/v2/piston/execute';
    const response = await axios.post(pistonUrl, payload, {
      timeout: 10000,
      signal: abortController.signal,
    });
    const compile = response.data?.compile;
    const run = response.data?.run || {};

    res.json({
      stdout: run.stdout || '',
      stderr: run.stderr || '',
      compileOutput: compile?.stderr || compile?.output || '',
      code: run.code !== undefined ? run.code : compile?.code,
      signal: run.signal || null,
      language: runConfig.language,
      version: runConfig.version,
    });
  } catch (err) {
    if (err.code === 'ERR_CANCELED' || abortController.signal.aborted) {
      if (!res.headersSent) {
        return res.status(499).json({ message: 'Execution cancelled' });
      }
      return;
    }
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
