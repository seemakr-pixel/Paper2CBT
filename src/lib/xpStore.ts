import type { TestAttemptRecord } from '../types';

export interface XPStats {
  totalXp: number;
  todayXp: number;
  todayDate: string;
  streakDays: number;
  lastActiveDate: string;
  lastStreakBonusDate: string;
  streakFreezes: number;
  lastFreezeSavedDate: string;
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
export const XP_REVENGE_REDEMPTION = 2;
export const STREAK_FREEZE_COST_XP = 25;
export const MAX_STREAK_FREEZES = 3;

export function formatLocalDateKey(d = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayDateKey(): string {
  return formatLocalDateKey(new Date());
}

function yesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalDateKey(d);
}

function dayBeforeYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 2);
  return formatLocalDateKey(d);
}

function computeStreakBonusXp(streakDay: number): number {
  if (streakDay <= 0) return 0;
  return 2 + (streakDay - 1) * 3;
}

export function isStreakAtRisk(stats: XPStats): boolean {
  if (stats.streakDays < 2) return false;
  const today = todayDateKey();
  return stats.lastActiveDate !== today;
}

function applyAutoStreakFreezeIfEligible(stats: XPStats): { next: XPStats; changed: boolean } {
  const dby = dayBeforeYesterdayKey();
  const yest = yesterdayKey();
  const today = todayDateKey();

  if (
    stats.streakDays > 0 &&
    stats.lastActiveDate === dby &&
    stats.streakFreezes > 0 &&
    stats.lastFreezeSavedDate !== today
  ) {
    return {
      changed: true,
      next: {
        ...stats,
        lastActiveDate: yest,
        streakFreezes: Math.max(0, stats.streakFreezes - 1),
        lastFreezeSavedDate: today,
      },
    };
  }
  return { next: stats, changed: false };
}

export function getXPStats(): XPStats {
  const today = todayDateKey();
  try {
    const raw = localStorage.getItem(XP_STORAGE_KEY) || localStorage.getItem(LEGACY_XP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<XPStats>;
      const sameDay = parsed.todayDate === today;
      const base: XPStats = {
        totalXp: Math.max(0, Number(parsed.totalXp) || 0),
        todayXp: sameDay ? Math.max(0, Number(parsed.todayXp) || 0) : 0,
        todayDate: today,
        streakDays: Math.max(0, Number(parsed.streakDays) || 0),
        lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
        lastStreakBonusDate:
          typeof parsed.lastStreakBonusDate === 'string' ? parsed.lastStreakBonusDate : '',
        streakFreezes:
          typeof parsed.streakFreezes === 'number'
            ? Math.max(0, Math.min(MAX_STREAK_FREEZES, parsed.streakFreezes))
            : 1,
        lastFreezeSavedDate:
          typeof parsed.lastFreezeSavedDate === 'string' ? parsed.lastFreezeSavedDate : '',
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
      const protectedResult = applyAutoStreakFreezeIfEligible(base);
      if (protectedResult.changed) {
        saveXPStats(protectedResult.next);
      }
      return protectedResult.next;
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
    streakFreezes: 1,
    lastFreezeSavedDate: '',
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

function advanceStreak(
  current: XPStats,
  activeToday: boolean
): {
  streakDays: number;
  lastActiveDate: string;
  streakFreezes: number;
  lastFreezeSavedDate: string;
} {
  if (!activeToday) {
    return {
      streakDays: current.streakDays,
      lastActiveDate: current.lastActiveDate,
      streakFreezes: current.streakFreezes,
      lastFreezeSavedDate: current.lastFreezeSavedDate,
    };
  }
  const today = todayDateKey();
  const yest = yesterdayKey();
  const dby = dayBeforeYesterdayKey();
  let nextStreak = current.streakDays;
  let nextFreezes = current.streakFreezes;
  let nextSavedDate = current.lastFreezeSavedDate;

  if (current.lastActiveDate === today) {
    nextStreak = Math.max(1, current.streakDays);
  } else if (current.lastActiveDate === yest) {
    nextStreak = current.streakDays + 1;
  } else if (current.lastActiveDate === dby && current.streakDays > 0 && current.streakFreezes > 0) {
    nextStreak = current.streakDays + 1;
    nextFreezes = Math.max(0, current.streakFreezes - 1);
    nextSavedDate = today;
  } else {
    nextStreak = 1;
  }

  // Earn +1 Streak Freeze on every 5-day milestone if room remains
  if (
    current.lastActiveDate !== today &&
    nextStreak > 0 &&
    nextStreak % 5 === 0 &&
    nextFreezes < MAX_STREAK_FREEZES
  ) {
    nextFreezes += 1;
  }

  return {
    streakDays: nextStreak,
    lastActiveDate: today,
    streakFreezes: nextFreezes,
    lastFreezeSavedDate: nextSavedDate,
  };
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
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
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
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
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
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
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
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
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
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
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
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
    flashRecallsCompletedTotal: current.flashRecallsCompletedTotal + 1,
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-500),
  };
  saveXPStats(next);
  return { earnedXp: XP_FLASH_RECALL, stats: next };
}

/**
 * Redemption / Revenge Deck XP: Solving a previously missed or skipped question cleanly.
 */
export function awardRevengeRedemptionXP(
  attemptId: string,
  questionNumber: number
): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `revenge_${attemptId}_${questionNumber}`;
  if (current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current };
  }
  const today = todayDateKey();
  const streak = advanceStreak(current, true);

  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + XP_REVENGE_REDEMPTION,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + XP_REVENGE_REDEMPTION,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-500),
  };
  saveXPStats(next);
  return { earnedXp: XP_REVENGE_REDEMPTION, stats: next };
}

/**
 * Unlock/Equip +1 Streak Freeze Shield using 25 Rank XP (max 3 shields).
 */
export function buyStreakFreezeWithXP(): {
  ok: boolean;
  reason?: string;
  stats: XPStats;
} {
  const current = getXPStats();
  if (current.streakFreezes >= MAX_STREAK_FREEZES) {
    return { ok: false, reason: `Max ${MAX_STREAK_FREEZES} Freeze Shields already equipped!`, stats: current };
  }
  if (current.totalXp < STREAK_FREEZE_COST_XP) {
    return {
      ok: false,
      reason: `Need ${STREAK_FREEZE_COST_XP} XP to equip a Freeze Shield (${STREAK_FREEZE_COST_XP - current.totalXp} XP more).`,
      stats: current,
    };
  }
  const next: XPStats = {
    ...current,
    totalXp: Math.max(0, current.totalXp - STREAK_FREEZE_COST_XP),
    streakFreezes: current.streakFreezes + 1,
  };
  saveXPStats(next);
  return { ok: true, stats: next };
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
  const cloudNonTestArr = Array.isArray(cloudStats.awardedNonTestKeys)
    ? cloudStats.awardedNonTestKeys
    : [];
  const cloudNonTestSet = new Set(cloudNonTestArr);

  // Calculate unseen pre-login / offline non-test XP & counts not yet present in cloudStats
  let unseenTotalXp = 0;
  let unseenTodayXp = 0;
  let unseenTasks = 0;
  let unseenFocus = 0;
  let unseenCheckIns = 0;
  let unseenRecalls = 0;

  for (const key of local.awardedNonTestKeys) {
    if (cloudNonTestSet.has(key)) continue;
    if (key.startsWith('planner_') && !key.startsWith('planner_day_')) {
      unseenTasks++;
      unseenTotalXp += XP_PLANNER_TASK;
      if (local.awardedNonTestKeys.includes(`planner_day_${today}_${key.slice(8)}`)) {
        unseenTodayXp += XP_PLANNER_TASK;
      }
    } else if (key.startsWith('checkin_')) {
      unseenCheckIns++;
      unseenTotalXp += XP_DAILY_CHECKIN;
      if (key === `checkin_${today}`) unseenTodayXp += XP_DAILY_CHECKIN;
    } else if (key.startsWith('recall_')) {
      unseenRecalls++;
      unseenTotalXp += XP_FLASH_RECALL;
      if (key === `recall_${today}`) unseenTodayXp += XP_FLASH_RECALL;
    } else if (key.startsWith('focus_')) {
      unseenFocus++;
      unseenTotalXp += 6;
      if (local.todayDate === today) unseenTodayXp += 6;
    } else if (key.startsWith('revenge_')) {
      unseenTotalXp += XP_REVENGE_REDEMPTION;
      if (local.todayDate === today) unseenTodayXp += XP_REVENGE_REDEMPTION;
    }
  }

  const mergedNonTest = Array.from(new Set([...cloudNonTestArr, ...local.awardedNonTestKeys])).slice(-500);

  const cloudAttemptsArr = Array.isArray(cloudStats.awardedAttemptIds)
    ? cloudStats.awardedAttemptIds
    : [];
  const mergedAttempts = Array.from(new Set([...cloudAttemptsArr, ...local.awardedAttemptIds])).slice(-500);

  const cloudTotalXp = Math.max(0, Number(cloudStats.totalXp) || 0);
  const cloudTodayXp = cloudStats.todayDate === today ? Math.max(0, Number(cloudStats.todayXp) || 0) : 0;
  const localTodayXp = local.todayDate === today ? Math.max(0, local.todayXp) : 0;

  const yest = yesterdayKey();
  const cloudStreak = Math.max(0, Number(cloudStats.streakDays) || 0);
  const localStreak = Math.max(0, local.streakDays || 0);
  let mergedStreak = Math.max(localStreak, cloudStreak);
  if (local.lastActiveDate === today && cloudStats.lastActiveDate === yest && cloudStreak >= localStreak) {
    mergedStreak = cloudStreak + 1;
  }

  const cloudFreezes =
    typeof cloudStats.streakFreezes === 'number'
      ? Math.max(0, Math.min(MAX_STREAK_FREEZES, cloudStats.streakFreezes))
      : 1;

  const merged: XPStats = {
    totalXp: Math.max(local.totalXp, cloudTotalXp + unseenTotalXp),
    todayXp: Math.max(localTodayXp, cloudTodayXp + unseenTodayXp),
    todayDate: today,
    streakDays: mergedStreak,
    lastActiveDate:
      local.lastActiveDate >= (cloudStats.lastActiveDate || '')
        ? local.lastActiveDate
        : cloudStats.lastActiveDate || '',
    lastStreakBonusDate:
      local.lastStreakBonusDate >= (cloudStats.lastStreakBonusDate || '')
        ? local.lastStreakBonusDate
        : cloudStats.lastStreakBonusDate || '',
    streakFreezes: Math.max(local.streakFreezes, cloudFreezes),
    lastFreezeSavedDate:
      local.lastFreezeSavedDate >= (cloudStats.lastFreezeSavedDate || '')
        ? local.lastFreezeSavedDate
        : cloudStats.lastFreezeSavedDate || '',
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
      (Number(cloudStats.plannerTasksCompletedTotal) || 0) + unseenTasks
    ),
    focusSessionsCompletedTotal: Math.max(
      local.focusSessionsCompletedTotal,
      (Number(cloudStats.focusSessionsCompletedTotal) || 0) + unseenFocus
    ),
    dailyCheckInsTotal: Math.max(
      local.dailyCheckInsTotal,
      (Number(cloudStats.dailyCheckInsTotal) || 0) + unseenCheckIns
    ),
    flashRecallsCompletedTotal: Math.max(
      local.flashRecallsCompletedTotal,
      (Number(cloudStats.flashRecallsCompletedTotal) || 0) + unseenRecalls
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
