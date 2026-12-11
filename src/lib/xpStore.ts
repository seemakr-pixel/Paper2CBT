import type { TestAttemptRecord } from '../types';

export interface XPStats {
  totalXp: number;
  todayXp: number;
  todayDate: string;
  streakDays: number;
  lastActiveDate: string;
  lastStreakBonusDate: string;
  questionsSolvedTotal: number;
  testsCompletedTotal: number;
  plannerTasksCompletedTotal: number;
  focusSessionsCompletedTotal: number;
  dailyCheckInsTotal: number;
  flashRecallsCompletedTotal: number;
  pendingAttemptXpById: Record<string, number>;
  awardedAttemptIds: string[];
  awardedNonTestKeys: string[];
}

export interface RankTierInfo {
  level: number;
  title: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
}

const XP_STORAGE_KEY = 'paper2cbt_xp_stats_v2';
const LEGACY_XP_KEY = 'paper2cbt_xp_stats_v1';

// Secret server-agnostic XP formula for exams (never revealed to user in UI)
const XP_PER_ATTEMPT_ON_SUBMIT = 1;
const XP_PER_CORRECT_ANSWER = 2;
const XP_PENALTY_WRONG_ANSWER = 1;

// Non-test engaging habit XP rewards
const XP_PLANNER_TASK = 4;
const XP_DAILY_CHECKIN = 5;
const XP_FLASH_RECALL = 6;

export function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function computeStreakBonusXp(streakDay: number): number {
  if (streakDay <= 0) return 0;
  return 2 + (streakDay - 1) * 3;
}

export function getXPStats(): XPStats {
  const today = todayDateKey();
  try {
    const raw = localStorage.getItem(XP_STORAGE_KEY) || localStorage.getItem(LEGACY_XP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<XPStats>;
      const sameDay = parsed.todayDate === today;
      return {
        totalXp: Math.max(0, Number(parsed.totalXp) || 0),
        todayXp: sameDay ? Math.max(0, Number(parsed.todayXp) || 0) : 0,
        todayDate: today,
        streakDays: Math.max(0, Number(parsed.streakDays) || 0),
        lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
        lastStreakBonusDate:
          typeof parsed.lastStreakBonusDate === 'string' ? parsed.lastStreakBonusDate : '',
        questionsSolvedTotal: Math.max(0, Number(parsed.questionsSolvedTotal) || 0),
        testsCompletedTotal: Math.max(0, Number(parsed.testsCompletedTotal) || 0),
        plannerTasksCompletedTotal: Math.max(0, Number(parsed.plannerTasksCompletedTotal) || 0),
        focusSessionsCompletedTotal: Math.max(0, Number(parsed.focusSessionsCompletedTotal) || 0),
        dailyCheckInsTotal: Math.max(0, Number(parsed.dailyCheckInsTotal) || 0),
        flashRecallsCompletedTotal: Math.max(0, Number(parsed.flashRecallsCompletedTotal) || 0),
        pendingAttemptXpById:
          parsed.pendingAttemptXpById && typeof parsed.pendingAttemptXpById === 'object'
            ? parsed.pendingAttemptXpById
            : {},
        awardedAttemptIds: Array.isArray(parsed.awardedAttemptIds)
          ? parsed.awardedAttemptIds
          : [],
        awardedNonTestKeys: Array.isArray(parsed.awardedNonTestKeys)
          ? parsed.awardedNonTestKeys
          : [],
      };
    }
  } catch {
    // ignore storage read issues
  }
  return {
    totalXp: 0,
    todayXp: 0,
    todayDate: today,
    streakDays: 0,
    lastActiveDate: '',
    lastStreakBonusDate: '',
    questionsSolvedTotal: 0,
    testsCompletedTotal: 0,
    plannerTasksCompletedTotal: 0,
    focusSessionsCompletedTotal: 0,
    dailyCheckInsTotal: 0,
    flashRecallsCompletedTotal: 0,
    pendingAttemptXpById: {},
    awardedAttemptIds: [],
    awardedNonTestKeys: [],
  };
}

function saveXPStats(stats: XPStats): void {
  try {
    localStorage.setItem(XP_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

function advanceStreak(current: XPStats, activeToday: boolean): { streakDays: number; lastActiveDate: string } {
  if (!activeToday) {
    return { streakDays: current.streakDays, lastActiveDate: current.lastActiveDate };
  }
  const today = todayDateKey();
  const yest = yesterdayKey();
  let nextStreak = current.streakDays;
  if (current.lastActiveDate === today) {
    nextStreak = Math.max(1, current.streakDays);
  } else if (current.lastActiveDate === yest) {
    nextStreak = current.streakDays + 1;
  } else {
    nextStreak = 1;
  }
  return { streakDays: nextStreak, lastActiveDate: today };
}

/**
 * Step 1 (on test submission): Silently records XP for every question attempted
 * without exposing any XP popup during or immediately after the test.
 */
export function recordAttemptSubmissionXP(attemptId: string, attemptedCount: number): XPStats {
  const current = getXPStats();
  const submitMarker = `${attemptId}__submit`;
  if (
    current.awardedAttemptIds.includes(submitMarker) ||
    current.awardedAttemptIds.includes(`${attemptId}__graded`)
  ) {
    return current;
  }

  const cleanAttempted = Math.max(0, Math.round(attemptedCount));
  const submitXp = cleanAttempted * XP_PER_ATTEMPT_ON_SUBMIT;
  const today = todayDateKey();
  const streak = advanceStreak(current, cleanAttempted > 0);

  const next: XPStats = {
    ...current,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    questionsSolvedTotal: current.questionsSolvedTotal + cleanAttempted,
    pendingAttemptXpById: {
      ...current.pendingAttemptXpById,
      [attemptId]: submitXp,
    },
    awardedAttemptIds: [...current.awardedAttemptIds, submitMarker],
  };

  saveXPStats(next);
  return next;
}

/**
 * Step 2 (after final assessment via Answer Key):
 * Computes (+2 per right, -1 per wrong + progressive daily streak reward)
 * and returns the combined surprise XP reward for the cute post-assessment celebration card.
 */
export function awardFinalAssessmentXP(
  attemptId: string,
  attemptedCount: number,
  correctCount: number,
  wrongCount: number
): {
  celebrationXp: number;
  stats: XPStats;
} {
  let current = getXPStats();
  const gradedMarker = `${attemptId}__graded`;

  if (current.awardedAttemptIds.includes(gradedMarker)) {
    return { celebrationXp: 0, stats: current };
  }

  const submitMarker = `${attemptId}__submit`;
  let submitXp = current.pendingAttemptXpById[attemptId] ?? 0;
  if (!current.awardedAttemptIds.includes(submitMarker)) {
    current = recordAttemptSubmissionXP(attemptId, attemptedCount);
    submitXp =
      current.pendingAttemptXpById[attemptId] ??
      Math.max(0, Math.round(attemptedCount)) * XP_PER_ATTEMPT_ON_SUBMIT;
  }

  const today = todayDateKey();
  const streak = advanceStreak(current, true);

  const streakBonusXp =
    current.lastStreakBonusDate !== today ? computeStreakBonusXp(streak.streakDays) : 0;

  const accuracyDeltaXp =
    Math.max(0, Math.round(correctCount)) * XP_PER_CORRECT_ANSWER -
    Math.max(0, Math.round(wrongCount)) * XP_PENALTY_WRONG_ANSWER;

  const rawCombinedForTest = submitXp + accuracyDeltaXp + streakBonusXp;
  const celebrationXp = Math.max(0, rawCombinedForTest);

  const updatedPending = { ...current.pendingAttemptXpById };
  delete updatedPending[attemptId];

  const nextTotalXp = Math.max(0, current.totalXp + celebrationXp);
  const nextTodayXp = Math.max(
    0,
    (current.todayDate === today ? current.todayXp : 0) + celebrationXp
  );

  const next: XPStats = {
    ...current,
    totalXp: nextTotalXp,
    todayXp: nextTodayXp,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    lastStreakBonusDate: streakBonusXp > 0 ? today : current.lastStreakBonusDate,
    testsCompletedTotal: current.testsCompletedTotal + 1,
    pendingAttemptXpById: updatedPending,
    awardedAttemptIds: [...current.awardedAttemptIds, gradedMarker],
  };

  saveXPStats(next);
  return { celebrationXp, stats: next };
}

/**
 * Non-test XP booster #1: Ticking off a real Daily Planner task (once per unique task ID).
 */
export function awardPlannerTaskXP(taskId: string): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `planner_${taskId}`;
  if (current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current };
  }
  const today = todayDateKey();
  const todayPlannerAwards = current.awardedNonTestKeys.filter((k) =>
    k.startsWith(`planner_day_${today}_`)
  ).length;
  // Cap rewarded tasks per day to prevent farming while still counting tasks completed
  const dailyKey = `planner_day_${today}_${taskId}`;
  const earnedXp = todayPlannerAwards < 12 ? XP_PLANNER_TASK : 0;
  const streak = advanceStreak(current, true);

  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + earnedXp,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + earnedXp,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    plannerTasksCompletedTotal: current.plannerTasksCompletedTotal + 1,
    awardedNonTestKeys: [...current.awardedNonTestKeys, key, dailyKey].slice(-500),
  };
  saveXPStats(next);
  return { earnedXp, stats: next };
}

/**
 * Non-test XP booster #2: Daily Study Check-In (once per calendar day).
 */
export function awardDailyCheckInXP(dateKey: string): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `checkin_${dateKey}`;
  if (current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current };
  }
  const today = todayDateKey();
  const streak = advanceStreak(current, true);

  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + XP_DAILY_CHECKIN,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + XP_DAILY_CHECKIN,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    dailyCheckInsTotal: current.dailyCheckInsTotal + 1,
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-500),
  };
  saveXPStats(next);
  return { earnedXp: XP_DAILY_CHECKIN, stats: next };
}

/**
 * Non-test XP booster #3: Completing a Focus Timer sprint.
 */
export function awardFocusSprintXP(
  sprintId: string,
  minutesCompleted: number
): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `focus_${sprintId}`;
  if (current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current };
  }
  const today = todayDateKey();
  const earnedXp = Math.max(4, Math.min(25, Math.round(minutesCompleted / 3)));
  const streak = advanceStreak(current, true);

  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + earnedXp,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + earnedXp,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    focusSessionsCompletedTotal: current.focusSessionsCompletedTotal + 1,
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-500),
  };
  saveXPStats(next);
  return { earnedXp, stats: next };
}

/**
 * Non-test XP booster #4: Daily Rapid Concept / Formula Warmup Recall.
 */
export function awardFlashRecallXP(dateKey: string): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `recall_${dateKey}`;
  if (current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current };
  }
  const today = todayDateKey();
  const streak = advanceStreak(current, true);

  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + XP_FLASH_RECALL,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + XP_FLASH_RECALL,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    flashRecallsCompletedTotal: current.flashRecallsCompletedTotal + 1,
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-500),
  };
  saveXPStats(next);
  return { earnedXp: XP_FLASH_RECALL, stats: next };
}

export function reconcileXPFromAttempts(attempts: TestAttemptRecord[]): XPStats {
  let stats = getXPStats();
  for (const att of attempts) {
    if (att.status === 'awaiting_key') {
      stats = recordAttemptSubmissionXP(att.id, att.attemptedCount);
    } else if (att.status === 'completed') {
      stats = awardFinalAssessmentXP(
        att.id,
        att.attemptedCount,
        att.correctCount,
        att.wrongCount
      ).stats;
    }
  }
  return stats;
}

export function mergeXPStatsFromCloud(cloudStats: Partial<XPStats> | null | undefined): XPStats {
  const local = getXPStats();
  if (!cloudStats || typeof cloudStats !== 'object') return local;

  const today = todayDateKey();
  const mergedNonTest = Array.from(
    new Set([
      ...(Array.isArray(cloudStats.awardedNonTestKeys) ? cloudStats.awardedNonTestKeys : []),
      ...local.awardedNonTestKeys,
    ])
  ).slice(-500);

  const mergedAttempts = Array.from(
    new Set([
      ...(Array.isArray(cloudStats.awardedAttemptIds) ? cloudStats.awardedAttemptIds : []),
      ...local.awardedAttemptIds,
    ])
  ).slice(-500);

  const merged: XPStats = {
    totalXp: Math.max(local.totalXp, Number(cloudStats.totalXp) || 0),
    todayXp: Math.max(
      local.todayDate === today ? local.todayXp : 0,
      cloudStats.todayDate === today ? Number(cloudStats.todayXp) || 0 : 0
    ),
    todayDate: today,
    streakDays: Math.max(local.streakDays, Number(cloudStats.streakDays) || 0),
    lastActiveDate:
      local.lastActiveDate >= (cloudStats.lastActiveDate || '')
        ? local.lastActiveDate
        : cloudStats.lastActiveDate || '',
    lastStreakBonusDate:
      local.lastStreakBonusDate >= (cloudStats.lastStreakBonusDate || '')
        ? local.lastStreakBonusDate
        : cloudStats.lastStreakBonusDate || '',
    questionsSolvedTotal: Math.max(
      local.questionsSolvedTotal,
      Number(cloudStats.questionsSolvedTotal) || 0
    ),
    testsCompletedTotal: Math.max(
      local.testsCompletedTotal,
      Number(cloudStats.testsCompletedTotal) || 0
    ),
    plannerTasksCompletedTotal: Math.max(
      local.plannerTasksCompletedTotal,
      Number(cloudStats.plannerTasksCompletedTotal) || 0
    ),
    focusSessionsCompletedTotal: Math.max(
      local.focusSessionsCompletedTotal,
      Number(cloudStats.focusSessionsCompletedTotal) || 0
    ),
    dailyCheckInsTotal: Math.max(
      local.dailyCheckInsTotal,
      Number(cloudStats.dailyCheckInsTotal) || 0
    ),
    flashRecallsCompletedTotal: Math.max(
      local.flashRecallsCompletedTotal,
      Number(cloudStats.flashRecallsCompletedTotal) || 0
    ),
    pendingAttemptXpById: {
      ...(cloudStats.pendingAttemptXpById || {}),
      ...local.pendingAttemptXpById,
    },
    awardedAttemptIds: mergedAttempts,
    awardedNonTestKeys: mergedNonTest,
  };

  saveXPStats(merged);
  return merged;
}

const RANK_TITLES = [
  'Starter',
  'Focused',
  'Challenger',
  'Sprinter',
  'Scholar',
  'Topper',
  'Prodigy',
  'Ranker',
  'Mastermind',
  'Legend',
];

export function computeRankTier(totalXp: number): RankTierInfo {
  let level = 1;
  let floor = 0;
  let span = 100;

  while (totalXp >= floor + span && level < 50) {
    floor += span;
    level++;
    span = 100 + (level - 1) * 50;
  }

  const currentLevelXp = totalXp - floor;
  const nextLevelXp = span;
  const progressPercent = Math.min(100, Math.round((currentLevelXp / span) * 100));
  const title = RANK_TITLES[Math.min(level - 1, RANK_TITLES.length - 1)];

  return {
    level,
    title,
    currentLevelXp,
    nextLevelXp,
    progressPercent,
  };
}
