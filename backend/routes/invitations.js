const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/auth');
const Invitation = require('../models/Invitation');
const Room = require('../models/Room');
const User = require('../models/User');
const Activity = require('../models/Activity');
const Notification = require('../models/Notification');

const router = express.Router();

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const handleAcceptInvitation = async (invitation, userId, res) => {
  if (!invitation) {
    return res.status(404).json({ message: 'Invitation not found' });
  }
  if (invitation.status !== 'pending') {
    return res.status(400).json({ message: `Invitation has already been ${invitation.status}` });
  }
  if (invitation.expiresAt <= new Date()) {
    return res.status(400).json({ message: 'Invitation has expired' });
  }

  const user = await User.findById(userId).select('email fullName username');
  if (!user) {
    return res.status(401).json({ message: 'User not found' });
  }
  if (user.email.toLowerCase() !== invitation.inviteeEmail.toLowerCase()) {
    return res.status(403).json({ message: 'This invitation was sent to a different email address' });
  }

  const room = await Room.findById(invitation.roomId);
  if (!room) {
    return res.status(404).json({ message: 'Room no longer exists' });
  }

  const existingMember = room.members.find(
    (m) => m.user.toString() === user._id.toString()
  );
  if (!existingMember) {
    room.members.push({ user: user._id, role: invitation.role });
    await room.save();
  }

  invitation.status = 'accepted';
  await invitation.save();

  await Notification.updateMany(
    { userId: user._id, invitationId: invitation._id },
    { isRead: true }
  );

  try {
    await Activity.create({
      roomId: room._id,
      userId: user._id,
      type: 'collaborator_joined',
      message: `Joined room "${room.name}" via invitation as ${invitation.role}`,
    });
  } catch {
    // Non-fatal
  }

  return res.json({ success: true, roomId: room._id, role: invitation.role });
};

const handleDeclineInvitation = async (invitation, userId, res) => {
  if (!invitation) {
    return res.status(404).json({ message: 'Invitation not found' });
  }
  if (invitation.status !== 'pending') {
    return res.status(400).json({ message: `Invitation has already been ${invitation.status}` });
  }

  const user = await User.findById(userId).select('email');
  if (!user || user.email.toLowerCase() !== invitation.inviteeEmail.toLowerCase()) {
    return res.status(403).json({ message: 'This invitation was sent to a different email address' });
  }

  invitation.status = 'declined';
  await invitation.save();

  await Notification.updateMany(
    { userId: user._id, invitationId: invitation._id },
    { isRead: true }
  );

  return res.json({ success: true, status: 'declined' });
};

// Accept via raw email token
router.post('/:token/accept', authMiddleware, async (req, res) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const invitation = await Invitation.findOne({ tokenHash });
    return await handleAcceptInvitation(invitation, req.user.id, res);
  } catch (err) {
    console.error('Accept invitation error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Decline via raw email token
router.post('/:token/decline', authMiddleware, async (req, res) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const invitation = await Invitation.findOne({ tokenHash });
    return await handleDeclineInvitation(invitation, req.user.id, res);
  } catch (err) {
    console.error('Decline invitation error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Accept via invitationId (for in-app Notification Bell)
router.post('/by-id/:invitationId/accept', authMiddleware, async (req, res) => {
  try {
    const { invitationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(invitationId)) {
      return res.status(400).json({ message: 'Invalid invitation ID' });
    }
    const invitation = await Invitation.findById(invitationId);
    return await handleAcceptInvitation(invitation, req.user.id, res);
  } catch (err) {
    console.error('Accept invitation by ID error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Decline via invitationId (for in-app Notification Bell)
router.post('/by-id/:invitationId/decline', authMiddleware, async (req, res) => {
  try {
    const { invitationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(invitationId)) {
      return res.status(400).json({ message: 'Invalid invitation ID' });
    }
    const invitation = await Invitation.findById(invitationId);
    return await handleDeclineInvitation(invitation, req.user.id, res);
  } catch (err) {
    console.error('Decline invitation by ID error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
