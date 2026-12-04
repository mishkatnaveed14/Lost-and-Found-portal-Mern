import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';

import { connectDB } from './config/db.js';
import { initSocket } from './config/socket.js';
import { seedAdminFromEnv } from './utils/seedAdmin.js';
import {
  getSignedCloudinaryAssetUrl,
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} from './config/cloudinary.js';
import { extractKeywords, findKeywordMatches } from './utils/keywordMatcher.js';
import {
  assertAllowedCampusEmail,
  assertStrongPassword,
  getAllowedEmailDomains,
} from './utils/validators.js';
import { generateOtpCode, hashOtpCode, hashRefreshToken } from './utils/tokenHelper.js';
import { buildOtpAuthUri, generateBase32Secret, verifyTotpCode } from './utils/totp.js';
import {
  buildSignedEvidenceUrl,
  inspectFileMagicBytes,
  stripImageExifMetadata,
  verifySignedEvidenceParams,
} from './utils/fileSecurity.js';
import { sendTransactionalEmail } from './utils/emailTemplates.js';
import { createRateLimiter } from './middleware/rateLimitMiddleware.js';
import { sanitizeMongoInput, securityHeaders } from './middleware/securityMiddleware.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import lostFoundRoutes from './routes/lostFoundRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import volunteerRoutes from './routes/volunteerRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../frontend');

const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0
    ? process.env.JWT_SECRET
    : crypto.randomBytes(32).toString('hex');

function createId() {
  return crypto.randomBytes(12).toString('hex');
}

function assertString(val, label, required = false, maxLen = 1000) {
  if (val === undefined || val === null || val === '') {
    if (required) throw Object.assign(new Error(`${label} is required.`), { statusCode: 400 });
    return '';
  }
  if (typeof val !== 'string') {
    throw Object.assign(new Error(`${label} must be a string.`), { statusCode: 400 });
  }
  const trimmed = val.trim();
  if (required && !trimmed) {
    throw Object.assign(new Error(`${label} cannot be empty.`), { statusCode: 400 });
  }
  if (trimmed.length > maxLen) {
    throw Object.assign(new Error(`${label} exceeds ${maxLen} characters.`), { statusCode: 400 });
  }
  return trimmed;
}

function sanitizeHttpUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return '';
}

function mountMemoryPreviewBackend(app, server) {
  const users = [];
  const lostFoundItems = [];
  const complaints = [];
  const volunteers = [];
  const volunteerEvents = [
    {
      _id: createId(),
      title: 'Annual Mass IT Hackathon',
      organizer: 'Tech Club',
      location: 'Block B Auditorium',
      eventDate: new Date(Date.now() + 5 * 86400000).toISOString(),
      totalSlots: 15,
      description: 'Assist student teams with check-in, mentoring booths, and stage logistics.',
    },
    {
      _id: createId(),
      title: 'Campus Safety & Orientation Week',
      organizer: 'Admin Desk',
      location: 'Main Gate & Student Plaza',
      eventDate: new Date(Date.now() + 11 * 86400000).toISOString(),
      totalSlots: 10,
      description: 'Guide new students across campus blocks and manage orientation desks.',
    },
    {
      _id: createId(),
      title: 'Green Campus & Blood Drive',
      organizer: 'Student Welfare Society',
      location: 'Sports Complex Courtyard',
      eventDate: new Date(Date.now() + 18 * 86400000).toISOString(),
      totalSlots: 20,
      description: 'Coordinate donor queues and campus tree-planting stations.',
    },
  ];
  const notifications = [];
  const messages = [];
  const auditLogs = [];
  const uploadedBlobs = new Map();

  function getMemEventsWithSlots() {
    return volunteerEvents
      .map((ev) => {
        const registeredCount = volunteers.filter((v) => v.event === ev.title && v.status !== 'Declined').length;
        const remainingSlots = Math.max(0, ev.totalSlots - registeredCount);
        return { ...ev, registeredCount, remainingSlots, isFull: remainingSlots <= 0 };
      })
      .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());
  }

  function pushMemAudit(actor, action, targetType, targetId, targetLabel, details) {
    auditLogs.unshift({
      id: createId(),
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      targetType,
      targetId,
      targetLabel,
      details,
      createdAt: new Date().toISOString(),
    });
    if (auditLogs.length > 200) auditLogs.length = 200;
  }

  const io = new SocketIOServer(server, {
    cors: { origin: true, credentials: true },
  });

  const onlineUsers = new Map();

  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return next(new Error('Unauthorized'));
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.purpose === 'admin_2fa' || (decoded.purpose && decoded.purpose !== 'access')) {
        return next(new Error('Invalid session token'));
      }
      const u = users.find((x) => x._id === decoded.id);
      if (!u || u.isSuspended || u.isVerified === false) {
        return next(new Error('User unavailable, suspended, or unverified'));
      }
      if ((decoded.tokenVersion ?? 0) !== (u.tokenVersion ?? 0)) {
        return next(new Error('Session invalidated'));
      }
      socket.userData = {
        id: u._id,
        name: u.name,
        role: u.role,
        avatarUrl: u.avatarUrl,
      };
      return next();
    } catch {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const u = socket.userData;
    socket.join(`user:${u.id}`);
    if (u.role === 'admin') socket.join('role:admin');
    socket.join('chat:campus-general');
    socket.join('chat:lost-found-desk');
    socket.join('chat:volunteer-hub');

    onlineUsers.set(u.id, u);
    io.emit('presence:update', Array.from(onlineUsers.values()));

    socket.on('chat:join', (roomId) => {
      if (typeof roomId === 'string' && roomId.length <= 120) socket.join(`chat:${roomId}`);
    });
    socket.on('chat:leave', (roomId) => {
      if (typeof roomId === 'string') socket.leave(`chat:${roomId}`);
    });
    socket.on('chat:typing', (payload) => {
      if (typeof payload?.roomId === 'string') {
        socket.to(`chat:${payload.roomId}`).emit('chat:typing', {
          roomId: payload.roomId,
          userId: u.id,
          userName: u.name,
          isTyping: Boolean(payload.isTyping),
        });
      }
    });
    socket.on('disconnect', () => {
      onlineUsers.delete(u.id);
      io.emit('presence:update', Array.from(onlineUsers.values()));
    });
  });

  function signUserToken(u) {
    return jwt.sign(
      { id: u._id, role: u.role, email: u.email, purpose: 'access', tokenVersion: u.tokenVersion ?? 0 },
      JWT_SECRET,
      { expiresIn: '30m' }
    );
  }

  function signRefreshToken(u) {
    return jwt.sign(
      { id: u._id, purpose: 'refresh', tokenVersion: u.tokenVersion ?? 0, jti: createId() },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
  }

  function sign2faChallengeToken(u) {
    return jwt.sign(
      { id: u._id, role: u.role, purpose: 'admin_2fa', tokenVersion: u.tokenVersion ?? 0 },
      JWT_SECRET,
      { expiresIn: '10m' }
    );
  }

  function isMemoryBootstrapDisabled() {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_ADMIN_BOOTSTRAP !== 'true') {
      return true;
    }
    return users.some((u) => u.role === 'admin');
  }

  function formatUser(u) {
    return {
      id: u._id,
      name: u.name,
      username: u.username,
      email: u.email,
      phone: u.phone,
      department: u.department,
      role: u.role,
      staffRequestStatus: u.staffRequestStatus || 'none',
      isVerified: Boolean(u.isVerified),
      isSuspended: Boolean(u.isSuspended),
      suspendedAt: u.suspendedAt || null,
      suspendedReason: u.suspendedReason || '',
      chatBanned: Boolean(u.chatBanned),
      chatMutedUntil: u.chatMutedUntil || null,
      chatModerationReason: u.chatModerationReason || '',
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
      avatarUrl: u.avatarUrl,
      createdAt: u.createdAt,
    };
  }

  function setCookie(res, token, refreshToken) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('cg_token', token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
      partitioned: isProd,
      maxAge: 30 * 60 * 1000,
    });
    if (refreshToken) {
      res.cookie('cg_refresh', refreshToken, {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? 'none' : 'lax',
        partitioned: isProd,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }
  }

  function issueMemorySession(res, u, replaceHash = '') {
    const token = signUserToken(u);
    const refresh = signRefreshToken(u);
    const nextHash = hashRefreshToken(refresh);
    const list = (u.refreshTokenHashes || []).filter((h) => h && h !== replaceHash);
    list.push(nextHash);
    u.refreshTokenHashes = list.slice(-5);
    setCookie(res, token, refresh);
    return token;
  }

  function revokeMemSocket(userId, msg = 'Your session has been revoked by an administrator.') {
    io.to(`user:${userId}`).emit('auth:revoked', { message: msg });
    io.in(`user:${userId}`).disconnectSockets(true);
    if (onlineUsers.delete(userId)) {
      io.emit('presence:update', Array.from(onlineUsers.values()));
    }
  }

  function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : req.cookies?.cg_token;

    if (!token) {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.purpose === 'admin_2fa') {
        return res.status(401).json({ message: 'Two-factor verification must be completed first.' });
      }
      if (decoded.purpose && decoded.purpose !== 'access') {
        return res.status(401).json({ message: 'Invalid session token type.' });
      }
      const u = users.find((x) => x._id === decoded.id);
      if (!u) return res.status(401).json({ message: 'Session user not found.' });
      if (u.isSuspended) {
        return res.status(401).json({ message: 'Your account has been suspended by an administrator.' });
      }
      if ((decoded.tokenVersion ?? 0) !== (u.tokenVersion ?? 0)) {
        return res.status(401).json({ message: 'Session invalidated. Please sign in again.' });
      }
      if (u.isVerified === false) {
        return res.status(403).json({ message: 'Email verification is required before accessing CampusGrid.' });
      }
      req.user = u;
      return next();
    } catch {
      return res.status(401).json({ message: 'Invalid or expired token.' });
    }
  }

  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Administrator access required.' });
    }
    return next();
  }

  function requireStaffOrAdmin(req, res, next) {
    if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'staff')) {
      return res.status(403).json({ message: 'Staff or administrator access required.' });
    }
    return next();
  }

  function pushNotification(recipientId, title, message, type) {
    const notif = {
      _id: createId(),
      recipient: recipientId,
      title,
      message,
      type,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    notifications.unshift(notif);
    io.to(`user:${recipientId}`).emit('notification:new', notif);
  }

  // Auth routes
  app.get('/api/auth/policy', (_req, res) => {
    res.json({
      allowedDomains: getAllowedEmailDomains(),
      staffInviteEnabled: Boolean(process.env.STAFF_INVITE_CODE?.trim()),
      passwordRules: {
        minLength: 8,
        requireUppercase: true,
        requireLowercase: true,
        requireNumber: true,
        requireSpecial: true,
      },
    });
  });

  const memLoginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'mem-login', includeEmailInKey: true });
  const memOtpLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 8, keyPrefix: 'mem-otp' });
  const memRegisterLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'mem-reg' });
  const memForgotLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'mem-forgot', includeEmailInKey: true });
  const memBootstrapLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'mem-boot' });

  app.post('/api/auth/register', memRegisterLimiter, async (req, res, next) => {
    try {
      const name = assertString(req.body.name, 'Name', true, 100);
      const email = assertAllowedCampusEmail(req.body.email);
      const password = assertStrongPassword(req.body.password, 'Password');
      if (users.some((u) => u.email === email)) {
        return res.status(409).json({ message: 'An account with this email already exists.' });
      }

      const requestStaffApproval = Boolean(req.body.requestStaffApproval || req.body.role === 'staff');
      const staffInviteCode = assertString(req.body.staffInviteCode, 'Staff Invite Code', false, 120);
      const configuredStaffCode = process.env.STAFF_INVITE_CODE?.trim() || '';

      let assignedRole = 'student';
      let staffRequestStatus = 'none';
      if (staffInviteCode) {
        if (!configuredStaffCode) {
          return res.status(403).json({ message: 'Staff invite codes are not enabled on this portal.' });
        }
        const a = Buffer.from(staffInviteCode);
        const b = Buffer.from(configuredStaffCode);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return res.status(403).json({ message: 'Invalid staff invite code.' });
        }
        assignedRole = 'staff';
        staffRequestStatus = 'approved';
      } else if (requestStaffApproval) {
        assignedRole = 'student';
        staffRequestStatus = 'pending';
      }

      const department = assertString(req.body.department, 'Department', false, 80) || 'Mass IT Campus';
      const hashedPassword = await bcrypt.hash(password, 10);
      const { otp, hashedOtp } = generateOtpCode();
      const newUser = {
        _id: createId(),
        name,
        username: name.toLowerCase().replace(/[^a-z0-9]+/g, '.'),
        email,
        password: hashedPassword,
        phone: '',
        department,
        role: assignedRole,
        staffRequestStatus,
        isVerified: false,
        otpHash: hashedOtp,
        otpExpires: Date.now() + 15 * 60 * 1000,
        otpAttempts: 0,
        otpLastSentAt: Date.now(),
        avatarUrl: '',
        createdAt: new Date().toISOString(),
      };
      users.push(newUser);

      const mailResult = await sendTransactionalEmail({
        to: newUser.email,
        subject: 'Verify Your CampusGrid Email (OTP)',
        heading: `Verify your email, ${newUser.name}`,
        bodyLines: [
          `Your 6-digit verification code is: ${otp}`,
          'This code expires in 15 minutes.',
        ],
      });

      return res.status(201).json({
        requiresVerification: true,
        email: newUser.email,
        role: newUser.role,
        staffRequestStatus: newUser.staffRequestStatus,
        emailDelivered: Boolean(mailResult?.delivered),
        message: mailResult?.delivered
          ? `A 6-digit verification OTP has been sent to ${newUser.email}.`
          : 'Account created, but email delivery is currently unavailable. Ask an administrator to verify your account or check SMTP settings.',
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/verify-email', memOtpLimiter, (req, res, next) => {
    try {
      const email = assertString(req.body.email, 'Email', true, 140).toLowerCase();
      const otp = assertString(req.body.otp, 'Verification OTP', true, 12);
      if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ message: 'Verification code must be a 6-digit number.' });
      }
      const user = users.find((u) => u.email === email);
      if (!user) return res.status(400).json({ message: 'Invalid verification request.' });
      if (user.isVerified) return res.status(400).json({ message: 'Email is already verified.' });
      if (!user.otpHash || (user.otpExpires || 0) < Date.now()) {
        return res.status(400).json({ message: 'Verification OTP expired. Please request a new code.' });
      }
      if ((user.otpAttempts || 0) >= 5) {
        user.otpHash = undefined;
        return res.status(429).json({ message: 'Too many invalid attempts. Request a new OTP.' });
      }
      const a = Buffer.from(hashOtpCode(otp));
      const b = Buffer.from(user.otpHash);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        user.otpAttempts = (user.otpAttempts || 0) + 1;
        return res.status(400).json({ message: 'Invalid OTP code.' });
      }
      user.isVerified = true;
      user.otpHash = undefined;
      user.otpExpires = undefined;
      user.otpAttempts = 0;

      if (user.staffRequestStatus === 'pending') {
        users
          .filter((admin) => admin.role === 'admin')
          .forEach((admin) =>
            pushNotification(
              admin._id,
              'Staff Role Approval Requested',
              `${user.name} (${user.email}) verified their email and requested Staff access.`,
              'system'
            )
          );
      }

      const token = issueMemorySession(res, user);
      return res.json({ message: 'Email verified successfully.', token, user: formatUser(user) });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/resend-otp', memOtpLimiter, async (req, res, next) => {
    try {
      const email = assertAllowedCampusEmail(req.body.email);
      const user = users.find((u) => u.email === email);
      if (!user || user.isVerified) {
        return res.json({ message: 'If this account is pending verification, a new OTP has been sent.' });
      }
      if (user.otpLastSentAt && Date.now() - user.otpLastSentAt < 45000) {
        return res.status(429).json({ message: 'Please wait 45 seconds before requesting a new OTP.' });
      }
      const { otp, hashedOtp } = generateOtpCode();
      user.otpHash = hashedOtp;
      user.otpExpires = Date.now() + 15 * 60 * 1000;
      user.otpAttempts = 0;
      user.otpLastSentAt = Date.now();
      const mailResult = await sendTransactionalEmail({
        to: user.email,
        subject: 'Your New CampusGrid Verification OTP',
        heading: 'New Verification Code',
        bodyLines: [`Your new 6-digit verification code is: ${otp}`, 'This code expires in 15 minutes.'],
      });
      return res.json({
        emailDelivered: Boolean(mailResult?.delivered),
        message: mailResult?.delivered
          ? `A new 6-digit OTP has been sent to ${user.email}.`
          : 'Verification code refreshed, but email delivery is unavailable right now.',
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/login', memLoginLimiter, async (req, res, next) => {
    try {
      const email = assertString(req.body.email, 'Email', true, 140).toLowerCase();
      const password = assertString(req.body.password, 'Password', true, 128);
      const user = users.find((u) => u.email === email);
      if (!user) {
        return res.status(401).json({ message: 'Invalid email or password.' });
      }
      if (user.isSuspended) {
        return res.status(403).json({
          message: user.suspendedReason
            ? `Account suspended: ${user.suspendedReason}`
            : 'Your account has been suspended by an administrator.',
        });
      }
      if (user.lockUntil && user.lockUntil > Date.now()) {
        const waitMinutes = Math.max(1, Math.ceil((user.lockUntil - Date.now()) / 60000));
        return res.status(429).json({
          code: 'ACCOUNT_LOCKED',
          message: `Account temporarily locked due to failed attempts. Try again in ${waitMinutes} minute(s).`,
        });
      }
      if (!(await bcrypt.compare(password, user.password))) {
        const attempts = (user.failedLoginAttempts || 0) + 1;
        if (attempts >= 5) {
          user.failedLoginAttempts = 0;
          user.lockUntil = Date.now() + 15 * 60 * 1000;
          return res.status(429).json({
            code: 'ACCOUNT_LOCKED',
            message: 'Too many failed login attempts. Account locked for 15 minutes.',
          });
        }
        user.failedLoginAttempts = attempts;
        return res.status(401).json({
          message: `Invalid email or password. ${5 - attempts} attempt(s) remaining before lockout.`,
        });
      }
      if (user.isVerified === false) {
        return res.status(403).json({
          code: 'EMAIL_NOT_VERIFIED',
          email: user.email,
          message: 'Please verify your email address with the 6-digit OTP before signing in.',
        });
      }
      user.failedLoginAttempts = 0;
      user.lockUntil = undefined;

      if (user.role === 'admin') {
        const challengeToken = sign2faChallengeToken(user);
        if (user.twoFactorEnabled && user.twoFactorSecret) {
          return res.json({
            requiresTwoFactor: true,
            method: 'totp',
            challengeToken,
            email: user.email,
            message: 'Enter the 6-digit code from your Authenticator app to complete Admin sign-in.',
          });
        }
        const { otp, hashedOtp } = generateOtpCode();
        user.twoFactorOtpHash = hashedOtp;
        user.twoFactorOtpExpires = Date.now() + 10 * 60 * 1000;
        user.twoFactorOtpAttempts = 0;
        user.twoFactorLastSentAt = Date.now();
        const mailResult = await sendTransactionalEmail({
          to: user.email,
          subject: 'CampusGrid Admin 2FA Verification Code',
          heading: 'Administrator Sign-In Verification',
          bodyLines: [`Your 6-digit Admin 2FA code is: ${otp}`, 'This code expires in 10 minutes.'],
        });
        if (mailResult?.delivered) {
          return res.json({
            requiresTwoFactor: true,
            method: 'email',
            emailDelivered: true,
            challengeToken,
            email: user.email,
            message: `A 6-digit Admin 2FA code has been sent to ${user.email}.`,
          });
        }
        user.twoFactorOtpHash = undefined;
        user.twoFactorOtpExpires = undefined;
        user.twoFactorOtpAttempts = 0;
      }

      const token = issueMemorySession(res, user);
      return res.json({ token, user: formatUser(user) });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/admin-2fa/verify', memOtpLimiter, (req, res) => {
    const challengeToken = typeof req.body.challengeToken === 'string' ? req.body.challengeToken : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: 'Verification code must be a 6-digit number.' });
    }
    try {
      const decoded = jwt.verify(challengeToken, JWT_SECRET);
      if (decoded.purpose !== 'admin_2fa' || decoded.role !== 'admin') {
        return res.status(401).json({ message: 'Invalid 2FA challenge token.' });
      }
      const user = users.find((u) => u._id === decoded.id && u.role === 'admin');
      if (!user || user.isSuspended) return res.status(401).json({ message: 'Administrator account unavailable.' });
      if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
        return res.status(401).json({ message: 'Session invalidated. Please sign in again.' });
      }
      if (user.lockUntil && user.lockUntil > Date.now()) {
        return res.status(429).json({ message: 'Account locked due to failed attempts.' });
      }

      let verified = false;
      if (user.twoFactorEnabled && user.twoFactorSecret) {
        verified = verifyTotpCode(user.twoFactorSecret, code);
      } else if (user.twoFactorPendingSecret && verifyTotpCode(user.twoFactorPendingSecret, code)) {
        verified = true;
        user.twoFactorSecret = user.twoFactorPendingSecret;
        user.twoFactorPendingSecret = undefined;
        user.twoFactorEnabled = true;
      } else if (user.twoFactorOtpHash && (user.twoFactorOtpExpires || 0) >= Date.now()) {
        const a = Buffer.from(hashOtpCode(code));
        const b = Buffer.from(user.twoFactorOtpHash);
        verified = a.length === b.length && crypto.timingSafeEqual(a, b);
      }

      if (!verified) {
        const attempts = (user.twoFactorOtpAttempts || 0) + 1;
        user.twoFactorOtpAttempts = attempts;
        if (attempts >= 5) {
          user.twoFactorOtpHash = undefined;
          user.twoFactorOtpAttempts = 0;
          user.lockUntil = Date.now() + 15 * 60 * 1000;
          return res.status(429).json({ message: 'Too many invalid 2FA attempts. Account locked for 15 minutes.' });
        }
        return res.status(400).json({ message: `Invalid 2FA code. ${5 - attempts} attempt(s) remaining.` });
      }

      user.twoFactorOtpHash = undefined;
      user.twoFactorOtpExpires = undefined;
      user.twoFactorOtpAttempts = 0;
      const token = issueMemorySession(res, user);
      return res.json({ token, user: formatUser(user), message: 'Two-factor verification complete.' });
    } catch {
      return res.status(401).json({ message: 'Admin 2FA session expired. Please sign in again.' });
    }
  });

  app.post('/api/auth/admin-2fa/resend', memOtpLimiter, async (req, res) => {
    const challengeToken = typeof req.body.challengeToken === 'string' ? req.body.challengeToken : '';
    try {
      const decoded = jwt.verify(challengeToken, JWT_SECRET);
      if (decoded.purpose !== 'admin_2fa' || decoded.role !== 'admin') {
        return res.status(401).json({ message: 'Invalid 2FA challenge token.' });
      }
      const user = users.find((u) => u._id === decoded.id && u.role === 'admin');
      if (!user) return res.status(401).json({ message: 'Administrator account unavailable.' });
      if (user.twoFactorEnabled) {
        return res.status(400).json({ message: 'Authenticator app 2FA is active. Use your 6-digit app code.' });
      }
      if (user.twoFactorLastSentAt && Date.now() - user.twoFactorLastSentAt < 45000) {
        return res.status(429).json({ message: 'Please wait 45 seconds before requesting another code.' });
      }
      const { otp, hashedOtp } = generateOtpCode();
      user.twoFactorOtpHash = hashedOtp;
      user.twoFactorOtpExpires = Date.now() + 10 * 60 * 1000;
      user.twoFactorOtpAttempts = 0;
      user.twoFactorLastSentAt = Date.now();
      const mailResult = await sendTransactionalEmail({
        to: user.email,
        subject: 'CampusGrid Admin 2FA Verification Code',
        heading: 'Administrator Sign-In Verification',
        bodyLines: [`Your new 6-digit Admin 2FA code is: ${otp}`, 'This code expires in 10 minutes.'],
      });
      return res.json({
        emailDelivered: Boolean(mailResult?.delivered),
        message: mailResult?.delivered
          ? `A new 6-digit Admin 2FA code was sent to ${user.email}.`
          : 'Could not deliver email right now.',
      });
    } catch {
      return res.status(401).json({ message: 'Admin 2FA session expired. Please sign in again.' });
    }
  });

  app.post('/api/auth/2fa/setup', authMiddleware, requireAdmin, (req, res) => {
    const secret = generateBase32Secret();
    req.user.twoFactorPendingSecret = secret;
    return res.json({ secret, otpauthUri: buildOtpAuthUri({ secret, email: req.user.email }) });
  });

  app.post('/api/auth/2fa/enable', authMiddleware, requireAdmin, (req, res) => {
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (!req.user.twoFactorPendingSecret || !verifyTotpCode(req.user.twoFactorPendingSecret, code)) {
      return res.status(400).json({ message: 'Invalid 6-digit Authenticator code.' });
    }
    req.user.twoFactorSecret = req.user.twoFactorPendingSecret;
    req.user.twoFactorPendingSecret = undefined;
    req.user.twoFactorEnabled = true;
    return res.json({ message: 'Authenticator App 2FA enabled.', user: formatUser(req.user) });
  });

  app.post('/api/auth/2fa/disable', authMiddleware, requireAdmin, async (req, res) => {
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (!(await bcrypt.compare(password, req.user.password))) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    if (!req.user.twoFactorEnabled || !verifyTotpCode(req.user.twoFactorSecret, code)) {
      return res.status(400).json({ message: 'Invalid Authenticator code.' });
    }
    req.user.twoFactorEnabled = false;
    req.user.twoFactorSecret = undefined;
    return res.json({ message: 'Authenticator App disabled.', user: formatUser(req.user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const refreshToken = req.cookies?.cg_refresh;
    if (refreshToken) {
      try {
        const dec = jwt.verify(refreshToken, JWT_SECRET);
        const u = users.find((x) => x._id === dec.id);
        if (u) {
          const hash = hashRefreshToken(refreshToken);
          u.refreshTokenHashes = (u.refreshTokenHashes || []).filter((h) => h !== hash);
        }
      } catch {
        // ignore
      }
    }
    res.clearCookie('cg_token');
    res.clearCookie('cg_refresh');
    res.json({ message: 'Signed out.' });
  });

  app.post('/api/auth/refresh', (req, res) => {
    const refreshToken = req.cookies?.cg_refresh;
    if (!refreshToken) return res.status(401).json({ message: 'No active refresh session.' });
    try {
      const dec = jwt.verify(refreshToken, JWT_SECRET);
      if (dec.purpose !== 'refresh') return res.status(401).json({ message: 'Invalid refresh token.' });
      const u = users.find((x) => x._id === dec.id);
      if (!u || u.isSuspended || u.isVerified === false) {
        res.clearCookie('cg_token');
        res.clearCookie('cg_refresh');
        return res.status(401).json({ message: 'Account unavailable or suspended.' });
      }
      if ((dec.tokenVersion ?? 0) !== (u.tokenVersion ?? 0)) {
        res.clearCookie('cg_token');
        res.clearCookie('cg_refresh');
        return res.status(401).json({ message: 'Session invalidated.' });
      }
      const hash = hashRefreshToken(refreshToken);
      if (!u.refreshTokenHashes?.includes(hash)) {
        return res.status(401).json({ message: 'Refresh token revoked.' });
      }
      const token = issueMemorySession(res, u, hash);
      return res.json({ token, user: formatUser(u) });
    } catch {
      res.clearCookie('cg_token');
      res.clearCookie('cg_refresh');
      return res.status(401).json({ message: 'Refresh session expired.' });
    }
  });

  app.post('/api/auth/logout-all', authMiddleware, (req, res) => {
    const u = req.user;
    u.tokenVersion = (u.tokenVersion || 0) + 1;
    u.refreshTokenHashes = [];
    revokeMemSocket(u._id, 'Signed out of all devices.');
    res.clearCookie('cg_token');
    res.clearCookie('cg_refresh');
    return res.json({ message: 'All active sessions and older tokens have been invalidated across every device.' });
  });

  app.get('/api/auth/bootstrap-status', memBootstrapLimiter, (_req, res) => {
    const disabled = isMemoryBootstrapDisabled();
    const hasPasscodeEnv = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
    res.json({
      configured: !disabled && hasPasscodeEnv,
      disabled,
    });
  });

  app.post('/api/auth/setup-admin', memBootstrapLimiter, async (req, res, next) => {
    try {
      if (isMemoryBootstrapDisabled()) {
        return res.status(403).json({
          message: 'Admin bootstrap is permanently disabled once an administrator exists or in production.',
        });
      }
      const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
      if (!configuredPasscode) {
        return res.status(403).json({
          message: 'Private admin provisioning requires ADMIN_BOOTSTRAP_PASSCODE on the server.',
        });
      }
      const passcode = typeof req.body.passcode === 'string' ? req.body.passcode : '';
      const a = Buffer.from(passcode);
      const b = Buffer.from(configuredPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ message: 'Invalid admin bootstrap passcode.' });
      }
      const name = assertString(req.body.name, 'Name', true, 100);
      const email = assertString(req.body.email, 'Email', true, 140).toLowerCase();
      const password = assertStrongPassword(req.body.password, 'Password');
      if (users.some((u) => u.email === email)) {
        return res.status(409).json({ message: 'An account with this email already exists.' });
      }
      const hashedPassword = await bcrypt.hash(password, 10);
      const adminUser = {
        _id: createId(),
        name,
        username: name.toLowerCase().replace(/[^a-z0-9]+/g, '.'),
        email,
        password: hashedPassword,
        phone: '',
        department: 'Campus Administration',
        role: 'admin',
        isVerified: true,
        tokenVersion: 0,
        avatarUrl: '',
        createdAt: new Date().toISOString(),
      };
      users.push(adminUser);
      const token = issueMemorySession(res, adminUser);
      return res.status(201).json({ token, user: formatUser(adminUser), message: 'Admin account created.' });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/auth/me', authMiddleware, (req, res) => {
    res.json({
      user: formatUser(req.user),
    });
  });

  app.post('/api/auth/claim-admin', authMiddleware, memBootstrapLimiter, (req, res) => {
    if (isMemoryBootstrapDisabled()) {
      return res.status(403).json({
        message: 'Admin role claiming is permanently disabled once an administrator exists or in production.',
      });
    }
    const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (!configuredPasscode) {
      return res.status(403).json({ message: 'ADMIN_BOOTSTRAP_PASSCODE is not configured on the server.' });
    }
    const candidate = typeof req.body.passcode === 'string' ? req.body.passcode : '';
    const a = Buffer.from(candidate);
    const b = Buffer.from(configuredPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ message: 'Invalid admin bootstrap passcode.' });
    }
    req.user.role = 'admin';
    req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
    const token = issueMemorySession(res, req.user);
    return res.json({ token, user: formatUser(req.user), message: 'Administrator access activated.' });
  });

  app.post('/api/auth/forgot-password', memForgotLimiter, (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const user = users.find((u) => u.email === email);
    let previewToken;
    if (user) {
      const raw = crypto.randomBytes(16).toString('hex');
      user.resetTokenHash = crypto.createHash('sha256').update(raw).digest('hex');
      user.resetExpires = Date.now() + 3600 * 1000;
      previewToken = raw;
    }
    res.json({
      message: 'If an account with that email exists, a reset token has been generated.',
      ...(previewToken ? { previewToken } : {}),
    });
  });

  app.post('/api/auth/reset-password', memForgotLimiter, async (req, res, next) => {
    try {
      const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
      const password = assertStrongPassword(req.body.password, 'New Password');
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      const user = users.find((u) => u.resetTokenHash === hash && (u.resetExpires || 0) > Date.now());
      if (!user) return res.status(400).json({ message: 'Reset token is invalid or expired.' });
      user.password = await bcrypt.hash(password, 10);
      user.resetTokenHash = undefined;
      user.resetExpires = undefined;
      user.failedLoginAttempts = 0;
      user.lockUntil = undefined;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      user.refreshTokenHashes = [];
      return res.json({ message: 'Password updated successfully. Older sessions were signed out.' });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/api/auth/profile', authMiddleware, (req, res) => {
    const u = req.user;
    if (typeof req.body.name === 'string' && req.body.name.trim()) u.name = req.body.name.trim();
    if (typeof req.body.username === 'string') u.username = req.body.username.trim().toLowerCase();
    if (typeof req.body.phone === 'string') u.phone = req.body.phone.trim();
    if (typeof req.body.department === 'string' && req.body.department.trim()) u.department = req.body.department.trim();
    if (typeof req.body.avatarUrl === 'string') u.avatarUrl = sanitizeHttpUrl(req.body.avatarUrl);
    res.json({ message: 'Profile updated successfully.', user: formatUser(u) });
  });

  app.patch('/api/auth/password', authMiddleware, async (req, res, next) => {
    try {
      const u = req.user;
      const oldPassword = typeof req.body.oldPassword === 'string' ? req.body.oldPassword : '';
      const newPassword = assertStrongPassword(req.body.newPassword, 'New Password');
      if (!(await bcrypt.compare(oldPassword, u.password))) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      u.password = await bcrypt.hash(newPassword, 10);
      u.tokenVersion = (u.tokenVersion || 0) + 1;
      u.refreshTokenHashes = [];
      if (typeof req.body.phone === 'string') u.phone = req.body.phone.trim();
      const token = issueMemorySession(res, u);
      return res.json({
        message: 'Password updated successfully. Older sessions invalidated.',
        token,
        user: formatUser(u),
      });
    } catch (err) {
      return next(err);
    }
  });

  // Users
  app.get('/api/users/directory', authMiddleware, (req, res) => {
    res.json({
      users: users
        .filter((u) => u._id !== req.user._id && !u.isSuspended && u.isVerified !== false)
        .map((u) => ({
          id: u._id,
          name: u.name,
          username: u.username,
          role: u.role,
          department: u.department,
          avatarUrl: u.avatarUrl,
          ...(req.user.role === 'admin' || req.user.role === 'staff'
            ? { chatBanned: Boolean(u.chatBanned), chatMutedUntil: u.chatMutedUntil || null }
            : {}),
        })),
    });
  });

  app.get('/api/users/audit-logs', authMiddleware, requireAdmin, (req, res) => {
    const q = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const filtered = q
      ? auditLogs.filter(
          (l) =>
            String(l.actorName).toLowerCase().includes(q) ||
            String(l.targetLabel).toLowerCase().includes(q) ||
            String(l.details).toLowerCase().includes(q)
        )
      : auditLogs;
    res.json({ logs: filtered.slice(0, 150) });
  });

  app.get('/api/users', authMiddleware, requireAdmin, (_req, res) => {
    res.json({ users: users.map(formatUser) });
  });

  app.patch('/api/users/:id/role', authMiddleware, requireAdmin, (req, res) => {
    if (req.params.id === req.user._id) {
      return res.status(400).json({ message: 'You cannot change your own administrator role.' });
    }
    const target = users.find((u) => u._id === req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });
    if (!['student', 'staff', 'admin'].includes(req.body.role)) {
      return res.status(400).json({ message: 'Invalid role.' });
    }
    const prev = target.role;
    target.role = req.body.role;
    if (req.body.role === 'staff' && target.staffRequestStatus === 'pending') {
      target.staffRequestStatus = 'approved';
    }
    target.tokenVersion = (target.tokenVersion || 0) + 1;
    target.refreshTokenHashes = [];
    if (prev !== target.role) {
      revokeMemSocket(target._id, `Your role changed to ${target.role}. Please sign in again.`);
    }
    pushMemAudit(req.user, 'USER_ROLE_CHANGED', 'User', target._id, `${target.name} (${target.email})`, `Role changed from ${prev} to ${target.role}`);
    return res.json({ message: `Updated ${target.name}'s role.`, user: formatUser(target) });
  });

  app.patch('/api/users/:id/staff-request', authMiddleware, requireAdmin, (req, res) => {
    const target = users.find((u) => u._id === req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });
    const decision = req.body.decision;
    if (decision !== 'approved' && decision !== 'declined') {
      return res.status(400).json({ message: 'Invalid decision.' });
    }
    target.staffRequestStatus = decision;
    if (decision === 'approved') {
      target.role = 'staff';
      target.isVerified = true;
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      target.refreshTokenHashes = [];
      revokeMemSocket(target._id, 'Staff role approved. Please sign in again.');
    } else if (target.role === 'staff') {
      target.role = 'student';
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      target.refreshTokenHashes = [];
    }
    pushNotification(
      target._id,
      decision === 'approved' ? 'Staff Role Approved' : 'Staff Request Declined',
      decision === 'approved'
        ? 'An administrator approved your Staff access request.'
        : 'Your Staff request was declined.',
      'system'
    );
    pushMemAudit(req.user, 'USER_STAFF_REVIEWED', 'User', target._id, `${target.name} (${target.email})`, `Staff request ${decision}.`);
    return res.json({
      message: decision === 'approved' ? `${target.name} promoted to Staff.` : `Request declined.`,
      user: formatUser(target),
    });
  });

  app.patch('/api/users/:id/verify', authMiddleware, requireAdmin, (req, res) => {
    const target = users.find((u) => u._id === req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });
    target.isVerified = true;
    target.otpHash = undefined;
    pushMemAudit(req.user, 'USER_VERIFIED', 'User', target._id, `${target.name} (${target.email})`, 'Verified manually by administrator.');
    return res.json({ message: `${target.name}'s email has been marked as verified.` });
  });

  app.patch('/api/users/:id/suspend', authMiddleware, requireAdmin, (req, res) => {
    if (req.params.id === req.user._id) {
      return res.status(400).json({ message: 'You cannot suspend your own account.' });
    }
    const target = users.find((u) => u._id === req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });
    const nextSuspended = typeof req.body.suspended === 'boolean' ? req.body.suspended : !Boolean(target.isSuspended);
    const reason = assertString(req.body.reason, 'Reason', false, 300);
    target.isSuspended = nextSuspended;
    target.suspendedAt = nextSuspended ? new Date().toISOString() : null;
    target.suspendedReason = nextSuspended ? reason || 'Suspended by administrator.' : '';
    if (nextSuspended) {
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      target.refreshTokenHashes = [];
      revokeMemSocket(target._id, `Account suspended: ${target.suspendedReason}`);
    }
    pushMemAudit(req.user, nextSuspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED', 'User', target._id, `${target.name} (${target.email})`, nextSuspended ? `Suspended (${target.suspendedReason})` : 'Reactivated.');
    return res.json({
      message: nextSuspended ? `${target.name} suspended (records preserved).` : `${target.name} reactivated.`,
      user: formatUser(target),
    });
  });

  app.patch('/api/users/:id/chat-moderation', authMiddleware, requireStaffOrAdmin, (req, res) => {
    if (req.params.id === req.user._id) return res.status(400).json({ message: 'Cannot moderate self.' });
    const target = users.find((u) => u._id === req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });
    if (target.role === 'admin') return res.status(403).json({ message: 'Cannot restrict admin chat access.' });
    if (req.user.role === 'staff' && target.role !== 'student') {
      return res.status(403).json({ message: 'Staff can only moderate student accounts.' });
    }
    const mode = req.body.mode;
    if (!['active', 'mute', 'ban'].includes(mode)) return res.status(400).json({ message: 'Invalid moderation mode.' });
    const reason = assertString(req.body.reason, 'Reason', false, 300);
    const mins = Math.min(Math.max(5, Number(req.body.durationMinutes || 60)), 10080);
    if (mode === 'active') {
      target.chatBanned = false;
      target.chatMutedUntil = null;
      target.chatModerationReason = '';
    } else if (mode === 'mute') {
      target.chatBanned = false;
      target.chatMutedUntil = new Date(Date.now() + mins * 60 * 1000).toISOString();
      target.chatModerationReason = reason || `Muted for ${mins} minutes.`;
    } else {
      target.chatBanned = true;
      target.chatMutedUntil = null;
      target.chatModerationReason = reason || 'Banned from campus-wide channels.';
    }
    io.emit('user:updated', { id: target._id });
    pushMemAudit(req.user, 'USER_CHAT_MODERATED', 'Chat', target._id, `${target.name} (${target.email})`, `Chat mode set to ${mode}.`);
    return res.json({ message: `Chat moderation updated (${mode}).`, user: formatUser(target) });
  });

  app.delete('/api/users/:id', authMiddleware, requireAdmin, (req, res) => {
    const targetId = req.params.id;
    if (targetId === req.user._id) {
      return res.status(400).json({ message: 'You cannot delete your own administrator account.' });
    }
    const idx = users.findIndex((u) => u._id === targetId);
    if (idx === -1) return res.status(404).json({ message: 'User not found.' });

    const [removed] = users.splice(idx, 1);

    for (let i = notifications.length - 1; i >= 0; i--) {
      if (notifications[i].recipient === targetId) notifications.splice(i, 1);
    }
    for (let i = volunteers.length - 1; i >= 0; i--) {
      if (volunteers[i].user?._id === targetId) volunteers.splice(i, 1);
    }
    for (let i = complaints.length - 1; i >= 0; i--) {
      if (complaints[i].submittedBy?._id === targetId) complaints.splice(i, 1);
    }
    for (let i = lostFoundItems.length - 1; i >= 0; i--) {
      if (lostFoundItems[i].postedBy?._id === targetId) lostFoundItems.splice(i, 1);
    }
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender?._id === targetId) messages.splice(i, 1);
    }

    revokeMemSocket(targetId, 'Your account has been removed by an administrator.');
    io.emit('user:deleted', { id: targetId });
    pushMemAudit(req.user, 'USER_DELETED', 'User', targetId, `${removed.name} (${removed.email})`, 'Account permanently deleted.');

    return res.json({ message: `${removed.name}'s account has been permanently removed.` });
  });

  // Uploads (magic-byte verified, EXIF stripped, private signed evidence support)
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  app.get('/api/uploads/evidence', async (req, res, next) => {
    try {
      const ref = typeof req.query.ref === 'string' ? req.query.ref : '';
      const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
      const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
      const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
      if (!verifySignedEvidenceParams({ ref, uid, exp, sig })) {
        return res.status(403).json({ message: 'Signed evidence link is invalid or expired.' });
      }
      if (ref.startsWith('private:mem:')) {
        const blobId = ref.slice('private:mem:'.length);
        const blob = uploadedBlobs.get(blobId);
        if (!blob) return res.status(404).send('Not found');
        res.setHeader('Content-Type', blob.mime);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=300');
        return res.send(blob.buffer);
      }
      if (ref.startsWith('private:cld:')) {
        const parts = ref.split(':');
        const kind = parts[2] === 'pdf' ? 'raw' : 'image';
        const publicId = parts.slice(3).join(':');
        const signedUpstream = getSignedCloudinaryAssetUrl(publicId, { resourceType: kind, ttlSeconds: 180 });
        const upstream = await fetch(signedUpstream);
        if (!upstream.ok) return res.status(404).send('Not found');
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=300');
        return res.send(buf);
      }
      return res.status(400).send('Invalid evidence ref');
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/uploads', authMiddleware, upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file || !req.file.buffer) return res.status(400).json({ message: 'Please attach an image or PDF.' });
      const detected = inspectFileMagicBytes(req.file.buffer);
      if (!detected) {
        return res.status(400).json({ message: 'Invalid file signature. Only JPG, PNG, WebP, GIF, and PDF files are allowed.' });
      }
      const declared = req.file.mimetype === 'image/jpg' ? 'image/jpeg' : req.file.mimetype;
      if (declared !== detected.mime) {
        return res.status(400).json({ message: 'File contents do not match the declared file type.' });
      }
      const isPdf = detected.kind === 'pdf';
      const sanitizedBuffer = isPdf ? req.file.buffer : stripImageExifMetadata(req.file.buffer, detected.mime);
      const isPrivateEvidence = req.query.purpose === 'complaint' || req.body?.purpose === 'complaint';

      if (isCloudinaryConfigured()) {
        const result = await uploadBufferToCloudinary(sanitizedBuffer, {
          folder: isPrivateEvidence ? 'campusgrid/evidence' : 'campusgrid',
          resourceType: isPdf ? 'raw' : 'image',
          filename: req.file.originalname,
          accessType: isPrivateEvidence ? 'authenticated' : 'upload',
        });
        if (isPrivateEvidence) {
          const assetRef = `private:cld:${isPdf ? 'pdf' : 'image'}:${result.public_id}`;
          return res.status(201).json({
            url: buildSignedEvidenceUrl({ assetRef, viewerId: req.user._id, ttlSeconds: 900 }),
            publicId: assetRef,
            attachmentType: isPdf ? 'pdf' : 'image',
            originalName: req.file.originalname,
            bytes: sanitizedBuffer.length,
          });
        }
        return res.status(201).json({
          url: result.secure_url,
          publicId: result.public_id,
          attachmentType: isPdf ? 'pdf' : 'image',
          originalName: req.file.originalname,
          bytes: sanitizedBuffer.length,
        });
      }
      const blobId = createId();
      uploadedBlobs.set(blobId, {
        buffer: sanitizedBuffer,
        mime: detected.mime,
        name: req.file.originalname,
        private: isPrivateEvidence,
      });
      if (isPrivateEvidence) {
        const assetRef = `private:mem:${blobId}`;
        return res.status(201).json({
          url: buildSignedEvidenceUrl({ assetRef, viewerId: req.user._id, ttlSeconds: 900 }),
          publicId: assetRef,
          attachmentType: isPdf ? 'pdf' : 'image',
          originalName: req.file.originalname,
          bytes: sanitizedBuffer.length,
        });
      }
      return res.status(201).json({
        url: `/api/uploads/preview/${blobId}`,
        publicId: blobId,
        attachmentType: isPdf ? 'pdf' : 'image',
        originalName: req.file.originalname,
        bytes: sanitizedBuffer.length,
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/uploads/preview/:id', (req, res) => {
    const blob = uploadedBlobs.get(req.params.id);
    if (!blob || blob.private) return res.status(404).send('Not found');
    res.setHeader('Content-Type', blob.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(blob.buffer);
  });

  const HIGH_VALUE_MEM = new Set(['Electronics', 'Documents', 'Wallet', 'Keys']);
  function serializeMemLostFound(item, viewer) {
    const isStaffOrAdmin = viewer.role === 'staff' || viewer.role === 'admin';
    const poster = item.postedBy;
    const claimant = item.claimant;
    const isOwner = Boolean(poster?._id && poster._id === viewer._id);
    const isClaimant = Boolean(claimant?._id && claimant._id === viewer._id);
    return {
      ...item,
      isHighValue: HIGH_VALUE_MEM.has(String(item.category)),
      postedBy: poster
        ? {
            _id: poster._id,
            name: poster.name,
            role: poster.role,
            avatarUrl: poster.avatarUrl || '',
            ...(isStaffOrAdmin || isOwner ? { email: poster.email } : {}),
          }
        : undefined,
      claimant: claimant
        ? {
            _id: claimant._id,
            name: claimant.name,
            role: claimant.role,
            avatarUrl: claimant.avatarUrl || '',
            ...(isStaffOrAdmin || isClaimant ? { email: claimant.email } : {}),
          }
        : null,
      claimProof: isStaffOrAdmin || isOwner || isClaimant ? item.claimProof || '' : '',
    };
  }

  // Lost & Found
  app.get('/api/lost-found', authMiddleware, (req, res) => {
    let result = [...lostFoundItems];
    if (req.query.type === 'lost' || req.query.type === 'found') {
      result = result.filter((i) => i.type === req.query.type);
    }
    if (req.query.mine === 'true') {
      result = result.filter((i) => i.postedBy?._id === req.user._id);
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = req.query.search.trim().toLowerCase();
      result = result.filter(
        (i) =>
          String(i.title).toLowerCase().includes(q) ||
          String(i.description).toLowerCase().includes(q) ||
          String(i.location).toLowerCase().includes(q)
      );
    }
    res.json({ items: result.map((i) => serializeMemLostFound(i, req.user)) });
  });

  app.post('/api/lost-found', authMiddleware, (req, res, next) => {
    try {
      if (req.user.role === 'student') {
        const now = Date.now();
        const mine = lostFoundItems.filter((i) => i.postedBy?._id === req.user._id);
        const minCount = mine.filter((i) => now - new Date(String(i.createdAt)).getTime() <= 60000).length;
        const dayCount = mine.filter((i) => now - new Date(String(i.createdAt)).getTime() <= 86400000).length;
        if (minCount >= 2 || dayCount >= 5) {
          return res.status(429).json({ message: 'Posting quota reached (max 2/min or 5/day).' });
        }
      }
      const type = req.body.type === 'found' ? 'found' : 'lost';
      const title = assertString(req.body.title, 'Title', true, 140);
      const description = assertString(req.body.description, 'Description', true, 1500);
      const category = assertString(req.body.category, 'Category', false, 60) || 'Other';
      const location = assertString(req.body.location, 'Location', false, 140) || 'Main Campus';
      const imageUrl = sanitizeHttpUrl(req.body.imageUrl);
      const attachmentType = req.body.attachmentType === 'pdf' ? 'pdf' : imageUrl ? 'image' : 'none';
      const keywords = extractKeywords(title, description, category, location);

      const opposite = type === 'lost' ? 'found' : 'lost';
      const candidates = lostFoundItems.filter((i) => i.type === opposite && (i.status === 'Pending' || i.status === 'Matched'));
      const matches = findKeywordMatches(keywords, candidates);
      const matchedWith = matches.map((m) => ({
        _id: String(m.candidate._id),
        title: String(m.candidate.title),
        type: String(m.candidate.type),
        status: 'Matched',
        location: String(m.candidate.location),
      }));

      const item = {
        _id: createId(),
        type,
        title,
        description,
        category,
        location,
        itemDate: new Date().toISOString(),
        keywords,
        imageUrl,
        attachmentType,
        status: matchedWith.length ? 'Matched' : 'Pending',
        claimStatus: 'none',
        claimant: null,
        claimProof: '',
        postedBy: {
          _id: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role,
          avatarUrl: req.user.avatarUrl,
        },
        matchedWith,
        createdAt: new Date().toISOString(),
      };

      lostFoundItems.unshift(item);
      for (const m of matches) {
        const cand = m.candidate;
        cand.status = 'Matched';
        const owner = cand.postedBy;
        if (owner?._id && owner._id !== req.user._id) {
          pushNotification(
            owner._id,
            'Potential Lost & Found Match',
            `A new ${type} item "${title}" matched keywords with your post "${cand.title}".`,
            'lost_found_match'
          );
        }
      }
      io.emit('lostfound:created', { id: item._id });
      return res.status(201).json({ item: serializeMemLostFound(item, req.user), matchesFound: matchedWith.length });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/lost-found/:id/claim', authMiddleware, (req, res, next) => {
    try {
      const item = lostFoundItems.find((i) => i._id === req.params.id);
      if (!item) return res.status(404).json({ message: 'Item not found.' });
      if (item.status === 'Returned' || item.claimStatus === 'verified') {
        return res.status(400).json({ message: 'Item already verified and returned.' });
      }
      if (item.postedBy?._id === req.user._id) {
        return res.status(400).json({ message: 'Cannot claim your own post.' });
      }
      const proof = assertString(req.body.proof, 'Ownership Proof', true, 1000);
      if (proof.length < 8) {
        return res.status(400).json({ message: 'Please provide at least 8 characters of ownership proof.' });
      }
      item.claimStatus = 'pending_verification';
      item.claimant = { _id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role };
      item.claimProof = proof;
      item.claimRequestedAt = new Date().toISOString();
      io.emit('lostfound:updated', { id: item._id });
      return res.json({ message: 'Claim submitted for Staff/Admin verification.', item: serializeMemLostFound(item, req.user) });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/api/lost-found/:id/claim-verify', authMiddleware, requireStaffOrAdmin, (req, res) => {
    const item = lostFoundItems.find((i) => i._id === req.params.id);
    if (!item) return res.status(404).json({ message: 'Item not found.' });
    const decision = req.body.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ message: 'Decision must be approved or rejected.' });
    }
    if (decision === 'approved') {
      item.claimStatus = 'verified';
      item.status = 'Returned';
      item.claimVerifiedAt = new Date().toISOString();
    } else {
      item.claimStatus = 'rejected';
    }
    if (typeof req.body.resolvedNote === 'string') item.resolvedNote = req.body.resolvedNote.trim();
    pushMemAudit(req.user, 'LOSTFOUND_CLAIM_VERIFIED', 'LostFoundItem', String(item._id), String(item.title), `Claim ${decision}.`);
    io.emit('lostfound:updated', { id: item._id });
    return res.json({ message: `Claim ${decision}.`, item: serializeMemLostFound(item, req.user) });
  });

  app.patch('/api/lost-found/:id/status', authMiddleware, (req, res) => {
    const item = lostFoundItems.find((i) => i._id === req.params.id);
    if (!item) return res.status(404).json({ message: 'Item not found.' });
    const ownerId = item.postedBy?._id;
    const isStaffOrAdmin = req.user.role === 'admin' || req.user.role === 'staff';
    if (ownerId !== req.user._id && !isStaffOrAdmin) {
      return res.status(403).json({ message: 'Not authorized.' });
    }
    if (req.body.status === 'Returned' && !isStaffOrAdmin && (HIGH_VALUE_MEM.has(String(item.category)) || item.type === 'found')) {
      return res.status(403).json({ message: 'High-value and found item claims require Staff or Admin verification.' });
    }
    item.status = req.body.status;
    if (ownerId && ownerId !== req.user._id) {
      pushNotification(ownerId, 'Lost & Found Update', `"${item.title}" is now ${item.status}.`, 'lost_found_status');
    }
    if (isStaffOrAdmin) {
      pushMemAudit(req.user, 'LOSTFOUND_STATUS_UPDATED', 'LostFoundItem', String(item._id), String(item.title), `Status updated to ${item.status}.`);
    }
    io.emit('lostfound:updated', { id: item._id });
    return res.json({ item: serializeMemLostFound(item, req.user) });
  });

  app.delete('/api/lost-found/:id', authMiddleware, (req, res) => {
    const idx = lostFoundItems.findIndex((i) => i._id === req.params.id);
    if (idx === -1) return res.status(404).json({ message: 'Item not found.' });
    const ownerId = lostFoundItems[idx].postedBy?._id;
    if (ownerId !== req.user._id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized.' });
    }
    lostFoundItems.splice(idx, 1);
    io.emit('lostfound:deleted', { id: req.params.id });
    return res.json({ message: 'Deleted.' });
  });

  function buildMemComplaintTimeline(c) {
    const entries = [
      {
        _id: `legacy-created-${c._id}`,
        action: 'CREATED',
        status: 'Submitted',
        note: `Ticket submitted (${c.priority || 'Medium'} priority) in ${c.location || 'Main Campus'}.`,
        actorName: c.submittedBy?.name || 'Member',
        actorRole: c.submittedBy?.role || 'student',
        createdAt: c.createdAt,
      },
    ];
    if (c.status && c.status !== 'Submitted') {
      entries.push({
        _id: `legacy-status-${c._id}`,
        action: 'STATUS_UPDATED',
        status: c.status,
        note: c.adminNotes || `Ticket marked as ${c.status}.`,
        actorName: 'Coordinator',
        actorRole: 'admin',
        createdAt: c.resolvedAt || c.updatedAt || c.createdAt,
      });
    }
    return entries;
  }

  function serializeMemComplaint(c, viewer) {
    const pubId = String(c.attachmentPublicId || '');
    const timeline = Array.isArray(c.timeline) && c.timeline.length > 0 ? c.timeline : buildMemComplaintTimeline(c);
    if (pubId.startsWith('private:')) {
      return {
        ...c,
        timeline,
        attachmentUrl: buildSignedEvidenceUrl({ assetRef: pubId, viewerId: viewer._id, ttlSeconds: 900 }),
      };
    }
    return { ...c, timeline };
  }

  // Complaints
  app.get('/api/complaints', authMiddleware, (req, res) => {
    let result = req.user.role === 'admin'
      ? [...complaints]
      : complaints.filter((c) => c.submittedBy?._id === req.user._id);
    if (typeof req.query.status === 'string' && req.query.status) {
      result = result.filter((c) => c.status === req.query.status);
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = req.query.search.trim().toLowerCase();
      result = result.filter(
        (c) =>
          String(c.title).toLowerCase().includes(q) ||
          String(c.description).toLowerCase().includes(q)
      );
    }
    res.json({ complaints: result.map((c) => serializeMemComplaint(c, req.user)) });
  });

  app.post('/api/complaints', authMiddleware, (req, res, next) => {
    try {
      if (req.user.role === 'student') {
        const now = Date.now();
        const mine = complaints.filter((c) => c.submittedBy?._id === req.user._id);
        const minCount = mine.filter((c) => now - new Date(String(c.createdAt)).getTime() <= 60000).length;
        const dayCount = mine.filter((c) => now - new Date(String(c.createdAt)).getTime() <= 86400000).length;
        if (minCount >= 2 || dayCount >= 5) {
          return res.status(429).json({ message: 'Complaint quota reached (max 2/min or 5/day).' });
        }
      }
      const title = assertString(req.body.title, 'Title', true, 160);
      const category = assertString(req.body.category, 'Category', true, 60);
      const description = assertString(req.body.description, 'Description', true, 2000);
      const location = assertString(req.body.location, 'Location', false, 140) || 'Main Campus';
      const priority = ['Low', 'Medium', 'High'].includes(req.body.priority) ? req.body.priority : 'Medium';
      const attachmentPublicId = assertString(req.body.attachmentPublicId, 'Attachment Public ID', false, 260);
      const attachmentUrl = attachmentPublicId.startsWith('private:') ? '' : sanitizeHttpUrl(req.body.attachmentUrl);
      const attachmentType = req.body.attachmentType === 'pdf' ? 'pdf' : attachmentUrl || attachmentPublicId ? 'image' : 'none';
      const nowIso = new Date().toISOString();

      const complaint = {
        _id: createId(),
        title,
        category,
        description,
        location,
        priority,
        attachmentUrl,
        attachmentPublicId,
        attachmentType,
        status: 'Submitted',
        submittedBy: {
          _id: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role,
          avatarUrl: req.user.avatarUrl,
        },
        adminNotes: '',
        timeline: [
          {
            _id: createId(),
            action: 'CREATED',
            status: 'Submitted',
            note: `Ticket submitted (${priority} priority) in ${location}.`,
            actor: req.user._id,
            actorName: req.user.name || 'Member',
            actorRole: req.user.role || 'student',
            createdAt: nowIso,
          },
        ],
        createdAt: nowIso,
      };
      complaints.unshift(complaint);
      for (const admin of users.filter((u) => u.role === 'admin' && u._id !== req.user._id)) {
        pushNotification(admin._id, `New ${category} Complaint`, `${req.user.name}: "${title}"`, 'complaint_status');
      }
      io.emit('complaint:created', { id: complaint._id });
      return res.status(201).json({ complaint: serializeMemComplaint(complaint, req.user) });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/api/complaints/:id/status', authMiddleware, requireAdmin, (req, res) => {
    const complaint = complaints.find((c) => c._id === req.params.id);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    const nextStatus = req.body.status;
    if (!['Submitted', 'In Progress', 'Resolved'].includes(nextStatus)) {
      return res.status(400).json({ message: 'Status must be Submitted, In Progress, or Resolved.' });
    }
    const prevStatus = complaint.status;
    const nowIso = new Date().toISOString();
    complaint.status = nextStatus;
    complaint.updatedAt = nowIso;
    if (nextStatus === 'Resolved') {
      complaint.resolvedAt = complaint.resolvedAt || nowIso;
    } else {
      complaint.resolvedAt = null;
    }
    const hasNotes = typeof req.body.adminNotes === 'string';
    const noteText = hasNotes ? req.body.adminNotes.trim().slice(0, 1000) : '';
    if (hasNotes) complaint.adminNotes = noteText;

    if (!Array.isArray(complaint.timeline) || complaint.timeline.length === 0) {
      complaint.timeline = buildMemComplaintTimeline({ ...complaint, status: prevStatus });
    }
    complaint.timeline.push({
      _id: createId(),
      action: prevStatus !== nextStatus ? 'STATUS_UPDATED' : 'NOTE_ADDED',
      status: nextStatus,
      note:
        noteText ||
        (prevStatus !== nextStatus
          ? `Status moved from ${prevStatus} to ${nextStatus}.`
          : 'Coordinator updated ticket notes.'),
      actor: req.user._id,
      actorName: req.user.name || 'Coordinator',
      actorRole: req.user.role || 'admin',
      createdAt: nowIso,
    });

    const ownerId = complaint.submittedBy?._id;
    if (ownerId) {
      pushNotification(ownerId, 'Complaint Status Updated', `"${complaint.title}" is now ${complaint.status}.`, 'complaint_status');
    }
    pushMemAudit(req.user, 'COMPLAINT_STATUS_UPDATED', 'Complaint', String(complaint._id), String(complaint.title), `Status set to ${complaint.status}.`);
    io.emit('complaint:updated', { id: complaint._id });
    return res.json({ complaint: serializeMemComplaint(complaint, req.user) });
  });

  app.delete('/api/complaints/:id', authMiddleware, (req, res) => {
    const idx = complaints.findIndex((c) => c._id === req.params.id);
    if (idx === -1) return res.status(404).json({ message: 'Complaint not found.' });
    const ownerId = complaints[idx].submittedBy?._id;
    if (ownerId !== req.user._id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized.' });
    }
    const title = String(complaints[idx].title);
    complaints.splice(idx, 1);
    if (req.user.role === 'admin') {
      pushMemAudit(req.user, 'COMPLAINT_DELETED', 'Complaint', req.params.id, title, 'Deleted by administrator.');
    }
    io.emit('complaint:deleted', { id: req.params.id });
    return res.json({ message: 'Deleted.' });
  });

  // Volunteers
  app.get('/api/volunteers/events', authMiddleware, (_req, res) => {
    res.json({ events: getMemEventsWithSlots() });
  });

  app.post('/api/volunteers/events', authMiddleware, requireStaffOrAdmin, (req, res, next) => {
    try {
      const title = assertString(req.body.title, 'Drive Title', true, 140);
      const organizer = assertString(req.body.organizer, 'Organizer', false, 80) || 'Campus Desk';
      const location = assertString(req.body.location, 'Location', true, 140);
      const description = assertString(req.body.description, 'Description', false, 500);
      const totalSlots = Math.min(Math.max(1, Number(req.body.totalSlots) || 15), 500);
      const parsedDate = req.body.eventDate ? new Date(req.body.eventDate) : new Date(Date.now() + 7 * 86400000);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ message: 'Please provide a valid event date.' });
      }
      if (volunteerEvents.some((ev) => ev.title.toLowerCase() === title.toLowerCase())) {
        return res.status(409).json({ message: 'A volunteer drive with this title already exists.' });
      }
      const ev = {
        _id: createId(),
        title,
        organizer,
        location,
        eventDate: parsedDate.toISOString(),
        totalSlots,
        description,
      };
      volunteerEvents.push(ev);
      pushMemAudit(req.user, 'VOLUNTEER_DRIVE_CREATED', 'Volunteer', ev._id, title, `Created drive (${totalSlots} slots).`);
      io.emit('volunteer:updated', { eventId: ev._id });
      return res.status(201).json({ event: { ...ev, registeredCount: 0, remainingSlots: totalSlots, isFull: false } });
    } catch (err) {
      return next(err);
    }
  });

  app.delete('/api/volunteers/events/:id', authMiddleware, requireAdmin, (req, res) => {
    const idx = volunteerEvents.findIndex((ev) => ev._id === req.params.id);
    if (idx === -1) return res.status(404).json({ message: 'Volunteer drive not found.' });
    const [removed] = volunteerEvents.splice(idx, 1);
    pushMemAudit(req.user, 'VOLUNTEER_DRIVE_DELETED', 'Volunteer', req.params.id, removed.title, 'Drive deleted.');
    io.emit('volunteer:updated', { eventId: req.params.id });
    return res.json({ message: 'Volunteer drive removed.' });
  });

  app.get('/api/volunteers', authMiddleware, (req, res) => {
    let result = req.user.role === 'admin'
      ? [...volunteers]
      : volunteers.filter((v) => v.user?._id === req.user._id);
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = req.query.search.trim().toLowerCase();
      result = result.filter(
        (v) =>
          String(v.fullName).toLowerCase().includes(q) ||
          String(v.event).toLowerCase().includes(q)
      );
    }
    res.json({ volunteers: result });
  });

  app.post('/api/volunteers', authMiddleware, (req, res, next) => {
    try {
      const fullName = assertString(req.body.fullName, 'Full Name', true, 120);
      const email = assertString(req.body.email, 'Email', true, 140);
      const phone = assertString(req.body.phone, 'Phone', false, 30);
      const event = assertString(req.body.event, 'Event', true, 140);
      const availability = assertString(req.body.availability, 'Availability', true, 60);
      const skills = assertString(req.body.skills, 'Skills', false, 300);
      const notes = assertString(req.body.notes, 'Notes', false, 600);

      if (volunteers.some((v) => v.user?._id === req.user._id && v.event === event)) {
        return res.status(409).json({ message: `You are already registered for "${event}".` });
      }
      const drive = volunteerEvents.find((ev) => ev.title === event);
      if (drive) {
        const taken = volunteers.filter((v) => v.event === event && v.status !== 'Declined').length;
        if (taken >= drive.totalSlots) {
          return res.status(409).json({ message: `All volunteer slots for "${event}" are filled.` });
        }
      }
      const vol = {
        _id: createId(),
        fullName,
        email,
        phone,
        event,
        availability,
        skills,
        notes,
        status: 'Registered',
        user: { _id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role },
        createdAt: new Date().toISOString(),
      };
      volunteers.unshift(vol);
      io.emit('volunteer:created', vol);
      return res.status(201).json({ volunteer: vol });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/api/volunteers/:id/status', authMiddleware, requireAdmin, (req, res) => {
    const vol = volunteers.find((v) => v._id === req.params.id);
    if (!vol) return res.status(404).json({ message: 'Volunteer record not found.' });
    vol.status = req.body.status;
    const ownerId = vol.user?._id;
    if (ownerId) {
      pushNotification(ownerId, 'Volunteer Update', `Your registration for "${vol.event}" is ${vol.status}.`, 'volunteer_status');
    }
    pushMemAudit(req.user, 'VOLUNTEER_STATUS_UPDATED', 'Volunteer', String(vol._id), `${vol.fullName} · ${vol.event}`, `Status updated to ${vol.status}.`);
    io.emit('volunteer:updated', vol);
    return res.json({ volunteer: vol });
  });

  app.delete('/api/volunteers/:id', authMiddleware, (req, res) => {
    const idx = volunteers.findIndex((v) => v._id === req.params.id);
    if (idx === -1) return res.status(404).json({ message: 'Not found.' });
    const ownerId = volunteers[idx].user?._id;
    if (ownerId !== req.user._id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized.' });
    }
    volunteers.splice(idx, 1);
    io.emit('volunteer:deleted', { id: req.params.id });
    return res.json({ message: 'Removed.' });
  });

  // Notifications
  app.get('/api/notifications', authMiddleware, (req, res) => {
    const mine = notifications.filter((n) => n.recipient === req.user._id);
    res.json({ notifications: mine, unreadCount: mine.filter((n) => !n.isRead).length });
  });

  app.patch('/api/notifications/read-all', authMiddleware, (req, res) => {
    for (const n of notifications) {
      if (n.recipient === req.user._id) n.isRead = true;
    }
    res.json({ message: 'All read.' });
  });

  app.patch('/api/notifications/:id/read', authMiddleware, (req, res) => {
    const notif = notifications.find((n) => n._id === req.params.id && n.recipient === req.user._id);
    if (!notif) return res.status(404).json({ message: 'Not found.' });
    notif.isRead = true;
    return res.json({ notification: notif });
  });

  // Chat
  app.get('/api/chat/rooms/:roomId/messages', authMiddleware, (req, res) => {
    const roomId = req.params.roomId;
    if (roomId.startsWith('dm:') && !roomId.split(':').slice(1).includes(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized.' });
    }
    return res.json({ messages: messages.filter((m) => m.roomId === roomId) });
  });

  app.post('/api/chat/messages', authMiddleware, (req, res) => {
    const roomId = assertString(req.body.roomId, 'Room ID', true, 120);
    if (!roomId.startsWith('dm:')) {
      if (req.user.chatBanned) {
        return res.status(403).json({ message: 'You have been banned from campus-wide chat channels.' });
      }
      if (req.user.chatMutedUntil && new Date(req.user.chatMutedUntil).getTime() > Date.now()) {
        return res.status(403).json({ message: 'You are temporarily muted in campus-wide chat channels.' });
      }
    }
    if (req.user.role === 'student') {
      const now = Date.now();
      const mine = messages.filter((m) => m.sender?._id === req.user._id);
      const minCount = mine.filter((m) => now - new Date(String(m.createdAt)).getTime() <= 60000).length;
      const dayCount = mine.filter((m) => now - new Date(String(m.createdAt)).getTime() <= 86400000).length;
      if (minCount >= 15 || dayCount >= 120) {
        return res.status(429).json({ message: 'Chat quota exceeded (max 15/min or 120/day).' });
      }
    }
    const content = assertString(req.body.content, 'Message', false, 2000);
    const attachmentUrl = sanitizeHttpUrl(req.body.attachmentUrl);
    const attachmentType = req.body.attachmentType === 'pdf' ? 'pdf' : attachmentUrl ? 'image' : 'none';
    const attachmentName = assertString(req.body.attachmentName, 'Attachment Name', false, 160);
    if (!content && !attachmentUrl) {
      return res.status(400).json({ message: 'Message or attachment required.' });
    }
    const msg = {
      _id: createId(),
      roomId,
      sender: {
        _id: req.user._id,
        name: req.user.name,
        username: req.user.username,
        role: req.user.role,
        avatarUrl: req.user.avatarUrl,
      },
      content,
      attachmentUrl,
      attachmentType,
      attachmentName,
      createdAt: new Date().toISOString(),
    };
    messages.push(msg);
    io.to(`chat:${roomId}`).emit('chat:message', msg);
    if (typeof req.body.recipientId === 'string' && req.body.recipientId && req.body.recipientId !== req.user._id) {
      pushNotification(req.body.recipientId, `New message from ${req.user.name}`, content || 'Sent an attachment', 'chat_message');
    }
    return res.status(201).json({ message: msg });
  });

  // Dashboard Summary
  app.get('/api/dashboard/summary', authMiddleware, (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const myComplaints = isAdmin
      ? complaints
      : complaints.filter((c) => c.submittedBy?._id === req.user._id);
    const myVolunteers = isAdmin
      ? volunteers
      : volunteers.filter((v) => v.user?._id === req.user._id);

    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    const weeklySeries = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(now);
      d.setDate(now.getDate() - (6 - idx));
      const dayStr = d.toISOString().slice(0, 10);
      const countToday = [...lostFoundItems, ...myComplaints, ...myVolunteers].filter((r) =>
        String(r.createdAt).startsWith(dayStr)
      ).length;
      return {
        label: `${d.getDate()} ${days[d.getDay()]}`,
        thisWeek: countToday,
        lastWeek: 0,
      };
    });

    const categories = ['Internet', 'Electricity', 'Water', 'Maintenance', 'Cleanliness', 'Security'];
    const categoryBreakdown = categories.map((cat) => {
      const list = myComplaints.filter((c) => c.category === cat);
      const resolved = list.filter((c) => c.status === 'Resolved').length;
      return { category: cat, count: list.length, resolved, open: list.length - resolved };
    });

    const unifiedRecords = [
      ...lostFoundItems.map((i) => ({
        id: String(i._id),
        module: 'Lost & Found',
        title: String(i.title),
        subtitle: `${i.type === 'lost' ? 'Lost' : 'Found'} · ${i.location}`,
        category: String(i.category),
        status: String(i.status),
        owner: String(i.postedBy?.name || 'Member'),
        createdAt: String(i.createdAt),
      })),
      ...myComplaints.map((c) => ({
        id: String(c._id),
        module: 'Complaint',
        title: String(c.title),
        subtitle: `${c.priority} Priority · ${c.location}`,
        category: String(c.category),
        status: String(c.status),
        owner: String(c.submittedBy?.name || 'Member'),
        createdAt: String(c.createdAt),
      })),
      ...myVolunteers.map((v) => ({
        id: String(v._id),
        module: 'Volunteer',
        title: String(v.event),
        subtitle: String(v.availability),
        category: 'Community',
        status: String(v.status),
        owner: String(v.fullName),
        createdAt: String(v.createdAt),
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const resolvedComplaintList = myComplaints.filter((c) => c.status === 'Resolved');
    const SLA_TARGET_HOURS = 48;
    const durations = resolvedComplaintList.map((c) => {
      const startMs = new Date(String(c.createdAt)).getTime();
      const endMs = new Date(String(c.resolvedAt || c.updatedAt || c.createdAt)).getTime();
      return Math.max(0.1, (endMs - startMs) / 3600000);
    });
    const avgResolutionHours = durations.length
      ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1))
      : null;
    const slaComplianceRate = durations.length
      ? Math.round((durations.filter((h) => h <= SLA_TARGET_HOURS).length / durations.length) * 100)
      : null;

    res.json({
      stats: {
        totalLostFound: lostFoundItems.length,
        openLostFound: lostFoundItems.filter((i) => i.status === 'Pending' || i.status === 'Matched').length,
        resolvedLostFound: lostFoundItems.filter((i) => i.status === 'Found' || i.status === 'Returned').length,
        totalComplaints: myComplaints.length,
        submittedComplaints: myComplaints.filter((c) => c.status === 'Submitted').length,
        inProgressComplaints: myComplaints.filter((c) => c.status === 'In Progress').length,
        resolvedComplaints: resolvedComplaintList.length,
        totalVolunteers: myVolunteers.length,
        approvedVolunteers: myVolunteers.filter((v) => v.status === 'Approved' || v.status === 'Completed').length,
        avgResolutionHours,
        slaTargetHours: SLA_TARGET_HOURS,
        slaComplianceRate,
      },
      featuredItems: lostFoundItems.slice(0, 4).map((i) => serializeMemLostFound(i, req.user)),
      upcomingEvents: getMemEventsWithSlots().slice(0, 4),
      weeklySeries,
      categoryBreakdown,
      unifiedRecords,
    });
  });

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
}

async function start() {
  const app = express();
  const server = http.createServer(app);

  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(cors({ origin: true, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(sanitizeMongoInput);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: process.env.MONGODB_URI ? 'mongodb' : 'preview-memory',
    });
  });

  if (process.env.MONGODB_URI) {
    await connectDB();
    await seedAdminFromEnv();
    initSocket(server, []);
    app.use('/api/auth', authRoutes);
    app.use('/api/users', userRoutes);
    app.use('/api/lost-found', lostFoundRoutes);
    app.use('/api/complaints', complaintRoutes);
    app.use('/api/volunteers', volunteerRoutes);
    app.use('/api/notifications', notificationRoutes);
    app.use('/api/chat', chatRoutes);
    app.use('/api/uploads', uploadRoutes);
    app.use('/api/dashboard', dashboardRoutes);
    app.use('/api', notFoundHandler);
    app.use(errorHandler);
  } else {
    console.log('MONGODB_URI not set — running interactive preview backend on port', PORT);
    mountMemoryPreviewBackend(app, server);
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      configFile: path.join(frontendDir, 'vite.config.js'),
      root: frontendDir,
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(frontendDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusGrid full-stack server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
