import React, { useMemo } from 'react';
import { ArrowRight, BookmarkCheck, Clock, Sparkles, Trophy } from 'lucide-react';
import { AnimatedQuoteDeck } from './AnimatedQuoteDeck';
import { pickFreshSessionQuotes } from '../data/quotesAndDrops';
import { formatDuration } from '../lib/scoring';
import type { TestAttemptRecord } from '../types';

interface PostSubmitChoiceViewProps {
  attempt: TestAttemptRecord;
  onSubmitKeyNow: () => void;
  onUploadLater: () => void;
}

export const PostSubmitChoiceView: React.FC<PostSubmitChoiceViewProps> = ({
  attempt,
  onSubmitKeyNow,
  onUploadLater,
}) => {
  const markedCount = attempt.markedForReview.filter(Boolean).length;
  const sessionQuotes = useMemo(() => pickFreshSessionQuotes('post_test', 6), []);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        {/* Celebratory Top Graphic Banner */}
        <div className="bg-gradient-to-br from-emerald-50 via-blue-50 to-amber-50 dark:from-emerald-950/40 dark:via-blue-950/40 dark:to-slate-900 px-6 sm:px-10 py-8 sm:py-10 text-center space-y-4 border-b border-slate-100 dark:border-slate-800">
          <div className="mx-auto w-24 h-24 relative flex items-center justify-center">
            <svg viewBox="0 0 100 100" className="w-full h-full" fill="none" aria-hidden="true">
              <circle cx="50" cy="50" r="44" className="fill-emerald-100 dark:fill-emerald-900/50" />
              <circle cx="50" cy="50" r="34" className="fill-emerald-600" />
              <path
                d="M36 51L46 61L66 40"
                stroke="#FFFFFF"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="20" cy="24" r="4" className="fill-amber-400" />
              <circle cx="82" cy="28" r="3.5" className="fill-blue-500" />
              <circle cx="80" cy="76" r="4" className="fill-emerald-400" />
            </svg>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              <Sparkles className="w-4 h-4" />
              Mission Accomplished · Test Auto-Saved
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              GG! You Locked In &amp; Finished the Paper!
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              <span className="font-semibold text-slate-900 dark:text-white">
                {attempt.testTitle}
              </span>{' '}
              complete! Submit your Answer Key to unlock detailed analytics and your surprise XP reward.
            </p>
          </div>
        </div>

        {/* Attempt Effort Summary + Animated Quote Deck + 2 Choices */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Attempted
              </p>
              <p className="text-lg sm:text-2xl font-extrabold font-mono text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                {attempt.attemptedCount}
                <span className="text-xs font-normal text-slate-400">/{attempt.totalQuestions}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                <Clock className="w-3 h-3" />
                Time Spent
              </p>
              <p className="text-lg sm:text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatDuration(attempt.totalTimeSec)}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Reviewed
              </p>
              <p className="text-lg sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                {markedCount}
              </p>
            </div>
          </div>

          <AnimatedQuoteDeck quotes={sessionQuotes} holdMs={13000} />

          {/* 2 Clear Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <button
              type="button"
              onClick={onSubmitKeyNow}
              className="group flex flex-col justify-between gap-3 p-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <Trophy className="w-6 h-6 text-amber-200" />
                <ArrowRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <p className="text-base font-extrabold">Submit Answer Key Now</p>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Instant score, section-wise analytics, speed chart &amp; surprise XP reward!
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onUploadLater}
              className="flex flex-col justify-between gap-3 p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-blue-500 dark:hover:border-blue-500 text-slate-900 dark:text-white text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <BookmarkCheck className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                <ArrowRight className="w-5 h-5 text-slate-400" />
              </div>
              <div>
                <p className="text-base font-extrabold">Upload Answer Key Later</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Saved Reports me safe rahega — jab man kare &ldquo;Submit Answer Key&rdquo; dabana
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
