import React, { useEffect, useState } from 'react';
import {
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  claimUniqueUsername,
  isUsernameAvailable,
  normalizeUsername,
  recoverViaOwnerDevice,
  sendPasswordResetForEmail,
  signInWithGoogle,
  signInWithUsernameOrEmail,
  signUpInstagramOrEmail,
  validateUsernameFormat,
} from '../firebase';
import { getOwnerDevicePassSummary, type OwnerDeviceSummary } from '../lib/deviceSecurity';
import type { UserProfile } from '../types';

interface AuthModalProps {
  open: boolean;
  existingUserWithoutUsername?: User | null;
  onClose: () => void;
  onSuccess: (profile: UserProfile | null, notice?: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  existingUserWithoutUsername,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'signup' | 'signin' | 'recover'>('signup');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [trustDevice, setTrustDevice] = useState(true);

  const [ownerDevice, setOwnerDevice] = useState<OwnerDeviceSummary | null>(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'available' | 'taken' | 'invalid'>('idle');
  const [usernameHint, setUsernameHint] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const isClaimOnly = Boolean(existingUserWithoutUsername);

  useEffect(() => {
    if (!open) return;
    setError('');
    setInfoMsg('');
    getOwnerDevicePassSummary().then(setOwnerDevice).catch(() => setOwnerDevice(null));
  }, [open, mode]);

  useEffect(() => {
    const raw = username.trim();
    if (!raw) {
      setUsernameStatus('idle');
      setUsernameHint('');
      return;
    }

    const clean = normalizeUsername(raw);
    const fmtErr = validateUsernameFormat(clean);
    if (fmtErr) {
      setUsernameStatus('invalid');
      setUsernameHint(fmtErr);
      return;
    }

    let cancelled = false;
    setCheckingUsername(true);
    const timer = window.setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(clean);
        if (cancelled) return;
        if (available) {
          setUsernameStatus('available');
          setUsernameHint(`@${clean} is available!`);
        } else {
          setUsernameStatus('taken');
          setUsernameHint(`@${clean} is already taken. Try another.`);
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus('idle');
          setUsernameHint('');
        }
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username]);

  if (!open) return null;

  const handleClaimOnlySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!existingUserWithoutUsername) return;
    setError('');
    setSubmitting(true);
    try {
      const profile = await claimUniqueUsername(
        existingUserWithoutUsername,
        username,
        fullName.trim() || existingUserWithoutUsername.displayName || undefined
      );
      onSuccess(profile, 'Profile ready! Edit your photo & security anytime from your Profile.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim username.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const { profile, verificationSent } = await signUpInstagramOrEmail({
          username,
          password,
          fullName: fullName.trim() || username,
          email: email.trim(),
          trustOwnerDevice: trustDevice,
        });
        const notice = verificationSent
          ? `Welcome @${profile.username}! Verification link sent to ${email.trim()}.`
          : trustDevice
            ? `Welcome @${profile.username}! This browser is saved as your Owner Device.`
            : `Welcome @${profile.username}!`;
        onSuccess(profile, notice);
        onClose();
      } else {
        await signInWithUsernameOrEmail(loginIdentifier, password, trustDevice);
        onSuccess(null, 'Signed in successfully!');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerDeviceRecover = async (resetPasswordToo: boolean) => {
    setError('');
    setInfoMsg('');
    if (resetPasswordToo && newPassword.length < 6) {
      setError('Enter a new password of at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await recoverViaOwnerDevice(resetPasswordToo ? newPassword : undefined);
      setNewPassword('');
      onSuccess(
        null,
        resetPasswordToo
          ? 'Recovered via Owner Device and password updated!'
          : 'Recovered via Owner Device!'
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Owner Device recovery failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      await sendPasswordResetForEmail(loginIdentifier);
      setInfoMsg(`Password reset email sent to ${loginIdentifier.trim()}. Check inbox/Spam.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enter a valid Email ID to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      await signInWithGoogle(trustDevice);
      onSuccess(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={() => {
        if (!isClaimOnly) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 my-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {isClaimOnly
                ? 'Choose Your @Username'
                : mode === 'signup'
                  ? 'Create Student ID'
                  : mode === 'recover'
                    ? 'Recover Account'
                    : 'Sign In to Paper2CBT'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isClaimOnly
                ? 'Pick a unique handle (like shivang779) so classmates can find your public profile.'
                : mode === 'signup'
                  ? 'Create with @username + password — save this as your Owner Device for instant recovery.'
                  : mode === 'recover'
                    ? 'Recover via your saved Owner Device (even without Email) or via Email reset link.'
                    : 'Sign in with @username, Email ID, or your saved Owner Device.'}
            </p>
          </div>
          {!isClaimOnly && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {isClaimOnly ? (
          <form onSubmit={handleClaimOnlySubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Shivang Swaraj"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Unique Username
              </label>
              <div className="relative">
                <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="shivang779"
                  className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  {checkingUsername && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
                  {!checkingUsername && usernameStatus === 'available' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  )}
                  {!checkingUsername &&
                    (usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                      <XCircle className="w-4 h-4 text-rose-500" />
                    )}
                </div>
              </div>
              {usernameHint && (
                <p
                  className={`text-xs font-medium ${
                    usernameStatus === 'available'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {usernameHint}
                </p>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || usernameStatus === 'taken' || usernameStatus === 'invalid' || !username}
              className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Claim Username & Continue'}
            </button>
          </form>
        ) : mode === 'recover' ? (
          <div className="space-y-4">
            {/* Option 1: Owner Device One-Tap Recovery & Password Reset */}
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <Smartphone className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Owner Device Recovery (No Email Needed)
                  </h3>
                  {ownerDevice ? (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      Verified Owner Device found for{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                        {ownerDevice.username ? `@${ownerDevice.username}` : ownerDevice.displayName}
                      </strong>
                      . Recover instantly or set a brand new password below.
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      No Owner Device key saved on this browser yet. Sign in with &ldquo;Trust as Owner Device&rdquo; checked to enable instant device recovery.
                    </p>
                  )}
                </div>
              </div>

              {ownerDevice && (
                <div className="space-y-2.5 pt-1">
                  {ownerDevice.method === 'password' && (
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 6 chars) — optional"
                      className="w-full px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleOwnerDeviceRecover(false)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Unlocking...' : '1-Tap Login Here'}
                    </button>
                    {ownerDevice.method === 'password' && (
                      <button
                        type="button"
                        disabled={submitting || newPassword.length < 6}
                        onClick={() => handleOwnerDeviceRecover(true)}
                        className="flex-1 py-2 px-3 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100/60 dark:hover:bg-emerald-950/50 disabled:opacity-40 cursor-pointer"
                      >
                        Set New Password
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Option 2: Standard Email Reset */}
            <form onSubmit={handleForgotPasswordEmail} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Reset via Linked Email ID (New Devices)
              </div>
              <input
                type="email"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={submitting || !loginIdentifier.includes('@')}
                className="w-full py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                Send Email Reset Link
              </button>
            </form>

            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                {infoMsg}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMode('signin')}
              className="w-full py-2 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              ← Back to Sign In
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer active:scale-[0.98]"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>Continue with Google (Recommended)</span>
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="mx-3 text-xs text-slate-400">or use username &amp; password</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('signup')}
                className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => setMode('signin')}
                className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
            </div>

            {mode === 'signin' && ownerDevice && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleOwnerDeviceRecover(false)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-left hover:border-emerald-500 transition-colors cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      1-Tap Owner Device Login
                    </p>
                    <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 truncate">
                      {ownerDevice.username ? `@${ownerDevice.username}` : ownerDevice.displayName}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                  Unlock →
                </span>
              </button>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {mode === 'signup' ? (
                <>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Shivang Swaraj"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Unique Username
                    </label>
                    <div className="relative">
                      <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                        }
                        placeholder="shivang779"
                        className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        {checkingUsername && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
                        {!checkingUsername && usernameStatus === 'available' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        )}
                        {!checkingUsername &&
                          (usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                            <XCircle className="w-4 h-4 text-rose-500" />
                          )}
                      </div>
                    </div>
                    {usernameHint && (
                      <p
                        className={`text-xs font-medium ${
                          usernameStatus === 'available'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {usernameHint}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Recovery Email (Optional — enables password reset on any device)
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    @Username or Email ID
                  </label>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="shivang779 or you@example.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => setMode('recover')}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Forgot password? / Owner Device
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={trustDevice}
                  onChange={(e) => setTrustDevice(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Save this browser as my trusted Owner Device</span>
              </label>

              {error && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  {infoMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={
                  submitting ||
                  (mode === 'signup' &&
                    (usernameStatus === 'taken' || usernameStatus === 'invalid'))
                }
                className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer active:scale-[0.98] transition-transform"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Sign In'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
