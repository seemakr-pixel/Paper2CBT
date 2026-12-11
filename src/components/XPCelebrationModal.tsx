import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Flame, Sparkles, Trophy, X, Zap } from 'lucide-react';
import { computeRankTier } from '../lib/xpStore';

interface XPCelebrationModalProps {
  open: boolean;
  earnedXp: number;
  totalXp: number;
  streakDays: number;
  accuracyPercent: number;
  onClose: () => void;
}

const CONFETTI_SPOTS = [
  { x: -110, y: -70, color: 'bg-amber-400', delay: 0.05 },
  { x: 115, y: -65, color: 'bg-emerald-400', delay: 0.08 },
  { x: -85, y: 75, color: 'bg-blue-400', delay: 0.12 },
  { x: 95, y: 80, color: 'bg-rose-400', delay: 0.1 },
  { x: 0, y: -95, color: 'bg-yellow-300', delay: 0.06 },
  { x: -130, y: 5, color: 'bg-indigo-400', delay: 0.14 },
  { x: 130, y: 10, color: 'bg-orange-400', delay: 0.11 },
];

export const XPCelebrationModal: React.FC<XPCelebrationModalProps> = ({
  open,
  earnedXp,
  totalXp,
  streakDays,
  accuracyPercent,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (!open) return null;

  const tier = computeRankTier(totalXp);

  const cheerLine =
    earnedXp >= 80
      ? 'Absolute beast mode today! Keep stacking these streaks.'
      : earnedXp >= 30
        ? 'Solid grind! Every test pushes your rank higher.'
        : 'Test analyzed & streak locked in — consistency always wins!';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.88, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/70 overflow-hidden shadow-2xl text-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close celebration"
          className="absolute top-4 right-4 z-10 p-1.5 rounded-lg text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Cute Animated Hero Top */}
        <div className="relative bg-gradient-to-br from-amber-50 via-orange-50 to-emerald-50 dark:from-amber-950/45 dark:via-slate-900 dark:to-emerald-950/30 px-6 pt-9 pb-7 border-b border-amber-100 dark:border-slate-800">
          {/* Confetti Particles */}
          {!prefersReducedMotion &&
            CONFETTI_SPOTS.map((c, idx) => (
              <motion.span
                key={idx}
                initial={{ opacity: 1, x: 0, y: 0, scale: 0.4 }}
                animate={{ opacity: [1, 1, 0], x: c.x, y: c.y, scale: [0.6, 1.1, 0.8] }}
                transition={{ duration: 1.3, delay: c.delay, ease: 'easeOut' }}
                className={`pointer-events-none absolute left-1/2 top-20 w-2.5 h-2.5 rounded-full ${c.color}`}
              />
            ))}

          {/* Cute Smiling Trophy / Star Buddy */}
          <motion.div
            initial={prefersReducedMotion ? false : { scale: 0.5, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            className="mx-auto w-24 h-24 mb-4 flex items-center justify-center"
          >
            <svg viewBox="0 0 110 110" className="w-full h-full" fill="none" aria-hidden="true">
              <circle cx="55" cy="55" r="46" className="fill-amber-200/70 dark:fill-amber-900/40" />
              <circle cx="55" cy="55" r="36" className="fill-amber-400" />
              {/* Cute happy eyes & smile */}
              <circle cx="44" cy="50" r="3.2" className="fill-slate-900" />
              <circle cx="66" cy="50" r="3.2" className="fill-slate-900" />
              <circle cx="38" cy="56" r="4" className="fill-rose-400/60" />
              <circle cx="72" cy="56" r="4" className="fill-rose-400/60" />
              <path
                d="M45 60C48.5 66 61.5 66 65 60"
                stroke="#0F172A"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              {/* Little crown / sparkle badge */}
              <path
                d="M42 26L48 16L55 24L62 16L68 26H42Z"
                className="fill-orange-500"
              />
            </svg>
          </motion.div>

          <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <Sparkles className="w-4 h-4" />
            Assessment Unlocked!
          </p>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-1">
            Congratulations!
          </h2>

          <motion.div
            initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.15, duration: 0.35 }}
            className="mt-3 inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md"
          >
            <Zap className="w-5 h-5 fill-white shrink-0" />
            <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums">
              {earnedXp > 0 ? `You got +${earnedXp} XP!` : 'XP Bank Updated!'}
            </span>
          </motion.div>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-3 max-w-xs mx-auto">
            {cheerLine}
          </p>
        </div>

        {/* Clean Level & Streak Summary */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Rank</p>
              <p className="text-sm sm:text-base font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                Lv.{tier.level} {tier.title}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                <Flame className="w-3 h-3 text-orange-500" />
                Streak
              </p>
              <p className="text-sm sm:text-base font-extrabold font-mono text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {streakDays}d
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Accuracy</p>
              <p className="text-sm sm:text-base font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                {accuracyPercent}%
              </p>
            </div>
          </div>

          <div className="space-y-1.5 text-left">
            <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span>Total Bank: {totalXp} XP</span>
              <span>{tier.progressPercent}% to Lv.{tier.level + 1}</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${tier.progressPercent}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trophy className="w-4 h-4" />
            See Full Scorecard &amp; Analytics
          </button>
        </div>
      </motion.div>
    </div>
  );
};
