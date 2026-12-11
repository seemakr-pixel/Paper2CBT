import React, { useState } from 'react';
import { KeyRound, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { consumeTwoFactorBackupCode, trustCurrentDeviceFor2FA } from '../firebase';
import { hashRecoveryCode, verifyTotpCode } from '../lib/totp';
import type { UserProfile } from '../types';

interface TwoFactorModalProps {
  open: boolean;
  profile: UserProfile | null;
  onVerified: (updatedTrustedIds?: string[], updatedBackupHashes?: string[]) => void;
  onCancelSignOut: () => void;
}

export const TwoFactorModal: React.FC<TwoFactorModalProps> = ({
  open,
  profile,
  onVerified,
  onCancelSignOut,
}) => {
  const [useBackupMode, setUseBackupMode] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [trustThisDevice, setTrustThisDevice] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  if (!open || !profile) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setVerifying(true);
    try {
      let nextBackupHashes: string[] | undefined;

      if (useBackupMode) {
        const candidateHash = await hashRecoveryCode(profile.uid, codeInput);
        const storedHashes = profile.twoFactorBackupHashes || [];
        if (!storedHashes.includes(candidateHash)) {
          throw new Error('Invalid or already-used Backup Recovery Code.');
        }
        nextBackupHashes = await consumeTwoFactorBackupCode(
          profile.uid,
          candidateHash,
          storedHashes
        );
      } else {
        const ok = await verifyTotpCode(profile.twoFactorSecret || '', codeInput);
        if (!ok) {
          throw new Error('Incorrect 6-digit Authenticator code. Check your app clock & try again.');
        }
      }

      let nextTrustedIds: string[] | undefined;
      if (trustThisDevice) {
        nextTrustedIds = await trustCurrentDeviceFor2FA(profile.uid, profile.trustedDeviceIds);
      }

      setCodeInput('');
      onVerified(nextTrustedIds, nextBackupHashes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              2-Step Verification
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Unrecognized browser for{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {profile.username ? `@${profile.username}` : profile.displayName}
              </span>
              . Enter your code to unlock.
            </p>
          </div>
        </div>

        <form onSubmit={handleVerify} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {useBackupMode ? '8-Digit Backup Recovery Code' : '6-Digit Authenticator Code'}
            </label>
            <div className="relative">
              {useBackupMode ? (
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              ) : (
                <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              )}
              <input
                type="text"
                autoFocus
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder={useBackupMode ? 'P2C-4812-9073' : '123456'}
                className="w-full pl-9 pr-3 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={trustThisDevice}
              onChange={(e) => setTrustThisDevice(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Trust this Owner Device for 30 days (skip code next time here)</span>
          </label>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || !codeInput.trim()}
            className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer active:scale-[0.98] transition-transform"
          >
            {verifying ? 'Verifying...' : 'Verify & Unlock'}
          </button>
        </form>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => {
              setUseBackupMode((m) => !m);
              setCodeInput('');
              setError('');
            }}
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {useBackupMode ? 'Use Authenticator App Code' : 'Lost phone? Use Backup Code'}
          </button>

          <button
            type="button"
            onClick={onCancelSignOut}
            className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
