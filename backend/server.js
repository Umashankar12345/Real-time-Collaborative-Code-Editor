const express = require('express');
const http = require('http');
const cors = require('cors');

const { Server } = require('socket.io');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const WebSocket = require('ws');
const { setupWSConnection } = require('y-websocket/bin/utils');
const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('./config/jwt');
const User = require('./models/User');
const Room = require('./models/Room');
const File = require('./models/File');

const path = require('path');
dotenv.config({ path: path.resolve(__dirname, '.env') });
const JWT_SECRET = getJwtSecret();

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

// Socket.io Setup
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL.replace(/\/+$/, '')] : []),
];

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  },
});
app.set('io', io);

// Setup Redis Adapter for Socket.IO scalability (Fallback to memory if no Redis)
(async () => {
  try {
    const pubClient = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379',
      socket: {
        reconnectStrategy: (retries) => (retries > 1 ? false : 100),
      },
    });
    const subClient = pubClient.duplicate();
    
    pubClient.on('error', () => {});
    subClient.on('error', () => {});

    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    console.log('Redis Adapter connected to Socket.io');
  } catch (error) {
    console.log('Running without Redis Adapter (in-memory mode)');
  }
})();

// Yjs WebSocket Setup
const wss = new WebSocket.Server({ noServer: true });
const activeYjsConnections = new Set(); // { ws, userId, roomId }

wss.on('connection', (ws, request) => {
  if (ws._authMeta) {
    const entry = { ws, userId: ws._authMeta.userId, roomId: ws._authMeta.roomId };
    activeYjsConnections.add(entry);
    ws.on('close', () => activeYjsConnections.delete(entry));
  }
  setupWSConnection(ws, request);
});

const revokeYjsUserAccess = (roomId, userId) => {
  for (const entry of activeYjsConnections) {
    if (entry.roomId === roomId.toString() && entry.userId === userId.toString()) {
      try {
        entry.ws.close(4003, 'Access revoked');
      } catch {
        // Ignore close errors
      }
      activeYjsConnections.delete(entry);
    }
  }
};
app.set('revokeYjsUserAccess', revokeYjsUserAccess);

const getTokenFromCookie = (cookieHeader = '') => {
  const match = cookieHeader.split(';').map(c => c.trim()).find(c => c.startsWith('token='));
  return match ? decodeURIComponent(match.slice('token='.length)) : null;
};

const rejectUpgrade = (socket, statusCode, statusText) => {
  socket.write(`HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
};

server.on('upgrade', async (request, socket, head) => {
  // Only handle connections to /yjs
  if (!request.url || !request.url.startsWith('/yjs')) {
    return;
  }

  try {
    const parsedUrl = new URL(request.url, 'http://localhost');
    const token =
      parsedUrl.searchParams.get('token') ||
      getTokenFromCookie(request.headers?.cookie);

    if (!token) {
      return rejectUpgrade(socket, 401, 'Unauthorized');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch {
      return rejectUpgrade(socket, 401, 'Unauthorized');
    }

    const user = await User.findById(decoded.id).select('_id');
    if (!user) {
      return rejectUpgrade(socket, 401, 'Unauthorized');
    }

    // Room name format from client: /yjs/<roomId>-<fileId>
    const docName = parsedUrl.pathname.replace(/^\/yjs\/?/, '').replace(/\/$/, '');
    const [roomId, fileId] = docName.split('-');

    if (!roomId || !mongoose.Types.ObjectId.isValid(roomId)) {
      return rejectUpgrade(socket, 403, 'Forbidden');
    }

    const room = await Room.findById(roomId).select('members');
    if (!room) {
      return rejectUpgrade(socket, 403, 'Forbidden');
    }

    const isMember = room.members.some(m => m.user.toString() === user._id.toString());
    if (!isMember) {
      return rejectUpgrade(socket, 403, 'Forbidden');
    }

    if (fileId) {
      if (!mongoose.Types.ObjectId.isValid(fileId)) {
        return rejectUpgrade(socket, 403, 'Forbidden');
      }
      const fileExists = await File.exists({ _id: fileId, roomId });
      if (!fileExists) {
        return rejectUpgrade(socket, 403, 'Forbidden');
      }
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      ws._authMeta = { userId: user._id.toString(), roomId };
      wss.emit('connection', ws, request);
    });
  } catch (err) {
    return rejectUpgrade(socket, 500, 'Internal Server Error');
  }
});

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

// Connect to MongoDB
const connectDB = async () => {
  try {
    const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/codecollab';
    await mongoose.connect(MONGO_URI);
    console.log('MongoDB Connected');
  } catch (error) {
    console.error('MongoDB connection error:', error);
  }
};
connectDB();// Basic health check route
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Routes
const authRoutes = require('./routes/auth');
const roomRoutes = require('./routes/room');
const invitationRoutes = require('./routes/invitations');
const notificationRoutes = require('./routes/notifications');
const githubRoutes = require('./routes/github');
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/github', githubRoutes);

// Socket.io handlers
require('./socket')(io);

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
