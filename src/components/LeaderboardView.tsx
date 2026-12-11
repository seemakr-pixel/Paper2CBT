import React, { useMemo, useState } from 'react';
import { Award, Crown, Loader2, RefreshCw, Search, Trash2, Trophy, Users } from 'lucide-react';
import { StudentAvatar } from '../data/avatars';
import { formatDuration } from '../lib/scoring';
import type { LeaderboardEntryRecord, PublicProfile } from '../types';

interface LeaderboardViewProps {
  entries: LeaderboardEntryRecord[];
  publicProfiles: Record<string, PublicProfile>;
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
  publicProfiles,
  loading,
  isSignedIn,
  currentUid,
  onRefresh,
  onSignIn,
  onDeleteEntry,
  onVisitProfile,
  onSearchStudents,
}) => {
  const [subTab, setSubTab] = useState<'scores' | 'students'>('scores');
  const [search, setSearch] = useState('');
  const [testFilter, setTestFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'score' | 'accuracy'>('score');

  const [studentQuery, setStudentQuery] = useState('');
  const [studentResults, setStudentResults] = useState<PublicProfile[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [hasSearchedStudents, setHasSearchedStudents] = useState(false);

  const uniqueTests = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) set.add(e.testTitle);
    return Array.from(set).sort();
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = entries.filter((e) => {
      if (testFilter !== 'all' && e.testTitle !== testFilter) return false;
      if (!q) return true;
      return (
        e.displayName.toLowerCase().includes(q) ||
        e.testTitle.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) =>
      sortBy === 'score'
        ? b.score - a.score || b.accuracyPercent - a.accuracyPercent
        : b.accuracyPercent - a.accuracyPercent || b.score - a.score
    );
    return list;
  }, [entries, search, testFilter, sortBy]);

  const topThree = useMemo(() => filtered.slice(0, 3), [filtered]);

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

  const handleRunStudentSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchingStudents(true);
    setHasSearchedStudents(true);
    try {
      const list = await onSearchStudents(studentQuery);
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
            Student Leaderboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Tap any aspirant to view their public card, compare paper scores, and chase the Top 3 Podium.
          </p>
        </div>

        {isSignedIn && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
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
              Create your `@username` or sign in with Google to visit other aspirants&rsquo; profiles and publish verified mock test scores.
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
          {/* Sub-Tab Switcher: Scores vs Find Students */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-fit">
            <button
              type="button"
              onClick={() => setSubTab('scores')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                subTab === 'scores'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              Test Rankings
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('students');
                if (!hasSearchedStudents) {
                  setSearchingStudents(true);
                  setHasSearchedStudents(true);
                  onSearchStudents('')
                    .then(setStudentResults)
                    .finally(() => setSearchingStudents(false));
                }
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                subTab === 'students'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Find Aspirants
            </button>
          </div>

          {subTab === 'scores' ? (
            <>
              {/* Top 3 Champions Podium */}
              {!loading && topThree.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {topThree.map((entry, idx) => {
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
                ) : filtered.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No scores published yet. Finish a test and tap &ldquo;Share Score to Leaderboard&rdquo; to claim Rank #1!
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
                        {filtered.map((entry, idx) => {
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
                                    <span className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 block leading-tight">
                                      {prof.displayName} {isMine ? '(You)' : ''}
                                    </span>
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
              <form onSubmit={handleRunStudentSearch} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Search student by @username or Full Name (e.g., shivang779)..."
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
                Privacy guaranteed: Visiting another student&rsquo;s profile only shows their Name, `@username`, and Photo.
              </p>

              {searchingStudents ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Finding students...
                </div>
              ) : studentResults.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 space-y-1">
                  <Award className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p>No matching students found yet. Try another username or name!</p>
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
                      <div className="min-w-0 flex-1">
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
