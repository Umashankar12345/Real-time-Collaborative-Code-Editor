const mongoose = require('mongoose');

const InvitationSchema = new mongoose.Schema({
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
  inviterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  inviteeEmail: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, enum: ['Admin', 'Editor', 'Viewer'], default: 'Editor' },
  tokenHash: { type: String, required: true, index: true },
  status: { type: String, enum: ['pending', 'accepted', 'declined', 'revoked'], default: 'pending' },
  emailStatus: { type: String, enum: ['pending', 'sent', 'failed', 'not_configured'], default: 'pending' },
  emailError: { type: String, default: '' },
  providerMessageId: { type: String, default: '' },
  lastSentAt: { type: Date },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });

module.exports = mongoose.model('Invitation', InvitationSchema);
