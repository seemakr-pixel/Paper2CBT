import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Flame,
  Layers,
  MinusCircle,
  RotateCcw,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  XCircle,
} from 'lucide-react';
import { XPCelebrationModal } from './XPCelebrationModal';
import { computeAnalytics, formatDuration } from '../lib/scoring';
import { awardRevengeRedemptionXP, type XPStats } from '../lib/xpStore';
import type { AnswerOption, QuestionSlide, TestAttemptRecord } from '../types';

interface AnalyticsReportViewProps {
  attempt: TestAttemptRecord;
  slides: QuestionSlide[];
  isSignedIn: boolean;
  celebrationXp?: number | null;
  totalXp?: number;
  streakDays?: number;
  awardedNonTestKeys?: string[];
  onXPChanged?: (next: XPStats, msg?: string) => void;
  onDismissCelebration?: () => void;
  onBack: () => void;
  onEnterAnswerKey: () => void;
  onRetake?: () => void;
  onPublishLeaderboard: (attempt: TestAttemptRecord) => Promise<void>;
  onCreateChallengeLink?: (attempt: TestAttemptRecord) => Promise<string>;
  onSignIn: () => void;
}

const OPTIONS: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

export const AnalyticsReportView: React.FC<AnalyticsReportViewProps> = ({
  attempt,
  slides,
  isSignedIn,
  celebrationXp = null,
  totalXp = 0,
  streakDays = 1,
  awardedNonTestKeys = [],
  onXPChanged,
  onDismissCelebration,
  onBack,
  onEnterAnswerKey,
  onRetake,
  onPublishLeaderboard,
  onCreateChallengeLink,
  onSignIn,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<'all' | 'correct' | 'wrong' | 'unattempted'>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [selectedSlideIdx, setSelectedSlideIdx] = useState<number | null>(null);
  const [hoveredQ, setHoveredQ] = useState<number | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishMessage, setPublishMessage] = useState('');
  const [challengeBusy, setChallengeBusy] = useState(false);
  const [challengeLink, setChallengeLink] = useState('');
  const [challengeCopied, setChallengeCopied] = useState(false);
  const [challengeErr, setChallengeErr] = useState('');
  const [revengeSectionFilter, setRevengeSectionFilter] = useState<string>('all');
  const [deckMode, setDeckMode] = useState<'wrong' | 'unattempted' | 'both'>('wrong');
  const [deckPos, setDeckPos] = useState(0);
  const [revengeHideKey, setRevengeHideKey] = useState(true);
  const [revengePicks, setRevengePicks] = useState<Record<number, AnswerOption>>({});
  const [redeemedLocalQs, setRedeemedLocalQs] = useState<Record<number, boolean>>({});
  const [lastAuraBanner, setLastAuraBanner] = useState<string | null>(null);
  const [sharingWrapped, setSharingWrapped] = useState(false);
  const reviewTableRef = React.useRef<HTMLDivElement>(null);

  const sections = attempt.sections && attempt.sections.length > 0 ? attempt.sections : [];

  const analytics = useMemo(
    () =>
      computeAnalytics(
        attempt.answers,
        attempt.markedForReview,
        attempt.timePerQuestionSec,
        attempt.answerKey,
        attempt.marksCorrect,
        attempt.marksNegative
      ),
    [attempt]
  );

  // Compute Section-Wise Breakdown
  const sectionStats = useMemo(() => {
    if (sections.length === 0) return [];
    return sections.map((sec) => {
      const secRows = analytics.rows.filter(
        (r) => r.questionNumber >= sec.startQuestion && r.questionNumber <= sec.endQuestion
      );
      const qCount = secRows.length;
      const attempted = secRows.filter((r) => Boolean(r.selected)).length;
      const correct = secRows.filter((r) => r.outcome === 'correct').length;
      const wrong = secRows.filter((r) => r.outcome === 'wrong').length;
      const reviewed = secRows.filter((r) => r.markedForReview).length;
      const unattempted = qCount - attempted;
      const positiveMarks = Number((correct * attempt.marksCorrect).toFixed(2));
      const negativeLost = Number((wrong * attempt.marksNegative).toFixed(2));
      const score = Number((positiveMarks - negativeLost).toFixed(2));
      const maxScore = Number((qCount * attempt.marksCorrect).toFixed(2));
      const scorePct =
        maxScore > 0 ? Math.max(0, Math.min(100, Math.round((score / maxScore) * 100))) : 0;
      const accuracy = attempted > 0 ? Number(((correct / attempted) * 100).toFixed(1)) : 0;
      const timeSec = secRows.reduce((acc, r) => acc + r.timeSec, 0);
      const avgSec = qCount > 0 ? Math.round(timeSec / qCount) : 0;

      return {
        ...sec,
        qCount,
        attempted,
        correct,
        wrong,
        reviewed,
        unattempted,
        positiveMarks,
        negativeLost,
        score,
        maxScore,
        scorePct,
        accuracy,
        timeSec,
        avgSec,
      };
    });
  }, [sections, analytics.rows, attempt.marksCorrect, attempt.marksNegative]);

  const bestSection = useMemo(() => {
    if (sectionStats.length === 0) return null;
    const withAttempts = sectionStats.filter((s) => s.attempted > 0);
    if (withAttempts.length === 0) return null;
    return [...withAttempts].sort((a, b) => b.accuracy - a.accuracy || b.score - a.score)[0];
  }, [sectionStats]);

  const weakestSection = useMemo(() => {
    if (sectionStats.length < 2) return null;
    const withAttempts = sectionStats.filter((s) => s.attempted > 0);
    if (withAttempts.length < 2) return null;
    const sorted = [...withAttempts].sort((a, b) => a.accuracy - b.accuracy || a.score - b.score);
    return sorted[0].id === bestSection?.id ? null : sorted[0];
  }, [sectionStats, bestSection]);

  const filteredRows = useMemo(() => {
    return analytics.rows.filter((r) => {
      if (filter !== 'all' && r.outcome !== filter) return false;
      if (sectionFilter !== 'all') {
        const sec = sections.find((s) => s.id === sectionFilter);
        if (sec && (r.questionNumber < sec.startQuestion || r.questionNumber > sec.endQuestion)) {
          return false;
        }
      }
      return true;
    });
  }, [analytics.rows, filter, sectionFilter, sections]);

  const maxTimeSec = useMemo(
    () => Math.max(10, ...analytics.rows.map((r) => r.timeSec)),
    [analytics.rows]
  );

  const wrongTimeSec = useMemo(
    () =>
      analytics.rows
        .filter((r) => r.outcome === 'wrong')
        .reduce((acc, r) => acc + r.timeSec, 0),
    [analytics.rows]
  );

  const reviewDeckRows = useMemo(() => {
    const targetMode =
      deckMode === 'wrong' && analytics.wrongCount === 0 && analytics.unattemptedCount > 0
        ? 'unattempted'
        : deckMode;
    const activeSec =
      revengeSectionFilter !== 'all'
        ? sections.find((s) => s.id === revengeSectionFilter)
        : undefined;
    return analytics.rows.filter((r) => {
      if (activeSec && (r.questionNumber < activeSec.startQuestion || r.questionNumber > activeSec.endQuestion)) {
        return false;
      }
      if (targetMode === 'wrong') return r.outcome === 'wrong';
      if (targetMode === 'unattempted') return r.outcome === 'unattempted';
      return r.outcome === 'wrong' || r.outcome === 'unattempted';
    });
  }, [analytics.rows, analytics.wrongCount, analytics.unattemptedCount, deckMode, revengeSectionFilter, sections]);

  const safeDeckPos = reviewDeckRows.length > 0 ? Math.min(deckPos, reviewDeckRows.length - 1) : 0;
  const activeDeckRow = reviewDeckRows[safeDeckPos] || null;
  const activeDeckSlide = activeDeckRow ? slides[activeDeckRow.questionNumber - 1] : undefined;

  // Dynamic "Cooked vs Locked In" Exam Wrapped Verdict from real metrics
  const wrappedVerdict = useMemo(() => {
    const scorePct =
      analytics.maxScore > 0 ? Math.round((analytics.score / analytics.maxScore) * 100) : 0;
    const acc = analytics.accuracyPercent;
    const avgSec = analytics.avgTimeSec;
    const attemptRatio =
      attempt.totalQuestions > 0 ? analytics.attemptedCount / attempt.totalQuestions : 0;

    let eraLabel = 'Comeback Loading';
    let tone: 'emerald' | 'blue' | 'amber' | 'rose' = 'blue';
    let roasts: string[] = [];

    if (acc >= 85 && scorePct >= 70) {
      eraLabel = 'Locked In Era';
      tone = 'emerald';
    } else if (avgSec > 0 && avgSec <= 40 && acc >= 70) {
      eraLabel = 'Speed Demon';
      tone = 'blue';
    } else if (scorePct >= 75) {
      eraLabel = 'Clutch Topper';
      tone = 'emerald';
    } else if (
      analytics.negativeDeduction > 0 &&
      analytics.wrongCount >= Math.max(4, Math.round(analytics.correctCount * 0.45))
    ) {
      eraLabel = 'Overthinking / Tukka Trap';
      tone = 'amber';
    } else if (acc < 45 || scorePct < 25) {
      eraLabel = 'Cooked · Time to Lock In';
      tone = 'rose';
    } else if (attemptRatio < 0.45) {
      eraLabel = 'Too Safe · Push Speed';
      tone = 'amber';
    }

    if (analytics.negativeDeduction > 0) {
      roasts.push(`Negative tax ate -${analytics.negativeDeduction} marks from wrong picks.`);
    } else if (analytics.wrongCount === 0 && analytics.correctCount > 0) {
      roasts.push('Zero negative marks! Sniper accuracy unlocked.');
    }

    if (bestSection) {
      roasts.push(`MVP section: ${bestSection.name} (${bestSection.accuracy}% acc).`);
    } else if (analytics.slowestQuestionNumber && analytics.slowestQuestionSec >= 90) {
      roasts.push(
        `Time bandit alert: Q.${analytics.slowestQuestionNumber} took ${analytics.slowestQuestionSec}s alone.`
      );
    }

    if (roasts.length === 0) {
      roasts.push('Review wrong slides in the Redemption Deck below to turn losses into +XP.');
    }

    return {
      eraLabel,
      tone,
      scorePct,
      oneLiner: roasts.join(' '),
    };
  }, [analytics, attempt.totalQuestions, bestSection]);

  const redeemedTotalCount = useMemo(() => {
    let count = 0;
    for (const r of analytics.rows) {
      if (r.outcome !== 'wrong' && r.outcome !== 'unattempted') continue;
      const key = `revenge_${attempt.id}_${r.questionNumber}`;
      if (redeemedLocalQs[r.questionNumber] || awardedNonTestKeys.includes(key)) {
        count++;
      }
    }
    return count;
  }, [analytics.rows, attempt.id, awardedNonTestKeys, redeemedLocalQs]);

  const isQuestionRedeemed = (qNum: number) =>
    Boolean(redeemedLocalQs[qNum]) ||
    awardedNonTestKeys.includes(`revenge_${attempt.id}_${qNum}`);

  const handleRevengeOptionPick = (qNum: number, picked: AnswerOption, correctKey: AnswerOption) => {
    setRevengePicks((prev) => ({ ...prev, [qNum]: picked }));
    if (correctKey && picked === correctKey) {
      setRedeemedLocalQs((prev) => ({ ...prev, [qNum]: true }));
      const { earnedXp, stats } = awardRevengeRedemptionXP(attempt.id, qNum);
      setLastAuraBanner(
        earnedXp > 0
          ? `Q.${qNum} Redeemed! Aura +100 · +${earnedXp} XP`
          : `Q.${qNum} Locked cleanly!`
      );
      if (onXPChanged && earnedXp > 0) {
        onXPChanged(stats, `Q.${qNum} redeemed! +${earnedXp} XP earned!`);
      }
    } else {
      setLastAuraBanner(null);
    }
  };

  const handleDownloadOrShareWrapped = async () => {
    setSharingWrapped(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
      bg.addColorStop(0, '#0B1120');
      bg.addColorStop(0.55, '#172554');
      bg.addColorStop(1, '#0F172A');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1080, 1350);

      // Clean geometric backdrop accents
      ctx.fillStyle = 'rgba(59, 130, 246, 0.14)';
      ctx.beginPath();
      ctx.arc(920, 180, 290, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
      ctx.beginPath();
      ctx.arc(160, 1180, 260, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#93C5FD';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('PAPER2CBT · EXAM WRAPPED', 76, 104);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText(attempt.testTitle.slice(0, 28), 76, 182);

      // Verdict headline box
      const verdictColor =
        wrappedVerdict.tone === 'emerald'
          ? '#10B981'
          : wrappedVerdict.tone === 'rose'
            ? '#F43F5E'
            : wrappedVerdict.tone === 'amber'
              ? '#F59E0B'
              : '#3B82F6';

      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(76, 238, 928, 220);
      ctx.fillStyle = verdictColor;
      ctx.fillRect(76, 238, 928, 10);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('VERDICT', 112, 296);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillText(wrappedVerdict.eraLabel, 112, 376);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '24px sans-serif';
      ctx.fillText(wrappedVerdict.oneLiner.slice(0, 62), 112, 424);

      // 2x2 Stat Grid
      const drawStatTile = (x: number, y: number, label: string, val: string, color: string) => {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x, y, 446, 230);
        ctx.fillStyle = '#94A3B8';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(label, x + 36, y + 66);
        ctx.fillStyle = color;
        ctx.font = 'bold 74px monospace';
        ctx.fillText(val, x + 36, y + 162);
      };

      drawStatTile(76, 500, 'NET SCORE', `${analytics.score}/${analytics.maxScore}`, '#FFFFFF');
      drawStatTile(558, 500, 'ACCURACY', `${analytics.accuracyPercent}%`, '#34D399');
      drawStatTile(76, 762, 'TOTAL TIME', formatDuration(analytics.totalTimeSec), '#FBBF24');
      drawStatTile(558, 762, 'ACTIVE STREAK', `${streakDays} DAYS`, '#FB923C');

      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(
        `${analytics.correctCount} Right   ·   ${analytics.wrongCount} Wrong   ·   ${analytics.unattemptedCount} Left`,
        76,
        1088
      );

      if (bestSection) {
        ctx.fillStyle = '#93C5FD';
        ctx.font = '28px sans-serif';
        ctx.fillText(`Strongest Section: ${bestSection.name} (${bestSection.accuracy}%)`, 76, 1146);
      }

      ctx.fillStyle = '#64748B';
      ctx.font = '24px sans-serif';
      ctx.fillText(
        `${new Date(attempt.createdAtMs).toLocaleDateString()}  ·  Paper2CBT`,
        76,
        1268
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      const safeName = `${attempt.testTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}_wrapped.png`;

      if (blob && navigator.share) {
        const file = new File([blob], safeName, { type: 'image/png' });
        const canShareFile =
          typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
        if (canShareFile) {
          await navigator.share({
            title: `${attempt.testTitle} — Paper2CBT Wrapped`,
            text: `Verdict: ${wrappedVerdict.eraLabel} · Score ${analytics.score}/${analytics.maxScore} (${analytics.accuracyPercent}% acc)`,
            files: [file],
          });
          return;
        }
      }

      const link = document.createElement('a');
      link.download = safeName;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch {
      // Fallback safely if share sheet cancelled
    } finally {
      setSharingWrapped(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setPublishMessage('');
    try {
      await onPublishLeaderboard(attempt);
      setPublishMessage('Score published to the Student Leaderboard!');
    } catch (err) {
      setPublishMessage(
        err instanceof Error ? err.message : 'Unable to publish right now.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleCreateChallenge = async () => {
    if (!onCreateChallengeLink) return;
    setChallengeBusy(true);
    setChallengeErr('');
    try {
      const link = await onCreateChallengeLink(attempt);
      setChallengeLink(link);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link).catch(() => undefined);
        setChallengeCopied(true);
        window.setTimeout(() => setChallengeCopied(false), 2500);
      }
    } catch (err) {
      setChallengeErr(
        err instanceof Error ? err.message : 'Unable to create 1v1 challenge link.'
      );
    } finally {
      setChallengeBusy(false);
    }
  };

  const duelSummary = useMemo(() => {
    const meta = attempt.challengeMeta;
    if (!meta || attempt.status !== 'completed') return null;
    const myPct =
      analytics.maxScore > 0 ? (analytics.score / analytics.maxScore) * 100 : analytics.accuracyPercent;
    const theirPct =
      meta.challengerMaxScore > 0
        ? (meta.challengerScore / meta.challengerMaxScore) * 100
        : meta.challengerAccuracyPercent;
    const won =
      myPct > theirPct || (myPct === theirPct && attempt.totalTimeSec < meta.challengerTimeSec);
    const tied = myPct === theirPct && attempt.totalTimeSec === meta.challengerTimeSec;
    return { meta, won, tied };
  }, [attempt.challengeMeta, attempt.status, attempt.totalTimeSec, analytics]);

  const inspectedRow =
    hoveredQ !== null ? analytics.rows.find((r) => r.questionNumber === hoveredQ) : null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Tests
          </button>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {attempt.testTitle}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{attempt.totalQuestions} Questions</span>
            <span aria-hidden="true">·</span>
            <span>+{attempt.marksCorrect} / -{attempt.marksNegative} Marking</span>
            {sections.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{sections.length} Sections</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{new Date(attempt.createdAtMs).toLocaleDateString()}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onRetake && slides.length > 0 && (
            <button
              type="button"
              onClick={onRetake}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Retake
            </button>
          )}
          {attempt.status === 'completed' && (
            <button
              type="button"
              onClick={() => {
                const canvas = document.createElement('canvas');
                canvas.width = 960;
                canvas.height = 540;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                const grad = ctx.createLinearGradient(0, 0, 960, 540);
                grad.addColorStop(0, '#0F172A');
                grad.addColorStop(1, '#1E3A8A');
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, 960, 540);

                ctx.fillStyle = 'rgba(255,255,255,0.06)';
                ctx.beginPath();
                ctx.arc(840, 90, 180, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#93C5FD';
                ctx.font = 'bold 20px sans-serif';
                ctx.fillText('PAPER2CBT · VERIFIED SCORECARD', 54, 66);

                ctx.fillStyle = '#FFFFFF';
                ctx.font = 'bold 34px sans-serif';
                ctx.fillText(attempt.testTitle.slice(0, 42), 54, 118);

                ctx.fillStyle = 'rgba(255,255,255,0.1)';
                ctx.fillRect(54, 154, 852, 172);

                ctx.fillStyle = '#CBD5E1';
                ctx.font = '600 18px sans-serif';
                ctx.fillText('NET SCORE', 84, 198);
                ctx.fillText('ACCURACY', 370, 198);
                ctx.fillText('TIME SPENT', 630, 198);

                ctx.fillStyle = '#FFFFFF';
                ctx.font = 'bold 54px monospace';
                ctx.fillText(`${analytics.score}/${analytics.maxScore}`, 84, 268);

                ctx.fillStyle = '#34D399';
                ctx.fillText(`${analytics.accuracyPercent}%`, 370, 268);

                ctx.fillStyle = '#FBBF24';
                ctx.fillText(formatDuration(attempt.totalTimeSec), 630, 268);

                ctx.fillStyle = '#E2E8F0';
                ctx.font = '600 22px sans-serif';
                ctx.fillText(
                  `Correct: ${analytics.correctCount}   ·   Wrong: ${analytics.wrongCount}   ·   Unattempted: ${analytics.unattemptedCount}`,
                  54,
                  392
                );

                ctx.fillStyle = '#94A3B8';
                ctx.font = '18px sans-serif';
                ctx.fillText(
                  `${new Date(attempt.createdAtMs).toLocaleDateString()}  ·  Built by @shivangswaraj`,
                  54,
                  478
                );

                const link = document.createElement('a');
                link.download = `${attempt.testTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}_scorecard.png`;
                link.href = canvas.toDataURL('image/png');
                link.click();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500 cursor-pointer"
            >
              <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Download Scorecard
            </button>
          )}

          {attempt.status === 'completed' &&
            isSignedIn &&
            onCreateChallengeLink &&
            (slides.length > 0 || attempt.publicTestId) && (
              <button
                type="button"
                disabled={challengeBusy}
                onClick={handleCreateChallenge}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                {challengeBusy ? 'Creating Link...' : '1v1 Challenge'}
              </button>
            )}

          {attempt.status === 'awaiting_key' ? (
            <button
              type="button"
              onClick={onEnterAnswerKey}
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 cursor-pointer"
            >
              Enter Answer Key
            </button>
          ) : isSignedIn ? (
            <button
              type="button"
              disabled={publishing || attempt.publishedToLeaderboard}
              onClick={handlePublish}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-default"
            >
              <Trophy className="w-4 h-4" />
              {attempt.publishedToLeaderboard
                ? 'Published on Leaderboard'
                : publishing
                  ? 'Publishing...'
                  : 'Share Score to Leaderboard'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-500" />
              Sign In to Join Leaderboard
            </button>
          )}
        </div>
      </div>

      {publishMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {publishMessage}
        </div>
      )}

      {challengeErr && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {challengeErr}
        </div>
      )}

      {challengeLink && (
        <div className="rounded-2xl border border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-extrabold text-orange-800 dark:text-orange-300 flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5" />
              1v1 Challenge Link Ready — Send to a Friend!
            </p>
            <p className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
              {challengeLink}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard?.writeText(challengeLink).catch(() => undefined);
              setChallengeCopied(true);
              window.setTimeout(() => setChallengeCopied(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 cursor-pointer shrink-0"
          >
            {challengeCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {challengeCopied ? 'Copied Link!' : 'Copy Link'}
          </button>
        </div>
      )}

      {/* 1v1 Duel Result Card */}
      {duelSummary && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
            duelSummary.won
              ? 'border-emerald-300 dark:border-emerald-800 bg-gradient-to-br from-emerald-50 via-white to-teal-50/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900'
              : duelSummary.tied
                ? 'border-blue-300 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/25'
                : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Swords
                className={`w-5 h-5 ${
                  duelSummary.won
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : duelSummary.tied
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {duelSummary.won
                  ? `1v1 Victory vs ${duelSummary.meta.challengerName}! (+10 Bonus XP)`
                  : duelSummary.tied
                    ? `1v1 Duel Tied with ${duelSummary.meta.challengerName}!`
                    : `${duelSummary.meta.challengerName} won this 1v1 Duel — Retake to beat them!`}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                  You
                </p>
                <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                  {analytics.score}/{analytics.maxScore}
                </p>
              </div>
              <div className="text-right font-mono text-xs text-slate-600 dark:text-slate-300">
                <p className="font-bold text-emerald-600 dark:text-emerald-400">
                  {analytics.accuracyPercent}% Acc
                </p>
                <p>{formatDuration(attempt.totalTimeSec)}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-orange-600 dark:text-orange-400">
                  {duelSummary.meta.challengerName}
                </p>
                <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                  {duelSummary.meta.challengerScore}/{duelSummary.meta.challengerMaxScore}
                </p>
              </div>
              <div className="text-right font-mono text-xs text-slate-600 dark:text-slate-300">
                <p className="font-bold text-emerald-600 dark:text-emerald-400">
                  {duelSummary.meta.challengerAccuracyPercent}% Acc
                </p>
                <p>{formatDuration(duelSummary.meta.challengerTimeSec)}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Net Score</p>
          <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
            {analytics.score}
            <span className="text-sm font-normal text-slate-400"> / {analytics.maxScore}</span>
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            +{analytics.positiveMarks} positive · -{analytics.negativeDeduction} negative
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Accuracy</p>
          <p className="text-2xl sm:text-3xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
            {analytics.accuracyPercent}%
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            {analytics.correctCount} right · {analytics.wrongCount} wrong
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Attempted</p>
          <p className="text-2xl sm:text-3xl font-extrabold font-mono text-blue-600 dark:text-blue-400 tabular-nums">
            {analytics.attemptedCount}
            <span className="text-sm font-normal text-slate-400"> / {attempt.totalQuestions}</span>
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            {analytics.unattemptedCount} left unattended
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Time</p>
          <p className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
            {formatDuration(analytics.totalTimeSec)}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            Avg {analytics.avgTimeSec}s per question
          </p>
        </div>
      </div>

      {/* Exam Wrapped Verdict Card ("Cooked vs Locked In") */}
      {attempt.status === 'completed' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-300">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Exam Wrapped Verdict</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-300 tabular-nums">
                  {wrappedVerdict.scorePct}% score
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-orange-300 tabular-nums">
                  {streakDays}d streak
                </span>
              </div>
              <h2
                className={`text-xl sm:text-2xl font-extrabold tracking-tight ${
                  wrappedVerdict.tone === 'emerald'
                    ? 'text-emerald-300'
                    : wrappedVerdict.tone === 'rose'
                      ? 'text-rose-300'
                      : wrappedVerdict.tone === 'amber'
                        ? 'text-amber-300'
                        : 'text-blue-300'
                }`}
              >
                {wrappedVerdict.eraLabel}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {wrappedVerdict.oneLiner}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={sharingWrapped}
                onClick={handleDownloadOrShareWrapped}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 text-xs sm:text-sm font-extrabold hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4 text-blue-600" />
                {sharingWrapped ? 'Generating Card...' : 'Share Wrapped Card'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Section-Wise Detailed Breakdown (Shown whenever test has sections) */}
      {sectionStats.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Section-Wise Performance
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                {bestSection && (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Strongest: {bestSection.name} ({bestSection.accuracy}% acc)
                  </span>
                )}
                {weakestSection && (
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Needs Focus: {weakestSection.name} ({weakestSection.accuracy}% acc)
                  </span>
                )}
                {!bestSection && !weakestSection && (
                  <span>Breakdown across each subject section in your paper.</span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {sectionStats.map((sec) => {
              const isBest = bestSection?.id === sec.id;
              const isWeakest = weakestSection?.id === sec.id;
              const isFiltered = sectionFilter === sec.id;
              return (
                <div
                  key={sec.id}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    isFiltered
                      ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/25'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {sec.name}
                        </h3>
                        {isBest && (
                          <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400 shrink-0">
                            MVP
                          </span>
                        )}
                        {isWeakest && (
                          <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400 shrink-0">
                            Focus
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        Q.{sec.startQuestion} – Q.{sec.endQuestion} ({sec.qCount} Qs)
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-base font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
                        {sec.score}
                        <span className="text-xs font-normal text-slate-400">/{sec.maxScore}</span>
                      </p>
                      <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {sec.accuracy}% acc
                      </p>
                    </div>
                  </div>

                  {/* Accuracy & Score Progress Bars */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>Accuracy ({sec.accuracy}%)</span>
                      <span>Score ({sec.scorePct}%)</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-300"
                        style={{ width: `${sec.accuracy}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300 pt-0.5 tabular-nums">
                    <span>
                      <strong className="text-emerald-600 dark:text-emerald-400">{sec.correct}</strong> R ·{' '}
                      <strong className="text-rose-600 dark:text-rose-400">{sec.wrong}</strong> W ·{' '}
                      <span>{sec.unattempted}</span> L
                    </span>
                    <span>
                      {formatDuration(sec.timeSec)} ({sec.avgSec}s/Q)
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80 text-[11px]">
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {sec.negativeLost > 0 ? `-${sec.negativeLost} neg tax` : 'Zero neg tax'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSectionFilter(sec.id);
                        setFilter('all');
                        reviewTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Inspect Questions →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Question-Wise Time & Accuracy Chart */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Question-Wise Time &amp; Accuracy
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {inspectedRow
                ? `Q.${inspectedRow.questionNumber}: ${inspectedRow.timeSec}s · ${inspectedRow.outcome.toUpperCase()} (You: ${inspectedRow.selected || '-'}, Key: ${inspectedRow.correct || '-'})`
                : 'Hover or tap any bar to see exact time and answer details.'}
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              Correct
            </span>
            <span className="inline-flex items-center gap-1.5">
              <XCircle className="w-3.5 h-3.5 text-rose-500" />
              Wrong
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MinusCircle className="w-3.5 h-3.5 text-slate-400" />
              Unattempted
            </span>
          </div>
        </div>

        <div className="overflow-x-auto pb-2">
          <div
            className="flex items-end gap-1.5 h-44 min-w-full"
            style={{ minWidth: `${Math.max(400, analytics.rows.length * 16)}px` }}
          >
            {analytics.rows.map((row) => {
              const heightPct = Math.max(6, Math.round((row.timeSec / maxTimeSec) * 100));
              const barColor =
                row.outcome === 'correct'
                  ? 'bg-emerald-500 hover:bg-emerald-600'
                  : row.outcome === 'wrong'
                    ? 'bg-rose-500 hover:bg-rose-600'
                    : 'bg-slate-300 dark:bg-slate-700 hover:bg-slate-400';

              return (
                <button
                  key={row.questionNumber}
                  type="button"
                  onMouseEnter={() => setHoveredQ(row.questionNumber)}
                  onClick={() => setHoveredQ(row.questionNumber)}
                  className="flex-1 min-w-[10px] max-w-[28px] h-full flex flex-col items-center justify-end gap-1 group cursor-pointer"
                  title={`Q.${row.questionNumber} · ${row.timeSec}s · ${row.outcome}`}
                >
                  <div
                    className={`w-full rounded-t-md transition-colors ${barColor}`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {row.questionNumber}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speed Insights Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
            <Award className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              Fastest Correct:{' '}
              <strong className="font-mono">
                {analytics.fastestCorrectSec !== null ? `${analytics.fastestCorrectSec}s` : '—'}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              Slowest Question:{' '}
              <strong className="font-mono">
                {analytics.slowestQuestionNumber
                  ? `Q.${analytics.slowestQuestionNumber} (${analytics.slowestQuestionSec}s)`
                  : '—'}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
            <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>
              Time on Wrong Answers:{' '}
              <strong className="font-mono">{formatDuration(wrongTimeSec)}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Redemption / Revenge Interactive Review Deck */}
      {attempt.status === 'completed' &&
        slides.length > 0 &&
        (analytics.wrongCount > 0 || analytics.unattemptedCount > 0) && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Flame className="w-4 h-4 text-orange-500" />
                  Redemption / Revenge Deck
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Re-solve missed questions blind to claim Aura +100 &amp; +2 XP each ·{' '}
                  <strong className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {redeemedTotalCount}/{analytics.wrongCount + analytics.unattemptedCount} Redeemed
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sections.length > 0 && (
                  <select
                    aria-label="Filter mistakes by section"
                    value={revengeSectionFilter}
                    onChange={(e) => {
                      setRevengeSectionFilter(e.target.value);
                      setDeckPos(0);
                      setLastAuraBanner(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="all">All Sections</option>
                    {sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setRevengeHideKey((h) => !h)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                >
                  {revengeHideKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {revengeHideKey ? 'Key Hidden (Blind Try)' : 'Key Visible'}
                </button>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                  {(
                    [
                      { id: 'wrong', label: `Wrong (${analytics.wrongCount})` },
                      { id: 'unattempted', label: `Skipped (${analytics.unattemptedCount})` },
                      {
                        id: 'both',
                        label: `All (${analytics.wrongCount + analytics.unattemptedCount})`,
                      },
                    ] as const
                  ).map((tab) => {
                    const activeMode =
                      deckMode === 'wrong' && analytics.wrongCount === 0 && analytics.unattemptedCount > 0
                        ? 'unattempted'
                        : deckMode;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setDeckMode(tab.id);
                          setDeckPos(0);
                          setLastAuraBanner(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                          activeMode === tab.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {activeDeckRow ? (
              <div className="space-y-4">
                {(() => {
                  const qNum = activeDeckRow.questionNumber;
                  const qRedeemed = isQuestionRedeemed(qNum);
                  const pickedOpt = revengePicks[qNum] || '';
                  const showAnswerKey = !revengeHideKey || qRedeemed;

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs sm:text-sm">
                        <div className="flex flex-wrap items-center gap-3 font-mono">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            Q.{qNum}
                          </span>
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            First Try: {activeDeckRow.selected || 'Skipped'}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            Key: {showAnswerKey ? activeDeckRow.correct || '—' : 'Hidden'}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {activeDeckRow.timeSec}s
                          </span>
                          {qRedeemed && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Redeemed
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                          {safeDeckPos + 1} / {reviewDeckRows.length}
                        </span>
                      </div>

                      {activeDeckSlide ? (
                        <div className="rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-3 max-h-[380px] overflow-auto">
                          <img
                            src={activeDeckSlide.imageDataUrl}
                            alt={`Review Question ${qNum}`}
                            referrerPolicy="no-referrer"
                            className="max-w-full max-h-[340px] object-contain mx-auto"
                          />
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 py-4 text-center">
                          Slide image unavailable on this device.
                        </p>
                      )}

                      {/* Quick Re-Attempt Bar */}
                      {activeDeckRow.correct && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              Re-attempt this question to claim +2 XP:
                            </span>
                            {lastAuraBanner && qRedeemed && (
                              <motion.span
                                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className="font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                {lastAuraBanner}
                              </motion.span>
                            )}
                          </div>

                          <div className="grid grid-cols-4 gap-2">
                            {OPTIONS.map((opt) => {
                              const isPicked = pickedOpt === opt;
                              const isCorrectOpt = opt === activeDeckRow.correct;
                              let btnClass =
                                'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-blue-500';
                              if (isPicked && isCorrectOpt) {
                                btnClass = 'border-emerald-600 bg-emerald-600 text-white';
                              } else if (isPicked && !isCorrectOpt) {
                                btnClass = 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300';
                              } else if (qRedeemed && isCorrectOpt) {
                                btnClass = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300';
                              }
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() =>
                                    handleRevengeOptionPick(qNum, opt, activeDeckRow.correct)
                                  }
                                  className={`min-h-[42px] rounded-xl border text-xs sm:text-sm font-mono font-extrabold transition-colors cursor-pointer ${btnClass}`}
                                >
                                  Option {opt}
                                </button>
                              );
                            })}
                          </div>

                          {pickedOpt && pickedOpt !== activeDeckRow.correct && !qRedeemed && (
                            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                              Not {pickedOpt} — eliminate another option or tap &ldquo;Key Hidden&rdquo; to reveal.
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={safeDeckPos === 0}
                    onClick={() => {
                      setDeckPos((p) => Math.max(0, p - 1));
                      setLastAuraBanner(null);
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Prev Mistake
                  </button>
                  <button
                    type="button"
                    disabled={safeDeckPos >= reviewDeckRows.length - 1}
                    onClick={() => {
                      setDeckPos((p) => Math.min(reviewDeckRows.length - 1, p + 1));
                      setLastAuraBanner(null);
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next Mistake
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
                No questions in this filter.
              </p>
            )}
          </div>
        )}

      {/* Question-by-Question Review Table */}
      <div
        ref={reviewTableRef}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Question-by-Question Review
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {sections.length > 0 && (
              <select
                aria-label="Filter by section"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">All Sections</option>
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name} (Q.{sec.startQuestion}-{sec.endQuestion})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(['all', 'correct', 'wrong', 'unattempted'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    filter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-semibold">Q.No</th>
                <th className="py-2.5 px-3 font-semibold">Your Answer</th>
                <th className="py-2.5 px-3 font-semibold">Answer Key</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Time</th>
                <th className="py-2.5 px-3 font-semibold">Marks</th>
                {slides.length > 0 && <th className="py-2.5 pl-3 font-semibold text-right">Slide</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredRows.map((row) => (
                <tr key={row.questionNumber} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-3 font-mono font-bold text-slate-900 dark:text-white">
                    {row.questionNumber}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {row.selected || '—'}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {row.correct || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-semibold">
                    {row.outcome === 'correct' && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Correct
                      </span>
                    )}
                    {row.outcome === 'wrong' && (
                      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                        <XCircle className="w-3.5 h-3.5" />
                        Wrong
                      </span>
                    )}
                    {row.outcome === 'unattempted' && (
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <MinusCircle className="w-3.5 h-3.5" />
                        Unattempted
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.timeSec}s
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono font-bold tabular-nums ${
                      row.marks > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : row.marks < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {row.marks > 0 ? `+${row.marks}` : row.marks}
                  </td>
                  {slides.length > 0 && (
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedSlideIdx(row.questionNumber - 1)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cute Surprise Post-Assessment XP Celebration Modal */}
      <XPCelebrationModal
        open={celebrationXp !== null}
        earnedXp={celebrationXp ?? 0}
        totalXp={totalXp}
        streakDays={streakDays}
        accuracyPercent={analytics.accuracyPercent}
        onClose={() => onDismissCelebration?.()}
      />

      {/* Question Slide Viewer Modal */}
      {selectedSlideIdx !== null && slides[selectedSlideIdx] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelectedSlideIdx(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-mono">
                Question {selectedSlideIdx + 1} · Your Answer:{' '}
                {attempt.answers[selectedSlideIdx] || 'Unattempted'} · Key:{' '}
                {attempt.answerKey[selectedSlideIdx] || '—'}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedSlideIdx(null)}
                className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3 max-h-[70vh] overflow-auto">
              <img
                src={slides[selectedSlideIdx].imageDataUrl}
                alt={`Question ${selectedSlideIdx + 1}`}
                referrerPolicy="no-referrer"
                className="w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
