const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: {
    type: String,
    enum: ['invitation', 'role_changed', 'member_removed', 'room_activity'],
    required: true,
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
  invitationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invitation', default: null },
  isRead: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Notification', NotificationSchema);
