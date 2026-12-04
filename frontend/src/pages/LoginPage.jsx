import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Eye, EyeOff, MailCheck, ShieldCheck } from 'lucide-react';
import { LogoMark } from '../assets/LogoMark';
import { TotpQrBox } from '../components/TotpQrBox';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { authApi } from '../services/endpoints';
import { usePageEntrance } from '../hooks/useGsapAnimation';

export const LoginPage = () => {
  const { login, verifyEmailOtp, verifyAdminTwoFactor } = useAuth();
  const navigate = useNavigate();
  const containerRef = usePageEntrance();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [verifyMode, setVerifyMode] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [otp, setOtp] = useState('');

  const [twoFactorChallenge, setTwoFactorChallenge] = useState(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  const [resendCooldown, setResendCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setSubmitting(true);
    try {
      const result = await login(email, password);
      if (result.twoFactorChallenge) {
        setTwoFactorChallenge(result.twoFactorChallenge);
        setTwoFactorCode('');
        setInfoMessage(result.twoFactorChallenge.message);
        if (result.twoFactorChallenge.method === 'email') {
          setResendCooldown(45);
        }
        return;
      }
      if (result.user) {
        navigate(result.user.role === 'admin' ? '/admin' : '/overview', { replace: true });
      }
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data;
        if (err.response?.status === 403 && data?.code === 'EMAIL_NOT_VERIFIED') {
          setPendingEmail(data.email || email);
          setVerifyMode(true);
          setInfoMessage(data.message || 'Please enter your 6-digit email OTP to continue.');
          return;
        }
      }
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const verifiedUser = await verifyEmailOtp(pendingEmail, otp.trim());
      navigate(verifiedUser.role === 'admin' ? '/admin' : '/overview', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyAdmin2fa(e) {
    e.preventDefault();
    if (!twoFactorChallenge) return;
    setError('');
    setSubmitting(true);
    try {
      const adminUser = await verifyAdminTwoFactor(twoFactorChallenge.challengeToken, twoFactorCode.trim());
      navigate(adminUser.role === 'admin' ? '/admin' : '/overview', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    if (resendCooldown > 0 || !pendingEmail) return;
    setError('');
    setInfoMessage('');
    try {
      const { data } = await authApi.resendOtp(pendingEmail);
      setInfoMessage(data.message);
      setResendCooldown(45);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  async function handleResendAdmin2fa() {
    if (resendCooldown > 0 || !twoFactorChallenge) return;
    setError('');
    setInfoMessage('');
    try {
      const { data } = await authApi.resendAdmin2fa(twoFactorChallenge.challengeToken);
      setInfoMessage(data.message);
      setResendCooldown(45);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  return (
    <div ref={containerRef} className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-4">
      <div
        data-animate="card"
        className="w-full max-w-[430px] bg-white rounded-xl border border-[#E8E8E8] px-7 py-10 sm:px-9"
      >
        <div className="flex flex-col items-center mb-7">
          <LogoMark variant="light" size="lg" />
          {twoFactorChallenge && (
            <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-[#299D91]">
              <ShieldCheck className="w-4 h-4" />
              <span>Admin Two-Factor Authentication</span>
            </div>
          )}
          {verifyMode && (
            <p className="text-xs text-[#878787] mt-3 text-center">
              Verify <strong className="text-[#191919]">{pendingEmail}</strong> with your 6-digit OTP
            </p>
          )}
        </div>

        {twoFactorChallenge ? (
          <form onSubmit={handleVerifyAdmin2fa} className="space-y-4">
            {infoMessage && (
              <div className="p-3 rounded-lg bg-[#299D91]/10 border border-[#299D91]/25 text-xs font-medium text-[#1E7E74]">
                {infoMessage}
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            {twoFactorChallenge.method === 'totp_setup' &&
              twoFactorChallenge.secret &&
              twoFactorChallenge.otpauthUri && (
                <TotpQrBox secret={twoFactorChallenge.secret} otpauthUri={twoFactorChallenge.otpauthUri} />
              )}

            <div>
              <label htmlFor="admin-2fa-code" className="block text-xs font-semibold text-[#191919] mb-1.5">
                {twoFactorChallenge.method === 'email'
                  ? '6-Digit Email 2FA Code'
                  : '6-Digit Authenticator App Code'}
              </label>
              <input
                id="admin-2fa-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full h-12 px-4 rounded-lg border border-[#D0D5DD] font-mono-data text-center text-lg tracking-[0.4em] font-bold text-[#191919] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || twoFactorCode.length !== 6}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Verifying...' : 'Verify & Open Admin Portal'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              {twoFactorChallenge.method === 'email' ? (
                <button
                  type="button"
                  onClick={handleResendAdmin2fa}
                  disabled={resendCooldown > 0}
                  className="font-semibold text-[#299D91] hover:underline cursor-pointer disabled:opacity-50"
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend 2FA code'}
                </button>
              ) : (
                <span className="text-[#878787]">Refreshes every 30s</span>
              )}
              <button
                type="button"
                onClick={() => {
                  setTwoFactorChallenge(null);
                  setTwoFactorCode('');
                  setError('');
                  setInfoMessage('');
                }}
                className="text-[#878787] hover:text-[#191919] cursor-pointer"
              >
                Back to login
              </button>
            </div>
          </form>
        ) : verifyMode ? (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            {infoMessage && (
              <div className="p-3 rounded-lg bg-[#299D91]/10 border border-[#299D91]/25 text-xs font-medium text-[#1E7E74] flex items-start gap-2">
                <MailCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-otp" className="block text-xs font-semibold text-[#191919] mb-1.5">
                6-Digit Verification OTP
              </label>
              <input
                id="login-otp"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full h-12 px-4 rounded-lg border border-[#D0D5DD] font-mono-data text-center text-lg tracking-[0.4em] font-bold text-[#191919] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || otp.length !== 6}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Verifying...' : 'Verify & Sign In'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resendCooldown > 0}
                className="font-semibold text-[#299D91] hover:underline cursor-pointer disabled:opacity-50"
              >
                {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerifyMode(false);
                  setOtp('');
                  setError('');
                  setInfoMessage('');
                }}
                className="text-[#878787] hover:text-[#191919] cursor-pointer"
              >
                Back to login
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@campusgrid.org"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] placeholder:text-[#9F9F9F] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-semibold text-[#191919]">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-medium text-[#299D91] hover:underline">
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full h-11 pl-3.5 pr-10 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] placeholder:text-[#9F9F9F] focus:outline-none focus:border-[#299D91]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#878787] hover:text-[#191919] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#525256] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={(e) => setKeepSignedIn(e.target.checked)}
                className="w-4 h-4 rounded accent-[#299D91] cursor-pointer"
              />
              <span>Keep me signed in</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Login'}
            </button>
          </form>
        )}

        <div className="mt-7 pt-6 border-t border-[#F4F5F7] text-center">
          <Link to="/signup" className="text-sm font-semibold text-[#299D91] hover:underline">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
};
