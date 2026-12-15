import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  ChevronRight,
  ClipboardEdit,
  Clock,
  FileText,
  Globe2,
  Layers,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatDuration } from '../lib/scoring';
import type { ExamStream, PublicTestRecord, TestAttemptRecord } from '../types';
import { EXAM_STREAMS, StreamLogo } from './StreamLogo';

interface SavedTestsViewProps {
  attempts: TestAttemptRecord[];
  loading: boolean;
  publicTests: PublicTestRecord[];
  publicTestsLoading: boolean;
  initialSubTab?: 'public' | 'attempts';
  currentUid?: string | null;
  isSignedIn?: boolean;
  isVerifiedAdmin: boolean;
  isPendingAdmin: boolean;
  onRefreshPublicTests: () => void;
  onAttemptPublicTest: (test: PublicTestRecord) => Promise<void>;
  onDeletePublicTest: (test: PublicTestRecord) => Promise<void>;
  onUpdatePublicTestAuthor?: (
    testId: string,
    publishedBy: string
  ) => Promise<{ publishedBy: string; isOfficialAdmin: boolean }>;
  onOpenAdminPublish: () => void;
  onVerifyAdminPrompt: () => void;
  onRequireSignIn?: () => void;
  onViewReport: (attempt: TestAttemptRecord) => void;
  onEnterKey: (attempt: TestAttemptRecord) => void;
  onRetake: (attempt: TestAttemptRecord) => void;
  onDelete: (attemptId: string) => void;
  onCreateNew: () => void;
}

export const SavedTestsView: React.FC<SavedTestsViewProps> = ({
  attempts,
  loading,
  publicTests,
  publicTestsLoading,
  initialSubTab = 'public',
  currentUid = null,
  isSignedIn = false,
  isVerifiedAdmin,
  isPendingAdmin,
  onRefreshPublicTests,
  onAttemptPublicTest,
  onDeletePublicTest,
  onUpdatePublicTestAuthor,
  onOpenAdminPublish,
  onVerifyAdminPrompt,
  onRequireSignIn,
  onViewReport,
  onEnterKey,
  onRetake,
  onDelete,
  onCreateNew,
}) => {
  const [subTab, setSubTab] = useState<'public' | 'attempts'>(initialSubTab);
  const [streamFilter, setStreamFilter] = useState<'All' | ExamStream>('All');
  const [selectedPublicTest, setSelectedPublicTest] = useState<PublicTestRecord | null>(null);
  const [launchingTestId, setLaunchingTestId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingPublicId, setDeletingPublicId] = useState<string | null>(null);
  const [editingAuthor, setEditingAuthor] = useState(false);
  const [authorDraft, setAuthorDraft] = useState('');
  const [savingAuthor, setSavingAuthor] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredPublicTests = useMemo(() => {
    if (streamFilter === 'All') return publicTests;
    return publicTests.filter((t) => t.stream === streamFilter);
  }, [publicTests, streamFilter]);

  const handleStartPublicAttempt = async (test: PublicTestRecord) => {
    setActionError(null);
    setLaunchingTestId(test.id);
    try {
      await onAttemptPublicTest(test);
      setSelectedPublicTest(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not load this test right now. Please try again.'
      );
    } finally {
      setLaunchingTestId(null);
    }
  };

  const handleConfirmDeletePublic = async (test: PublicTestRecord) => {
    setActionError(null);
    setDeletingPublicId(test.id);
    try {
      await onDeletePublicTest(test);
      setConfirmDeleteId(null);
      setSelectedPublicTest(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete public test right now.'
      );
    } finally {
      setDeletingPublicId(null);
    }
  };

  const handleSaveAuthorEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPublicTest || !onUpdatePublicTestAuthor || !isVerifiedAdmin) return;
    if (!authorDraft.trim()) return;
    setActionError(null);
    setSavingAuthor(true);
    try {
      const updated = await onUpdatePublicTestAuthor(selectedPublicTest.id, authorDraft.trim());
      setSelectedPublicTest((prev) =>
        prev
          ? {
              ...prev,
              publishedBy: updated.publishedBy,
              isOfficialAdmin: updated.isOfficialAdmin,
            }
          : prev
      );
      setEditingAuthor(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update Published By attribution.'
      );
    } finally {
      setSavingAuthor(false);
    }
  };

  const handleOpenPublishClick = () => {
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    onOpenAdminPublish();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Tests
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Attempt official &amp; community public mock tests by stream or review your personal attempts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenPublishClick}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Globe2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
            Publish Public Test
          </button>

          {isPendingAdmin && !isVerifiedAdmin && (
            <button
              type="button"
              onClick={onVerifyAdminPrompt}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-950/60 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              Verify Admin
            </button>
          )}

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create From PDF
          </button>
        </div>
      </div>

      {/* Sub-Tab Switcher: Public Tests vs My Attempts */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('public')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'public'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Public Tests ({publicTests.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attempts')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'attempts'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            My Attempts ({attempts.length})
          </button>
        </div>

        {subTab === 'public' && (
          <button
            type="button"
            onClick={onRefreshPublicTests}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${publicTestsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {subTab === 'public' ? (
        <div className="space-y-5">
          {/* Stream Filter Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(['All', ...EXAM_STREAMS] as Array<'All' | ExamStream>).map((stream) => {
              const active = streamFilter === stream;
              return (
                <button
                  key={stream}
                  type="button"
                  onClick={() => setStreamFilter(stream)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                  }`}
                >
                  {stream}
                </button>
              );
            })}
          </div>

          {publicTestsLoading ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading official public tests...
            </div>
          ) : filteredPublicTests.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
              <Globe2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {streamFilter === 'All'
                  ? 'No public tests published yet'
                  : `No ${streamFilter} public tests yet`}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Upload any question paper PDF via &quot;Publish Public Test&quot; so every aspirant can attempt it and rank live!
              </p>
              <button
                type="button"
                onClick={handleOpenPublishClick}
                className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 cursor-pointer"
              >
                Publish First Public Test
              </button>
            </div>
          ) : (
            /* Clean, Modern & Minimalistic Public Test Cards: Logo + Test Name + Stream (+ Published by @username for community) */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPublicTests.map((test) => {
                const showCommunityAuthor =
                  test.isOfficialAdmin === false || test.publishedBy.startsWith('@');
                return (
                  <button
                    key={test.id}
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setConfirmDeleteId(null);
                      setEditingAuthor(false);
                      setAuthorDraft(test.publishedBy || 'Admin');
                      setSelectedPublicTest(test);
                    }}
                    className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 text-left flex items-center gap-4 hover:border-blue-500/80 dark:hover:border-blue-500/80 hover:shadow-md transition-all cursor-pointer active:scale-[0.99]"
                  >
                    <StreamLogo stream={test.stream} size="md" />

                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {test.testTitle}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 tracking-wide">
                        {test.stream}
                      </p>
                      {showCommunityAuthor && (
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                          Published by {test.publishedBy}
                        </p>
                      )}
                    </div>

                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : loading ? (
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
            Attempt a Public Test or upload your own PDF question paper. Your score, accuracy, and section analytics will appear here automatically.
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
                    {att.stream && (
                      <>
                        <span className="font-bold text-blue-600 dark:text-blue-400">
                          {att.stream}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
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

                  {!att.publicTestId && (
                    <button
                      type="button"
                      onClick={() => onRetake(att)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Retake
                    </button>
                  )}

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

      {/* Public Test Details Modal (Full info revealed only on click!) */}
      {selectedPublicTest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => !launchingTestId && setSelectedPublicTest(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <StreamLogo stream={selectedPublicTest.stream} size="lg" />
                <div className="min-w-0 space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {selectedPublicTest.stream}{' '}
                    {selectedPublicTest.isOfficialAdmin !== false ? 'Official Mock Test' : 'Community Mock Test'}
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                    {selectedPublicTest.testTitle}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                disabled={Boolean(launchingTestId)}
                onClick={() => setSelectedPublicTest(null)}
                aria-label="Close test details"
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Institution / Source
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedPublicTest.institution || 'Paper2CBT Community'}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      Published By
                    </p>
                    {isVerifiedAdmin && onUpdatePublicTestAuthor && !editingAuthor && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthorDraft(selectedPublicTest.publishedBy || 'Admin');
                          setEditingAuthor(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    )}
                  </div>
                  {isVerifiedAdmin && editingAuthor ? (
                    <form onSubmit={handleSaveAuthorEdit} className="flex items-center gap-1.5 pt-0.5">
                      <input
                        type="text"
                        value={authorDraft}
                        onChange={(e) => setAuthorDraft(e.target.value)}
                        maxLength={60}
                        className="min-w-0 flex-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingAuthor || !authorDraft.trim()}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {savingAuthor ? '...' : 'Save'}
                      </button>
                    </form>
                  ) : (
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {selectedPublicTest.publishedBy || 'Admin'}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    Best For
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedPublicTest.bestFor || `${selectedPublicTest.stream} Aspirants`}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Published Date
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {new Date(selectedPublicTest.createdAtMs).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
              </div>

              {/* Pattern & Sections */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-500" />
                    {selectedPublicTest.totalQuestions} Questions · {selectedPublicTest.durationMinutes} mins
                  </span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    +{selectedPublicTest.marksCorrect} / -{selectedPublicTest.marksNegative}
                  </span>
                </div>

                {selectedPublicTest.sections && selectedPublicTest.sections.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      Sections Covered
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPublicTest.sections.map((sec) => (
                        <span
                          key={sec.id}
                          className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          {sec.name} (Q{sec.startQuestion}–{sec.endQuestion})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  {selectedPublicTest.hasAnswerKey
                    ? 'Official answer key included — your score & Rank XP automatically sync to the Ranking Leaderboard after finishing!'
                    : 'Submit your test & enter answer key anytime to score and sync to the leaderboard.'}
                </p>
              </div>

              {actionError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {actionError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {isVerifiedAdmin || (Boolean(currentUid) && currentUid === selectedPublicTest.ownerId) ? (
                  confirmDeleteId === selectedPublicTest.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(deletingPublicId)}
                        onClick={() => handleConfirmDeletePublic(selectedPublicTest)}
                        className="px-3.5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                      >
                        {deletingPublicId ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(deletingPublicId)}
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-2 text-xs font-semibold text-slate-500 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedPublicTest.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  disabled={launchingTestId === selectedPublicTest.id}
                  onClick={() => handleStartPublicAttempt(selectedPublicTest)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {launchingTestId === selectedPublicTest.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading Test Paper...
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Attempt Test
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
