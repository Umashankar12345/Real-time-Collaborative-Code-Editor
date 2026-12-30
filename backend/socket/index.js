const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Room = require('../models/Room');
const Message = require('../models/Message');
const { getJwtSecret } = require('../config/jwt');

const JWT_SECRET = getJwtSecret();

const connectedUsers = new Map(); // socketId -> { userId, username, roomId, color }

const revokeSocketRoomAccess = (io, roomId, userId) => {
  const targetRoom = roomId.toString();
  const targetUser = userId.toString();
  for (const [socketId, data] of connectedUsers.entries()) {
    if (data.roomId === targetRoom && data.userId === targetUser) {
      const targetSocket = io.sockets.sockets.get(socketId);
      if (targetSocket) {
        targetSocket.leave(targetRoom);
        targetSocket.emit('room:access-revoked', { roomId: targetRoom });
      }
      connectedUsers.delete(socketId);
      io.to(targetRoom).emit('presence:user-left', { username: data.username });
    }
  }
};

const colors = ['#FF5733', '#33FF57', '#3357FF', '#F333FF', '#33FFF3', '#F3FF33', '#FF3380'];

const getColorForUser = (username = 'anonymous') => {
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
};

const getTokenFromCookie = (cookieHeader = '') => {
  const match = cookieHeader.split(';').map(c => c.trim()).find(c => c.startsWith('token='));
  return match ? decodeURIComponent(match.slice('token='.length)) : null;
};

const getActiveRoomIds = () => {
  const active = new Set();
  for (const user of connectedUsers.values()) {
    if (user.roomId) active.add(user.roomId);
  }
  return active;
};

module.exports = (io) => {
  io.use(async (socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.query?.token ||
      getTokenFromCookie(socket.handshake.headers?.cookie);

    if (!token) {
      return next(new Error('Authentication error'));
    }
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await User.findById(decoded.id).select('_id username fullName');
      if (!user) {
        return next(new Error('Authentication error'));
      }
      socket.user = {
        id: user._id.toString(),
        username: user.username,
        fullName: user.fullName,
      };
      next();
    } catch (err) {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    const username = socket.user.username;
    socket.join(`user:${socket.user.id}`);

    socket.on('room:join', async ({ roomId }) => {
      try {
        if (!roomId || !mongoose.Types.ObjectId.isValid(roomId)) {
          return socket.emit('room:error', { message: 'Invalid room ID' });
        }
        const room = await Room.findById(roomId);
        if (!room) {
          return socket.emit('room:error', { message: 'Room not found' });
        }
        const isMember = room.members.some(m => m.user.toString() === socket.user.id);
        if (!isMember) {
          return socket.emit('room:error', { message: 'Access denied' });
        }

        socket.join(roomId);
        const color = getColorForUser(username);
        connectedUsers.set(socket.id, { userId: socket.user.id, username, roomId, color });

        // Notify others in room
        socket.to(roomId).emit('presence:user-joined', { username, color });

        // Send current users in room to the newly joined user
        const usersInRoom = Array.from(connectedUsers.values())
          .filter(u => u.roomId === roomId);

        // De-duplicate usernames for presence list (in case a user opens multiple tabs)
        const uniqueUsers = [];
        const seen = new Set();
        for (const u of usersInRoom) {
          if (!seen.has(u.username)) {
            seen.add(u.username);
            uniqueUsers.push({ username: u.username, color: u.color });
          }
        }

        socket.emit('presence:list', uniqueUsers);
      } catch (err) {
        socket.emit('room:error', { message: 'Failed to join room' });
      }
    });

    socket.on('file:create', ({ roomId, file }) => {
      if (!socket.rooms.has(roomId)) return;
      socket.to(roomId).emit('file:created', file);
    });

    socket.on('file:rename', ({ roomId, fileId, name }) => {
      if (!socket.rooms.has(roomId)) return;
      socket.to(roomId).emit('file:renamed', { fileId, name });
    });

    socket.on('file:delete', ({ roomId, fileId, deletedIds }) => {
      if (!socket.rooms.has(roomId)) return;
      socket.to(roomId).emit('file:deleted', { fileId, deletedIds });
    });

    socket.on('file:language', ({ roomId, fileId, language }) => {
      if (!socket.rooms.has(roomId)) return;
      socket.to(roomId).emit('file:language-changed', { fileId, language });
    });

    socket.on('chat:message', async ({ roomId, text }) => {
      if (!socket.rooms.has(roomId) || !text || !text.trim()) return;
      const userData = connectedUsers.get(socket.id);
      if (userData) {
        try {
          const saved = await Message.create({
            roomId,
            userId: socket.user.id,
            username: userData.username,
            color: userData.color,
            text: text.trim(),
          });
          socket.to(roomId).emit('chat:message', {
            id: saved._id.toString(),
            _id: saved._id.toString(),
            userId: socket.user.id,
            username: userData.username,
            color: userData.color,
            text: saved.text,
            timestamp: saved.createdAt,
            createdAt: saved.createdAt,
          });
        } catch (err) {
          console.error('Chat persist error:', err.message);
        }
      }
    });

    socket.on('disconnect', () => {
      const userData = connectedUsers.get(socket.id);
      if (userData) {
        const { roomId, username } = userData;
        connectedUsers.delete(socket.id);

        // Check if user has other open tabs
        const isStillInRoom = Array.from(connectedUsers.values())
          .some(u => u.username === username && u.roomId === roomId);

        if (!isStillInRoom) {
          socket.to(roomId).emit('presence:user-left', { username });
        }
      }
    });
  });
};

module.exports.getActiveRoomIds = getActiveRoomIds;
module.exports.revokeSocketRoomAccess = revokeSocketRoomAccess;
