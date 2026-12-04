import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck } from 'lucide-react';
import { LogoMark } from '../assets/LogoMark';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { authApi } from '../services/endpoints';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { evaluatePasswordRules } from '../utils/passwordRules';

export const PrivateAdminPortalPage = () => {
  const { setupAdmin } = useAuth();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [disabled, setDisabled] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    authApi
      .bootstrapStatus()
      .then(({ data }) => {
        if (data.disabled || !data.configured) {
          setDisabled(true);
        }
      })
      .catch(() => setDisabled(true))
      .finally(() => setChecking(false));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!evaluatePasswordRules(password).valid) {
      setError('Admin password must satisfy all complexity requirements.');
      return;
    }
    setSubmitting(true);
    try {
      await setupAdmin({ name, email, password, passcode });
      navigate('/admin');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#191919] flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] bg-white rounded-xl border border-[#E8E8E8] px-7 py-9 sm:px-9">
        <div className="flex flex-col items-center mb-7">
          <LogoMark variant="light" size="lg" />
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#299D91]">
            <ShieldCheck className="w-4 h-4" />
            <span>Confidential Admin Provisioning</span>
          </div>
        </div>

        {checking ? (
          <div className="h-32 rounded-lg bg-[#F4F5F7] animate-pulse" />
        ) : disabled ? (
          <div className="text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-full bg-[#F4F5F7] flex items-center justify-center text-[#525256]">
              <Lock className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#191919]">Admin Bootstrap Locked</p>
            <p className="text-xs text-[#878787] leading-relaxed">
              This initialization endpoint is disabled because an administrator account already exists or production mode is active.
            </p>
            <Link
              to="/login"
              className="inline-flex items-center justify-center w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors"
            >
              Go to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Admin Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Campus Administrator"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@campusgrid.org"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Strong password (8+ chars)"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
              <PasswordRequirements password={password} />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">
                Server Bootstrap Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="ADMIN_BOOTSTRAP_PASSCODE"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Verifying...' : 'Initialize Admin Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
