import crypto from 'crypto';
import User from '../model/User.js';
import Notification from '../model/Notification.js';
import { emitNotificationToUser, emitToAdmins, revokeUserSession } from '../config/socket.js';
import {
  generateAccessToken,
  generateAdmin2faChallengeToken,
  generateOtpCode,
  generateRefreshToken,
  generateResetToken,
  hashOtpCode,
  hashRefreshToken,
  hashResetToken,
  verifyToken,
} from '../utils/tokenHelper.js';
import {
  buildOtpAuthUri,
  generateBase32Secret,
  verifyTotpCode,
} from '../utils/totp.js';
import {
  assertAllowedCampusEmail,
  assertSafeString,
  assertStrongPassword,
  assertValidEmail,
  getAllowedEmailDomains,
  sanitizeUrl,
} from '../utils/validators.js';
import { sendTransactionalEmail } from '../utils/emailTemplates.js';

const OTP_TTL_MS = 15 * 60 * 1000;
const TWO_FACTOR_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

function formatUserResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username,
    email: user.email,
    phone: user.phone || '',
    department: user.department || 'Mass IT Campus',
    role: user.role,
    staffRequestStatus: user.staffRequestStatus || 'none',
    isVerified: Boolean(user.isVerified),
    isSuspended: Boolean(user.isSuspended),
    chatBanned: Boolean(user.chatBanned),
    chatMutedUntil: user.chatMutedUntil || null,
    chatModerationReason: user.chatModerationReason || '',
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    avatarUrl: user.avatarUrl || '',
    createdAt: user.createdAt,
  };
}

async function isAdminBootstrapDisabled() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_ADMIN_BOOTSTRAP !== 'true') {
    return true;
  }
  const existingAdmin = await User.exists({ role: 'admin', isActive: { $ne: false } });
  return Boolean(existingAdmin);
}

function cookieBaseOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    partitioned: process.env.NODE_ENV === 'production',
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie('cg_token', accessToken, cookieBaseOptions(30 * 60 * 1000));
  if (refreshToken) {
    res.cookie('cg_refresh', refreshToken, cookieBaseOptions(7 * 24 * 60 * 60 * 1000));
  }
}

function clearAuthCookies(res) {
  res.clearCookie('cg_token', cookieBaseOptions());
  res.clearCookie('cg_refresh', cookieBaseOptions());
}

async function issueSessionTokens(res, user, replaceHash = '') {
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  const nextHash = hashRefreshToken(refreshToken);

  const existing = Array.isArray(user.refreshTokenHashes)
    ? user.refreshTokenHashes.filter((h) => h && h !== replaceHash)
    : [];
  existing.push(nextHash);
  user.refreshTokenHashes = existing.slice(-5);
  await user.save({ validateBeforeSave: false });

  setAuthCookies(res, accessToken, refreshToken);
  return accessToken;
}

async function notifyAdminsOfStaffRequest(user) {
  try {
    const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id');
    const createdNotifs = await Promise.all(
      admins.map((admin) =>
        Notification.create({
          recipient: admin._id,
          title: 'Staff Role Approval Requested',
          message: `${user.name} (${user.email}) verified their email and requested Staff access.`,
          type: 'system',
          relatedId: user._id,
          relatedModel: 'User',
        })
      )
    );
    admins.forEach((admin, idx) => {
      emitNotificationToUser(admin._id, createdNotifs[idx]);
    });
    emitToAdmins('user:staff-request', { userId: user._id.toString(), email: user.email });
  } catch {
    // non-fatal notification error
  }
}

export async function getAuthPolicy(_req, res) {
  const allowedDomains = getAllowedEmailDomains();
  const staffInviteEnabled = Boolean(process.env.STAFF_INVITE_CODE?.trim());
  return res.json({
    allowedDomains,
    staffInviteEnabled,
    passwordRules: {
      minLength: 8,
      requireUppercase: true,
      requireLowercase: true,
      requireNumber: true,
      requireSpecial: true,
    },
  });
}

export async function register(req, res, next) {
  try {
    const name = assertSafeString(req.body.name, 'Full Name', { required: true, maxLength: 100 });
    const email = assertAllowedCampusEmail(req.body.email);
    const password = assertStrongPassword(req.body.password, 'Password');

    const requestStaffApproval = Boolean(req.body.requestStaffApproval || req.body.role === 'staff');
    const staffInviteCode = assertSafeString(req.body.staffInviteCode, 'Staff Invite Code', { maxLength: 120 });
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

    const phone = assertSafeString(req.body.phone, 'Phone', { maxLength: 30 });
    const department = assertSafeString(req.body.department, 'Department', { maxLength: 80 }) || 'Mass IT Campus';

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({
        message: 'An account with this email already exists. Please sign in or verify your email.',
      });
    }

    const { otp, hashedOtp } = generateOtpCode();

    const user = await User.create({
      name,
      email,
      password,
      role: assignedRole,
      staffRequestStatus,
      isVerified: false,
      emailVerificationOtpHash: hashedOtp,
      emailVerificationOtpExpires: new Date(Date.now() + OTP_TTL_MS),
      emailVerificationAttempts: 0,
      emailVerificationLastSentAt: new Date(),
      phone,
      department,
    });

    const mailResult = await sendTransactionalEmail({
      to: user.email,
      subject: 'Verify Your CampusGrid Email (OTP)',
      heading: `Verify your email, ${user.name}`,
      bodyLines: [
        `Your 6-digit verification code is: ${otp}`,
        'This code expires in 15 minutes. Enter it on the CampusGrid verification screen to activate your account.',
        staffRequestStatus === 'pending'
          ? 'Note: Your account will remain in Student access until an Administrator approves your Staff request.'
          : 'If you did not request this account, you can safely ignore this message.',
      ],
    });

    let registerMessage = `A 6-digit verification OTP has been sent to ${user.email}.`;
    if (!mailResult?.delivered) {
      if (mailResult?.reason === 'smtp_not_configured') {
        registerMessage =
          'Account created, but SMTP is not configured in server Secrets yet. Ask an administrator to verify your account in Admin Panel → Users & Roles, or add SMTP secrets and click Resend OTP.';
      } else if (mailResult?.reason === 'EAUTH') {
        registerMessage =
          'Account created, but SMTP login failed (check SMTP_USER and your Gmail App Password in Secrets), or ask an administrator to verify your account.';
      } else {
        registerMessage =
          'Account created, but email delivery failed right now. Ask an administrator to verify your account in Admin Panel → Users & Roles, or try Resend OTP after checking SMTP settings.';
      }
    }

    return res.status(201).json({
      requiresVerification: true,
      email: user.email,
      role: user.role,
      staffRequestStatus: user.staffRequestStatus,
      emailDelivered: Boolean(mailResult?.delivered),
      message: registerMessage,
    });
  } catch (err) {
    return next(err);
  }
}

export async function verifyEmail(req, res, next) {
  try {
    const email = assertValidEmail(req.body.email);
    const otp = assertSafeString(req.body.otp, 'Verification OTP', { required: true, maxLength: 12 });

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Verification code must be a 6-digit number.' });
    }

    const user = await User.findOne({ email }).select(
      '+emailVerificationOtpHash +emailVerificationOtpExpires +emailVerificationAttempts'
    );

    if (!user || user.isActive === false) {
      return res.status(400).json({ message: 'Invalid verification request or account unavailable.' });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: 'This email is already verified. You can sign in directly.' });
    }

    if (!user.emailVerificationOtpHash || !user.emailVerificationOtpExpires) {
      return res.status(400).json({ message: 'No active OTP found. Please request a new verification code.' });
    }

    if (user.emailVerificationOtpExpires.getTime() < Date.now()) {
      return res.status(400).json({ message: 'Verification OTP has expired. Please request a new code.' });
    }

    if ((user.emailVerificationAttempts || 0) >= MAX_OTP_ATTEMPTS) {
      user.emailVerificationOtpHash = undefined;
      user.emailVerificationOtpExpires = undefined;
      await user.save({ validateBeforeSave: false });
      return res.status(429).json({
        message: 'Too many invalid OTP attempts. Please request a new verification code.',
      });
    }

    const candidateHash = hashOtpCode(otp);
    const a = Buffer.from(candidateHash);
    const b = Buffer.from(user.emailVerificationOtpHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      user.emailVerificationAttempts = (user.emailVerificationAttempts || 0) + 1;
      await user.save({ validateBeforeSave: false });
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - user.emailVerificationAttempts);
      return res.status(400).json({
        message:
          remaining > 0
            ? `Invalid OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
            : 'Too many invalid attempts. Please request a new verification code.',
      });
    }

    user.isVerified = true;
    user.emailVerificationOtpHash = undefined;
    user.emailVerificationOtpExpires = undefined;
    user.emailVerificationAttempts = 0;
    user.lastSeen = new Date();

    if (user.staffRequestStatus === 'pending') {
      void notifyAdminsOfStaffRequest(user);
    }

    void sendTransactionalEmail({
      to: user.email,
      subject: 'Welcome to CampusGrid',
      heading: `Email verified, ${user.name}`,
      bodyLines: [
        'Your CampusGrid account is now verified and active.',
        user.staffRequestStatus === 'pending'
          ? 'Your request for Staff access has been forwarded to Campus Administrators for review.'
          : 'You can now report lost or found items, submit campus maintenance complaints, and join volunteer events.',
      ],
      ctaLabel: 'Open CampusGrid',
      ctaUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    }).catch(() => {});

    const token = await issueSessionTokens(res, user);

    return res.json({
      message: 'Email verified successfully. Signing you in.',
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function resendVerificationOtp(req, res, next) {
  try {
    const email = assertAllowedCampusEmail(req.body.email);
    const user = await User.findOne({ email }).select('+emailVerificationLastSentAt');

    if (!user || user.isActive === false || user.isVerified) {
      return res.json({
        message: 'If this account is pending verification, a new 6-digit OTP has been sent.',
      });
    }

    if (
      user.emailVerificationLastSentAt &&
      Date.now() - user.emailVerificationLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      const waitSeconds = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (Date.now() - user.emailVerificationLastSentAt.getTime())) / 1000
      );
      return res.status(429).json({
        message: `Please wait ${waitSeconds}s before requesting another verification code.`,
      });
    }

    const { otp, hashedOtp } = generateOtpCode();
    user.emailVerificationOtpHash = hashedOtp;
    user.emailVerificationOtpExpires = new Date(Date.now() + OTP_TTL_MS);
    user.emailVerificationAttempts = 0;
    user.emailVerificationLastSentAt = new Date();
    await user.save({ validateBeforeSave: false });

    const mailResult = await sendTransactionalEmail({
      to: user.email,
      subject: 'Your New CampusGrid Verification OTP',
      heading: 'New Verification Code',
      bodyLines: [
        `Your new 6-digit verification code is: ${otp}`,
        'This code expires in 15 minutes.',
      ],
    });

    let resendMessage = `A new 6-digit OTP has been sent to ${user.email}.`;
    if (!mailResult?.delivered) {
      resendMessage =
        mailResult?.reason === 'EAUTH'
          ? 'SMTP login failed (verify SMTP_USER and your 16-character Gmail App Password in Secrets), or ask an administrator to verify your account.'
          : mailResult?.reason === 'smtp_not_configured'
          ? 'SMTP is not configured in server Secrets yet. Ask an administrator to verify your account.'
          : 'Verification code refreshed, but email delivery failed right now.';
    }

    return res.json({
      emailDelivered: Boolean(mailResult?.delivered),
      message: resendMessage,
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const email = assertValidEmail(req.body.email);
    const password = assertSafeString(req.body.password, 'Password', { required: true, maxLength: 128 });

    const user = await User.findOne({ email }).select(
      '+password +refreshTokenHashes +failedLoginAttempts +lockUntil +twoFactorSecret +twoFactorOtpHash +twoFactorOtpExpires +twoFactorOtpAttempts +twoFactorLastSentAt'
    );
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    if (user.isActive === false) {
      return res.status(403).json({ message: 'This account has been deactivated by an administrator.' });
    }
    if (user.isSuspended) {
      return res.status(403).json({
        message: user.suspendedReason
          ? `Account suspended: ${user.suspendedReason}`
          : 'Your account has been suspended by an administrator.',
      });
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      const waitMinutes = Math.max(1, Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000));
      return res.status(429).json({
        code: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to repeated failed attempts. Try again in ${waitMinutes} minute(s).`,
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        user.failedLoginAttempts = 0;
        user.lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        await user.save({ validateBeforeSave: false });
        return res.status(429).json({
          code: 'ACCOUNT_LOCKED',
          message: 'Too many failed login attempts. This account is locked for 15 minutes.',
        });
      }
      user.failedLoginAttempts = nextAttempts;
      await user.save({ validateBeforeSave: false });
      const remaining = MAX_LOGIN_ATTEMPTS - nextAttempts;
      return res.status(401).json({
        message: `Invalid email or password. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before 15-minute lockout.`,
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
      const challengeToken = generateAdmin2faChallengeToken(user);

      if (user.twoFactorEnabled && user.twoFactorSecret) {
        await user.save({ validateBeforeSave: false });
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
      user.twoFactorOtpExpires = new Date(Date.now() + TWO_FACTOR_TTL_MS);
      user.twoFactorOtpAttempts = 0;
      user.twoFactorLastSentAt = new Date();

      const mailResult = await sendTransactionalEmail({
        to: user.email,
        subject: 'CampusGrid Admin 2FA Verification Code',
        heading: 'Administrator Sign-In Verification',
        bodyLines: [
          `Your 6-digit Admin 2FA code is: ${otp}`,
          'This code expires in 10 minutes. If you did not attempt to sign in, change your password immediately.',
        ],
      });

      if (mailResult?.delivered) {
        await user.save({ validateBeforeSave: false });
        return res.json({
          requiresTwoFactor: true,
          method: 'email',
          emailDelivered: true,
          challengeToken,
          email: user.email,
          message: `A 6-digit Admin 2FA code has been sent to ${user.email}.`,
        });
      }

      // Clear transient OTP state if email delivery is unavailable and TOTP isn't enrolled yet
      user.twoFactorOtpHash = undefined;
      user.twoFactorOtpExpires = undefined;
      user.twoFactorOtpAttempts = 0;
    }

    user.lastSeen = new Date();
    const token = await issueSessionTokens(res, user);

    return res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function verifyAdminTwoFactor(req, res, next) {
  try {
    const challengeToken = assertSafeString(req.body.challengeToken, 'Challenge Token', {
      required: true,
      maxLength: 1000,
    });
    const code = assertSafeString(req.body.code, 'Verification Code', { required: true, maxLength: 12 });

    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: 'Verification code must be a 6-digit number.' });
    }

    let decoded;
    try {
      decoded = verifyToken(challengeToken);
    } catch {
      return res.status(401).json({ message: 'Admin 2FA session expired. Please sign in again.' });
    }

    if (decoded.purpose !== 'admin_2fa' || decoded.role !== 'admin') {
      return res.status(401).json({ message: 'Invalid 2FA challenge token.' });
    }

    const user = await User.findById(decoded.id).select(
      '+refreshTokenHashes +failedLoginAttempts +lockUntil +twoFactorSecret +twoFactorPendingSecret +twoFactorOtpHash +twoFactorOtpExpires +twoFactorOtpAttempts'
    );
    if (!user || user.isActive === false || user.isSuspended || user.role !== 'admin') {
      return res.status(401).json({ message: 'Administrator account unavailable.' });
    }
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      return res.status(401).json({ message: 'Session invalidated. Please sign in again.' });
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      const waitMinutes = Math.max(1, Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000));
      return res.status(429).json({
        message: `Account locked due to failed attempts. Try again in ${waitMinutes} minute(s).`,
      });
    }

    let verified = false;
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      verified = verifyTotpCode(user.twoFactorSecret, code);
    } else if (user.twoFactorPendingSecret && verifyTotpCode(user.twoFactorPendingSecret, code)) {
      verified = true;
      user.twoFactorSecret = user.twoFactorPendingSecret;
      user.twoFactorPendingSecret = undefined;
      user.twoFactorEnabled = true;
    } else if (user.twoFactorOtpHash && user.twoFactorOtpExpires && user.twoFactorOtpExpires.getTime() >= Date.now()) {
      const a = Buffer.from(hashOtpCode(code));
      const b = Buffer.from(user.twoFactorOtpHash);
      verified = a.length === b.length && crypto.timingSafeEqual(a, b);
    }

    if (!verified) {
      const attempts = (user.twoFactorOtpAttempts || 0) + 1;
      user.twoFactorOtpAttempts = attempts;
      if (attempts >= MAX_OTP_ATTEMPTS) {
        user.twoFactorOtpHash = undefined;
        user.twoFactorOtpExpires = undefined;
        user.twoFactorPendingSecret = undefined;
        user.twoFactorOtpAttempts = 0;
        user.lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        await user.save({ validateBeforeSave: false });
        return res.status(429).json({
          message: 'Too many invalid 2FA attempts. Account locked for 15 minutes.',
        });
      }
      await user.save({ validateBeforeSave: false });
      const remaining = MAX_OTP_ATTEMPTS - attempts;
      return res.status(400).json({
        message: `Invalid 2FA code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      });
    }

    user.twoFactorOtpHash = undefined;
    user.twoFactorOtpExpires = undefined;
    user.twoFactorOtpAttempts = 0;
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    user.lastSeen = new Date();

    const token = await issueSessionTokens(res, user);

    return res.json({
      token,
      user: formatUserResponse(user),
      message: 'Two-factor verification complete.',
    });
  } catch (err) {
    return next(err);
  }
}

export async function resendAdminTwoFactorOtp(req, res, next) {
  try {
    const challengeToken = assertSafeString(req.body.challengeToken, 'Challenge Token', {
      required: true,
      maxLength: 1000,
    });
    let decoded;
    try {
      decoded = verifyToken(challengeToken);
    } catch {
      return res.status(401).json({ message: 'Admin 2FA session expired. Please sign in again.' });
    }
    if (decoded.purpose !== 'admin_2fa' || decoded.role !== 'admin') {
      return res.status(401).json({ message: 'Invalid 2FA challenge token.' });
    }

    const user = await User.findById(decoded.id).select('+twoFactorLastSentAt');
    if (!user || user.isActive === false || user.role !== 'admin') {
      return res.status(401).json({ message: 'Administrator account unavailable.' });
    }

    if (user.twoFactorEnabled) {
      return res.status(400).json({ message: 'Authenticator app 2FA is active. Use your 6-digit app code.' });
    }

    if (user.twoFactorLastSentAt && Date.now() - user.twoFactorLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (Date.now() - user.twoFactorLastSentAt.getTime())) / 1000
      );
      return res.status(429).json({ message: `Please wait ${waitSeconds}s before requesting another code.` });
    }

    const { otp, hashedOtp } = generateOtpCode();
    user.twoFactorOtpHash = hashedOtp;
    user.twoFactorOtpExpires = new Date(Date.now() + TWO_FACTOR_TTL_MS);
    user.twoFactorOtpAttempts = 0;
    user.twoFactorLastSentAt = new Date();
    await user.save({ validateBeforeSave: false });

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
        : 'Could not deliver email right now. Use the Authenticator setup option or check SMTP Secrets.',
    });
  } catch (err) {
    return next(err);
  }
}

export async function setupAdminTotp(req, res, next) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only administrators can configure Admin TOTP 2FA.' });
    }
    const secret = generateBase32Secret();
    const user = await User.findById(req.user._id).select('+twoFactorPendingSecret');
    user.twoFactorPendingSecret = secret;
    await user.save({ validateBeforeSave: false });

    return res.json({
      secret,
      otpauthUri: buildOtpAuthUri({ secret, email: user.email }),
    });
  } catch (err) {
    return next(err);
  }
}

export async function enableAdminTotp(req, res, next) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only administrators can enable Admin TOTP 2FA.' });
    }
    const code = assertSafeString(req.body.code, 'Authenticator Code', { required: true, maxLength: 12 });
    const user = await User.findById(req.user._id).select('+twoFactorPendingSecret +twoFactorSecret');
    if (!user.twoFactorPendingSecret) {
      return res.status(400).json({ message: 'Please start Authenticator setup first.' });
    }
    if (!verifyTotpCode(user.twoFactorPendingSecret, code)) {
      return res.status(400).json({ message: 'Invalid 6-digit Authenticator code. Please try again.' });
    }
    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = undefined;
    user.twoFactorEnabled = true;
    await user.save({ validateBeforeSave: false });

    return res.json({
      message: 'Authenticator App 2FA is now active for your administrator account.',
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function disableAdminTotp(req, res, next) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Administrator access required.' });
    }
    const currentPassword = assertSafeString(req.body.password, 'Password', { required: true, maxLength: 128 });
    const code = assertSafeString(req.body.code, 'Authenticator Code', { required: true, maxLength: 12 });
    const user = await User.findById(req.user._id).select('+password +twoFactorSecret');
    if (!(await user.comparePassword(currentPassword))) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    if (!user.twoFactorEnabled || !verifyTotpCode(user.twoFactorSecret, code)) {
      return res.status(400).json({ message: 'Invalid Authenticator code.' });
    }
    user.twoFactorEnabled = false;
    user.twoFactorSecret = undefined;
    user.twoFactorPendingSecret = undefined;
    await user.save({ validateBeforeSave: false });

    return res.json({
      message: 'Authenticator App disabled. Email OTP 2FA will still be required on sign-in.',
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function logout(req, res) {
  try {
    const refreshToken = req.cookies?.cg_refresh;
    if (refreshToken) {
      const decoded = verifyToken(refreshToken);
      const user = await User.findById(decoded.id).select('+refreshTokenHashes');
      if (user) {
        const hash = hashRefreshToken(refreshToken);
        user.refreshTokenHashes = (user.refreshTokenHashes || []).filter((h) => h !== hash);
        await user.save({ validateBeforeSave: false });
      }
    }
  } catch {
    // ignore expired refresh token on logout
  }
  clearAuthCookies(res);
  return res.json({ message: 'Signed out successfully.' });
}

export async function refreshSession(req, res) {
  const refreshToken = req.cookies?.cg_refresh;
  if (!refreshToken) {
    return res.status(401).json({ message: 'No active refresh session.' });
  }
  try {
    const decoded = verifyToken(refreshToken);
    if (decoded.purpose !== 'refresh') {
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Invalid refresh token.' });
    }
    const user = await User.findById(decoded.id).select('+refreshTokenHashes');
    if (!user || user.isActive === false || user.isSuspended || user.isVerified === false) {
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Session user is unavailable or suspended.' });
    }
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Session has been invalidated. Please sign in again.' });
    }
    const currentHash = hashRefreshToken(refreshToken);
    if (!Array.isArray(user.refreshTokenHashes) || !user.refreshTokenHashes.includes(currentHash)) {
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Refresh token was revoked. Please sign in again.' });
    }
    const token = await issueSessionTokens(res, user, currentHash);
    return res.json({ token, user: formatUserResponse(user) });
  } catch {
    clearAuthCookies(res);
    return res.status(401).json({ message: 'Refresh session expired. Please sign in again.' });
  }
}

export async function logoutAllDevices(req, res, next) {
  try {
    const user = await User.findById(req.user._id).select('+refreshTokenHashes');
    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.refreshTokenHashes = [];
    await user.save({ validateBeforeSave: false });

    revokeUserSession(user._id.toString(), 'Signed out of all devices.');
    clearAuthCookies(res);

    return res.json({
      message: 'All active sessions and older tokens have been invalidated across every device.',
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    return res.json({
      user: formatUserResponse(req.user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getBootstrapStatus(_req, res, next) {
  try {
    const disabled = await isAdminBootstrapDisabled();
    const hasPasscodeEnv = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
    return res.json({
      configured: !disabled && hasPasscodeEnv,
      disabled,
    });
  } catch (err) {
    return next(err);
  }
}

export async function setupAdminAccount(req, res, next) {
  try {
    if (await isAdminBootstrapDisabled()) {
      return res.status(403).json({
        message: 'Admin bootstrap is permanently disabled once an administrator exists or in production.',
      });
    }

    const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (!configuredPasscode) {
      return res.status(403).json({
        message: 'Private admin provisioning requires ADMIN_BOOTSTRAP_PASSCODE to be configured on the server.',
      });
    }

    const passcode = assertSafeString(req.body.passcode, 'Admin Passcode', { required: true, maxLength: 128 });
    const a = Buffer.from(passcode);
    const b = Buffer.from(configuredPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ message: 'Invalid admin bootstrap passcode.' });
    }

    const name = assertSafeString(req.body.name, 'Full Name', { required: true, maxLength: 100 });
    const email = assertValidEmail(req.body.email);
    const password = assertStrongPassword(req.body.password, 'Password');

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const adminUser = await User.create({
      name,
      email,
      password,
      role: 'admin',
      isVerified: true,
      isActive: true,
      department: 'Campus Administration',
    });

    const token = await issueSessionTokens(res, adminUser);

    return res.status(201).json({
      message: 'Administrator account created and signed in.',
      token,
      user: formatUserResponse(adminUser),
    });
  } catch (err) {
    return next(err);
  }
}

export async function claimAdminRole(req, res, next) {
  try {
    if (await isAdminBootstrapDisabled()) {
      return res.status(403).json({
        message: 'Admin role claiming is permanently disabled once an administrator exists or in production.',
      });
    }

    const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (!configuredPasscode) {
      return res.status(403).json({
        message: 'Role elevation requires ADMIN_BOOTSTRAP_PASSCODE to be configured on the server.',
      });
    }

    const passcode = assertSafeString(req.body.passcode, 'Admin Passcode', { required: true, maxLength: 128 });
    const a = Buffer.from(passcode);
    const b = Buffer.from(configuredPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ message: 'Invalid admin bootstrap passcode.' });
    }

    req.user.role = 'admin';
    req.user.isVerified = true;
    req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;

    const token = await issueSessionTokens(res, req.user);

    return res.json({
      message: 'Administrator access activated.',
      token,
      user: formatUserResponse(req.user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const email = assertValidEmail(req.body.email);
    const user = await User.findOne({ email });

    if (user && user.isActive !== false) {
      const { rawToken, hashedToken } = generateResetToken();
      user.resetPasswordToken = hashedToken;
      user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
      await user.save({ validateBeforeSave: false });

      const resetUrl = `${process.env.CLIENT_URL || 'http://localhost:5173'}/forgot-password?token=${rawToken}`;
      void sendTransactionalEmail({
        to: user.email,
        subject: 'CampusGrid Password Reset Request',
        heading: 'Reset Your Password',
        bodyLines: [
          'We received a request to reset the password for your CampusGrid account.',
          'Use the link below within 60 minutes to choose a new password.',
        ],
        ctaLabel: 'Reset Password',
        ctaUrl: resetUrl,
      }).catch(() => {});
    }

    return res.json({
      message: 'If an account with that email exists, a password reset link has been sent.',
    });
  } catch (err) {
    return next(err);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const token = assertSafeString(req.body.token, 'Reset Token', { required: true, maxLength: 120 });
    const newPassword = assertStrongPassword(req.body.password, 'New Password');

    const hashedToken = hashResetToken(token);
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() },
    }).select('+resetPasswordToken +resetPasswordExpires +refreshTokenHashes');

    if (!user) {
      return res.status(400).json({ message: 'Reset token is invalid or has expired.' });
    }

    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.refreshTokenHashes = [];
    await user.save();

    return res.json({ message: 'Password updated successfully. Older sessions were signed out.' });
  } catch (err) {
    return next(err);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const name = assertSafeString(req.body.name, 'Full Name', { maxLength: 100 });
    const username = assertSafeString(req.body.username, 'Username', { maxLength: 60 }).toLowerCase();
    const phone = assertSafeString(req.body.phone, 'Phone Number', { maxLength: 30 });
    const department = assertSafeString(req.body.department, 'Department', { maxLength: 80 });
    const avatarUrl = req.body.avatarUrl !== undefined ? sanitizeUrl(req.body.avatarUrl) : undefined;
    const avatarPublicId = assertSafeString(req.body.avatarPublicId, 'Avatar Public ID', { maxLength: 160 });

    if (name) req.user.name = name;
    if (username !== undefined) req.user.username = username;
    if (phone !== undefined) req.user.phone = phone;
    if (department) req.user.department = department;
    if (avatarUrl !== undefined) req.user.avatarUrl = avatarUrl;
    if (avatarPublicId) req.user.avatarPublicId = avatarPublicId;

    await req.user.save();

    return res.json({
      message: 'Profile updated successfully.',
      user: formatUserResponse(req.user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updatePassword(req, res, next) {
  try {
    const oldPassword = assertSafeString(req.body.oldPassword, 'Current Password', { required: true, maxLength: 128 });
    const newPassword = assertStrongPassword(req.body.newPassword, 'New Password');

    const user = await User.findById(req.user._id).select('+password +refreshTokenHashes');
    const isMatch = await user.comparePassword(oldPassword);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.refreshTokenHashes = [];
    if (req.body.phone !== undefined) {
      user.phone = assertSafeString(req.body.phone, 'Phone Number', { maxLength: 30 });
    }
    await user.save();

    const token = await issueSessionTokens(res, user);

    return res.json({
      message: 'Password updated successfully. All older device sessions were invalidated.',
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}
