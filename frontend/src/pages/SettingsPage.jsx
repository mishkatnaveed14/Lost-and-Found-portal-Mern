import React, { useRef, useState } from 'react';
import { ImagePlus, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authApi, uploadApi } from '../services/endpoints';
import { extractErrorMessage } from '../services/api';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { isSafeHttpUrl } from '../utils/formatters';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { TotpQrBox } from '../components/TotpQrBox';
import { evaluatePasswordRules } from '../utils/passwordRules';

export const SettingsPage = () => {
  const { user, setUserState, syncSessionToken, logoutAllDevices } = useAuth();
  const containerRef = usePageEntrance();
  const avatarInputRef = useRef(null);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  const [tab, setTab] = useState('account');

  // Account fields
  const [name, setName] = useState(user?.name || '');
  const [email] = useState(user?.email || '');
  const [username, setUsername] = useState(user?.username || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [department, setDepartment] = useState(user?.department || 'Mass IT Campus');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [avatarPublicId, setAvatarPublicId] = useState('');

  // Security fields
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [retypePassword, setRetypePassword] = useState('');
  const [securityPhone, setSecurityPhone] = useState(user?.phone || '');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Admin TOTP 2FA management state
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);

  async function handleAvatarUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingAvatar(true);
    try {
      const { data } = await uploadApi.uploadFile(file);
      setAvatarUrl(data.url);
      setAvatarPublicId(data.publicId);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleProfileSave(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSaving(true);
    try {
      const { data } = await authApi.updateProfile({
        name,
        username,
        phone,
        department,
        avatarUrl,
        avatarPublicId,
      });
      setUserState(data.user);
      setFeedback(data.message);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSave(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (!evaluatePasswordRules(newPassword).valid) {
      setError('New password must meet all strength requirements.');
      return;
    }
    if (newPassword !== retypePassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      const { data } = await authApi.updatePassword({
        oldPassword,
        newPassword,
        phone: securityPhone,
      });
      if (data.token) {
        syncSessionToken(data.token, data.user);
      }
      setOldPassword('');
      setNewPassword('');
      setRetypePassword('');
      setFeedback(data.message);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoutAllDevices() {
    setError('');
    setLoggingOutAll(true);
    try {
      await logoutAllDevices();
    } catch (err) {
      setError(extractErrorMessage(err));
      setLoggingOutAll(false);
    }
  }

  async function handleStartTotpSetup() {
    setError('');
    setFeedback('');
    setTotpBusy(true);
    try {
      const { data } = await authApi.setupAdminTotp();
      setTotpSetup(data);
      setTotpCode('');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleEnableTotp(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setTotpBusy(true);
    try {
      const { data } = await authApi.enableAdminTotp(totpCode.trim());
      setUserState(data.user);
      setTotpSetup(null);
      setTotpCode('');
      setFeedback(data.message);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleDisableTotp(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setTotpBusy(true);
    try {
      const { data } = await authApi.disableAdminTotp({
        password: disablePassword,
        code: totpCode.trim(),
      });
      setUserState(data.user);
      setDisablePassword('');
      setTotpCode('');
      setFeedback(data.message);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setTotpBusy(false);
    }
  }

  return (
    <div ref={containerRef}>
      <div
        data-animate="card"
        className="bg-white rounded-xl border border-[#E8E8E8] p-6 sm:p-8 max-w-4xl"
      >
        {/* Tab Bar */}
        <div className="flex items-center gap-8 border-b border-[#E8E8E8] mb-7">
          <button
            type="button"
            onClick={() => {
              setTab('account');
              setFeedback('');
              setError('');
            }}
            className={`pb-3 text-sm font-semibold border-b-2 -mb-[1px] transition-colors cursor-pointer ${
              tab === 'account'
                ? 'text-[#299D91] border-[#299D91]'
                : 'text-[#878787] border-transparent hover:text-[#191919]'
            }`}
          >
            Account
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('security');
              setFeedback('');
              setError('');
            }}
            className={`pb-3 text-sm font-semibold border-b-2 -mb-[1px] transition-colors cursor-pointer ${
              tab === 'security'
                ? 'text-[#299D91] border-[#299D91]'
                : 'text-[#878787] border-transparent hover:text-[#191919]'
            }`}
          >
            Security
          </button>
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
            {error}
          </div>
        )}
        {feedback && (
          <div className="mb-5 p-3 rounded-lg bg-[#299D91]/10 border border-[#299D91]/25 text-xs font-medium text-[#1E7E74]">
            {feedback}
          </div>
        )}

        {tab === 'account' ? (
          <form onSubmit={handleProfileSave} className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-7 space-y-5">
              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1.5">Full name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm text-[#525256] focus:outline-none focus:border-[#299D91]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1.5">Email</label>
                <input
                  type="email"
                  disabled
                  value={email}
                  className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] bg-[#F4F5F7] text-sm text-[#878787]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1.5">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm text-[#525256] focus:outline-none focus:border-[#299D91]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1.5">Phone Number</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 300 0000000"
                    className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm text-[#525256] focus:outline-none focus:border-[#299D91]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1.5">Campus / Dept</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm text-[#525256] focus:outline-none focus:border-[#299D91]"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Updating...' : 'Update Profile'}
                </button>
              </div>
            </div>

            <div className="md:col-span-5">
              <p className="text-xs font-semibold text-[#191919] mb-2">Your Profile Picture</p>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="w-40 h-40 rounded-xl border border-dashed border-[#D0D5DD] hover:border-[#299D91] flex flex-col items-center justify-center gap-2 p-3 text-center transition-colors cursor-pointer overflow-hidden"
              >
                {isSafeHttpUrl(avatarUrl) ? (
                  <img
                    src={avatarUrl}
                    alt="Profile avatar"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-lg"
                  />
                ) : (
                  <>
                    <ImagePlus className="w-7 h-7 text-[#878787]" />
                    <span className="text-xs text-[#878787]">
                      {uploadingAvatar ? 'Uploading...' : 'Upload your photo'}
                    </span>
                  </>
                )}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </div>
          </form>
        ) : (
          <form onSubmit={handlePasswordSave} className="max-w-md space-y-5">
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Old Password</label>
              <input
                type="password"
                required
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm focus:outline-none focus:border-[#299D91]"
              />
              <PasswordRequirements password={newPassword} />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Retype Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={retypePassword}
                onChange={(e) => setRetypePassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Phone Number</label>
              <input
                type="text"
                value={securityPhone}
                onChange={(e) => setSecurityPhone(e.target.value)}
                placeholder="+92 300 0000000"
                className="w-full h-11 px-3.5 rounded-lg border border-[#E8E8E8] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-6 h-11 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        )}

        {tab === 'security' && (
          <div className="mt-8 pt-8 border-t border-[#E8E8E8] max-w-md space-y-3">
            <h3 className="text-sm font-bold text-[#191919]">Sessions &amp; Device Security</h3>
            <p className="text-xs text-[#878787] leading-relaxed">
              Access tokens expire automatically every 30 minutes. If you signed in on a shared campus computer, invalidate every active session and refresh token immediately.
            </p>
            <button
              type="button"
              disabled={loggingOutAll}
              onClick={handleLogoutAllDevices}
              className="inline-flex items-center gap-2 px-4 h-10 rounded-lg border border-[#DC2626]/40 text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{loggingOutAll ? 'Signing out all devices...' : 'Log Out of All Devices'}</span>
            </button>
          </div>
        )}

        {tab === 'security' && user?.role === 'admin' && (
          <div className="mt-8 pt-8 border-t border-[#E8E8E8] max-w-md space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#299D91]" />
                <h3 className="text-sm font-bold text-[#191919]">Admin Authenticator App (2FA)</h3>
              </div>
              <span
                className={`text-xs font-semibold ${
                  user.twoFactorEnabled ? 'text-[#299D91]' : 'text-[#878787]'
                }`}
              >
                {user.twoFactorEnabled ? 'Active' : 'Email OTP Fallback'}
              </span>
            </div>
            <p className="text-xs text-[#878787] leading-relaxed">
              Every administrator sign-in requires 2FA. Link Google Authenticator or Authy for instant offline 6-digit verification codes.
            </p>

            {user.twoFactorEnabled ? (
              <form onSubmit={handleDisableTotp} className="space-y-3 p-4 rounded-xl bg-[#F4F5F7] border border-[#E8E8E8]">
                <p className="text-xs font-semibold text-[#191919]">Disable Authenticator App (switches to Email 2FA)</p>
                <input
                  type="password"
                  required
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-xs focus:outline-none focus:border-[#299D91]"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Current 6-digit Authenticator code"
                  className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white font-mono-data text-xs focus:outline-none focus:border-[#299D91]"
                />
                <button
                  type="submit"
                  disabled={totpBusy}
                  className="px-4 h-9 rounded-lg border border-[#DC2626] text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-white transition-colors cursor-pointer disabled:opacity-60"
                >
                  {totpBusy ? 'Updating...' : 'Switch Back to Email 2FA'}
                </button>
              </form>
            ) : totpSetup ? (
              <form onSubmit={handleEnableTotp} className="space-y-3">
                <TotpQrBox secret={totpSetup.secret} otpauthUri={totpSetup.otpauthUri} />
                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1.5">
                    Enter 6-Digit Code to Activate
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full h-11 px-3.5 rounded-lg border border-[#D0D5DD] font-mono-data text-sm focus:outline-none focus:border-[#299D91]"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={totpBusy || totpCode.length !== 6}
                    className="px-5 h-10 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {totpBusy ? 'Verifying...' : 'Activate Authenticator 2FA'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTotpSetup(null)}
                    className="px-4 h-10 rounded-lg border border-[#E8E8E8] text-xs font-semibold text-[#525256] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                disabled={totpBusy}
                onClick={handleStartTotpSetup}
                className="px-5 h-10 rounded-lg bg-[#191919] hover:bg-[#299D91] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {totpBusy ? 'Preparing...' : 'Set Up Authenticator App'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
