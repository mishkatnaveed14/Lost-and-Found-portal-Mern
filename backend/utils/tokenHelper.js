import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret() {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0
    ? process.env.JWT_SECRET
    : FALLBACK_SECRET;
}

export function generateAccessToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
      email: user.email,
      purpose: 'access',
      tokenVersion: user.tokenVersion ?? 0,
    },
    getJwtSecret(),
    { expiresIn: '30m' }
  );
}

export function generateRefreshToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      purpose: 'refresh',
      tokenVersion: user.tokenVersion ?? 0,
      jti: crypto.randomBytes(8).toString('hex'),
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateAdmin2faChallengeToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
      purpose: 'admin_2fa',
      tokenVersion: user.tokenVersion ?? 0,
    },
    getJwtSecret(),
    { expiresIn: '10m' }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export function generateResetToken() {
  const rawToken = crypto.randomBytes(24).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, hashedToken };
}

export function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOtpCode() {
  const otp = String(crypto.randomInt(100000, 1000000));
  const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');
  return { otp, hashedOtp };
}

export function hashOtpCode(otp) {
  return crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
}
