import React, { useState } from 'react';
import { Award, Flame, Shield, Sparkles, X, Zap } from 'lucide-react';
import {
  buyStreakFreezeWithXP,
  computeRankTier,
  MAX_STREAK_FREEZES,
  STREAK_FREEZE_COST_XP,
  type XPStats,
} from '../lib/xpStore';

interface XPModalProps {
  open: boolean;
  stats: XPStats;
  onXPChanged?: (next: XPStats, toastMsg?: string) => void;
  onClose: () => void;
}

export const XPModal: React.FC<XPModalProps> = ({ open, stats, onXPChanged, onClose }) => {
  const [freezeNotice, setFreezeNotice] = useState<string | null>(null);
  if (!open) return null;

  const tier = computeRankTier(stats.totalXp);
  const xpNeeded = Math.max(0, tier.nextLevelXp - tier.currentLevelXp);

  const handleEquipFreeze = () => {
    const res = buyStreakFreezeWithXP();
    if (res.ok) {
      setFreezeNotice(`Freeze Shield equipped (${res.stats.streakFreezes}/${MAX_STREAK_FREEZES})!`);
      onXPChanged?.(res.stats, 'Streak Freeze Shield equipped!');
    } else if (res.reason) {
      setFreezeNotice(res.reason);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top XP Hero */}
        <div className="bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900 p-6 border-b border-amber-200/70 dark:border-slate-800 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close XP summary"
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Zap className="w-8 h-8 fill-white" />
            </div>
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Level {tier.level} · {tier.title}
              </span>
              <h2 className="text-3xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
                {stats.totalXp} XP
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {xpNeeded} XP more to reach Level {tier.level + 1}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            <div className="w-full h-2.5 rounded-full bg-amber-200/70 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-500"
                style={{ width: `${tier.progressPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-amber-800 dark:text-amber-300">
              <span>{tier.currentLevelXp} XP</span>
              <span>{tier.nextLevelXp} XP</span>
            </div>
          </div>
        </div>

        {/* Stats & Streak Freeze Armour */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Today</p>
              <p className="text-lg font-extrabold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                +{stats.todayXp}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                <Flame className="w-3 h-3 text-orange-500" />
                Streak
              </p>
              <p className="text-lg font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
                {stats.streakDays}d
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                <Shield className="w-3 h-3 text-sky-500" />
                Freezes
              </p>
              <p className="text-lg font-extrabold font-mono text-sky-600 dark:text-sky-400 tabular-nums">
                {stats.streakFreezes}/{MAX_STREAK_FREEZES}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-sky-900 dark:text-sky-200 inline-flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-sky-500" />
                Streak Freeze Armour
              </span>
              <button
                type="button"
                disabled={stats.streakFreezes >= MAX_STREAK_FREEZES}
                onClick={handleEquipFreeze}
                className="px-3 py-1 rounded-lg bg-sky-600 text-white font-bold hover:bg-sky-700 disabled:opacity-40 cursor-pointer"
              >
                {stats.streakFreezes >= MAX_STREAK_FREEZES
                  ? 'Max Equipped'
                  : `+1 Shield (${STREAK_FREEZE_COST_XP} XP)`}
              </button>
            </div>
            {freezeNotice && (
              <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">{freezeNotice}</p>
            )}
          </div>

          <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 p-4 flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
            <Award className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Finish mock tests, redeem mistakes in the Revenge Deck, and guard your streak with Freeze Shields to level up faster!
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-sm font-bold hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Keep Grinding!
          </button>
        </div>
      </div>
    </div>
  );
};
