const mongoose = require('mongoose');

const ActivitySchema = new mongoose.Schema({
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: ['room_created', 'collaborator_joined', 'file_created', 'file_updated'],
    required: true,
  },
  message: { type: String, required: true },
  fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', default: null },
}, { timestamps: true });

module.exports = mongoose.model('Activity', ActivitySchema);
