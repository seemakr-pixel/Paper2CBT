import {
  GENZ_BADGES,
  SEASON_PODIUM_BADGES,
  type BadgeContext,
  type BadgeDefinition,
  type BadgeProgress,
  type SeasonPodiumBadgeDef,
} from '../data/badges';
import { getPreviousSeasonInfo } from './xpStore';
import type { LeaderboardEntryRecord, PublicProfile } from '../types';

export interface EvaluatedBadge {
  badge: BadgeDefinition;
  progress: BadgeProgress;
}

export function evaluateAllBadges(ctx: BadgeContext): EvaluatedBadge[] {
  return GENZ_BADGES.map((badge) => ({
    badge,
    progress: badge.evaluate(ctx),
  }));
}

export interface SeasonPodiumSlot {
  rank: 1 | 2 | 3;
  badge: SeasonPodiumBadgeDef;
  uid: string;
  displayName: string;
  username?: string;
  photoURL?: string;
  avatarId?: string;
  metricLabel: string;
  source: 'public_test' | 'test_scores' | 'season_xp';
}

export interface SeasonPodiumWinners {
  prevSeasonId: string | null;
  slots: SeasonPodiumSlot[];
  byUid: Record<string, SeasonPodiumBadgeDef[]>;
}

/**
 * Computes renewable Rank #1, #2, #3 Public Test Podium Badges from the PREVIOUS
 * completed 15-day season. Because holders are derived dynamically from `prevSeasonId`,
 * anyone who fails to place Top 3 in the subsequent finished season loses the badge automatically.
 */
export function computeSeasonPodiumWinners(
  entries: LeaderboardEntryRecord[],
  profiles: PublicProfile[]
): SeasonPodiumWinners {
  const prev = getPreviousSeasonInfo();
  if (!prev) {
    return { prevSeasonId: null, slots: [], byUid: {} };
  }

  const profileByUid = new Map<string, PublicProfile>();
  for (const p of profiles) {
    profileByUid.set(p.uid, p);
  }

  const prevWindowEntries = entries.filter(
    (e) => e.createdAtMs >= prev.startMs && e.createdAtMs < prev.endMs
  );
  const publicTestEntries = prevWindowEntries.filter((e) => Boolean(e.publicTestId));
  const pool = publicTestEntries.length > 0 ? publicTestEntries : prevWindowEntries;
  const entrySource: SeasonPodiumSlot['source'] =
    publicTestEntries.length > 0 ? 'public_test' : 'test_scores';

  interface Agg {
    uid: string;
    displayName: string;
    bestPerTest: Map<string, { pct: number; score: number; timeSec: number }>;
    totalPct: number;
    totalScore: number;
    minAvgTime: number;
  }

  const byOwner = new Map<string, Agg>();
  for (const e of pool) {
    const testKey = e.publicTestId || e.testTitle.trim().toLowerCase();
    const pct = e.maxScore > 0 ? (e.score / e.maxScore) * 100 : e.accuracyPercent;
    let agg = byOwner.get(e.ownerId);
    if (!agg) {
      agg = {
        uid: e.ownerId,
        displayName: e.displayName,
        bestPerTest: new Map(),
        totalPct: 0,
        totalScore: 0,
        minAvgTime: e.totalTimeSec || 0,
      };
      byOwner.set(e.ownerId, agg);
    }
    const existing = agg.bestPerTest.get(testKey);
    if (
      !existing ||
      pct > existing.pct ||
      (pct === existing.pct && e.score > existing.score) ||
      (pct === existing.pct && e.score === existing.score && e.totalTimeSec < existing.timeSec)
    ) {
      agg.bestPerTest.set(testKey, { pct, score: e.score, timeSec: e.totalTimeSec });
    }
  }

  const rankedFromTests = Array.from(byOwner.values())
    .map((agg) => {
      let totalPct = 0;
      let totalScore = 0;
      let totalTime = 0;
      for (const v of agg.bestPerTest.values()) {
        totalPct += v.pct;
        totalScore += v.score;
        totalTime += v.timeSec;
      }
      return {
        ...agg,
        totalPct,
        totalScore,
        minAvgTime: totalTime,
        testCount: agg.bestPerTest.size,
      };
    })
    .sort(
      (a, b) =>
        b.totalPct - a.totalPct ||
        b.totalScore - a.totalScore ||
        a.minAvgTime - b.minAvgTime
    );

  const slots: SeasonPodiumSlot[] = [];
  const usedUids = new Set<string>();

  for (const item of rankedFromTests) {
    if (slots.length >= 3) break;
    const rank = (slots.length + 1) as 1 | 2 | 3;
    const badge = SEASON_PODIUM_BADGES[rank - 1];
    const prof = profileByUid.get(item.uid);
    const avgPct = Math.round((item.totalPct / Math.max(1, item.testCount)) * 10) / 10;
    usedUids.add(item.uid);
    slots.push({
      rank,
      badge,
      uid: item.uid,
      displayName: prof?.displayName || item.displayName,
      username: prof?.username,
      photoURL: prof?.photoURL,
      avatarId: prof?.avatarId,
      metricLabel:
        item.testCount > 1
          ? `${item.testCount} Tests · ${avgPct}% Avg`
          : `${avgPct}% Score (${item.totalScore} pts)`,
      source: entrySource,
    });
  }

  // Fallback fill from previous-season XP standings when fewer than 3 scored leaderboard entries exist
  if (slots.length < 3) {
    const xpHolders = profiles
      .map((p) => {
        const prevXp =
          p.seasonId === prev.seasonId
            ? p.seasonXp ?? 0
            : p.prevSeasonId === prev.seasonId
              ? p.prevSeasonXp ?? 0
              : 0;
        return { profile: p, prevXp };
      })
      .filter((x) => x.prevXp > 0 && !usedUids.has(x.profile.uid))
      .sort((a, b) => b.prevXp - a.prevXp);

    for (const item of xpHolders) {
      if (slots.length >= 3) break;
      const rank = (slots.length + 1) as 1 | 2 | 3;
      const badge = SEASON_PODIUM_BADGES[rank - 1];
      usedUids.add(item.profile.uid);
      slots.push({
        rank,
        badge,
        uid: item.profile.uid,
        displayName: item.profile.displayName,
        username: item.profile.username,
        photoURL: item.profile.photoURL,
        avatarId: item.profile.avatarId,
        metricLabel: `${item.prevXp} XP (${prev.seasonId})`,
        source: 'season_xp',
      });
    }
  }

  const byUid: Record<string, SeasonPodiumBadgeDef[]> = {};
  for (const s of slots) {
    if (!byUid[s.uid]) byUid[s.uid] = [];
    byUid[s.uid].push(s.badge);
  }

  return {
    prevSeasonId: prev.seasonId,
    slots,
    byUid,
  };
}

export function getUserSeasonPodiumBadges(
  uid: string | null | undefined,
  podium: SeasonPodiumWinners
): SeasonPodiumBadgeDef[] {
  if (!uid) return [];
  return podium.byUid[uid] || [];
}

