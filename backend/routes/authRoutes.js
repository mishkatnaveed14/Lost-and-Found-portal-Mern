import express from 'express';
import {
  claimAdminRole,
  disableAdminTotp,
  enableAdminTotp,
  forgotPassword,
  getAuthPolicy,
  getBootstrapStatus,
  getMe,
  login,
  logout,
  logoutAllDevices,
  refreshSession,
  register,
  resendAdminTwoFactorOtp,
  resendVerificationOtp,
  resetPassword,
  setupAdminAccount,
  setupAdminTotp,
  updatePassword,
  updateProfile,
  verifyAdminTwoFactor,
  verifyEmail,
} from '../controller/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = express.Router();

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'login',
  includeEmailInKey: true,
  message: 'Too many login attempts.',
});

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'register',
  message: 'Too many signup attempts from this network.',
});

const otpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyPrefix: 'otp',
  message: 'Too many verification attempts.',
});

const forgotPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'forgot-pw',
  includeEmailInKey: true,
  message: 'Too many password reset requests.',
});

const bootstrapLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'admin-bootstrap',
  message: 'Too many administrator bootstrap attempts.',
});

router.get('/policy', getAuthPolicy);
router.post('/register', registerLimiter, register);
router.post('/verify-email', otpLimiter, verifyEmail);
router.post('/resend-otp', otpLimiter, resendVerificationOtp);
router.post('/login', loginLimiter, login);
router.post('/admin-2fa/verify', otpLimiter, verifyAdminTwoFactor);
router.post('/admin-2fa/resend', otpLimiter, resendAdminTwoFactorOtp);
router.post('/logout', logout);
router.post('/refresh', refreshSession);
router.get('/bootstrap-status', bootstrapLimiter, getBootstrapStatus);
router.post('/setup-admin', bootstrapLimiter, setupAdminAccount);
router.post('/forgot-password', forgotPasswordLimiter, forgotPassword);
router.post('/reset-password', forgotPasswordLimiter, resetPassword);

router.get('/me', protect, getMe);
router.post('/logout-all', protect, logoutAllDevices);
router.post('/claim-admin', protect, bootstrapLimiter, claimAdminRole);
router.post('/2fa/setup', protect, setupAdminTotp);
router.post('/2fa/enable', protect, enableAdminTotp);
router.post('/2fa/disable', protect, disableAdminTotp);
router.patch('/profile', protect, updateProfile);
router.patch('/password', protect, updatePassword);

export default router;
