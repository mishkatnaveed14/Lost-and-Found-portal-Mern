import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LogoMark } from '../assets/LogoMark';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { authApi } from '../services/endpoints';
import { extractErrorMessage } from '../services/api';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { evaluatePasswordRules } from '../utils/passwordRules';

export const ForgotPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';
  const containerRef = usePageEntrance();

  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [mode, setMode] = useState(initialToken ? 'reset' : 'request');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleRequest(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const { data } = await authApi.forgotPassword(email);
      setMessage(data.message);
      if (data.previewToken) {
        setToken(data.previewToken);
        setMode('reset');
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!evaluatePasswordRules(newPassword).valid) {
      setError('Please meet all password complexity requirements.');
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await authApi.resetPassword({ token, password: newPassword });
      setMessage(data.message);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div ref={containerRef} className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-4">
      <div
        data-animate="card"
        className="w-full max-w-[420px] bg-white rounded-xl border border-[#E8E8E8] px-7 py-10 sm:px-9"
      >
        <div className="flex flex-col items-center text-center mb-7">
          <LogoMark variant="light" size="lg" />
          <h1 className="text-xl font-bold text-[#191919] mt-5">Forgot Password?</h1>
          <p className="text-xs text-[#878787] mt-1.5 max-w-[260px] leading-relaxed">
            {mode === 'request'
              ? 'Enter your email address to receive the password reset link.'
              : 'Enter your reset token and choose a new password.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-4 p-3 rounded-lg bg-[#299D91]/10 border border-[#299D91]/25 text-xs font-medium text-[#1E7E74]">
            {message}
          </div>
        )}

        {mode === 'request' ? (
          <form onSubmit={handleRequest} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Email Address
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hello@example.com"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] placeholder:text-[#9F9F9F] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Sending...' : 'Password Reset'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            <div>
              <label htmlFor="reset-token" className="block text-xs font-semibold text-[#191919] mb-1.5">
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] font-mono-data text-xs text-[#191919] focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label htmlFor="reset-new-pw" className="block text-xs font-semibold text-[#191919] mb-1.5">
                New Password
              </label>
              <input
                id="reset-new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Strong password (8+ chars)"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm text-[#191919] focus:outline-none focus:border-[#299D91]"
              />
              <PasswordRequirements password={newPassword} />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        <div className="mt-6 text-center">
          <Link to="/login" className="text-xs font-medium text-[#878787] hover:text-[#191919]">
            Back to login
          </Link>
        </div>
      </div>
    </div>
  );
};
