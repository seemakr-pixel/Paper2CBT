import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Flame, Pause, Play, Sparkles } from 'lucide-react';
import type { QuoteDrop } from '../data/quotesAndDrops';

interface AnimatedQuoteDeckProps {
  quotes: QuoteDrop[];
  /** Hold time in ms AFTER typing animation completes (slow & readable by default) */
  holdMs?: number;
  variant?: 'amber' | 'indigo';
}

export const AnimatedQuoteDeck: React.FC<AnimatedQuoteDeckProps> = ({
  quotes,
  holdMs = 12500,
  variant = 'amber',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [typedLength, setTypedLength] = useState(0);
  const [reactions, setReactions] = useState<{ fire: number; bolt: number; laugh: number }>({
    fire: 0,
    bolt: 0,
    laugh: 0,
  });
  const [activeBurst, setActiveBurst] = useState<'fire' | 'bolt' | 'laugh' | null>(null);

  const safeQuotes = quotes.length > 0 ? quotes : [];
  const safeIndex = index % Math.max(1, safeQuotes.length);
  const current = safeQuotes[safeIndex];
  const fullText = current?.body || '';
  const isTypingDone = prefersReducedMotion || typedLength >= fullText.length;

  useEffect(() => {
    setTypedLength(prefersReducedMotion ? fullText.length : 0);
  }, [safeIndex, current?.id, prefersReducedMotion, fullText.length]);

  useEffect(() => {
    if (prefersReducedMotion || !fullText || typedLength >= fullText.length) return;
    const id = window.setInterval(() => {
      setTypedLength((prev) => Math.min(fullText.length, prev + 2));
    }, 26);
    return () => window.clearInterval(id);
  }, [fullText, typedLength, prefersReducedMotion]);

  useEffect(() => {
    if (paused || !isTypingDone || safeQuotes.length <= 1) return;
    const timer = window.setTimeout(() => {
      setIndex((i) => (i + 1) % safeQuotes.length);
    }, holdMs);
    return () => window.clearTimeout(timer);
  }, [paused, isTypingDone, holdMs, safeQuotes.length, safeIndex]);

  if (!current) return null;

  const triggerReaction = (kind: 'fire' | 'bolt' | 'laugh') => {
    setReactions((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));
    setActiveBurst(kind);
    window.setTimeout(() => setActiveBurst((b) => (b === kind ? null : b)), 450);
  };

  const goNext = () => {
    setIndex((i) => (i + 1) % safeQuotes.length);
  };

  const containerClasses =
    variant === 'amber'
      ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/85 dark:bg-amber-950/30'
      : 'border-blue-200 dark:border-blue-900/70 bg-blue-50/80 dark:bg-blue-950/30';

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 ${containerClasses}`}>
      {/* Header strip: Clean unboxed metadata + progress dots + Pause/Resume */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
          <Flame className="w-4 h-4 text-orange-500 shrink-0" />
          <span>{current.tag}</span>
          <span aria-hidden="true">·</span>
          <span>{current.title}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" aria-label="Quote progress">
            {safeQuotes.map((q, idx) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setIndex(idx)}
                aria-label={`Read quote ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === safeIndex
                    ? 'w-5 bg-amber-600 dark:bg-amber-400'
                    : 'w-1.5 bg-amber-300 dark:bg-amber-800 hover:bg-amber-400'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/85 dark:bg-slate-900/85 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      {/* Animated Typewriter Quote Stage */}
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          onClick={() => {
            if (!isTypingDone) setTypedLength(fullText.length);
          }}
          className="min-h-[60px] flex items-center cursor-pointer"
          title={!isTypingDone ? 'Tap to reveal full quote' : undefined}
        >
          <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
            {prefersReducedMotion ? fullText : fullText.slice(0, typedLength)}
            {!isTypingDone && (
              <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-amber-600 dark:bg-amber-400" />
            )}
          </p>
        </motion.div>
      </AnimatePresence>

      {/* Interactive Reactions + Next Quote */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200/70 dark:border-amber-900/50">
        <div className="flex flex-wrap items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            animate={activeBurst === 'fire' && !prefersReducedMotion ? { scale: [1, 1.15, 1] } : undefined}
            onClick={() => triggerReaction('fire')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-orange-400 cursor-pointer"
          >
            <span>🔥</span>
            <span>Felt That</span>
            {reactions.fire > 0 && (
              <span className="font-mono text-orange-600 dark:text-orange-400 tabular-nums">
                {reactions.fire}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            animate={activeBurst === 'bolt' && !prefersReducedMotion ? { scale: [1, 1.15, 1] } : undefined}
            onClick={() => triggerReaction('bolt')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-blue-400 cursor-pointer"
          >
            <span>⚡</span>
            <span>Locked In</span>
            {reactions.bolt > 0 && (
              <span className="font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                {reactions.bolt}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            animate={activeBurst === 'laugh' && !prefersReducedMotion ? { scale: [1, 1.15, 1] } : undefined}
            onClick={() => triggerReaction('laugh')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-emerald-400 cursor-pointer"
          >
            <span>😂</span>
            <span>Too Real</span>
            {reactions.laugh > 0 && (
              <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                {reactions.laugh}
              </span>
            )}
          </motion.button>
        </div>

        <button
          type="button"
          onClick={goNext}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer active:scale-95 transition-transform"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Next Quote ({safeIndex + 1}/{safeQuotes.length})
        </button>
      </div>
    </div>
  );
};
