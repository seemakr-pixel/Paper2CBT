import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Clock,
  Eraser,
  FileCheck2,
  KeyRound,
  LayoutGrid,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { TestConfig } from '../types';

interface ExamInstructionsViewProps {
  config: TestConfig;
  onStartExamNow: () => void;
  onBack: () => void;
}

export const ExamInstructionsView: React.FC<ExamInstructionsViewProps> = ({
  config,
  onStartExamNow,
  onBack,
}) => {
  const prefersReducedMotion = useReducedMotion();

  // Interactive Card 1 Demo State (cycles cleanly until student interacts)
  const [demoSelected, setDemoSelected] = useState<'A' | 'B' | ''>('B');
  const [userTouchedDemo1, setUserTouchedDemo1] = useState(false);

  // Interactive Card 2 Demo State (cycles between Unanswered-Review and Answered-Review)
  const [demoMarkState, setDemoMarkState] = useState<'review' | 'marked_answered'>('review');
  const [userTouchedDemo2, setUserTouchedDemo2] = useState(false);

  // Card 4 animated 3-step pipeline spotlight
  const [activePipelineStep, setActivePipelineStep] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (prefersReducedMotion || userTouchedDemo1) return;
    const timer = window.setInterval(() => {
      setDemoSelected((prev) => (prev === 'B' ? '' : prev === '' ? 'A' : 'B'));
    }, 2200);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, userTouchedDemo1]);

  useEffect(() => {
    if (prefersReducedMotion || userTouchedDemo2) return;
    const timer = window.setInterval(() => {
      setDemoMarkState((prev) => (prev === 'review' ? 'marked_answered' : 'review'));
    }, 2600);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, userTouchedDemo2]);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActivePipelineStep((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion]);

  const cardMotion = (delay: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Sticky Top Bar (<= 56px, well under 15% mobile cap) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shrink-0">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {config.testTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
            <Clock className="w-3.5 h-3.5" />
            <span>Timer Paused</span>
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-28 sm:pb-10 space-y-5">
        {config.challengeMeta && (
          <motion.section
            {...cardMotion(0)}
            className="rounded-2xl border border-orange-200 dark:border-orange-900/60 bg-gradient-to-r from-orange-50 via-amber-50/60 to-white dark:from-orange-950/35 dark:via-slate-900 dark:to-slate-900 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center shrink-0">
                <Swords className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wide text-orange-700 dark:text-orange-300">
                  1v1 Duel Active · Target to Beat
                </p>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  Beat <strong>{config.challengeMeta.challengerName}</strong>&apos;s score (
                  <strong className="font-mono">
                    {config.challengeMeta.challengerScore}/{config.challengeMeta.challengerMaxScore}
                  </strong>{' '}
                  · {config.challengeMeta.challengerAccuracyPercent}% acc) to earn{' '}
                  <strong className="text-amber-600 dark:text-amber-400">+10 Bonus XP</strong>!
                </p>
              </div>
            </div>
          </motion.section>
        )}

        {/* Cute Animated Study Companion Greeting Banner */}
        <motion.section
          {...cardMotion(0)}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-6"
        >
          {/* Hand-crafted Vector Study Buddy Clipboard Illustration */}
          <motion.div
            animate={prefersReducedMotion ? undefined : { y: [-3, 3, -3] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 flex items-center justify-center relative"
            aria-hidden="true"
          >
            <svg viewBox="0 0 88 88" className="w-16 h-16">
              {/* Clipboard Body */}
              <rect
                x="18"
                y="16"
                width="52"
                height="60"
                rx="10"
                className="fill-white dark:fill-slate-800 stroke-blue-600 dark:stroke-blue-400"
                strokeWidth="3"
              />
              {/* Top Clip */}
              <rect
                x="32"
                y="10"
                width="24"
                height="11"
                rx="4"
                className="fill-blue-600 dark:fill-blue-500"
              />
              {/* Cute Friendly Eyes */}
              <circle cx="36" cy="36" r="2.6" className="fill-slate-800 dark:fill-slate-100" />
              <circle cx="52" cy="36" r="2.6" className="fill-slate-800 dark:fill-slate-100" />
              {/* Cheerful Smile */}
              <path
                d="M39 42 Q44 47 49 42"
                fill="none"
                strokeWidth="2.5"
                strokeLinecap="round"
                className="stroke-blue-600 dark:stroke-blue-400"
              />
              {/* Checkmark Lines */}
              <path
                d="M29 56 L33 60 L40 52"
                fill="none"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-emerald-500"
              />
              <line
                x1="45"
                y1="56"
                x2="60"
                y2="56"
                strokeWidth="3"
                strokeLinecap="round"
                className="stroke-slate-300 dark:stroke-slate-600"
              />
              <line
                x1="29"
                y1="66"
                x2="56"
                y2="66"
                strokeWidth="3"
                strokeLinecap="round"
                className="stroke-slate-200 dark:stroke-slate-700"
              />
            </svg>
          </motion.div>

          <div className="flex-1 text-center sm:text-left space-y-2">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Quick 10-Second Exam Guide
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Your timer stays paused on this screen. Try tapping the mini cards below to see how answers, review flags, palette colors, and answer key grading work.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-0.5">
              <span>{config.totalQuestions} Questions</span>
              <span aria-hidden="true">·</span>
              <span>{config.durationMinutes} Mins</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                +{config.marksCorrect} Correct
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                -{config.marksNegative} Wrong
              </span>
            </div>
          </div>
        </motion.section>

        {/* 4 Interactive & Animated Visual Guide Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* CARD 01: Selecting & Clearing Options */}
          <motion.article
            {...cardMotion(0.06)}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  01. Pick or Clear Options
                </h3>
                <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  Tap to try
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Tap any option (<strong className="text-slate-800 dark:text-slate-200">A–D</strong>) to select it. Changed your mind? Tap the same option again or hit{' '}
                <strong className="text-slate-800 dark:text-slate-200">Clear</strong>.
              </p>
            </div>

            {/* Interactive Mini Option Demo */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
              {(['A', 'B'] as const).map((opt, idx) => {
                const active = demoSelected === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setUserTouchedDemo1(true);
                      setDemoSelected((cur) => (cur === opt ? '' : opt));
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center justify-between transition-all cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white shadow-xs scale-[1.01]'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={`font-mono text-xs font-bold pr-2 border-r ${
                          active
                            ? 'border-blue-400 text-blue-100'
                            : 'border-slate-200 dark:border-slate-700 text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span>Option {opt}</span>
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        active ? 'border-white bg-white' : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {active && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                    </span>
                  </button>
                );
              })}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {demoSelected ? `Saved: Option ${demoSelected}` : 'No option selected'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUserTouchedDemo1(true);
                    setDemoSelected('');
                  }}
                  disabled={!demoSelected}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eraser className="w-3 h-3" />
                  Clear
                </button>
              </div>
            </div>
          </motion.article>

          {/* CARD 02: Mark for Review Behavior */}
          <motion.article
            {...cardMotion(0.12)}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  02. Mark for Review
                </h3>
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Tap button
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Unsure about a tricky question? Flag it with{' '}
                <strong className="text-slate-800 dark:text-slate-200">Mark for Review</strong> so you can jump back fast before submitting.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-3 space-y-3">
              <button
                type="button"
                onClick={() => {
                  setUserTouchedDemo2(true);
                  setDemoMarkState((s) => (s === 'review' ? 'marked_answered' : 'review'));
                }}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  demoMarkState === 'marked_answered'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-amber-500 bg-amber-500 text-white'
                }`}
              >
                <Bookmark className="w-4 h-4 fill-current" />
                <span>
                  {demoMarkState === 'marked_answered' ? 'Marked & Answered' : 'Marked for Review'}
                </span>
              </button>

              <div className="space-y-1.5 text-xs">
                <div
                  className={`flex items-start gap-2 rounded-lg p-2 transition-colors ${
                    demoMarkState === 'review'
                      ? 'bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span className="w-5 h-5 rounded bg-amber-500 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                    ¿
                  </span>
                  <span>
                    <strong>Only Marked (no option):</strong> Reminds you to revisit. <strong>Not counted</strong> in score.
                  </span>
                </div>

                <div
                  className={`flex items-start gap-2 rounded-lg p-2 transition-colors ${
                    demoMarkState === 'marked_answered'
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span className="w-5 h-5 rounded bg-emerald-500 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                  <span>
                    <strong>Option + Marked:</strong> Highlighted green, and your answer{' '}
                    <strong>IS counted</strong> if time ends!
                  </span>
                </div>
              </div>
            </div>
          </motion.article>

          {/* CARD 03: What Each Palette Color Means */}
          <motion.article
            {...cardMotion(0.18)}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  03. Question Color Guide
                </h3>
                <LayoutGrid className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Your top number bar &amp; grid (<strong className="font-mono">⊞</strong>) color-code every question automatically:
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Unattended
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                    Not answered yet
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-rose-500 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Answered
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                    Option saved
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-amber-500 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  3¿
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    For Review
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                    Re-check later
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-emerald-500 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  4
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Marked &amp; Ans
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                    Counted + flagged
                  </p>
                </div>
              </div>
            </div>
          </motion.article>

          {/* CARD 04: Submit Test & Upload Answer Key */}
          <motion.article
            {...cardMotion(0.24)}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  04. Submit &amp; Answer Key
                </h3>
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Finish with top-right <strong className="text-slate-800 dark:text-slate-200">Submit</strong> (or on the final question). Then unlock your full report:
              </p>
            </div>

            {/* Animated 3-Step Pipeline */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { icon: FileCheck2, title: '1. Submit', sub: 'Confirm test' },
                  { icon: KeyRound, title: '2. Add Key', sub: 'Now or later' },
                  { icon: Trophy, title: '3. Report', sub: 'Score & XP' },
                ].map((stepItem, idx) => {
                  const IconComp = stepItem.icon;
                  const isActive = activePipelineStep === idx;
                  return (
                    <div
                      key={stepItem.title}
                      className={`rounded-lg border p-2 text-center transition-all ${
                        isActive
                          ? 'border-blue-500 bg-blue-50/90 dark:bg-blue-950/40 scale-[1.03]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-80'
                      }`}
                    >
                      <IconComp
                        className={`w-4 h-4 mx-auto mb-1 ${
                          isActive
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                        {stepItem.title}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {stepItem.sub}
                      </p>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                Tap <strong className="text-slate-800 dark:text-slate-200">Submit Answer Key</strong> right after the exam (paste keys, scan key PDF, or tap A–D) — or pick{' '}
                <strong className="text-slate-800 dark:text-slate-200">Upload Later</strong> and add it anytime under Tests!
              </p>
            </div>
          </motion.article>
        </div>

        {/* Desktop Inline CTA */}
        <div className="hidden sm:flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Shortcuts inside exam: press <strong className="font-mono">A–D</strong> to answer,{' '}
            <strong className="font-mono">← / →</strong> or swipe to move between questions.
          </p>
          <button
            type="button"
            onClick={onStartExamNow}
            className="min-h-[46px] px-7 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs active:scale-[0.99] transition-all"
          >
            Start Exam
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </main>

      {/* Mobile Sticky Bottom Start Exam CTA (single clean bar <= 12% viewport) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-2.5">
        <button
          type="button"
          onClick={onStartExamNow}
          className="w-full min-h-[46px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.99] transition-transform"
        >
          Start Exam
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
