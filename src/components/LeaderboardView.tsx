import React, { useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Crown,
  Flame,
  Loader2,
  Medal,
  RefreshCw,
  Search,
  Target,
  Trash2,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { StudentAvatar } from '../data/avatars';
import { getUserSeasonPodiumBadges, type SeasonPodiumWinners } from '../lib/badgeEngine';
import { formatDuration } from '../lib/scoring';
import { getCurrentSeasonInfo } from '../lib/xpStore';
import type { LeaderboardEntryRecord, PublicProfile } from '../types';

interface LeaderboardViewProps {
  entries: LeaderboardEntryRecord[];
  xpRankings: PublicProfile[];
  xpLoading: boolean;
  publicProfiles: Record<string, PublicProfile>;
  seasonPodium: SeasonPodiumWinners;
  loading: boolean;
  isSignedIn: boolean;
  currentUid: string | null;
  onRefresh: () => void;
  onSignIn: () => void;
  onDeleteEntry: (entryId: string) => void;
  onVisitProfile: (profile: PublicProfile) => void;
  onSearchStudents: (queryText: string) => Promise<PublicProfile[]>;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  entries,
  xpRankings,
  xpLoading,
  publicProfiles,
  seasonPodium,
  loading,
  isSignedIn,
  currentUid,
  onRefresh,
  onSignIn,
  onDeleteEntry,
  onVisitProfile,
  onSearchStudents,
}) => {
  const [subTab, setSubTab] = useState<'xp' | 'scores' | 'students'>('xp');
  const [search, setSearch] = useState('');
  const [xpSearch, setXpSearch] = useState('');
  const [testFilter, setTestFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'score' | 'accuracy'>('score');

  const [studentQuery, setStudentQuery] = useState('');
  const [studentResults, setStudentResults] = useState<PublicProfile[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [hasSearchedStudents, setHasSearchedStudents] = useState(false);

  const seasonInfo = getCurrentSeasonInfo();

  const uniqueTests = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) set.add(e.testTitle);
    return Array.from(set).sort();
  }, [entries]);

  const filteredScores = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = entries.filter((e) => {
      if (testFilter !== 'all' && e.testTitle !== testFilter) return false;
      if (!q) return true;
      const cached = publicProfiles[e.ownerId];
      return (
        e.displayName.toLowerCase().includes(q) ||
        e.testTitle.toLowerCase().includes(q) ||
        Boolean(cached?.username && cached.username.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) =>
      sortBy === 'score'
        ? b.score - a.score || b.accuracyPercent - a.accuracyPercent
        : b.accuracyPercent - a.accuracyPercent || b.score - a.score
    );
    return list;
  }, [entries, publicProfiles, search, testFilter, sortBy]);

  const filteredXp = useMemo(() => {
    const q = xpSearch.trim().replace(/^@+/, '').toLowerCase();
    const list = xpRankings.filter((p) => {
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        Boolean(p.username && p.username.toLowerCase().includes(q)) ||
        Boolean(p.targetExam && p.targetExam.toLowerCase().includes(q))
      );
    });
    return [...list].sort(
      (a, b) =>
        (b.seasonXp ?? 0) - (a.seasonXp ?? 0) ||
        (b.streakDays ?? 0) - (a.streakDays ?? 0)
    );
  }, [xpRankings, xpSearch]);

  const topThreeScores = useMemo(() => filteredScores.slice(0, 3), [filteredScores]);
  const topThreeXp = useMemo(() => filteredXp.slice(0, 3), [filteredXp]);

  const buildFallbackProfile = (entry: LeaderboardEntryRecord): PublicProfile => {
    const cached = publicProfiles[entry.ownerId];
    if (cached) return cached;
    const rawHandle = entry.displayName.startsWith('@') ? entry.displayName.slice(1) : undefined;
    return {
      uid: entry.ownerId,
      username: rawHandle,
      displayName: entry.displayName,
    };
  };

  const handleRunStudentSearch = async (e?: React.FormEvent, overrideQ?: string) => {
    if (e) e.preventDefault();
    const qVal = overrideQ !== undefined ? overrideQ : studentQuery;
    setSearchingStudents(true);
    setHasSearchedStudents(true);
    try {
      const list = await onSearchStudents(qVal);
      setStudentResults(list);
    } finally {
      setSearchingStudents(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-500" />
            Ranking Leaderboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            XP updates automatically on every finished test · Tap any aspirant to inspect their badges &amp; test history.
          </p>
        </div>

        {isSignedIn && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading || xpLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {!isSignedIn ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-4">
          <Trophy className="w-10 h-10 text-amber-500 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Sign in to view Leaderboard &amp; Student Profiles
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Create your `@username` or sign in with Google to compete on the 15-day XP ladder, view public test scores, and visit fellow aspirants.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 cursor-pointer"
          >
            Sign In / Create ID
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Sub-Tab Switcher: XP Rankings | Test Rankings | Find Aspirants */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setSubTab('xp')}
                className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  subTab === 'xp'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                XP Rankings
              </button>
              <button
                type="button"
                onClick={() => setSubTab('scores')}
                className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  subTab === 'scores'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Test Scores
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubTab('students');
                  if (!hasSearchedStudents) {
                    handleRunStudentSearch(undefined, '');
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  subTab === 'students'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Find Aspirants
              </button>
            </div>

            {subTab === 'xp' && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Cycle {seasonInfo.seasonId} · Resets to 0 XP in{' '}
                  <strong className="font-mono">{seasonInfo.daysRemaining}d</strong>
                </span>
              </div>
            )}
          </div>

          {/* Renewable 15-Day Public Test Podium Badges */}
          {seasonPodium.prevSeasonId && seasonPodium.slots.length > 0 && (
            <div className="rounded-3xl border border-amber-200/80 dark:border-amber-900/50 bg-gradient-to-br from-amber-50/80 via-white to-orange-50/50 dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-500" />
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {seasonPodium.prevSeasonId} Public Test Podium · Active Renewable Badges
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  Renews every 15 days ({seasonInfo.daysRemaining}d left) — hold Top 3 to keep your crown!
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {seasonPodium.slots.map((slot) => {
                  const cachedProf = publicProfiles[slot.uid];
                  const targetProfile: PublicProfile = cachedProf || {
                    uid: slot.uid,
                    username: slot.username,
                    displayName: slot.displayName,
                    photoURL: slot.photoURL,
                    avatarId: slot.avatarId,
                  };
                  return (
                    <button
                      key={slot.badge.id}
                      type="button"
                      onClick={() => onVisitProfile(targetProfile)}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-left flex items-center gap-3 hover:border-blue-500 transition-colors cursor-pointer"
                    >
                      <span
                        className={`w-9 h-9 rounded-xl bg-gradient-to-br ${slot.badge.accentGradient} text-white font-mono text-xs font-extrabold flex items-center justify-center shrink-0`}
                      >
                        #{slot.rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-extrabold text-amber-700 dark:text-amber-300 truncate flex items-center gap-1">
                          <Medal className="w-3 h-3 shrink-0" />
                          {slot.badge.title}
                        </p>
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {slot.displayName}
                          {slot.username ? ` (@${slot.username})` : ''}
                        </p>
                        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {slot.metricLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {subTab === 'xp' ? (
            <>
              {/* Top 3 XP Champions */}
              {!xpLoading && topThreeXp.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {topThreeXp.map((prof, idx) => {
                    const isFirst = idx === 0;
                    const podiumStyle = isFirst
                      ? 'border-amber-300 dark:border-amber-700 bg-gradient-to-br from-amber-50 via-yellow-50/70 to-white dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900'
                      : idx === 1
                        ? 'border-slate-300 dark:border-slate-700 bg-gradient-to-br from-slate-50 to-white dark:from-slate-800/50 dark:to-slate-900'
                        : 'border-orange-200 dark:border-orange-900/60 bg-gradient-to-br from-orange-50/60 to-white dark:from-orange-950/25 dark:to-slate-900';

                    return (
                      <button
                        key={prof.uid}
                        type="button"
                        onClick={() => onVisitProfile(prof)}
                        className={`rounded-3xl border p-4 sm:p-5 text-left flex items-center gap-3.5 hover:border-blue-500 transition-colors cursor-pointer ${podiumStyle}`}
                      >
                        <div className="relative shrink-0">
                          <StudentAvatar
                            photoURL={prof.photoURL}
                            avatarId={prof.avatarId}
                            displayName={prof.displayName}
                            size="md"
                          />
                          <span
                            className={`absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full text-[11px] font-mono font-extrabold flex items-center justify-center border-2 border-white dark:border-slate-900 ${
                              isFirst
                                ? 'bg-amber-500 text-white'
                                : idx === 1
                                  ? 'bg-slate-600 text-white'
                                  : 'bg-orange-500 text-white'
                            }`}
                          >
                            {isFirst ? <Crown className="w-3.5 h-3.5" /> : `#${idx + 1}`}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {prof.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {prof.username ? `@${prof.username}` : 'Aspirant'}
                            {prof.targetExam ? ` · ${prof.targetExam}` : ''}
                          </p>
                          <p className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums pt-0.5">
                            {prof.seasonXp ?? 0} XP · {prof.streakDays ?? 0}d Streak
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={xpSearch}
                      onChange={(e) => setXpSearch(e.target.value)}
                      placeholder="Filter XP board by name, @username, or exam..."
                      className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Fair Play: XP resets to 0 every 15 days so new aspirants start equal.
                  </p>
                </div>

                {xpLoading ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Loading seasonal XP rankings...
                  </div>
                ) : filteredXp.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No aspirants ranked yet this 15-day season. Finish a test or complete Daily Planner tasks to take Rank #1!
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-3 font-semibold">Rank</th>
                          <th className="py-2.5 px-3 font-semibold">Aspirant</th>
                          <th className="py-2.5 px-3 font-semibold">Target Exam</th>
                          <th className="py-2.5 px-3 font-semibold">Tests</th>
                          <th className="py-2.5 px-3 font-semibold">Badges</th>
                          <th className="py-2.5 px-3 font-semibold">Streak</th>
                          <th className="py-2.5 pl-3 font-semibold text-right">Season XP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredXp.map((prof, idx) => {
                          const isMine = prof.uid === currentUid;
                          return (
                            <tr
                              key={prof.uid}
                              onClick={() => onVisitProfile(prof)}
                              className={`cursor-pointer transition-colors ${
                                isMine
                                  ? 'bg-blue-50/60 dark:bg-blue-950/30'
                                  : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-3 pr-3 font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                                #{idx + 1}
                              </td>
                              <td className="py-3 px-3">
                                <div className="inline-flex items-center gap-2.5 text-left">
                                  <StudentAvatar
                                    photoURL={prof.photoURL}
                                    avatarId={prof.avatarId}
                                    displayName={prof.displayName}
                                    size="xs"
                                  />
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-slate-900 dark:text-white leading-tight">
                                        {prof.displayName} {isMine ? '(You)' : ''}
                                      </span>
                                      {getUserSeasonPodiumBadges(prof.uid, seasonPodium).map((pb) => (
                                        <span
                                          key={pb.id}
                                          title={pb.title}
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r ${pb.accentGradient} text-white text-[9px] font-extrabold`}
                                        >
                                          <Crown className="w-2.5 h-2.5" />
                                          #{pb.rank}
                                        </span>
                                      ))}
                                    </div>
                                    {prof.username && (
                                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                        @{prof.username}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                                {prof.targetExam || '—'}
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                                {Math.max(prof.testsCompletedTotal ?? 0, prof.recentTests?.length ?? 0)}
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Award className="w-3.5 h-3.5 text-amber-500" />
                                  {(prof.unlockedBadgeIds?.length ?? 0) +
                                    getUserSeasonPodiumBadges(prof.uid, seasonPodium).length}
                                </span>
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-orange-600 dark:text-orange-400 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Flame className="w-3.5 h-3.5" />
                                  {prof.streakDays ?? 0}d
                                </span>
                              </td>
                              <td className="py-3 pl-3 text-right font-mono font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                                {prof.seasonXp ?? 0} XP
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : subTab === 'scores' ? (
            <>
              {/* Top 3 Test Score Champions Podium */}
              {!loading && topThreeScores.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {topThreeScores.map((entry, idx) => {
                    const prof = buildFallbackProfile(entry);
                    const isFirst = idx === 0;
                    const podiumStyle = isFirst
                      ? 'border-amber-300 dark:border-amber-700 bg-gradient-to-br from-amber-50 via-yellow-50/70 to-white dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900'
                      : idx === 1
                        ? 'border-slate-300 dark:border-slate-700 bg-gradient-to-br from-slate-50 to-white dark:from-slate-800/50 dark:to-slate-900'
                        : 'border-orange-200 dark:border-orange-900/60 bg-gradient-to-br from-orange-50/60 to-white dark:from-orange-950/25 dark:to-slate-900';

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onVisitProfile(prof)}
                        className={`rounded-3xl border p-4 sm:p-5 text-left flex items-center gap-3.5 hover:border-blue-500 transition-colors cursor-pointer ${podiumStyle}`}
                      >
                        <div className="relative shrink-0">
                          <StudentAvatar
                            photoURL={prof.photoURL}
                            avatarId={prof.avatarId}
                            displayName={prof.displayName}
                            size="md"
                          />
                          <span
                            className={`absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full text-[11px] font-mono font-extrabold flex items-center justify-center border-2 border-white dark:border-slate-900 ${
                              isFirst
                                ? 'bg-amber-500 text-white'
                                : idx === 1
                                  ? 'bg-slate-600 text-white'
                                  : 'bg-orange-500 text-white'
                            }`}
                          >
                            {isFirst ? <Crown className="w-3.5 h-3.5" /> : `#${idx + 1}`}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {prof.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {prof.username ? `@${prof.username} · ` : ''}
                            {entry.testTitle}
                          </p>
                          <p className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums pt-0.5">
                            {entry.score}/{entry.maxScore} · {entry.accuracyPercent}% Acc
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Full Leaderboard Card */}
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter by @username, name, or test..."
                      className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {uniqueTests.length > 1 && (
                    <select
                      aria-label="Filter by test name"
                      value={testFilter}
                      onChange={(e) => setTestFilter(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[200px] cursor-pointer"
                    >
                      <option value="all">All Papers</option>
                      {uniqueTests.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setSortBy('score')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        sortBy === 'score'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Top Score
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortBy('accuracy')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        sortBy === 'accuracy'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Accuracy
                    </button>
                  </div>
                </div>

                {loading ? (
                  <div className="py-10 text-center text-sm text-slate-500">Loading leaderboard...</div>
                ) : filteredScores.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No test scores published yet. Finish a test or attempt a Public Test to claim Rank #1!
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-3 font-semibold">Rank</th>
                          <th className="py-2.5 px-3 font-semibold">Aspirant</th>
                          <th className="py-2.5 px-3 font-semibold">Test</th>
                          <th className="py-2.5 px-3 font-semibold">Score</th>
                          <th className="py-2.5 px-3 font-semibold">Accuracy</th>
                          <th className="py-2.5 px-3 font-semibold">Time</th>
                          <th className="py-2.5 pl-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredScores.map((entry, idx) => {
                          const isMine = entry.ownerId === currentUid;
                          const prof = buildFallbackProfile(entry);
                          return (
                            <tr
                              key={entry.id}
                              className={
                                isMine
                                  ? 'bg-blue-50/60 dark:bg-blue-950/30'
                                  : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              }
                            >
                              <td className="py-3 pr-3 font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                                #{idx + 1}
                              </td>
                              <td className="py-3 px-3">
                                <button
                                  type="button"
                                  onClick={() => onVisitProfile(prof)}
                                  className="inline-flex items-center gap-2.5 text-left group cursor-pointer"
                                >
                                  <StudentAvatar
                                    photoURL={prof.photoURL}
                                    avatarId={prof.avatarId}
                                    displayName={prof.displayName}
                                    size="xs"
                                  />
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 leading-tight">
                                        {prof.displayName} {isMine ? '(You)' : ''}
                                      </span>
                                      {getUserSeasonPodiumBadges(prof.uid, seasonPodium).map((pb) => (
                                        <span
                                          key={pb.id}
                                          title={pb.title}
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r ${pb.accentGradient} text-white text-[9px] font-extrabold`}
                                        >
                                          <Crown className="w-2.5 h-2.5" />
                                          #{pb.rank}
                                        </span>
                                      ))}
                                    </div>
                                    {prof.username && (
                                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                        @{prof.username}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              </td>
                              <td className="py-3 px-3 text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                                {entry.testTitle}
                              </td>
                              <td className="py-3 px-3 font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                                {entry.score} / {entry.maxScore}
                              </td>
                              <td className="py-3 px-3 font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {entry.accuracyPercent}%
                              </td>
                              <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                                {formatDuration(entry.totalTimeSec)}
                              </td>
                              <td className="py-3 pl-3 text-right">
                                {isMine && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteEntry(entry.id)}
                                    title="Remove from leaderboard"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Find & Visit Any Aspirant's Public Profile */
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5">
              <form onSubmit={(e) => handleRunStudentSearch(e)} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Search student by @username, Full Name, or Target Exam..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingStudents}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {searchingStudents ? 'Searching...' : 'Search Students'}
                </button>
              </form>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Privacy guaranteed: Public profile cards show Name, `@username`, Target Exam, Unlocked Badges, and Completed Tests — never personal email, phone, or address.
              </p>

              {searchingStudents ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Finding aspirants...
                </div>
              ) : studentResults.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 space-y-1">
                  <Award className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p>No matching students found yet. Try checking the exact `@username` spelling!</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {studentResults.map((student) => (
                    <button
                      key={student.uid}
                      type="button"
                      onClick={() => onVisitProfile(student)}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 flex items-center gap-3.5 text-left hover:border-blue-500 transition-colors cursor-pointer"
                    >
                      <StudentAvatar
                        photoURL={student.photoURL}
                        avatarId={student.avatarId}
                        displayName={student.displayName}
                        size="md"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {student.displayName}
                        </p>
                        {student.username ? (
                          <p className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400 truncate">
                            @{student.username}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400">Student</p>
                        )}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate pt-0.5">
                          <Target className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span>{student.targetExam || 'Aspirant'}</span>
                          <span>·</span>
                          <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                            {student.seasonXp ?? 0} XP
                          </span>
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
