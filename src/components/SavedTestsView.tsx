import React from 'react';
import { BarChart3, ClipboardEdit, FileText, Play, Sparkles, Trash2 } from 'lucide-react';
import { formatDuration } from '../lib/scoring';
import type { TestAttemptRecord } from '../types';

interface SavedTestsViewProps {
  attempts: TestAttemptRecord[];
  loading: boolean;
  onViewReport: (attempt: TestAttemptRecord) => void;
  onEnterKey: (attempt: TestAttemptRecord) => void;
  onRetake: (attempt: TestAttemptRecord) => void;
  onDelete: (attemptId: string) => void;
  onCreateNew: () => void;
}

export const SavedTestsView: React.FC<SavedTestsViewProps> = ({
  attempts,
  loading,
  onViewReport,
  onEnterKey,
  onRetake,
  onDelete,
  onCreateNew,
}) => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Saved Tests & Reports
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Every test is auto-saved offline and synced to your account when signed in.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
        >
          Upload New PDF
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          Loading saved tests...
        </div>
      ) : attempts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            No saved tests yet
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Upload your first PDF question paper and complete a CBT exam. Your score, accuracy, and timing analytics will appear here automatically.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 cursor-pointer"
          >
            Create First Test
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {attempts.map((att) => (
            <div
              key={att.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
            >
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                    {att.testTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{att.totalQuestions} Questions</span>
                    <span aria-hidden="true">·</span>
                    <span>Time {formatDuration(att.totalTimeSec)}</span>
                    <span aria-hidden="true">·</span>
                    {att.status === 'completed' ? (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                        Score {att.score}/{att.maxScore} ({att.accuracyPercent}% accuracy)
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        Awaiting Answer Key
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{new Date(att.createdAtMs).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {att.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() => onViewReport(att)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      View Analytics
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRetake(att)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Retake
                  </button>

                  <button
                    type="button"
                    onClick={() => onDelete(att.id)}
                    aria-label={`Delete ${att.testTitle}`}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Bottom "Submit Answer Key" Bar for deferred tests (Scenario 2) */}
              {att.status === 'awaiting_key' && (
                <div className="px-4 sm:px-5 py-3 bg-amber-50/75 dark:bg-amber-950/25 border-t border-amber-200/70 dark:border-amber-900/50 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-amber-900 dark:text-amber-200 flex items-center gap-1.5 font-medium">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    Ready to unlock your score, accuracy &amp; per-question timing report?
                  </p>
                  <button
                    type="button"
                    onClick={() => onEnterKey(att)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    <ClipboardEdit className="w-3.5 h-3.5" />
                    Submit Answer Key
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
