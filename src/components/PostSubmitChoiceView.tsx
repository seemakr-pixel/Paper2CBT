import React, { useMemo } from 'react';
import { ArrowRight, BookmarkCheck, CheckCircle2, Clock, Trophy } from 'lucide-react';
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
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {/* Clean Minimalist Completion Header */}
        <div className="bg-slate-50/90 dark:bg-slate-900/90 px-6 sm:px-10 py-8 sm:py-10 text-center space-y-4 border-b border-slate-200/80 dark:border-slate-800">
          <div className="mx-auto w-20 h-20 relative flex items-center justify-center">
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
            </svg>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              Responses Auto-Saved
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Paper Submitted Successfully
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              <span className="font-semibold text-slate-900 dark:text-white">
                {attempt.testTitle}
              </span>{' '}
              is saved. Add your Answer Key now to see marks, accuracy, and question speed.
            </p>
          </div>
        </div>

        {/* Attempt Effort Summary + Animated Quote Deck + 2 Choices */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-3.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Attempted
              </p>
              <p className="text-lg sm:text-2xl font-extrabold font-mono text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                {attempt.attemptedCount}
                <span className="text-xs font-normal text-slate-400">/{attempt.totalQuestions}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-3.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                <Clock className="w-3 h-3" />
                Time Spent
              </p>
              <p className="text-lg sm:text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatDuration(attempt.totalTimeSec)}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-3.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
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
              className="group min-h-[44px] flex flex-col justify-between gap-3 p-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <Trophy className="w-6 h-6 text-amber-200" />
                <ArrowRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <p className="text-base font-extrabold">Submit Answer Key Now</p>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Get instant net marks, section accuracy, mistake review deck, and XP reward.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onUploadLater}
              className="min-h-[44px] flex flex-col justify-between gap-3 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-blue-500 dark:hover:border-blue-500 text-slate-900 dark:text-white text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <BookmarkCheck className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                <ArrowRight className="w-5 h-5 text-slate-400" />
              </div>
              <div>
                <p className="text-base font-extrabold">Upload Answer Key Later</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Keeps your responses safe in Saved Reports until you are ready to grade.
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
