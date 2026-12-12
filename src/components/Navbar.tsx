import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookmarkCheck,
  CalendarCheck2,
  Download,
  FilePlus2,
  Moon,
  Sparkles,
  Sun,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react';
import { StudentAvatar } from '../data/avatars';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { computeRankTier } from '../lib/xpStore';
import type { UserProfile } from '../types';

export type AppTab = 'create' | 'planner' | 'saved' | 'leaderboard' | 'about';

interface NavbarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  user: User | null;
  profile: UserProfile | null;
  totalXp: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenXPModal: () => void;
  onOpenProfile: () => void;
  onSignIn: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  user,
  profile,
  totalXp,
  theme,
  onToggleTheme,
  onOpenXPModal,
  onOpenProfile,
  onSignIn,
}) => {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const navItems: Array<{
    id: AppTab;
    label: string;
    mobileLabel: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'create', label: 'Create Test', mobileLabel: 'Create', icon: FilePlus2 },
    { id: 'planner', label: 'Planner', mobileLabel: 'Planner', icon: CalendarCheck2 },
    { id: 'saved', label: 'Saved', mobileLabel: 'Saved', icon: BookmarkCheck },
    { id: 'leaderboard', label: 'Leaderboard', mobileLabel: 'Rank', icon: Trophy },
    { id: 'about', label: 'More', mobileLabel: 'More', icon: Sparkles },
  ];

  const accountName = profile?.username
    ? `@${profile.username}`
    : profile?.displayName || (user?.displayName || 'Profile').split(' ')[0];

  const tier = computeRankTier(totalXp);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onSelectTab('create')}
              className="text-base sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap cursor-pointer active:scale-[0.98] transition-transform"
            >
              Paper2CBT
            </button>
            {!isOnline && (
              <span
                title="Offline Mode Active"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-[10px] font-bold text-amber-700 dark:text-amber-300"
              >
                <WifiOff className="w-3 h-3" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Compact Right Controls: Install + Theme + XP + Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                title="Install Paper2CBT App"
                aria-label="Install Paper2CBT App"
                className="inline-flex items-center justify-center gap-1 p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap cursor-pointer active:scale-[0.97]"
              >
                <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden lg:inline">Install</span>
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                title="Install on iPhone"
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Install on iPhone"
              >
                <Download className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              className="p-2 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-blue-500 transition-colors cursor-pointer active:scale-[0.96]"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-blue-600" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenXPModal}
              title={`Level ${tier.level} (${tier.title}) · View your Rank XP`}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border border-amber-300/90 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:border-amber-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.97]"
            >
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
              <span className="font-mono text-xs font-extrabold tabular-nums">
                {totalXp}
              </span>
              <span className="hidden sm:inline font-mono text-[11px] font-bold">XP</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={onOpenProfile}
                title="Open Profile, Badges & Security"
                className="inline-flex items-center gap-1.5 pl-1 pr-2 sm:pr-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[110px] sm:max-w-[175px] active:scale-[0.97]"
              >
                <StudentAvatar
                  photoURL={profile?.photoURL || user.photoURL || undefined}
                  avatarId={profile?.avatarId}
                  displayName={profile?.displayName || user.displayName || 'Aspirant'}
                  size="xs"
                />
                <span className="truncate hidden sm:inline">{accountName}</span>
                <span className="truncate sm:hidden text-[11px]">
                  {profile?.username ? `@${profile.username}` : 'Me'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.97]"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Gen-Z Sticky Bottom Dock on Mobile (< md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-15 px-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className={`px-3 py-1 rounded-full transition-colors ${
                    active ? 'bg-blue-50 dark:bg-blue-950/60' : ''
                  }`}
                >
                  <Icon className="w-4.5 h-4.5" />
                </span>
                <span className="text-[10px] font-bold tracking-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Install Paper2CBT on iPhone
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              1. Tap the <strong>Share</strong> icon in Safari at the bottom of your screen.
              <br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
