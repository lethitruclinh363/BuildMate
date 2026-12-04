const { Server } = require('socket.io');
const { env } = require('../config/env');
const { setIO } = require('../services/socketService');
const { authenticateSocket, attachChatHandlers } = require('./chatSocket');
const { ApiError } = require('../utils/ApiError');

function normalizeOrigin(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  try {
    const parsed = new URL(trimmed);
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
}

function socketOrigins() {
  const source = process.env.CLIENT_URL || env.clientUrl || '';
  const list = String(source)
    .split(',')
    .map((item) => normalizeOrigin(item))
    .filter((item) => item && item !== '*');
  return Array.from(new Set(list));
}

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = normalizeOrigin(origin);
        const allowed = socketOrigins();
        if (allowed.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new ApiError(403, 'CORS blocked'));
      },
      credentials: true,
    },
    path: '/socket.io',
  });

  setIO(io);
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    attachChatHandlers(socket);
  });

  return io;
}

module.exports = { initSocket };
