import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AtSign,
  Award,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import { AVATAR_PRESETS, compressAvatarImageFile, StudentAvatar } from '../data/avatars';
import {
  changeAccountPassword,
  disableTwoFactorAuth,
  enableTwoFactorAuth,
  isInternalAuthEmail,
  isUsernameAvailable,
  normalizeUsername,
  registerThisBrowserAsOwnerDevice,
  reloadAuthUser,
  revokeAllTrustedDevicesForUser,
  triggerRealEmailVerification,
  updateMyProfile,
  validateUsernameFormat,
} from '../firebase';
import { evaluateAllBadges } from '../lib/badgeEngine';
import {
  getOwnerDevicePassSummary,
  type OwnerDeviceSummary,
} from '../lib/deviceSecurity';
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateBase32Secret,
  hashRecoveryCode,
  verifyTotpCode,
} from '../lib/totp';
import type { XPStats } from '../lib/xpStore';
import type { PublicProfile, TestAttemptRecord, UserProfile } from '../types';

interface PublicStudentModalProps {
  profile: PublicProfile | null;
  onClose: () => void;
}

/**
 * Strictly displays ONLY Full Name, @username, and Circle Photo/Avatar
 * when another student visits a profile (no phone, email, address, or private info).
 */
export const PublicStudentModal: React.FC<PublicStudentModalProps> = ({ profile, onClose }) => {
  if (!profile) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-5 shadow-xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close student profile"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="pt-2 flex flex-col items-center gap-3">
          <div className="p-1 rounded-full bg-gradient-to-br from-blue-500 to-emerald-500">
            <StudentAvatar
              photoURL={profile.photoURL}
              avatarId={profile.avatarId}
              displayName={profile.displayName}
              size="xl"
              className="border-4 border-white dark:border-slate-900"
            />
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {profile.displayName}
            </h2>
            {profile.username && (
              <p className="text-sm font-mono font-semibold text-blue-600 dark:text-blue-400">
                @{profile.username}
              </p>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Student Public Card · Personal details stay private
        </p>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-sm font-semibold hover:opacity-90 cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
};

interface MyProfileModalProps {
  open: boolean;
  initialTab?: 'edit' | 'badges' | 'security';
  user: User | null;
  profile: UserProfile | null;
  attempts: TestAttemptRecord[];
  xpStats: XPStats;
  onClose: () => void;
  onProfileUpdated: (updated: UserProfile) => void;
  onSignOut: () => void;
}

export const MyProfileModal: React.FC<MyProfileModalProps> = ({
  open,
  initialTab = 'edit',
  user,
  profile,
  attempts,
  xpStats,
  onClose,
  onProfileUpdated,
  onSignOut,
}) => {
  const [tab, setTab] = useState<'edit' | 'badges' | 'security'>(initialTab);
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [avatarId, setAvatarId] = useState('focus_cat');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [targetExam, setTargetExam] = useState('');
  const [verifyEmailInput, setVerifyEmailInput] = useState('');

  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'available' | 'taken' | 'invalid'>('idle');
  const [usernameHint, setUsernameHint] = useState('');

  const [saving, setSaving] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Security Tab state
  const [ownerDeviceSummary, setOwnerDeviceSummary] = useState<OwnerDeviceSummary | null>(null);
  const [trustPasswordInput, setTrustPasswordInput] = useState('');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [secFeedback, setSecFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 2FA Setup Wizard state
  const [setup2FASecret, setSetup2FASecret] = useState('');
  const [setup2FAQrUrl, setSetup2FAQrUrl] = useState('');
  const [setup2FACode, setSetup2FACode] = useState('');
  const [setup2FATrustDevice, setSetup2FATrustDevice] = useState(true);
  const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackups, setCopiedBackups] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setFeedback(null);
    setSecFeedback(null);
    setSetup2FASecret('');
    setSetup2FAQrUrl('');
    setSetup2FACode('');
    setGeneratedBackupCodes([]);
    setCurrentPwd('');
    setNewPwd('');
    setConfirmPwd('');
    setTrustPasswordInput('');

    setDisplayName(profile?.displayName || user?.displayName || '');
    setUsername(profile?.username || '');
    setPhotoURL(profile?.photoURL || '');
    setAvatarId(profile?.avatarId || 'focus_cat');
    setPhone(profile?.phone || '');
    setAddress(profile?.address || '');
    setTargetExam(profile?.targetExam || '');
    const realEmail = user?.email && !isInternalAuthEmail(user.email) ? user.email : '';
    setVerifyEmailInput(realEmail);
    setEmailVerifiedState(Boolean(user?.emailVerified && realEmail));
    getOwnerDevicePassSummary().then(setOwnerDeviceSummary).catch(() => setOwnerDeviceSummary(null));
  }, [open, initialTab, profile, user]);

  useEffect(() => {
    if (!open || !username.trim()) {
      setUsernameStatus('idle');
      setUsernameHint('');
      return;
    }
    const clean = normalizeUsername(username);
    if (clean === profile?.username) {
      setUsernameStatus('available');
      setUsernameHint('Current username');
      return;
    }
    const fmt = validateUsernameFormat(clean);
    if (fmt) {
      setUsernameStatus('invalid');
      setUsernameHint(fmt);
      return;
    }
    let cancelled = false;
    setCheckingUsername(true);
    const timer = window.setTimeout(async () => {
      try {
        const ok = await isUsernameAvailable(clean);
        if (cancelled) return;
        setUsernameStatus(ok ? 'available' : 'taken');
        setUsernameHint(ok ? `@${clean} is available!` : `@${clean} is already taken.`);
      } catch {
        if (!cancelled) setUsernameStatus('idle');
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, open, profile?.username]);

  const evaluatedBadges = useMemo(
    () => evaluateAllBadges({ attempts, xpStats }),
    [attempts, xpStats]
  );

  const unlockedCount = useMemo(
    () => evaluatedBadges.filter((b) => b.progress.unlocked).length,
    [evaluatedBadges]
  );

  const visibleBadges = useMemo(() => {
    if (badgeFilter === 'unlocked') return evaluatedBadges.filter((b) => b.progress.unlocked);
    if (badgeFilter === 'locked') return evaluatedBadges.filter((b) => !b.progress.unlocked);
    return evaluatedBadges;
  }, [evaluatedBadges, badgeFilter]);

  if (!open) return null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const compressed = await compressAvatarImageFile(file);
      setPhotoURL(compressed);
      setFeedback({ type: 'ok', text: 'Photo ready! Tap Save Changes to update your circle avatar.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to upload photo.' });
    }
    e.target.value = '';
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFeedback(null);
    setSaving(true);
    try {
      const updated = await updateMyProfile(user, {
        displayName,
        username,
        photoURL,
        avatarId,
        phone,
        address,
        targetExam,
      });
      onProfileUpdated(updated);
      setFeedback({ type: 'ok', text: 'Profile saved & synced! Only Name, @username, and Photo are public.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSendEmailVerification = async () => {
    setFeedback(null);
    setVerifyingEmail(true);
    try {
      const msg = await triggerRealEmailVerification(verifyEmailInput);
      setFeedback({ type: 'ok', text: msg });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send verification link.',
      });
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerifyingEmail(true);
    setFeedback(null);
    try {
      const reloaded = await reloadAuthUser();
      const realEmail = reloaded?.email && !isInternalAuthEmail(reloaded.email) ? reloaded.email : '';
      const verified = Boolean(reloaded?.emailVerified && realEmail);
      setEmailVerifiedState(verified);
      setFeedback({
        type: verified ? 'ok' : 'err',
        text: verified
          ? 'Email verified! Your account email is now confirmed.'
          : 'Not verified yet — open the link we sent to your email inbox first.',
      });
    } finally {
      setVerifyingEmail(false);
    }
  };

  const usesPasswordAuth = Boolean(
    user?.providerData.some((p) => p.providerId === 'password')
  );
  const isCurrentDeviceOwner = Boolean(user && ownerDeviceSummary?.uid === user.uid);

  const handleSaveAsOwnerDevice = async () => {
    if (!user) return;
    setSecFeedback(null);
    setSecBusy(true);
    try {
      const nextTrusted = await registerThisBrowserAsOwnerDevice(
        user,
        usesPasswordAuth ? trustPasswordInput : undefined
      );
      const refreshedSummary = await getOwnerDevicePassSummary();
      setOwnerDeviceSummary(refreshedSummary);
      setTrustPasswordInput('');
      if (profile) {
        onProfileUpdated({ ...profile, trustedDeviceIds: nextTrusted });
      }
      setSecFeedback({
        type: 'ok',
        text: 'This browser is now saved as your Owner Device for 1-tap login & password recovery!',
      });
    } catch (err) {
      setSecFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save Owner Device.',
      });
    } finally {
      setSecBusy(false);
    }
  };

  const handleRevokeDevices = async () => {
    if (!user) return;
    setSecFeedback(null);
    setSecBusy(true);
    try {
      await revokeAllTrustedDevicesForUser(user.uid);
      setOwnerDeviceSummary(null);
      if (profile) {
        onProfileUpdated({ ...profile, trustedDeviceIds: [] });
      }
      setSecFeedback({
        type: 'ok',
        text: 'All trusted Owner Devices revoked. New logins will require password + 2FA (if enabled).',
      });
    } catch (err) {
      setSecFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to revoke trusted devices.',
      });
    } finally {
      setSecBusy(false);
    }
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecFeedback(null);
    if (newPwd.length < 6) {
      setSecFeedback({ type: 'err', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setSecFeedback({ type: 'err', text: 'New password and confirm password do not match.' });
      return;
    }
    setSecBusy(true);
    try {
      await changeAccountPassword({ currentPassword: currentPwd, newPassword: newPwd });
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setSecFeedback({
        type: 'ok',
        text: 'Password updated! Your Owner Device key was refreshed automatically.',
      });
    } catch (err) {
      setSecFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to change password.',
      });
    } finally {
      setSecBusy(false);
    }
  };

  const handleStart2FASetup = async () => {
    setSecFeedback(null);
    const secret = generateBase32Secret(20);
    const label = profile?.username ? `@${profile.username}` : profile?.displayName || 'Student';
    const uri = buildOtpAuthUri(secret, label);
    const qrDataUrl = await QRCode.toDataURL(uri, {
      width: 180,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
    setSetup2FASecret(secret);
    setSetup2FAQrUrl(qrDataUrl);
    setSetup2FACode('');
    setGeneratedBackupCodes([]);
  };

  const handleConfirmEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !setup2FASecret) return;
    setSecFeedback(null);
    setSecBusy(true);
    try {
      const valid = await verifyTotpCode(setup2FASecret, setup2FACode);
      if (!valid) {
        throw new Error('Code did not match. Scan the QR in Google Authenticator / Authy and enter the 6-digit code.');
      }
      const rawCodes = generateBackupCodes(6);
      const hashes = await Promise.all(rawCodes.map((c) => hashRecoveryCode(user.uid, c)));
      const nextTrusted = await enableTwoFactorAuth({
        uid: user.uid,
        secret: setup2FASecret,
        backupHashes: hashes,
        trustCurrentDevice: setup2FATrustDevice,
        existingTrustedIds: profile.trustedDeviceIds,
      });

      setGeneratedBackupCodes(rawCodes);
      setSetup2FASecret('');
      setSetup2FAQrUrl('');
      setSetup2FACode('');
      onProfileUpdated({
        ...profile,
        twoFactorEnabled: true,
        twoFactorSecret: setup2FASecret,
        twoFactorBackupHashes: hashes,
        trustedDeviceIds: nextTrusted,
      });
      setSecFeedback({
        type: 'ok',
        text: '2-Step Verification enabled! Save your 6 backup codes below right now.',
      });
    } catch (err) {
      setSecFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to enable 2-Step Verification.',
      });
    } finally {
      setSecBusy(false);
    }
  };

  const handleDisable2FA = async () => {
    if (!user || !profile) return;
    setSecFeedback(null);
    setSecBusy(true);
    try {
      await disableTwoFactorAuth(user.uid);
      setGeneratedBackupCodes([]);
      onProfileUpdated({
        ...profile,
        twoFactorEnabled: false,
        twoFactorSecret: '',
        twoFactorBackupHashes: [],
      });
      setSecFeedback({ type: 'ok', text: '2-Step Verification turned off.' });
    } catch (err) {
      setSecFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to turn off 2-Step Verification.',
      });
    } finally {
      setSecBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <StudentAvatar
              photoURL={photoURL}
              avatarId={avatarId}
              displayName={displayName || 'Aspirant'}
              size="md"
            />
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                {displayName || 'Your Aspirant Profile'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {username ? `@${username} · ` : ''}
                {unlockedCount}/{evaluatedBadges.length} Badges · {xpStats.streakDays}d Streak
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs: Edit Profile, Gen-Z Badges, Security */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                tab === 'edit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Profile
            </button>
            <button
              type="button"
              onClick={() => setTab('badges')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                tab === 'badges'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-amber-500" />
              Badges ({unlockedCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('security')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                tab === 'security'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Security
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 max-h-[72vh] overflow-y-auto space-y-5">
          {tab === 'edit' ? (
            !user ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Sign in to edit your profile, reserve your `@username`, and sync across devices.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-5">
                {/* Circle Photo + Cute Avatar Selector */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <StudentAvatar
                        photoURL={photoURL}
                        avatarId={avatarId}
                        displayName={displayName || 'Aspirant'}
                        size="lg"
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Public Photo or Avatar
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Shown alongside your Name &amp; @username.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Upload Photo
                      </button>
                      {photoURL && (
                        <button
                          type="button"
                          onClick={() => setPhotoURL('')}
                          className="px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                      Or pick a Gen-Z study avatar:
                    </p>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {AVATAR_PRESETS.map((av) => {
                        const selected = !photoURL.startsWith('data:image/') && avatarId === av.id;
                        return (
                          <button
                            key={av.id}
                            type="button"
                            onClick={() => {
                              setPhotoURL('');
                              setAvatarId(av.id);
                            }}
                            title={av.label}
                            className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border shrink-0 cursor-pointer transition-all ${
                              selected
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                                : 'border-transparent hover:bg-white dark:hover:bg-slate-800'
                            }`}
                          >
                            <div
                              className={`w-10 h-10 rounded-full bg-gradient-to-br ${av.bgClass} p-1`}
                            >
                              {av.renderSvg()}
                            </div>
                            <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                              {av.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Public Fields: Full Name & @Username */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Full Name (Public)
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Shivang Swaraj"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      @Username (Public)
                    </label>
                    <div className="relative">
                      <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        maxLength={30}
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                        }
                        placeholder="shivang779"
                        className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white"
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
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{usernameHint}</p>
                    )}
                  </div>
                </div>

                {/* Private Fields (Hidden from other students!) */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Private Details (Only visible to you — hidden from other students)
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          maxLength={20}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98XXXXXXXX"
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Target Exam
                      </label>
                      <div className="relative">
                        <Target className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          maxLength={60}
                          value={targetExam}
                          onChange={(e) => setTargetExam(e.target.value)}
                          placeholder="JEE / NEET / SSC / Boards"
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Address / City
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        maxLength={200}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Patna, Bihar"
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Email Link & Real Verification */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5" />
                        Email Verification
                      </label>
                      <span
                        className={`text-[11px] font-bold ${
                          emailVerifiedState
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {emailVerifiedState ? 'Verified' : 'Unverified'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="email"
                        value={verifyEmailInput}
                        onChange={(e) => setVerifyEmailInput(e.target.value)}
                        placeholder="Link or verify your Email ID"
                        className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                      {!emailVerifiedState && (
                        <>
                          <button
                            type="button"
                            disabled={verifyingEmail || !verifyEmailInput.includes('@')}
                            onClick={handleSendEmailVerification}
                            className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                          >
                            {verifyingEmail ? 'Sending...' : 'Send Code/Link'}
                          </button>
                          <button
                            type="button"
                            disabled={verifyingEmail}
                            onClick={handleRefreshVerification}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Check
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {feedback && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                      feedback.type === 'ok'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>

                  <button
                    type="submit"
                    disabled={saving || usernameStatus === 'taken' || usernameStatus === 'invalid'}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )
          ) : tab === 'badges' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <Flame className="w-4 h-4 text-orange-500" />
                  <span>
                    Unlocked <strong className="font-mono">{unlockedCount}</strong> of{' '}
                    <strong className="font-mono">{evaluatedBadges.length}</strong> Gen-Z Badges
                  </span>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                  {(['all', 'unlocked', 'locked'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setBadgeFilter(f)}
                      className={`px-3 py-1 rounded-lg capitalize cursor-pointer ${
                        badgeFilter === f
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleBadges.map(({ badge, progress }) => {
                  const pct = Math.min(
                    100,
                    Math.round((progress.current / Math.max(1, progress.target)) * 100)
                  );
                  return (
                    <div
                      key={badge.id}
                      className={`rounded-2xl border p-4 space-y-2.5 transition-opacity ${
                        progress.unlocked
                          ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/15'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 opacity-80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              progress.unlocked
                                ? `bg-gradient-to-br ${badge.accentGradient} text-white`
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {progress.unlocked ? (
                              <Sparkles className="w-5 h-5" />
                            ) : (
                              <Lock className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {badge.title}
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {badge.category} · {badge.rarity}
                            </p>
                          </div>
                        </div>
                        {progress.unlocked && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-1" />
                        )}
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {badge.tagline}
                      </p>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{badge.requirement}</span>
                          <span className="font-mono font-bold tabular-nums">
                            {progress.current}/{progress.target}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              progress.unlocked
                                ? `bg-gradient-to-r ${badge.accentGradient}`
                                : 'bg-slate-400 dark:bg-slate-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : !user ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Sign in to manage Owner Device recovery, Password changes, and 2-Step Verification.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* 1. Owner Device Recovery Section */}
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Smartphone className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Owner Device Recovery
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {isCurrentDeviceOwner
                          ? 'This browser is verified as your Owner Device. You can recover your account & reset password here even without Email.'
                          : 'Save this browser as your Owner Device so you never lose your @username account if you forget your password.'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      isCurrentDeviceOwner
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isCurrentDeviceOwner ? 'Trusted' : 'Not Saved'}
                  </span>
                </div>

                {!isCurrentDeviceOwner && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {usesPasswordAuth && (
                      <input
                        type="password"
                        value={trustPasswordInput}
                        onChange={(e) => setTrustPasswordInput(e.target.value)}
                        placeholder="Confirm password to lock Owner Device"
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                      />
                    )}
                    <button
                      type="button"
                      disabled={secBusy || (usesPasswordAuth && trustPasswordInput.length < 6)}
                      onClick={handleSaveAsOwnerDevice}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                    >
                      Save This as Owner Device
                    </button>
                  </div>
                )}

                {(isCurrentDeviceOwner || (profile?.trustedDeviceIds?.length || 0) > 0) && (
                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Active trusted browsers:{' '}
                      <strong className="font-mono">{profile?.trustedDeviceIds?.length || 1}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={secBusy}
                      onClick={handleRevokeDevices}
                      className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Revoke All Trusted Devices
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Change Password */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                  <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Change Password
                </div>

                {!usesPasswordAuth ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    You signed in via Google, so your login password is protected by Google Security.
                  </p>
                ) : (
                  <form onSubmit={handlePasswordChangeSubmit} className="space-y-2.5">
                    <input
                      type="password"
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                      placeholder={
                        isCurrentDeviceOwner
                          ? 'Current password (optional on Owner Device)'
                          : 'Current password'
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder="New password (min 6 chars)"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={confirmPwd}
                        onChange={(e) => setConfirmPwd(e.target.value)}
                        placeholder="Confirm new password"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={secBusy || newPwd.length < 6}
                      className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    >
                      Update Password
                    </button>
                  </form>
                )}
              </div>

              {/* 3. 2-Step Verification (TOTP Authenticator App + Backup Codes) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {profile?.twoFactorEnabled ? (
                      <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        2-Step Verification (Authenticator App)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Protect your account with Google Authenticator / Authy 6-digit codes on unrecognized browsers.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      profile?.twoFactorEnabled
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {profile?.twoFactorEnabled ? 'Enabled' : 'Off'}
                  </span>
                </div>

                {generatedBackupCodes.length > 0 && (
                  <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                        Save These 6 Single-Use Backup Codes Now!
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(generatedBackupCodes.join('\n')).catch(() => undefined);
                          setCopiedBackups(true);
                          window.setTimeout(() => setCopiedBackups(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {copiedBackups ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedBackups ? 'Copied' : 'Copy All'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {generatedBackupCodes.map((c) => (
                        <code
                          key={c}
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 font-mono text-xs font-bold text-center text-slate-900 dark:text-white"
                        >
                          {c}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                {profile?.twoFactorEnabled ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Backup codes remaining:{' '}
                      <strong className="font-mono">
                        {profile.twoFactorBackupHashes?.length ?? 0}
                      </strong>
                    </span>
                    <button
                      type="button"
                      disabled={secBusy}
                      onClick={handleDisable2FA}
                      className="px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      Disable 2-Step Verification
                    </button>
                  </div>
                ) : setup2FASecret ? (
                  <form onSubmit={handleConfirmEnable2FA} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      {setup2FAQrUrl && (
                        <img
                          src={setup2FAQrUrl}
                          alt="Scan QR in Authenticator App"
                          className="w-36 h-36 rounded-2xl border border-slate-200 bg-white p-1.5 shrink-0"
                        />
                      )}
                      <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 flex-1">
                        <p className="font-bold text-slate-900 dark:text-white">
                          1. Scan QR in Google Authenticator or Authy
                        </p>
                        <p>Or enter this setup key manually:</p>
                        <div className="flex items-center gap-2">
                          <code className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px] break-all text-slate-900 dark:text-white">
                            {setup2FASecret}
                          </code>
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(setup2FASecret).catch(() => undefined);
                              setCopiedSecret(true);
                              window.setTimeout(() => setCopiedSecret(false), 1800);
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                            aria-label="Copy setup key"
                          >
                            {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={setup2FATrustDevice}
                        onChange={(e) => setSetup2FATrustDevice(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Keep this Owner Device trusted (skip 2-step prompt here for 30 days)</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={setup2FACode}
                        onChange={(e) => setSetup2FACode(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 6-digit code from app"
                        className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-sm tracking-widest text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={secBusy || setup2FACode.length !== 6}
                        className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                      >
                        Verify &amp; Enable
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetup2FASecret('');
                          setSetup2FAQrUrl('');
                        }}
                        className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={handleStart2FASetup}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
                  >
                    Set Up 2-Step Verification
                  </button>
                )}
              </div>

              {secFeedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                    secFeedback.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {secFeedback.text}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
