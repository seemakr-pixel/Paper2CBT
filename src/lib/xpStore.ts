import type { TestAttemptRecord } from '../types';

export interface XPStats {
  seasonId: string;
  prevSeasonId?: string;
  prevSeasonXp?: number;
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
  unbrokenFocusSessionsTotal: number;
  focusDuelsWonTotal: number;
  focusBoostArmed: boolean;
  dailyCheckInsTotal: number;
  flashRecallsCompletedTotal: number;
  pendingAttemptXpById: Record<string, number>;
  xpByAttemptId: Record<string, number>;
  xpByPlannerTaskId: Record<string, number>;
  xpByNonTestKey: Record<string, number>;
  awardDateByItemId: Record<string, string>;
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

export interface XPSeasonInfo {
  seasonId: string;
  seasonNumber: number;
  daysElapsed: number;
  daysRemaining: number;
  seasonLengthDays: number;
  nextResetMs: number;
}

export interface PreviousSeasonWindow {
  seasonId: string;
  seasonNumber: number;
  startMs: number;
  endMs: number;
}

const XP_STORAGE_KEY = 'paper2cbt_xp_stats_v2';
const LEGACY_XP_KEY = 'paper2cbt_xp_stats_v1';

// Global 15-day fair-competition XP cycle anchored at 2026-01-01T00:00:00Z
export const XP_SEASON_LENGTH_DAYS = 15;
const SEASON_EPOCH_ANCHOR_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;
const SEASON_DURATION_MS = XP_SEASON_LENGTH_DAYS * DAY_MS;

export function getCurrentSeasonInfo(nowMs = Date.now()): XPSeasonInfo {
  const diff = Math.max(0, nowMs - SEASON_EPOCH_ANCHOR_MS);
  const seasonNumber = Math.floor(diff / SEASON_DURATION_MS) + 1;
  const seasonStartMs = SEASON_EPOCH_ANCHOR_MS + (seasonNumber - 1) * SEASON_DURATION_MS;
  const nextResetMs = seasonStartMs + SEASON_DURATION_MS;
  const msElapsed = Math.max(0, nowMs - seasonStartMs);
  const daysElapsed = Math.min(XP_SEASON_LENGTH_DAYS, Math.floor(msElapsed / DAY_MS) + 1);
  const daysRemaining = Math.max(1, Math.ceil((nextResetMs - nowMs) / DAY_MS));
  return {
    seasonId: `S${seasonNumber}`,
    seasonNumber,
    daysElapsed,
    daysRemaining,
    seasonLengthDays: XP_SEASON_LENGTH_DAYS,
    nextResetMs,
  };
}

export function getPreviousSeasonInfo(nowMs = Date.now()): PreviousSeasonWindow | null {
  const current = getCurrentSeasonInfo(nowMs);
  if (current.seasonNumber <= 1) return null;
  const seasonNumber = current.seasonNumber - 1;
  const startMs = SEASON_EPOCH_ANCHOR_MS + (seasonNumber - 1) * SEASON_DURATION_MS;
  const endMs = startMs + SEASON_DURATION_MS;
  return {
    seasonId: `S${seasonNumber}`,
    seasonNumber,
    startMs,
    endMs,
  };
}

// Secret server-agnostic XP formula for exams
const XP_PER_ATTEMPT_ON_SUBMIT = 1;
const XP_PER_CORRECT_ANSWER = 2;
const XP_PENALTY_WRONG_ANSWER = 1;

// Non-test engaging habit XP rewards
const XP_PLANNER_TASK = 4;
const XP_DAILY_CHECKIN = 5;
const XP_FLASH_RECALL = 6;
export const XP_REVENGE_REDEMPTION = 2;
export const XP_DUEL_VICTORY = 10;
export const XP_FOCUS_DUEL_WIN = 8;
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

function sanitizeNumberRecord(input: unknown): Record<string, number> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const n = Number(v);
    if (typeof k === 'string' && Number.isFinite(n) && n >= 0) {
      out[k] = n;
    }
  }
  return out;
}

function sanitizeStringRecord(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

function applySeasonRolloverIfNeeded(stats: XPStats): { next: XPStats; changed: boolean } {
  const currentSeason = getCurrentSeasonInfo();
  const prevSeason = getPreviousSeasonInfo();
  if (stats.seasonId === currentSeason.seasonId) {
    return { next: stats, changed: false };
  }

  const rolledFromImmediatePrev = Boolean(prevSeason && stats.seasonId === prevSeason.seasonId);
  const preservedPrevId = prevSeason ? prevSeason.seasonId : undefined;
  const preservedPrevXp = rolledFromImmediatePrev
    ? Math.max(0, Number(stats.totalXp) || 0)
    : prevSeason && stats.prevSeasonId === prevSeason.seasonId
      ? Math.max(0, Number(stats.prevSeasonXp) || 0)
      : 0;

  // Every 15 days reset competitive seasonal XP back to 0 for fair competition!
  // Preserve prevSeasonId/prevSeasonXp so last season's podium badges & fallback standings work accurately.
  return {
    changed: true,
    next: {
      ...stats,
      seasonId: currentSeason.seasonId,
      prevSeasonId: preservedPrevId,
      prevSeasonXp: preservedPrevXp,
      totalXp: 0,
      todayXp: 0,
      pendingAttemptXpById: {},
      xpByAttemptId: {},
      xpByPlannerTaskId: {},
      xpByNonTestKey: {},
      awardDateByItemId: {},
    },
  };
}

export function getXPStats(): XPStats {
  const today = todayDateKey();
  const season = getCurrentSeasonInfo();
  try {
    const raw = localStorage.getItem(XP_STORAGE_KEY) || localStorage.getItem(LEGACY_XP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<XPStats>;
      const sameDay = parsed.todayDate === today;
      const base: XPStats = {
        seasonId:
          typeof parsed.seasonId === 'string' && parsed.seasonId
            ? parsed.seasonId
            : season.seasonId,
        ...(typeof parsed.prevSeasonId === 'string' && parsed.prevSeasonId
          ? { prevSeasonId: parsed.prevSeasonId }
          : {}),
        ...(typeof parsed.prevSeasonXp === 'number'
          ? { prevSeasonXp: Math.max(0, Number(parsed.prevSeasonXp) || 0) }
          : {}),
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
        unbrokenFocusSessionsTotal: Math.max(0, Number(parsed.unbrokenFocusSessionsTotal) || 0),
        focusDuelsWonTotal: Math.max(0, Number(parsed.focusDuelsWonTotal) || 0),
        focusBoostArmed: Boolean(parsed.focusBoostArmed),
        dailyCheckInsTotal: Math.max(0, Number(parsed.dailyCheckInsTotal) || 0),
        flashRecallsCompletedTotal: Math.max(0, Number(parsed.flashRecallsCompletedTotal) || 0),
        pendingAttemptXpById: sanitizeNumberRecord(parsed.pendingAttemptXpById),
        xpByAttemptId: sanitizeNumberRecord(parsed.xpByAttemptId),
        xpByPlannerTaskId: sanitizeNumberRecord(parsed.xpByPlannerTaskId),
        xpByNonTestKey: sanitizeNumberRecord(parsed.xpByNonTestKey),
        awardDateByItemId: sanitizeStringRecord(parsed.awardDateByItemId),
        awardedAttemptIds: Array.isArray(parsed.awardedAttemptIds)
          ? parsed.awardedAttemptIds
          : [],
        awardedNonTestKeys: Array.isArray(parsed.awardedNonTestKeys)
          ? parsed.awardedNonTestKeys
          : [],
      };
      const seasonRes = applySeasonRolloverIfNeeded(base);
      const protectedResult = applyAutoStreakFreezeIfEligible(seasonRes.next);
      if (seasonRes.changed || protectedResult.changed) {
        saveXPStats(protectedResult.next);
      }
      return protectedResult.next;
    }
  } catch {
    // ignore storage read issues
  }
  return {
    seasonId: season.seasonId,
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
    unbrokenFocusSessionsTotal: 0,
    focusDuelsWonTotal: 0,
    focusBoostArmed: false,
    dailyCheckInsTotal: 0,
    flashRecallsCompletedTotal: 0,
    pendingAttemptXpById: {},
    xpByAttemptId: {},
    xpByPlannerTaskId: {},
    xpByNonTestKey: {},
    awardDateByItemId: {},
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
 * Step 1 (on test submission): Silently records pending XP for every question attempted.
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
    awardedAttemptIds: [...current.awardedAttemptIds, submitMarker].slice(-600),
  };

  saveXPStats(next);
  return next;
}

/**
 * Step 2 (after final assessment via Answer Key):
 * Computes (+2 per right, -1 per wrong + progressive daily streak reward),
 * records exact claim amount under xpByAttemptId for full rollback if deleted later,
 * and returns combined XP reward.
 */
export function awardFinalAssessmentXP(
  attemptId: string,
  attemptedCount: number,
  correctCount: number,
  wrongCount: number
): {
  celebrationXp: number;
  stats: XPStats;
  monkBoostApplied: boolean;
} {
  let current = getXPStats();
  const gradedMarker = `${attemptId}__graded`;

  if (current.awardedAttemptIds.includes(gradedMarker)) {
    return { celebrationXp: 0, stats: current, monkBoostApplied: false };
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

  const rawCombinedForTest = Math.max(0, submitXp + accuracyDeltaXp + streakBonusXp);
  const monkBoostApplied = Boolean(current.focusBoostArmed && rawCombinedForTest > 0);
  const celebrationXp = monkBoostApplied
    ? Math.ceil(rawCombinedForTest * 1.25)
    : rawCombinedForTest;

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
    focusBoostArmed: monkBoostApplied ? false : current.focusBoostArmed,
    pendingAttemptXpById: updatedPending,
    xpByAttemptId: {
      ...current.xpByAttemptId,
      [attemptId]: celebrationXp,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [`att_${attemptId}`]: today,
    },
    awardedAttemptIds: [...current.awardedAttemptIds, gradedMarker].slice(-600),
  };

  saveXPStats(next);
  return { celebrationXp, stats: next, monkBoostApplied };
}

/**
 * Exact XP Rollback when user deletes a test attempt!
 * Removes test XP, plus any Revenge Deck XP earned inside that deleted test, and pending XP.
 */
export function revokeAttemptXP(attempt: Pick<TestAttemptRecord, 'id' | 'status' | 'attemptedCount' | 'correctCount' | 'wrongCount'>): {
  removedXp: number;
  stats: XPStats;
} {
  const current = getXPStats();
  const today = todayDateKey();
  let removedTotal = 0;
  let removedToday = 0;

  const updatedPending = { ...current.pendingAttemptXpById };
  delete updatedPending[attempt.id];

  const updatedByAttempt = { ...current.xpByAttemptId };
  const updatedDates = { ...current.awardDateByItemId };
  const updatedByNonTest = { ...current.xpByNonTestKey };

  const gradedMarker = `${attempt.id}__graded`;
  const submitMarker = `${attempt.id}__submit`;
  const wasGraded = current.awardedAttemptIds.includes(gradedMarker);
  const wasSubmitted = current.awardedAttemptIds.includes(submitMarker);

  if (wasGraded) {
    let trackedXp = updatedByAttempt[attempt.id];
    if (typeof trackedXp !== 'number') {
      // Estimate base XP if granted prior to per-item tracking
      const submitPart = Math.max(0, Math.round(attempt.attemptedCount)) * XP_PER_ATTEMPT_ON_SUBMIT;
      const deltaPart =
        Math.max(0, Math.round(attempt.correctCount)) * XP_PER_CORRECT_ANSWER -
        Math.max(0, Math.round(attempt.wrongCount)) * XP_PENALTY_WRONG_ANSWER;
      trackedXp = Math.max(0, submitPart + deltaPart);
    }
    removedTotal += trackedXp;
    if (updatedDates[`att_${attempt.id}`] === today) {
      removedToday += trackedXp;
    }
  }
  delete updatedByAttempt[attempt.id];
  delete updatedDates[`att_${attempt.id}`];

  // Also revoke any Revenge Deck XP or 1v1 Duel bonus XP unlocked on this deleted attempt
  const revengePrefix = `revenge_${attempt.id}_`;
  const duelPrefix = `duel_${attempt.id}__`;
  const remainingNonTestKeys: string[] = [];
  for (const key of current.awardedNonTestKeys) {
    if (key.startsWith(revengePrefix) || key.startsWith(duelPrefix)) {
      const defaultBonus = key.startsWith(duelPrefix) ? XP_DUEL_VICTORY : XP_REVENGE_REDEMPTION;
      const rXp = updatedByNonTest[key] ?? defaultBonus;
      removedTotal += rXp;
      if (updatedDates[key] === today) {
        removedToday += rXp;
      }
      delete updatedByNonTest[key];
      delete updatedDates[key];
    } else {
      remainingNonTestKeys.push(key);
    }
  }

  const next: XPStats = {
    ...current,
    totalXp: Math.max(0, current.totalXp - removedTotal),
    todayXp:
      current.todayDate === today
        ? Math.max(0, current.todayXp - removedToday)
        : 0,
    todayDate: today,
    questionsSolvedTotal: wasSubmitted
      ? Math.max(0, current.questionsSolvedTotal - Math.max(0, Math.round(attempt.attemptedCount)))
      : current.questionsSolvedTotal,
    testsCompletedTotal: wasGraded
      ? Math.max(0, current.testsCompletedTotal - 1)
      : current.testsCompletedTotal,
    pendingAttemptXpById: updatedPending,
    xpByAttemptId: updatedByAttempt,
    xpByNonTestKey: updatedByNonTest,
    awardDateByItemId: updatedDates,
    awardedAttemptIds: current.awardedAttemptIds.filter(
      (id) => id !== gradedMarker && id !== submitMarker
    ),
    awardedNonTestKeys: remainingNonTestKeys,
  };

  saveXPStats(next);
  return { removedXp: removedTotal, stats: next };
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
    xpByPlannerTaskId: {
      ...current.xpByPlannerTaskId,
      [taskId]: earnedXp,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [`plan_${taskId}`]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key, dailyKey].slice(-600),
  };
  saveXPStats(next);
  return { earnedXp, stats: next };
}

/**
 * Exact XP Rollback when user deletes or unchecks a Daily Planner task!
 */
export function revokePlannerTaskXP(taskId: string): { removedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `planner_${taskId}`;
  const wasAwarded = current.awardedNonTestKeys.includes(key);
  if (!wasAwarded) {
    return { removedXp: 0, stats: current };
  }

  const today = todayDateKey();
  const hadDailyMarkerToday = current.awardedNonTestKeys.includes(`planner_day_${today}_${taskId}`);
  const trackedXp =
    typeof current.xpByPlannerTaskId[taskId] === 'number'
      ? current.xpByPlannerTaskId[taskId]
      : current.awardedNonTestKeys.some((k) => k.startsWith('planner_day_') && k.endsWith(`_${taskId}`))
        ? XP_PLANNER_TASK
        : 0;

  const updatedByTask = { ...current.xpByPlannerTaskId };
  delete updatedByTask[taskId];

  const updatedDates = { ...current.awardDateByItemId };
  const wasAwardedToday = updatedDates[`plan_${taskId}`] === today || hadDailyMarkerToday;
  delete updatedDates[`plan_${taskId}`];

  const next: XPStats = {
    ...current,
    totalXp: Math.max(0, current.totalXp - trackedXp),
    todayXp:
      current.todayDate === today
        ? Math.max(0, current.todayXp - (wasAwardedToday ? trackedXp : 0))
        : 0,
    todayDate: today,
    plannerTasksCompletedTotal: Math.max(0, current.plannerTasksCompletedTotal - 1),
    xpByPlannerTaskId: updatedByTask,
    awardDateByItemId: updatedDates,
    awardedNonTestKeys: current.awardedNonTestKeys.filter(
      (k) => k !== key && !(k.startsWith('planner_day_') && k.endsWith(`_${taskId}`))
    ),
  };

  saveXPStats(next);
  return { removedXp: trackedXp, stats: next };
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
    xpByNonTestKey: {
      ...current.xpByNonTestKey,
      [key]: XP_DAILY_CHECKIN,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [key]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-600),
  };
  saveXPStats(next);
  return { earnedXp: XP_DAILY_CHECKIN, stats: next };
}

/**
 * Non-test XP booster #3: Completing a Focus Timer sprint.
 * Unbroken >= 15 min sprints also arm a 1.25x Deep Work multiplier for your next graded test!
 */
export function awardFocusSprintXP(
  sprintId: string,
  minutesCompleted: number,
  unbroken = true
): { earnedXp: number; stats: XPStats; armedBoost: boolean } {
  const current = getXPStats();
  const key = `focus_${sprintId}`;
  if (current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current, armedBoost: false };
  }
  const today = todayDateKey();
  const earnedXp = Math.max(4, Math.min(25, Math.round(minutesCompleted / 3)));
  const streak = advanceStreak(current, true);
  const qualifyUnbroken = unbroken && minutesCompleted >= 15;
  const armedBoost = qualifyUnbroken && !current.focusBoostArmed;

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
    unbrokenFocusSessionsTotal:
      current.unbrokenFocusSessionsTotal + (qualifyUnbroken ? 1 : 0),
    focusBoostArmed: qualifyUnbroken ? true : current.focusBoostArmed,
    xpByNonTestKey: {
      ...current.xpByNonTestKey,
      [key]: earnedXp,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [key]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-600),
  };
  saveXPStats(next);
  return { earnedXp, stats: next, armedBoost };
}

/**
 * 1v1 Live Focus Duel Win Bonus: +8 XP for finishing a synchronized focus sprint cleaner than your opponent.
 */
export function awardFocusDuelWinXP(duelId: string): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const key = `focusduel_${duelId}`;
  if (!duelId || current.awardedNonTestKeys.includes(key)) {
    return { earnedXp: 0, stats: current };
  }
  const today = todayDateKey();
  const streak = advanceStreak(current, true);
  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + XP_FOCUS_DUEL_WIN,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + XP_FOCUS_DUEL_WIN,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
    focusDuelsWonTotal: current.focusDuelsWonTotal + 1,
    xpByNonTestKey: {
      ...current.xpByNonTestKey,
      [key]: XP_FOCUS_DUEL_WIN,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [key]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-600),
  };
  saveXPStats(next);
  return { earnedXp: XP_FOCUS_DUEL_WIN, stats: next };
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
    xpByNonTestKey: {
      ...current.xpByNonTestKey,
      [key]: XP_FLASH_RECALL,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [key]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-600),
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
    xpByNonTestKey: {
      ...current.xpByNonTestKey,
      [key]: XP_REVENGE_REDEMPTION,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [key]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-600),
  };
  saveXPStats(next);
  return { earnedXp: XP_REVENGE_REDEMPTION, stats: next };
}

/**
 * 1v1 Profile Duel Victory Bonus: +10 XP when you beat a friend's score on their test (once per challengeId).
 */
export function awardDuelVictoryXP(
  attemptId: string,
  challengeId: string
): { earnedXp: number; stats: XPStats } {
  const current = getXPStats();
  const cleanChallengeId = challengeId.trim();
  if (!cleanChallengeId) return { earnedXp: 0, stats: current };
  const alreadyWonThisChallenge = current.awardedNonTestKeys.some(
    (k) => k.startsWith('duel_') && k.endsWith(`__${cleanChallengeId}`)
  );
  if (alreadyWonThisChallenge) {
    return { earnedXp: 0, stats: current };
  }
  const key = `duel_${attemptId}__${cleanChallengeId}`;
  const today = todayDateKey();
  const streak = advanceStreak(current, true);

  const next: XPStats = {
    ...current,
    totalXp: current.totalXp + XP_DUEL_VICTORY,
    todayXp: (current.todayDate === today ? current.todayXp : 0) + XP_DUEL_VICTORY,
    todayDate: today,
    streakDays: streak.streakDays,
    lastActiveDate: streak.lastActiveDate,
    streakFreezes: streak.streakFreezes,
    lastFreezeSavedDate: streak.lastFreezeSavedDate,
    xpByNonTestKey: {
      ...current.xpByNonTestKey,
      [key]: XP_DUEL_VICTORY,
    },
    awardDateByItemId: {
      ...current.awardDateByItemId,
      [key]: today,
    },
    awardedNonTestKeys: [...current.awardedNonTestKeys, key].slice(-600),
  };
  saveXPStats(next);
  return { earnedXp: XP_DUEL_VICTORY, stats: next };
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
  const seasonStartMs =
    SEASON_EPOCH_ANCHOR_MS + (getCurrentSeasonInfo().seasonNumber - 1) * SEASON_DURATION_MS;

  for (const att of attempts) {
    // Do NOT re-award attempts created/updated strictly before the current 15-day season started
    if ((att.updatedAtMs || att.createdAtMs || 0) < seasonStartMs) {
      continue;
    }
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

  const currentSeason = getCurrentSeasonInfo();
  const cloudInSameSeason = cloudStats.seasonId === currentSeason.seasonId;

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
      const tId = key.slice(8);
      const tXp = local.xpByPlannerTaskId[tId] ?? XP_PLANNER_TASK;
      unseenTotalXp += tXp;
      if (local.awardedNonTestKeys.includes(`planner_day_${today}_${tId}`)) {
        unseenTodayXp += tXp;
      }
    } else if (key.startsWith('checkin_')) {
      unseenCheckIns++;
      unseenTotalXp += XP_DAILY_CHECKIN;
      if (key === `checkin_${today}`) unseenTodayXp += XP_DAILY_CHECKIN;
    } else if (key.startsWith('recall_')) {
      unseenRecalls++;
      unseenTotalXp += XP_FLASH_RECALL;
      if (key === `recall_${today}`) unseenTodayXp += XP_FLASH_RECALL;
    } else if (key.startsWith('focusduel_')) {
      const fdXp = local.xpByNonTestKey[key] ?? XP_FOCUS_DUEL_WIN;
      unseenTotalXp += fdXp;
      if (local.awardDateByItemId[key] === today) unseenTodayXp += fdXp;
    } else if (key.startsWith('focus_')) {
      unseenFocus++;
      const fXp = local.xpByNonTestKey[key] ?? 6;
      unseenTotalXp += fXp;
      if (local.awardDateByItemId[key] === today) unseenTodayXp += fXp;
    } else if (key.startsWith('revenge_')) {
      const rXp = local.xpByNonTestKey[key] ?? XP_REVENGE_REDEMPTION;
      unseenTotalXp += rXp;
      if (local.awardDateByItemId[key] === today) unseenTodayXp += rXp;
    } else if (key.startsWith('duel_')) {
      const dXp = local.xpByNonTestKey[key] ?? XP_DUEL_VICTORY;
      unseenTotalXp += dXp;
      if (local.awardDateByItemId[key] === today) unseenTodayXp += dXp;
    }
  }

  const mergedNonTest = Array.from(new Set([...cloudNonTestArr, ...local.awardedNonTestKeys])).slice(-600);

  const cloudAttemptsArr = Array.isArray(cloudStats.awardedAttemptIds)
    ? cloudStats.awardedAttemptIds
    : [];
  const mergedAttempts = Array.from(new Set([...cloudAttemptsArr, ...local.awardedAttemptIds])).slice(-600);

  const cloudTotalXp = cloudInSameSeason ? Math.max(0, Number(cloudStats.totalXp) || 0) : 0;
  const cloudTodayXp =
    cloudInSameSeason && cloudStats.todayDate === today
      ? Math.max(0, Number(cloudStats.todayXp) || 0)
      : 0;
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

  const prevSeason = getPreviousSeasonInfo();
  const cloudPrevXp = prevSeason
    ? cloudStats.seasonId === prevSeason.seasonId
      ? Math.max(0, Number(cloudStats.totalXp) || 0)
      : cloudStats.prevSeasonId === prevSeason.seasonId
        ? Math.max(0, Number(cloudStats.prevSeasonXp) || 0)
        : 0
    : 0;
  const localPrevXp =
    prevSeason && local.prevSeasonId === prevSeason.seasonId
      ? Math.max(0, Number(local.prevSeasonXp) || 0)
      : 0;

  const merged: XPStats = {
    seasonId: currentSeason.seasonId,
    ...(prevSeason
      ? {
          prevSeasonId: prevSeason.seasonId,
          prevSeasonXp: Math.max(localPrevXp, cloudPrevXp),
        }
      : {}),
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
    unbrokenFocusSessionsTotal: Math.max(
      local.unbrokenFocusSessionsTotal,
      Number(cloudStats.unbrokenFocusSessionsTotal) || 0
    ),
    focusDuelsWonTotal: Math.max(
      local.focusDuelsWonTotal,
      Number(cloudStats.focusDuelsWonTotal) || 0
    ),
    focusBoostArmed: Boolean(local.focusBoostArmed || cloudStats.focusBoostArmed),
    dailyCheckInsTotal: Math.max(
      local.dailyCheckInsTotal,
      (Number(cloudStats.dailyCheckInsTotal) || 0) + unseenCheckIns
    ),
    flashRecallsCompletedTotal: Math.max(
      local.flashRecallsCompletedTotal,
      (Number(cloudStats.flashRecallsCompletedTotal) || 0) + unseenRecalls
    ),
    pendingAttemptXpById: cloudInSameSeason
      ? { ...sanitizeNumberRecord(cloudStats.pendingAttemptXpById), ...local.pendingAttemptXpById }
      : { ...local.pendingAttemptXpById },
    xpByAttemptId: cloudInSameSeason
      ? { ...sanitizeNumberRecord(cloudStats.xpByAttemptId), ...local.xpByAttemptId }
      : { ...local.xpByAttemptId },
    xpByPlannerTaskId: cloudInSameSeason
      ? { ...sanitizeNumberRecord(cloudStats.xpByPlannerTaskId), ...local.xpByPlannerTaskId }
      : { ...local.xpByPlannerTaskId },
    xpByNonTestKey: cloudInSameSeason
      ? { ...sanitizeNumberRecord(cloudStats.xpByNonTestKey), ...local.xpByNonTestKey }
      : { ...local.xpByNonTestKey },
    awardDateByItemId: cloudInSameSeason
      ? { ...sanitizeStringRecord(cloudStats.awardDateByItemId), ...local.awardDateByItemId }
      : { ...local.awardDateByItemId },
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
