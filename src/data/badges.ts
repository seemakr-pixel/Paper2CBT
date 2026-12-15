import type { TestAttemptRecord } from '../types';
import type { XPStats } from '../lib/xpStore';

export interface BadgeContext {
  attempts: TestAttemptRecord[];
  xpStats: XPStats;
}

export interface BadgeProgress {
  unlocked: boolean;
  current: number;
  target: number;
}

export interface BadgeDefinition {
  id: string;
  title: string;
  category: 'Grind' | 'Accuracy' | 'Speed' | 'Time' | 'Planner' | 'Streak';
  rarity: 'Starter' | 'Rare' | 'Epic' | 'Mythic';
  tagline: string;
  requirement: string;
  accentGradient: string;
  evaluate: (ctx: BadgeContext) => BadgeProgress;
}

function getLocalHour(tsMs: number): number {
  return new Date(tsMs).getHours();
}

export const GENZ_BADGES: BadgeDefinition[] = [
  {
    id: 'day1_grind',
    title: 'Day 1 Grindset',
    category: 'Grind',
    rarity: 'Starter',
    tagline: 'Entered the arena without procrastinating.',
    requirement: 'Submit 1 CBT test',
    accentGradient: 'from-blue-500 to-cyan-500',
    evaluate: ({ attempts }) => ({
      unlocked: attempts.length >= 1,
      current: Math.min(1, attempts.length),
      target: 1,
    }),
  },
  {
    id: 'locked_in_5',
    title: 'Certified Locked In',
    category: 'Grind',
    rarity: 'Rare',
    tagline: '5 papers deep. Reels distraction status: deleted.',
    requirement: 'Complete 5 mock tests',
    accentGradient: 'from-indigo-500 to-blue-600',
    evaluate: ({ attempts }) => ({
      unlocked: attempts.length >= 5,
      current: Math.min(5, attempts.length),
      target: 5,
    }),
  },
  {
    id: 'exam_weapon_15',
    title: 'Exam Weapon',
    category: 'Grind',
    rarity: 'Mythic',
    tagline: '15+ CBT papers conquered. Invigilators ask you for tips.',
    requirement: 'Complete 15 mock tests',
    accentGradient: 'from-amber-500 to-rose-600',
    evaluate: ({ attempts }) => ({
      unlocked: attempts.length >= 15,
      current: Math.min(15, attempts.length),
      target: 15,
    }),
  },
  {
    id: 'sniper_90',
    title: 'Sniper Aim',
    category: 'Accuracy',
    rarity: 'Epic',
    tagline: '90%+ accuracy with zero tukka guesswork.',
    requirement: 'Score 90%+ accuracy in a graded test (10+ Qs)',
    accentGradient: 'from-emerald-500 to-teal-600',
    evaluate: ({ attempts }) => {
      const hit = attempts.some(
        (a) => a.status === 'completed' && a.totalQuestions >= 10 && a.accuracyPercent >= 90
      );
      const best = attempts
        .filter((a) => a.status === 'completed' && a.totalQuestions >= 10)
        .reduce((mx, a) => Math.max(mx, Math.round(a.accuracyPercent)), 0);
      return { unlocked: hit, current: Math.min(90, best), target: 90 };
    },
  },
  {
    id: 'no_cap_topper',
    title: 'Main Character Aura',
    category: 'Accuracy',
    rarity: 'Mythic',
    tagline: '95%+ accuracy on a real length paper. Built different.',
    requirement: 'Score 95%+ accuracy on a 20+ Q test',
    accentGradient: 'from-amber-400 to-orange-600',
    evaluate: ({ attempts }) => {
      const hit = attempts.some(
        (a) => a.status === 'completed' && a.totalQuestions >= 20 && a.accuracyPercent >= 95
      );
      const best = attempts
        .filter((a) => a.status === 'completed' && a.totalQuestions >= 20)
        .reduce((mx, a) => Math.max(mx, Math.round(a.accuracyPercent)), 0);
      return { unlocked: hit, current: Math.min(95, best), target: 95 };
    },
  },
  {
    id: 'speed_demon',
    title: 'Zero Lag Brain',
    category: 'Speed',
    rarity: 'Epic',
    tagline: 'Solved under 40s/question with solid accuracy.',
    requirement: 'Graded 15+ Q test at <= 40s/Q avg & 75%+ acc',
    accentGradient: 'from-sky-500 to-indigo-600',
    evaluate: ({ attempts }) => {
      const hit = attempts.some((a) => {
        if (a.status !== 'completed' || a.totalQuestions < 15 || a.accuracyPercent < 75) return false;
        const avg = a.totalTimeSec / Math.max(1, a.totalQuestions);
        return avg > 0 && avg <= 40;
      });
      return { unlocked: hit, current: hit ? 1 : 0, target: 1 };
    },
  },
  {
    id: 'three_hour_beast',
    title: '3-Hour Stamina Beast',
    category: 'Time',
    rarity: 'Epic',
    tagline: 'Sat like a rock for a marathon CBT paper without folding.',
    requirement: 'Finish a test spending 90+ minutes on the clock',
    accentGradient: 'from-teal-500 to-emerald-600',
    evaluate: ({ attempts }) => {
      const bestMins = attempts.reduce((mx, a) => Math.max(mx, Math.floor(a.totalTimeSec / 60)), 0);
      return { unlocked: bestMins >= 90, current: Math.min(90, bestMins), target: 90 };
    },
  },
  {
    id: 'night_owl',
    title: '2 AM Sleep Is Optional',
    category: 'Time',
    rarity: 'Rare',
    tagline: 'Submitted a test between 11 PM & 4 AM. True night-owl.',
    requirement: 'Submit any test between 11 PM and 4 AM',
    accentGradient: 'from-slate-700 to-indigo-900',
    evaluate: ({ attempts }) => {
      const hit = attempts.some((a) => {
        const h = getLocalHour(a.createdAtMs);
        return h >= 23 || h < 4;
      });
      return { unlocked: hit, current: hit ? 1 : 0, target: 1 };
    },
  },
  {
    id: 'five_am_paglu',
    title: '5 AM Study Paglu',
    category: 'Time',
    rarity: 'Rare',
    tagline: 'Up crushing MCQs at sunrise while everyone snoozes.',
    requirement: 'Submit any test between 4 AM and 8 AM',
    accentGradient: 'from-orange-400 to-amber-500',
    evaluate: ({ attempts }) => {
      const hit = attempts.some((a) => {
        const h = getLocalHour(a.createdAtMs);
        return h >= 4 && h < 8;
      });
      return { unlocked: hit, current: hit ? 1 : 0, target: 1 };
    },
  },
  {
    id: 'streak_rizz_3',
    title: 'Rizz Streak 3x',
    category: 'Streak',
    rarity: 'Starter',
    tagline: '3 days straight without breaking momentum.',
    requirement: 'Reach a 3-day study streak',
    accentGradient: 'from-orange-500 to-red-500',
    evaluate: ({ xpStats }) => ({
      unlocked: xpStats.streakDays >= 3,
      current: Math.min(3, xpStats.streakDays),
      target: 3,
    }),
  },
  {
    id: 'sigma_streak_7',
    title: 'Zero Excuse 7-Day',
    category: 'Streak',
    rarity: 'Mythic',
    tagline: '7 consecutive days locked in. Discipline undefeated.',
    requirement: 'Reach a 7-day study streak',
    accentGradient: 'from-rose-500 to-amber-500',
    evaluate: ({ xpStats }) => ({
      unlocked: xpStats.streakDays >= 7,
      current: Math.min(7, xpStats.streakDays),
      target: 7,
    }),
  },
  {
    id: 'planner_slay',
    title: 'Academic Weapon To-Do',
    category: 'Planner',
    rarity: 'Rare',
    tagline: 'Writing goals and actually ticking them off. Uncommon W.',
    requirement: 'Complete 5 Daily Planner tasks',
    accentGradient: 'from-cyan-500 to-blue-600',
    evaluate: ({ xpStats }) => ({
      unlocked: xpStats.plannerTasksCompletedTotal >= 5,
      current: Math.min(5, xpStats.plannerTasksCompletedTotal),
      target: 5,
    }),
  },
  {
    id: 'focus_demon',
    title: 'Phone On DND Mode',
    category: 'Planner',
    rarity: 'Epic',
    tagline: 'Finished deep Focus Timer sprints without touching Reels.',
    requirement: 'Complete 3 Focus Timer sprints',
    accentGradient: 'from-emerald-500 to-blue-600',
    evaluate: ({ xpStats }) => ({
      unlocked: xpStats.focusSessionsCompletedTotal >= 3,
      current: Math.min(3, xpStats.focusSessionsCompletedTotal),
      target: 3,
    }),
  },
  {
    id: 'monk_unbroken',
    title: 'Monk Mode Unbroken',
    category: 'Planner',
    rarity: 'Mythic',
    tagline: '15+ mins inside Strict Monk Mode with zero tab or app switches.',
    requirement: 'Finish 1 unbroken Focus Lock sprint (15+ min)',
    accentGradient: 'from-violet-600 to-indigo-700',
    evaluate: ({ xpStats }) => ({
      unlocked: (xpStats.unbrokenFocusSessionsTotal ?? 0) >= 1,
      current: Math.min(1, xpStats.unbrokenFocusSessionsTotal ?? 0),
      target: 1,
    }),
  },
  {
    id: 'podium_flex',
    title: 'Leaderboard Flex',
    category: 'Grind',
    rarity: 'Starter',
    tagline: 'Put your verified score on the board for peers to chase.',
    requirement: 'Share 1 score to Leaderboard',
    accentGradient: 'from-amber-500 to-yellow-500',
    evaluate: ({ attempts }) => {
      const shared = attempts.some((a) => a.publishedToLeaderboard);
      return { unlocked: shared, current: shared ? 1 : 0, target: 1 };
    },
  },
];

export interface SeasonPodiumBadgeDef {
  id: 'season_rank_1' | 'season_rank_2' | 'season_rank_3';
  rank: 1 | 2 | 3;
  title: string;
  tagline: string;
  requirement: string;
  accentGradient: string;
}

export const SEASON_PODIUM_BADGES: SeasonPodiumBadgeDef[] = [
  {
    id: 'season_rank_1',
    rank: 1,
    title: 'Season Sovereign #1',
    tagline: 'Reigning #1 Ranker of the last 15-day Public Test cycle. Must defend Top 3 next reset!',
    requirement: 'Finish Rank #1 in previous 15-day season',
    accentGradient: 'from-amber-400 via-yellow-500 to-orange-500',
  },
  {
    id: 'season_rank_2',
    rank: 2,
    title: 'Season Vanguard #2',
    tagline: 'Runner-up Titan of the last 15-day Public Test cycle. Renews every season!',
    requirement: 'Finish Rank #2 in previous 15-day season',
    accentGradient: 'from-slate-400 via-slate-500 to-blue-600',
  },
  {
    id: 'season_rank_3',
    rank: 3,
    title: 'Season Contender #3',
    tagline: 'Bronze Podium Holder of the last 15-day cycle. Drops automatically if unranked next season.',
    requirement: 'Finish Rank #3 in previous 15-day season',
    accentGradient: 'from-orange-400 via-amber-600 to-rose-600',
  },
];

