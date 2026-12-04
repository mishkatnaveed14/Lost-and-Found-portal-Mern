import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, MailCheck, ShieldCheck } from 'lucide-react';
import { LogoMark } from '../assets/LogoMark';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { authApi } from '../services/endpoints';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { evaluatePasswordRules } from '../utils/passwordRules';

export const SignupPage = () => {
  const { register, verifyEmailOtp } = useAuth();
  const navigate = useNavigate();
  const containerRef = usePageEntrance();

  const [policy, setPolicy] = useState(null);
  const [step, setStep] = useState('form');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Mass IT Campus');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [requestStaffApproval, setRequestStaffApproval] = useState(false);
  const [staffInviteCode, setStaffInviteCode] = useState('');

  const [otp, setOtp] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [emailDelivered, setEmailDelivered] = useState(true);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    authApi
      .getPolicy()
      .then(({ data }) => setPolicy(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const passwordEvaluation = evaluatePasswordRules(password);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (!passwordEvaluation.valid) {
      setError('Please meet all password strength requirements before continuing.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({
        name,
        email,
        password,
        department,
        requestStaffApproval,
        staffInviteCode: staffInviteCode.trim() || undefined,
      });
      setPendingEmail(res.email);
      setEmailDelivered(res.emailDelivered);
      setInfoMessage(res.message);
      setResendCooldown(45);
      setStep('otp');
    } catch (err) {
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
      await verifyEmailOtp(pendingEmail, otp.trim());
      navigate('/overview');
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
      setEmailDelivered(Boolean(data.emailDelivered));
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
        className="w-full max-w-[460px] bg-white rounded-xl border border-[#E8E8E8] px-7 py-9 sm:px-9"
      >
        <div className="flex flex-col items-center mb-6">
          <LogoMark variant="light" size="lg" />
          <h1 className="text-xl font-bold text-[#191919] mt-4">
            {step === 'form' ? 'Create an account' : 'Verify your email'}
          </h1>
          <p className="text-xs text-[#878787] mt-1 text-center">
            {step === 'form'
              ? 'New self-registrations start as Student accounts with email OTP verification.'
              : `Enter the 6-digit verification code sent to ${pendingEmail}`}
          </p>
        </div>

        {step === 'form' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {policy && policy.allowedDomains.length > 0 && (
              <div className="p-3 rounded-lg bg-[#299D91]/8 border border-[#299D91]/20 text-xs text-[#1E7E74] flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Approved campus domains:{' '}
                  <strong className="font-semibold">
                    {policy.allowedDomains.map((d) => `@${d.replace(/^\./, '')}`).join(', ')}
                  </strong>
                </span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="signup-name" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Amina Tariq"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] placeholder:text-[#9F9F9F] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Campus Email Address
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  policy?.allowedDomains?.length
                    ? `name@${policy.allowedDomains[0].replace(/^\./, '')}`
                    : 'student@campus.edu.pk'
                }
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] placeholder:text-[#9F9F9F] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label htmlFor="signup-dept" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Campus / Department
              </label>
              <input
                id="signup-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Mass IT Campus"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div className="p-3.5 rounded-lg bg-[#F4F5F7] border border-[#E8E8E8] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#191919]">Assigned Role</span>
                <span className="font-semibold text-[#299D91]">Student (Default)</span>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#525256] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={requestStaffApproval}
                  onChange={(e) => setRequestStaffApproval(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-[#299D91] cursor-pointer"
                />
                <span>
                  I am faculty or staff — request <strong>Admin approval</strong> for Staff access
                </span>
              </label>

              {requestStaffApproval && policy?.staffInviteEnabled && (
                <div className="pt-1">
                  <label htmlFor="signup-staff-code" className="block text-[11px] font-semibold text-[#525256] mb-1">
                    Staff Invite Code (optional — skips approval wait)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-[#878787] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-staff-code"
                      type="password"
                      value={staffInviteCode}
                      onChange={(e) => setStaffInviteCode(e.target.value)}
                      placeholder="Enter staff invite code if issued"
                      className="w-full h-9 pl-8 pr-3 rounded-md border border-[#D0D5DD] bg-white text-xs text-[#191919] focus:outline-none focus:border-[#299D91]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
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
              <PasswordRequirements password={password} />
            </div>

            <button
              type="submit"
              disabled={submitting || !passwordEvaluation.valid}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Creating account...' : 'Continue & Send OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            {infoMessage && (
              <div
                className={`p-3 rounded-lg border text-xs font-medium flex items-start gap-2 ${
                  emailDelivered
                    ? 'bg-[#299D91]/10 border-[#299D91]/25 text-[#1E7E74]'
                    : 'bg-[#D97706]/10 border-[#D97706]/25 text-[#B45309]'
                }`}
              >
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
              <label htmlFor="signup-otp" className="block text-xs font-semibold text-[#191919] mb-1.5">
                6-Digit Email OTP
              </label>
              <input
                id="signup-otp"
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
              {submitting ? 'Verifying...' : 'Verify Email & Sign In'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resendCooldown > 0}
                className="font-semibold text-[#299D91] hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
              >
                {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('form');
                  setOtp('');
                  setError('');
                }}
                className="text-[#878787] hover:text-[#191919] cursor-pointer"
              >
                Use another email
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-[#F4F5F7] text-center text-xs text-[#878787]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#299D91] hover:underline">
            Sign in here
          </Link>
        </div>
      </div>
    </div>
  );
};
