import { Server } from 'socket.io';
import { verifyToken } from '../utils/tokenHelper.js';
import User from '../model/User.js';

let ioInstance = null;
const onlineUsers = new Map();

export function initSocket(httpServer, allowedOrigins = []) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: allowedOrigins.length ? allowedOrigins : true,
      credentials: true,
      methods: ['GET', 'POST'],
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Authentication required for real-time connection'));
      }

      const decoded = verifyToken(token);
      if (decoded.purpose === 'admin_2fa' || (decoded.purpose && decoded.purpose !== 'access')) {
        return next(new Error('Invalid or incomplete session token'));
      }
      const user = await User.findById(decoded.id).select(
        '_id name username email role avatarUrl isActive isSuspended isVerified tokenVersion chatBanned chatMutedUntil'
      );
      if (!user || user.isActive === false || user.isSuspended || user.isVerified === false) {
        return next(new Error('User account is unavailable, suspended, or unverified'));
      }
      if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
        return next(new Error('Session invalidated. Please sign in again.'));
      }

      socket.user = {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl || '',
      };
      return next();
    } catch {
      return next(new Error('Invalid or expired real-time session token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const { id, role, name } = socket.user;

    socket.join(`user:${id}`);
    if (role === 'admin') {
      socket.join('role:admin');
    }
    socket.join('chat:campus-general');
    socket.join('chat:lost-found-desk');
    socket.join('chat:volunteer-hub');

    onlineUsers.set(id, {
      id,
      name,
      role,
      avatarUrl: socket.user.avatarUrl,
      socketId: socket.id,
    });

    ioInstance.emit('presence:update', Array.from(onlineUsers.values()));

    socket.on('chat:join', (roomId) => {
      if (typeof roomId === 'string' && roomId.length > 0 && roomId.length <= 120) {
        socket.join(`chat:${roomId}`);
      }
    });

    socket.on('chat:leave', (roomId) => {
      if (typeof roomId === 'string' && roomId.length > 0) {
        socket.leave(`chat:${roomId}`);
      }
    });

    socket.on('chat:typing', ({ roomId, isTyping }) => {
      if (typeof roomId === 'string' && roomId.length <= 120) {
        socket.to(`chat:${roomId}`).emit('chat:typing', {
          roomId,
          userId: id,
          userName: name,
          isTyping: Boolean(isTyping),
        });
      }
    });

    socket.on('disconnect', async () => {
      onlineUsers.delete(id);
      ioInstance.emit('presence:update', Array.from(onlineUsers.values()));
      try {
        await User.findByIdAndUpdate(id, { lastSeen: new Date() });
      } catch {
        // ignore disconnect update error
      }
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function emitNotificationToUser(userId, notification) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${userId.toString()}`).emit('notification:new', notification);
}

export function emitToAdmins(event, payload) {
  if (!ioInstance) return;
  ioInstance.to('role:admin').emit(event, payload);
}

export function emitChatMessage(roomId, message) {
  if (!ioInstance || !roomId) return;
  ioInstance.to(`chat:${roomId}`).emit('chat:message', message);
}

export function emitDomainUpdate(event, payload) {
  if (!ioInstance) return;
  ioInstance.emit(event, payload);
}

export function revokeUserSession(
  userId,
  message = 'Your session has been revoked by an administrator.'
) {
  if (!ioInstance || !userId) return;
  const uid = userId.toString();
  ioInstance.to(`user:${uid}`).emit('auth:revoked', { message });
  ioInstance.in(`user:${uid}`).disconnectSockets(true);
  if (onlineUsers.delete(uid)) {
    ioInstance.emit('presence:update', Array.from(onlineUsers.values()));
  }
}
