import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Bell, Swords, X } from 'lucide-react';
import { AboutCreatorView } from './components/AboutCreatorView';
import { AnalyticsReportView } from './components/AnalyticsReportView';
import { AnswerKeyView } from './components/AnswerKeyView';
import { AuthModal } from './components/AuthModal';
import { CBTExamView } from './components/CBTExamView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExamInstructionsView } from './components/ExamInstructionsView';
import { LeaderboardView } from './components/LeaderboardView';
import { Navbar, type AppTab } from './components/Navbar';
import { PlannerView } from './components/PlannerView';
import { PostSubmitChoiceView } from './components/PostSubmitChoiceView';
import {
  MyProfileModal,
  PublicStudentModal,
  type PublicProfileChallengePayload,
} from './components/ProfileModal';
import { SavedTestsView } from './components/SavedTestsView';
import { SetupWizard, type PublishPublicTestPayload } from './components/SetupWizard';
import { TwoFactorModal } from './components/TwoFactorModal';
import { XPModal } from './components/XPModal';
import {
  auth,
  deleteAttemptFromCloud,
  deletePublicTestFromCloud,
  deleteTestChallengeFromCloud,
  fetchChallengeSlidesFromCloud,
  fetchGlobalXpLeaderboard,
  fetchLeaderboardFromCloud,
  fetchPublicProfilesMap,
  fetchPublicTestAnswerKeyFromCloud,
  fetchPublicTestSlidesFromCloud,
  fetchPublicTestsFromCloud,
  fetchTestChallengeFromCloud,
  fetchUserAttemptsFromCloud,
  fetchUserProgressFromCloud,
  getUserProfile,
  isPendingAdminIdentity,
  isVerifiedAdminUser,
  publishPublicTestToCloud,
  publishTestChallengeToCloud,
  publishToLeaderboardInCloud,
  removeLeaderboardEntryFromCloud,
  saveTestAttemptToCloud,
  saveUserProgressToCloud,
  searchPublicProfiles,
  signOutUser,
  syncPublicProfile,
  updatePublicTestAttributionInCloud,
  updateTestAttemptGradingInCloud,
  upsertUserProfile,
} from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useStudyReminder } from './hooks/useStudyReminder';
import {
  computeSeasonPodiumWinners,
  evaluateAllBadges,
  getUserSeasonPodiumBadges,
} from './lib/badgeEngine';
import { isDevice2FATrusted } from './lib/deviceSecurity';
import {
  clearActiveExamDraft,
  deleteAttemptLocally,
  getActiveExamDraft,
  getAllAttemptsLocally,
  getSavedTheme,
  getSlidesLocally,
  saveAttemptLocally,
  saveSlidesLocally,
  setSavedTheme,
  type ActiveExamDraft,
} from './lib/localStore';
import {
  loadAllDailyMoods,
  loadPlannerTasks,
  mergePlannerStateFromCloud,
} from './lib/plannerStore';
import { computeAnalytics, formatDuration } from './lib/scoring';
import {
  awardDuelVictoryXP,
  awardFinalAssessmentXP,
  computeRankTier,
  getXPStats,
  isStreakAtRisk,
  mergeXPStatsFromCloud,
  reconcileXPFromAttempts,
  recordAttemptSubmissionXP,
  revokeAttemptXP,
  todayDateKey,
  type XPStats,
} from './lib/xpStore';
import type {
  AnswerOption,
  LeaderboardEntryRecord,
  PlannerTask,
  PublicProfile,
  PublicTestRecord,
  PublicTestSummaryItem,
  QuestionSlide,
  TestAttemptRecord,
  TestChallengeRecord,
  TestConfig,
  UserProfile,
} from './types';

type ActiveScreen =
  | { mode: 'tabs' }
  | {
      mode: 'exam';
      config: TestConfig;
      slides: QuestionSlide[];
      initialDraft?: Partial<ActiveExamDraft>;
    }
  | { mode: 'post_submit'; attempt: TestAttemptRecord; slides: QuestionSlide[] }
  | { mode: 'answer_key'; attempt: TestAttemptRecord; slides: QuestionSlide[] }
  | { mode: 'report'; attempt: TestAttemptRecord; slides: QuestionSlide[] };

function createSafeId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `att_${Date.now()}_${rand}`;
}

function AppContent() {
  const isOnline = useOnlineStatus();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const t = getSavedTheme();
    setSavedTheme(t);
    return t;
  });

  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [promptUsernameForUser, setPromptUsernameForUser] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('create');
  const [screen, setScreen] = useState<ActiveScreen>({ mode: 'tabs' });

  const [attempts, setAttempts] = useState<TestAttemptRecord[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(true);
  const [publicTests, setPublicTests] = useState<PublicTestRecord[]>([]);
  const [publicTestsLoading, setPublicTestsLoading] = useState(false);
  const [savedInitialSubTab, setSavedInitialSubTab] = useState<'public' | 'attempts'>('public');
  const [adminPublishMode, setAdminPublishMode] = useState(false);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryRecord[]>([]);
  const [xpRankings, setXpRankings] = useState<PublicProfile[]>([]);
  const [xpRankingsLoading, setXpRankingsLoading] = useState(false);
  const [publicProfilesMap, setPublicProfilesMap] = useState<Record<string, PublicProfile>>({});
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [xpStats, setXpStats] = useState<XPStats>(() => getXPStats());
  const [xpModalOpen, setXpModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<'edit' | 'badges' | 'security'>('edit');
  const [visitedStudent, setVisitedStudent] = useState<PublicProfile | null>(null);
  const [incomingChallenge, setIncomingChallenge] = useState<TestChallengeRecord | null>(null);
  const [pendingFocusDuelId, setPendingFocusDuelId] = useState<string | null>(null);
  const [acceptingChallenge, setAcceptingChallenge] = useState(false);
  const [twoFactorPending, setTwoFactorPending] = useState(false);
  const [progressSyncRev, setProgressSyncRev] = useState(0);
  const [progressLoadedFromCloud, setProgressLoadedFromCloud] = useState(false);
  const progressPushTimerRef = useRef<number | null>(null);
  const lastPublicSyncSigRef = useRef<string>('');
  const [celebrationXp, setCelebrationXp] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingExamPayload, setPendingExamPayload] = useState<{
    config: TestConfig;
    slides: QuestionSlide[];
  } | null>(null);
  const [savedDraftState, setSavedDraftState] = useState<{
    draft: ActiveExamDraft;
    slides: QuestionSlide[];
  } | null>(null);

  const refreshSavedDraft = useCallback(async () => {
    const loaded = await getActiveExamDraft();
    setSavedDraftState(loaded);
  }, []);

  useEffect(() => {
    if (screen.mode === 'tabs') {
      void refreshSavedDraft();
    }
  }, [screen.mode, refreshSavedDraft]);

  const streakAtRisk = isStreakAtRisk(xpStats);
  const freezeNotifiedRef = useRef(false);

  const {
    settings: reminderSettings,
    permission: notificationPermission,
    dueBanner,
    dismissDueBanner,
    updateSettings: updateReminderSettings,
    sendTestNotification,
  } = useStudyReminder(xpStats.streakDays, streakAtRisk);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 4000);
  }, []);

  // Load incoming 1v1 challenge or ?focusDuel=<id> room link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const chId = params.get('challenge');
    if (chId && chId.trim()) {
      fetchTestChallengeFromCloud(chId.trim())
        .then((found) => {
          if (found) {
            setIncomingChallenge(found);
          } else {
            showToast('This 1v1 challenge link is expired or unavailable.');
          }
        })
        .catch(() => undefined);
    }

    const focusDuelId = params.get('focusDuel');
    if (focusDuelId && focusDuelId.trim()) {
      setPendingFocusDuelId(focusDuelId.trim());
      setActiveTab('planner');
      setScreen({ mode: 'tabs' });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [showToast]);

  useEffect(() => {
    if (authReady && pendingFocusDuelId && !user) {
      setAuthModalOpen(true);
      showToast('Sign in to enter the live 1v1 Focus Duel room!');
    }
  }, [authReady, pendingFocusDuelId, user, showToast]);

  useEffect(() => {
    if (
      !freezeNotifiedRef.current &&
      xpStats.lastFreezeSavedDate &&
      xpStats.lastFreezeSavedDate === todayDateKey()
    ) {
      freezeNotifiedRef.current = true;
      showToast(
        `Freeze Shield saved your ${xpStats.streakDays}d streak! Complete 1 task today to keep it going.`
      );
    }
  }, [xpStats.lastFreezeSavedDate, xpStats.streakDays, showToast]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setSavedTheme(next);
  };

  // Auth subscription + profile/username + 2FA challenge check
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      setProgressLoadedFromCloud(false);
      if (u && navigator.onLine) {
        try {
          await upsertUserProfile(u).catch(() => undefined);
          const prof = await getUserProfile(u.uid);
          setUserProfile(prof);
          if (prof?.twoFactorEnabled && prof.twoFactorSecret) {
            const trusted = await isDevice2FATrusted(u.uid, prof.trustedDeviceIds);
            setTwoFactorPending(!trusted);
          } else {
            setTwoFactorPending(false);
          }
          if (!prof?.username) {
            setPromptUsernameForUser(u);
            setAuthModalOpen(true);
          } else {
            setPromptUsernameForUser(null);
          }
        } catch {
          setUserProfile(null);
          setTwoFactorPending(false);
        }
      } else {
        setUserProfile(null);
        setPromptUsernameForUser(null);
        setTwoFactorPending(false);
      }
    });
    return unsub;
  }, []);

  const scheduleCloudProgressPush = useCallback(
    (statsSnapshot?: XPStats) => {
      if (!authReady || !user || !isOnline || twoFactorPending || !progressLoadedFromCloud) {
        return;
      }
      if (progressPushTimerRef.current) {
        window.clearTimeout(progressPushTimerRef.current);
      }
      progressPushTimerRef.current = window.setTimeout(() => {
        const latestXp = statsSnapshot || getXPStats();
        const latestTasks = loadPlannerTasks();
        const latestMoods = loadAllDailyMoods();
        saveUserProgressToCloud(user.uid, {
          totalXp: latestXp.totalXp,
          streakDays: latestXp.streakDays,
          xpStatsJson: JSON.stringify(latestXp),
          plannerTasksJson: JSON.stringify(latestTasks),
          dailyMoodsJson: JSON.stringify(latestMoods),
        }).catch(() => undefined);
      }, 1500);
    },
    [authReady, user, isOnline, twoFactorPending, progressLoadedFromCloud]
  );

  // Pull, merge & immediately persist pre-login XP + Daily Planner on sign-in
  useEffect(() => {
    if (!authReady || !user || !isOnline || twoFactorPending) return;
    let cancelled = false;
    (async () => {
      const preLoginXp = getXPStats();
      const preLoginTasks = loadPlannerTasks();
      const preLoginMoods = loadAllDailyMoods();
      const hasPreLoginProgress =
        preLoginXp.totalXp > 0 ||
        preLoginXp.questionsSolvedTotal > 0 ||
        preLoginXp.streakDays > 0 ||
        preLoginTasks.length > 0 ||
        Object.keys(preLoginMoods).length > 0;

      try {
        const cloudProg = await fetchUserProgressFromCloud(user.uid);
        if (cancelled) return;
        if (cloudProg) {
          let parsedXp: Partial<XPStats> | null = null;
          let parsedTasks: PlannerTask[] = [];
          let parsedMoods: Record<string, string> = {};
          try {
            parsedXp = JSON.parse(cloudProg.xpStatsJson) as Partial<XPStats>;
          } catch {
            parsedXp = null;
          }
          try {
            const t = JSON.parse(cloudProg.plannerTasksJson);
            if (Array.isArray(t)) parsedTasks = t as PlannerTask[];
          } catch {
            parsedTasks = [];
          }
          try {
            const m = JSON.parse(cloudProg.dailyMoodsJson);
            if (m && typeof m === 'object') parsedMoods = m as Record<string, string>;
          } catch {
            parsedMoods = {};
          }
          const mergedXp = mergeXPStatsFromCloud(parsedXp);
          const mergedPlanner = mergePlannerStateFromCloud(parsedTasks, parsedMoods);
          setXpStats(mergedXp);
          setProgressSyncRev((r) => r + 1);

          // Immediately push if local pre-login progress added anything to cloud
          const mergedXpJson = JSON.stringify(mergedXp);
          const mergedTasksJson = JSON.stringify(mergedPlanner.tasks);
          const mergedMoodsJson = JSON.stringify(mergedPlanner.moods);
          if (
            mergedXpJson !== cloudProg.xpStatsJson ||
            mergedTasksJson !== cloudProg.plannerTasksJson ||
            mergedMoodsJson !== cloudProg.dailyMoodsJson
          ) {
            await saveUserProgressToCloud(user.uid, {
              totalXp: mergedXp.totalXp,
              streakDays: mergedXp.streakDays,
              xpStatsJson: mergedXpJson,
              plannerTasksJson: mergedTasksJson,
              dailyMoodsJson: mergedMoodsJson,
            }).catch(() => undefined);
          }
        } else if (hasPreLoginProgress) {
          // Brand new account: immediately save pre-login progress to Firestore!
          await saveUserProgressToCloud(user.uid, {
            totalXp: preLoginXp.totalXp,
            streakDays: preLoginXp.streakDays,
            xpStatsJson: JSON.stringify(preLoginXp),
            plannerTasksJson: JSON.stringify(preLoginTasks),
            dailyMoodsJson: JSON.stringify(preLoginMoods),
          }).catch(() => undefined);
        }
        setProgressLoadedFromCloud(true);
      } catch {
        setProgressLoadedFromCloud(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, isOnline, twoFactorPending]);

  useEffect(() => {
    if (progressLoadedFromCloud) {
      scheduleCloudProgressPush(xpStats);
    }
  }, [xpStats, progressLoadedFromCloud, scheduleCloudProgressPush]);

  // Load local + cloud attempts and migrate any pre-login ('local') tests into the user's account
  const refreshAttempts = useCallback(async () => {
    setAttemptsLoading(true);
    try {
      const localList = await getAllAttemptsLocally();
      if (authReady && user && isOnline && !twoFactorPending) {
        const myRelevantLocal = localList.filter(
          (loc) => loc.ownerId === 'local' || loc.ownerId === user.uid
        );
        let migratedCount = 0;

        for (let idx = 0; idx < myRelevantLocal.length; idx++) {
          const loc = myRelevantLocal[idx];
          if (!loc.syncedToCloud || loc.ownerId === 'local') {
            try {
              const owned: TestAttemptRecord = { ...loc, ownerId: user.uid, syncedToCloud: true };
              await saveTestAttemptToCloud(owned);
              await saveAttemptLocally(owned);
              myRelevantLocal[idx] = owned;
              if (loc.ownerId === 'local') migratedCount++;
            } catch {
              // ignore individual sync issue; remains queued locally
            }
          }
        }

        const cloudList = await fetchUserAttemptsFromCloud(user.uid);
        const byId = new Map<string, TestAttemptRecord>();
        for (const item of myRelevantLocal) {
          byId.set(item.id, item);
        }
        for (const item of cloudList) {
          const existingLocal = byId.get(item.id);
          byId.set(item.id, {
            ...item,
            sections: existingLocal?.sections,
            detectedAnswerKey: existingLocal?.detectedAnswerKey,
            publishedToLeaderboard: existingLocal?.publishedToLeaderboard ?? false,
          });
          await saveAttemptLocally(byId.get(item.id)!);
        }
        const merged = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAttempts(merged);
        setXpStats(reconcileXPFromAttempts(merged));
        if (migratedCount > 0) {
          showToast(`Synced ${migratedCount} pre-login saved test(s) to your account!`);
        }

        // Background backfill: publish recent completed attempts with local slides so profile visitors can attempt 1v1!
        const missingChallenge = merged
          .filter((a) => a.status === 'completed' && !a.challengeId)
          .slice(0, 6);
        if (missingChallenge.length > 0) {
          void (async () => {
            const profNow = await getUserProfile(user.uid).catch(() => null);
            for (const att of missingChallenge) {
              const localSlides = await getSlidesLocally(att.id);
              if (localSlides.length === 0 && !att.publicTestId) continue;
              try {
                const ch = await publishTestChallengeToCloud({
                  attempt: att,
                  slides: localSlides,
                  creatorDisplayName: profNow?.displayName || user.displayName || 'Aspirant',
                  creatorUsername: profNow?.username,
                });
                const patched: TestAttemptRecord = { ...att, challengeId: ch.id };
                await saveAttemptLocally(patched);
                setAttempts((prev) => prev.map((x) => (x.id === patched.id ? patched : x)));
              } catch {
                // non-blocking backfill
              }
            }
          })();
        }
      } else {
        setAttempts(localList);
        setXpStats(reconcileXPFromAttempts(localList));
      }
    } catch (err) {
      console.error('Error loading attempts:', err);
    } finally {
      setAttemptsLoading(false);
    }
  }, [authReady, user, isOnline, twoFactorPending, showToast]);

  const isVerifiedAdmin = isVerifiedAdminUser(user);
  const isPendingAdmin = isPendingAdminIdentity(user);

  const buildPublicSyncPayload = useCallback(
    (stats: XPStats, attemptList: TestAttemptRecord[], prof: UserProfile) => {
      const completed = attemptList.filter((a) => a.status === 'completed');
      const recentTests: PublicTestSummaryItem[] = completed.slice(0, 15).map((a) => ({
        id: a.id,
        testTitle: a.testTitle,
        score: a.score,
        maxScore: a.maxScore,
        accuracyPercent: a.accuracyPercent,
        totalQuestions: a.totalQuestions,
        totalTimeSec: a.totalTimeSec,
        ...(a.stream ? { stream: a.stream } : {}),
        ...(a.publicTestId ? { publicTestId: a.publicTestId } : {}),
        ...(a.challengeId ? { challengeId: a.challengeId } : {}),
        createdAtMs: a.createdAtMs,
      }));
      const unlockedBadgeIds = evaluateAllBadges({ attempts: attemptList, xpStats: stats })
        .filter((b) => b.progress.unlocked)
        .map((b) => b.badge.id);

      return {
        username: prof.username,
        displayName: prof.displayName,
        photoURL: prof.photoURL,
        avatarId: prof.avatarId,
        targetExam: prof.targetExam || '',
        seasonId: stats.seasonId,
        seasonXp: stats.totalXp,
        prevSeasonId: stats.prevSeasonId || '',
        prevSeasonXp: stats.prevSeasonXp ?? 0,
        totalXp: stats.totalXp,
        streakDays: stats.streakDays,
        unlockedBadgeIds,
        testsCompletedTotal: completed.length,
        recentTests,
      };
    },
    []
  );

  // Sync user's public profile snapshot (Season XP, Badges, Target Exam, Tests) automatically
  useEffect(() => {
    if (!authReady || !user || !userProfile || !isOnline || twoFactorPending || !progressLoadedFromCloud) {
      return;
    }
    const payload = buildPublicSyncPayload(xpStats, attempts, userProfile);
    const sig = JSON.stringify({
      uid: user.uid,
      ...payload,
      recentIds: payload.recentTests.map((t) => `${t.id}:${t.score}:${t.accuracyPercent}`),
    });
    if (lastPublicSyncSigRef.current === sig) return;
    lastPublicSyncSigRef.current = sig;

    const timer = window.setTimeout(() => {
      syncPublicProfile(user.uid, payload)
        .then(() => {
          const updatedPublic: PublicProfile = {
            uid: user.uid,
            username: payload.username,
            displayName: payload.displayName,
            photoURL: payload.photoURL,
            avatarId: payload.avatarId,
            targetExam: payload.targetExam,
            seasonId: payload.seasonId,
            seasonXp: payload.seasonXp,
            prevSeasonId: payload.prevSeasonId,
            prevSeasonXp: payload.prevSeasonXp,
            totalXp: payload.totalXp,
            streakDays: payload.streakDays,
            unlockedBadgeIds: payload.unlockedBadgeIds,
            testsCompletedTotal: payload.testsCompletedTotal,
            recentTests: payload.recentTests,
          };
          setPublicProfilesMap((prev) => ({ ...prev, [user.uid]: updatedPublic }));
          setXpRankings((prev) => {
            const exists = prev.some((p) => p.uid === user.uid);
            const next = exists
              ? prev.map((p) => (p.uid === user.uid ? { ...p, ...updatedPublic } : p))
              : [updatedPublic, ...prev];
            return [...next].sort(
              (a, b) =>
                (b.seasonXp ?? 0) - (a.seasonXp ?? 0) ||
                (b.streakDays ?? 0) - (a.streakDays ?? 0)
            );
          });
        })
        .catch(() => undefined);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    user,
    userProfile,
    isOnline,
    twoFactorPending,
    progressLoadedFromCloud,
    xpStats,
    attempts,
    buildPublicSyncPayload,
  ]);

  const refreshPublicTests = useCallback(async () => {
    if (!isOnline) return;
    setPublicTestsLoading(true);
    try {
      const list = await fetchPublicTestsFromCloud();
      setPublicTests(list);
    } catch (err) {
      console.error('Error loading public tests:', err);
    } finally {
      setPublicTestsLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void refreshPublicTests();
  }, [refreshPublicTests]);

  const refreshLeaderboard = useCallback(async () => {
    if (!authReady || !user || !isOnline || twoFactorPending) {
      setLeaderboard([]);
      setXpRankings([]);
      setPublicProfilesMap({});
      return;
    }
    setLeaderboardLoading(true);
    setXpRankingsLoading(true);
    try {
      const currentSeasonId = getXPStats().seasonId;
      const [list, xpList] = await Promise.all([
        fetchLeaderboardFromCloud(),
        fetchGlobalXpLeaderboard(currentSeasonId),
      ]);
      setLeaderboard(list);
      setXpRankings(xpList);
      const map = await fetchPublicProfilesMap(list.map((e) => e.ownerId));
      const mergedMap: Record<string, PublicProfile> = { ...map };
      for (const prof of xpList) {
        mergedMap[prof.uid] = prof;
      }
      setPublicProfilesMap(mergedMap);
    } catch (err) {
      console.error('Error loading leaderboard:', err);
    } finally {
      setLeaderboardLoading(false);
      setXpRankingsLoading(false);
    }
  }, [authReady, user, isOnline, twoFactorPending]);

  useEffect(() => {
    if (!authReady) return;
    refreshAttempts();
    refreshLeaderboard();
  }, [authReady, user, isOnline, twoFactorPending, refreshAttempts, refreshLeaderboard]);

  const handleOpenSignIn = () => {
    setPromptUsernameForUser(null);
    setAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    await signOutUser();
    setUserProfile(null);
    setPromptUsernameForUser(null);
    setTwoFactorPending(false);
    setProgressLoadedFromCloud(false);
    showToast('Signed out. Offline mode remains active.');
  };

  const handleStartExam = (config: TestConfig, slides: QuestionSlide[]) => {
    setCelebrationXp(null);
    setPendingExamPayload({ config, slides });
  };

  const syncAttemptChallengeInBackground = useCallback(
    async (attempt: TestAttemptRecord, slides: QuestionSlide[]) => {
      if (!user || !isOnline || attempt.status !== 'completed') return;
      if (slides.length === 0 && !attempt.publicTestId) return;
      try {
        const ch = await publishTestChallengeToCloud({
          attempt,
          slides,
          creatorDisplayName: userProfile?.displayName || user.displayName || 'Aspirant',
          creatorUsername: userProfile?.username,
        });
        if (attempt.challengeId !== ch.id) {
          const withCh: TestAttemptRecord = { ...attempt, challengeId: ch.id };
          await saveAttemptLocally(withCh);
          setAttempts((prev) => prev.map((a) => (a.id === withCh.id ? withCh : a)));
          setScreen((prev) =>
            prev.mode === 'report' && prev.attempt.id === withCh.id
              ? { ...prev, attempt: withCh }
              : prev
          );
        }
      } catch {
        // Non-blocking cloud challenge hosting
      }
    },
    [user, isOnline, userProfile]
  );

  const handleSubmitExam = async (payload: {
    answers: AnswerOption[];
    markedForReview: boolean[];
    timePerQuestionSec: number[];
    totalTimeSec: number;
  }) => {
    if (screen.mode !== 'exam') return;
    const { config, slides } = screen;
    const attemptId = createSafeId();
    const total = slides.length;
    const emptyKey: AnswerOption[] = Array.from({ length: total }, () => '');
    const attemptedCount = payload.answers.filter(Boolean).length;

    // Fetch official Answer Key for Public Tests OR 1v1 Challenges to auto-grade immediately!
    let officialPublicKey: AnswerOption[] | null = null;
    if (config.publicTestId && isOnline) {
      try {
        const fetchedKey = await fetchPublicTestAnswerKeyFromCloud(config.publicTestId);
        if (fetchedKey.length >= total && fetchedKey.slice(0, total).some(Boolean)) {
          officialPublicKey = fetchedKey.slice(0, total);
        }
      } catch {
        officialPublicKey = null;
      }
    }
    if (!officialPublicKey && config.challengeMeta) {
      if (
        config.detectedAnswerKey &&
        config.detectedAnswerKey.length >= total &&
        config.detectedAnswerKey.slice(0, total).some(Boolean)
      ) {
        officialPublicKey = config.detectedAnswerKey.slice(0, total);
      } else if (isOnline) {
        try {
          const chDoc = await fetchTestChallengeFromCloud(config.challengeMeta.challengeId);
          if (chDoc?.answerKey && chDoc.answerKey.length >= total && chDoc.answerKey.slice(0, total).some(Boolean)) {
            officialPublicKey = chDoc.answerKey.slice(0, total);
          }
        } catch {
          officialPublicKey = null;
        }
      }
    }

    const publicLabel = user
      ? userProfile?.username
        ? `@${userProfile.username}`
        : user.displayName || user.email?.split('@')[0] || 'Aspirant'
      : 'Aspirant';

    if (officialPublicKey) {
      const stats = computeAnalytics(
        payload.answers,
        payload.markedForReview,
        payload.timePerQuestionSec,
        officialPublicKey,
        config.marksCorrect,
        config.marksNegative
      );

      const gradedRecord: TestAttemptRecord = {
        id: attemptId,
        ownerId: user?.uid || 'local',
        testTitle: config.testTitle,
        pdfFileName: config.pdfFileName,
        totalQuestions: total,
        durationMinutes: config.durationMinutes,
        marksCorrect: config.marksCorrect,
        marksNegative: config.marksNegative,
        sections: config.sections,
        ...(config.publicTestId ? { publicTestId: config.publicTestId } : {}),
        ...(config.stream ? { stream: config.stream } : {}),
        ...(config.challengeMeta ? { challengeMeta: config.challengeMeta } : {}),
        status: 'completed',
        answers: payload.answers,
        markedForReview: payload.markedForReview,
        timePerQuestionSec: payload.timePerQuestionSec,
        answerKey: officialPublicKey,
        attemptedCount: stats.attemptedCount,
        correctCount: stats.correctCount,
        wrongCount: stats.wrongCount,
        unattemptedCount: stats.unattemptedCount,
        score: stats.score,
        maxScore: stats.maxScore,
        accuracyPercent: stats.accuracyPercent,
        totalTimeSec: payload.totalTimeSec,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        syncedToCloud: false,
        publishedToLeaderboard: false,
      };

      await clearActiveExamDraft();
      setSavedDraftState(null);
      await saveSlidesLocally(attemptId, slides);
      await saveAttemptLocally(gradedRecord);

      if (user && isOnline) {
        try {
          await saveTestAttemptToCloud({ ...gradedRecord, ownerId: user.uid });
          gradedRecord.syncedToCloud = true;
          const entry = await publishToLeaderboardInCloud(gradedRecord, publicLabel);
          gradedRecord.publishedToLeaderboard = true;
          await saveAttemptLocally(gradedRecord);
          setLeaderboard((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]);
        } catch (err) {
          console.error('Public/1v1 test cloud save/leaderboard error:', err);
        }
      }

      const {
        celebrationXp: baseRewardXp,
        stats: afterBaseXp,
        monkBoostApplied,
      } = awardFinalAssessmentXP(
        gradedRecord.id,
        stats.attemptedCount,
        stats.correctCount,
        stats.wrongCount
      );

      let finalXpStats = afterBaseXp;
      let duelBonusXp = 0;
      if (config.challengeMeta && config.challengeMeta.challengerUid !== user?.uid) {
        const myPct = stats.maxScore > 0 ? (stats.score / stats.maxScore) * 100 : stats.accuracyPercent;
        const theirPct =
          config.challengeMeta.challengerMaxScore > 0
            ? (config.challengeMeta.challengerScore / config.challengeMeta.challengerMaxScore) * 100
            : config.challengeMeta.challengerAccuracyPercent;
        const wonDuel =
          myPct > theirPct ||
          (myPct === theirPct && gradedRecord.totalTimeSec < config.challengeMeta.challengerTimeSec);
        if (wonDuel) {
          const duelRes = awardDuelVictoryXP(gradedRecord.id, config.challengeMeta.challengeId);
          duelBonusXp = duelRes.earnedXp;
          finalXpStats = duelRes.stats;
        }
      }

      const totalCelebration = baseRewardXp + duelBonusXp;
      setXpStats(finalXpStats);
      setCelebrationXp(totalCelebration > 0 ? totalCelebration : null);

      setAttempts((prev) => [gradedRecord, ...prev]);
      setScreen({ mode: 'report', attempt: gradedRecord, slides });
      void syncAttemptChallengeInBackground(gradedRecord, slides);

      if (duelBonusXp > 0 && config.challengeMeta) {
        showToast(
          `1v1 Victory! Beat ${config.challengeMeta.challengerName} (+${duelBonusXp} Bonus XP)${monkBoostApplied ? ' + 1.25x Monk Boost!' : '!'}`
        );
      } else {
        showToast(
          `${gradedRecord.publishedToLeaderboard ? 'Test auto-graded & synced to Leaderboard!' : 'Test auto-graded!'}${monkBoostApplied ? ' (+25% Monk Boost applied!)' : ''}`
        );
      }
      return;
    }

    const record: TestAttemptRecord = {
      id: attemptId,
      ownerId: user?.uid || 'local',
      testTitle: config.testTitle,
      pdfFileName: config.pdfFileName,
      totalQuestions: total,
      durationMinutes: config.durationMinutes,
      marksCorrect: config.marksCorrect,
      marksNegative: config.marksNegative,
      sections: config.sections,
      ...(config.publicTestId ? { publicTestId: config.publicTestId } : {}),
      ...(config.stream ? { stream: config.stream } : {}),
      ...(config.challengeMeta ? { challengeMeta: config.challengeMeta } : {}),
      status: 'awaiting_key',
      answers: payload.answers,
      markedForReview: payload.markedForReview,
      timePerQuestionSec: payload.timePerQuestionSec,
      answerKey: emptyKey,
      attemptedCount,
      correctCount: 0,
      wrongCount: 0,
      unattemptedCount: total - attemptedCount,
      score: 0,
      maxScore: Number((total * config.marksCorrect).toFixed(2)),
      accuracyPercent: 0,
      totalTimeSec: payload.totalTimeSec,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
      syncedToCloud: false,
      ...(config.detectedAnswerKey && config.detectedAnswerKey.some(Boolean)
        ? { detectedAnswerKey: config.detectedAnswerKey }
        : {}),
    };

    await clearActiveExamDraft();
    setSavedDraftState(null);
    await saveSlidesLocally(attemptId, slides);
    await saveAttemptLocally(record);

    if (user && isOnline) {
      try {
        await saveTestAttemptToCloud({ ...record, ownerId: user.uid });
        record.syncedToCloud = true;
        await saveAttemptLocally(record);
      } catch (err) {
        console.error('Cloud save error:', err);
      }
    }

    // Silently record submission XP; revealed later only on Answer Key completion
    const nextXpStats = recordAttemptSubmissionXP(record.id, attemptedCount);
    setXpStats(nextXpStats);

    setAttempts((prev) => [record, ...prev]);
    setScreen({ mode: 'post_submit', attempt: record, slides });
  };

  const handleSaveAnswerKey = async (answerKey: AnswerOption[]) => {
    if (screen.mode !== 'answer_key') return;
    const { attempt, slides } = screen;

    const stats = computeAnalytics(
      attempt.answers,
      attempt.markedForReview,
      attempt.timePerQuestionSec,
      answerKey,
      attempt.marksCorrect,
      attempt.marksNegative
    );

    const updated: TestAttemptRecord = {
      ...attempt,
      status: 'completed',
      answerKey,
      attemptedCount: stats.attemptedCount,
      correctCount: stats.correctCount,
      wrongCount: stats.wrongCount,
      unattemptedCount: stats.unattemptedCount,
      score: stats.score,
      maxScore: stats.maxScore,
      accuracyPercent: stats.accuracyPercent,
      updatedAtMs: Date.now(),
    };

    await saveAttemptLocally(updated);

    if (user && isOnline) {
      try {
        if (attempt.syncedToCloud) {
          await updateTestAttemptGradingInCloud(updated);
        } else {
          await saveTestAttemptToCloud({ ...updated, ownerId: user.uid });
          updated.syncedToCloud = true;
        }

        // Auto-sync finished test scores to Leaderboard
        if (!updated.publishedToLeaderboard) {
          const publicLabel =
            userProfile?.username
              ? `@${userProfile.username}`
              : user.displayName || user.email?.split('@')[0] || 'Aspirant';
          const entry = await publishToLeaderboardInCloud(updated, publicLabel);
          updated.publishedToLeaderboard = true;
          setLeaderboard((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]);
        }

        await saveAttemptLocally(updated);
      } catch (err) {
        console.error('Cloud grading update error:', err);
      }
    }

    const { celebrationXp: rewardXp, stats: afterBaseXp, monkBoostApplied } = awardFinalAssessmentXP(
      attempt.id,
      stats.attemptedCount,
      stats.correctCount,
      stats.wrongCount
    );

    let finalXpStats = afterBaseXp;
    let duelBonusXp = 0;
    if (updated.challengeMeta && updated.challengeMeta.challengerUid !== user?.uid) {
      const myPct = stats.maxScore > 0 ? (stats.score / stats.maxScore) * 100 : stats.accuracyPercent;
      const theirPct =
        updated.challengeMeta.challengerMaxScore > 0
          ? (updated.challengeMeta.challengerScore / updated.challengeMeta.challengerMaxScore) * 100
          : updated.challengeMeta.challengerAccuracyPercent;
      const wonDuel =
        myPct > theirPct ||
        (myPct === theirPct && updated.totalTimeSec < updated.challengeMeta.challengerTimeSec);
      if (wonDuel) {
        const duelRes = awardDuelVictoryXP(updated.id, updated.challengeMeta.challengeId);
        duelBonusXp = duelRes.earnedXp;
        finalXpStats = duelRes.stats;
      }
    }

    const totalCelebration = rewardXp + duelBonusXp;
    setXpStats(finalXpStats);
    setCelebrationXp(totalCelebration > 0 ? totalCelebration : null);

    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setScreen({ mode: 'report', attempt: updated, slides });
    void syncAttemptChallengeInBackground(updated, slides);
    showToast(
      duelBonusXp > 0
        ? `1v1 Victory vs ${updated.challengeMeta?.challengerName}! (+${duelBonusXp} Bonus XP)${monkBoostApplied ? ' (+25% Monk Boost applied!)' : ''}`
        : `Score calculated & synced to Leaderboard!${monkBoostApplied ? ' (+25% Monk Boost applied!)' : ''}`
    );
  };

  const handleOpenReport = async (attempt: TestAttemptRecord) => {
    setCelebrationXp(null);
    let slides = await getSlidesLocally(attempt.id);
    if (slides.length === 0 && isOnline) {
      if (attempt.publicTestId) {
        slides = await fetchPublicTestSlidesFromCloud(attempt.publicTestId).catch(() => []);
      } else if (attempt.challengeId) {
        slides = await fetchChallengeSlidesFromCloud(attempt.challengeId).catch(() => []);
      }
    }
    setScreen({ mode: 'report', attempt, slides });
  };

  const handleOpenEnterKey = async (attempt: TestAttemptRecord) => {
    const slides = await getSlidesLocally(attempt.id);
    setScreen({ mode: 'answer_key', attempt, slides });
  };

  const handleRetake = async (attempt: TestAttemptRecord) => {
    let slides = await getSlidesLocally(attempt.id);
    if (slides.length === 0 && isOnline) {
      if (attempt.publicTestId) {
        slides = await fetchPublicTestSlidesFromCloud(attempt.publicTestId).catch(() => []);
      } else if (attempt.challengeId) {
        slides = await fetchChallengeSlidesFromCloud(attempt.challengeId).catch(() => []);
      }
    }
    if (slides.length === 0) {
      showToast('Original PDF slides are not stored on this device. Please upload the PDF again.');
      setActiveTab('create');
      setScreen({ mode: 'tabs' });
      return;
    }
    setCelebrationXp(null);
    setPendingExamPayload({
      config: {
        testTitle: attempt.testTitle,
        pdfFileName: attempt.pdfFileName,
        totalQuestions: slides.length,
        durationMinutes: attempt.durationMinutes,
        marksCorrect: attempt.marksCorrect,
        marksNegative: attempt.marksNegative,
        sections: attempt.sections,
        ...(attempt.publicTestId ? { publicTestId: attempt.publicTestId } : {}),
        ...(attempt.stream ? { stream: attempt.stream } : {}),
        ...(attempt.challengeMeta ? { challengeMeta: attempt.challengeMeta } : {}),
      },
      slides,
    });
  };

  const handleDeleteAttempt = async (attemptId: string) => {
    const targetAttempt = attempts.find((a) => a.id === attemptId);
    let removedXp = 0;
    if (targetAttempt) {
      const revoked = revokeAttemptXP(targetAttempt);
      removedXp = revoked.removedXp;
      setXpStats(revoked.stats);
    }

    await deleteAttemptLocally(attemptId);
    setAttempts((prev) => prev.filter((a) => a.id !== attemptId));
    setLeaderboard((prev) => prev.filter((e) => e.id !== `lb_${attemptId}` && e.attemptId !== attemptId));

    if (user && isOnline) {
      try {
        await Promise.all([
          deleteAttemptFromCloud(attemptId),
          removeLeaderboardEntryFromCloud(`lb_${attemptId}`),
          deleteTestChallengeFromCloud(`ch_${attemptId}`),
        ]);
      } catch (err) {
        console.error('Cloud delete error:', err);
      }
    }
    showToast(
      removedXp > 0
        ? `Test deleted (-${removedXp} XP removed from your rank).`
        : 'Saved test deleted.'
    );
  };

  const handleAttemptPublicTest = async (test: PublicTestRecord) => {
    try {
      const loadedSlides = await fetchPublicTestSlidesFromCloud(test.id);
      if (loadedSlides.length === 0) {
        showToast('Could not load question slides for this public test.');
        return;
      }
      setCelebrationXp(null);
      setPendingExamPayload({
        config: {
          testTitle: test.testTitle,
          pdfFileName: `${test.stream}_public_test.pdf`,
          totalQuestions: loadedSlides.length,
          durationMinutes: test.durationMinutes,
          marksCorrect: test.marksCorrect,
          marksNegative: test.marksNegative,
          ...(test.sections?.length ? { sections: test.sections } : {}),
          publicTestId: test.id,
          stream: test.stream,
        },
        slides: loadedSlides,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start this public test right now.');
    }
  };

  const handleCreateChallengeLink = async (attempt: TestAttemptRecord): Promise<string> => {
    if (!user) throw new Error('Sign in required to create a 1v1 challenge link.');
    if (!isOnline) throw new Error('Connect to internet to share a 1v1 challenge link.');
    let slides =
      screen.mode === 'report' && screen.attempt.id === attempt.id && screen.slides.length > 0
        ? screen.slides
        : await getSlidesLocally(attempt.id);
    if (slides.length === 0 && attempt.publicTestId) {
      slides = await fetchPublicTestSlidesFromCloud(attempt.publicTestId).catch(() => []);
    }
    if (slides.length === 0 && !attempt.publicTestId) {
      throw new Error('Question slides are missing on this device for 1v1 hosting.');
    }
    const ch = await publishTestChallengeToCloud({
      attempt,
      slides,
      creatorDisplayName: userProfile?.displayName || user.displayName || 'Aspirant',
      creatorUsername: userProfile?.username,
    });
    if (attempt.challengeId !== ch.id) {
      const updated = { ...attempt, challengeId: ch.id };
      await saveAttemptLocally(updated);
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      if (screen.mode === 'report' && screen.attempt.id === updated.id) {
        setScreen({ ...screen, attempt: updated });
      }
    }
    return `${window.location.origin}/?challenge=${encodeURIComponent(ch.id)}`;
  };

  const handleStartChallengeOrProfileTest = async (payload: PublicProfileChallengePayload) => {
    if (!isOnline) {
      throw new Error('Internet connection required to load another student’s paper.');
    }
    const chDoc = payload.challengeId
      ? await fetchTestChallengeFromCloud(payload.challengeId).catch(() => null)
      : null;

    let loadedSlides: QuestionSlide[] = [];
    if (payload.publicTestId) {
      loadedSlides = await fetchPublicTestSlidesFromCloud(payload.publicTestId).catch(() => []);
    }
    if (loadedSlides.length === 0 && payload.challengeId) {
      loadedSlides = await fetchChallengeSlidesFromCloud(payload.challengeId).catch(() => []);
    }
    if (loadedSlides.length === 0 && chDoc?.attemptId) {
      loadedSlides = await getSlidesLocally(chDoc.attemptId);
    }
    if (loadedSlides.length === 0) {
      throw new Error('Question slides for this test are unavailable on cloud yet.');
    }

    const pubMeta = payload.publicTestId
      ? publicTests.find((t) => t.id === payload.publicTestId)
      : undefined;

    const totalQ = loadedSlides.length;
    const durationMinutes =
      chDoc?.durationMinutes || pubMeta?.durationMinutes || Math.max(15, Math.min(240, totalQ * 2));
    const marksCorrect = chDoc?.marksCorrect ?? pubMeta?.marksCorrect ?? 4;
    const marksNegative = chDoc?.marksNegative ?? pubMeta?.marksNegative ?? 1;
    const sections = chDoc?.sections || pubMeta?.sections;
    const answerKey =
      chDoc?.answerKey && chDoc.answerKey.length >= totalQ && chDoc.answerKey.some(Boolean)
        ? chDoc.answerKey.slice(0, totalQ)
        : undefined;

    setCelebrationXp(null);
    setPendingExamPayload({
      config: {
        testTitle: chDoc?.testTitle || payload.testTitle,
        pdfFileName: `${(chDoc?.stream || payload.stream || '1v1')}_duel.pdf`,
        totalQuestions: totalQ,
        durationMinutes,
        marksCorrect,
        marksNegative,
        ...(sections?.length ? { sections } : {}),
        ...(payload.publicTestId ? { publicTestId: payload.publicTestId } : {}),
        ...(chDoc?.stream || payload.stream ? { stream: chDoc?.stream || payload.stream } : {}),
        ...(answerKey ? { detectedAnswerKey: answerKey } : {}),
        challengeMeta: {
          challengeId: chDoc?.id || payload.challengeId || `pub_${payload.publicTestId}`,
          challengerUid: payload.challengerUid,
          challengerName: payload.challengerName,
          challengerScore: chDoc ? chDoc.creatorScore : payload.challengerScore,
          challengerMaxScore: chDoc ? chDoc.creatorMaxScore : payload.challengerMaxScore,
          challengerAccuracyPercent: chDoc
            ? chDoc.creatorAccuracyPercent
            : payload.challengerAccuracyPercent,
          challengerTimeSec: chDoc ? chDoc.creatorTimeSec : payload.challengerTimeSec,
        },
      },
      slides: loadedSlides,
    });
  };

  const handlePublishPublicTest = async (payload: PublishPublicTestPayload) => {
    const created = await publishPublicTestToCloud(payload);
    setPublicTests((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
    setAdminPublishMode(false);
    setSavedInitialSubTab('public');
    setActiveTab('saved');
    setScreen({ mode: 'tabs' });
    showToast(`"${created.testTitle}" is now live in the Public Tests Hub!`);
  };

  const handleDeletePublicTest = async (test: PublicTestRecord) => {
    await deletePublicTestFromCloud(test.id, test.chunkCount);
    setPublicTests((prev) => prev.filter((t) => t.id !== test.id));
    showToast('Public test removed from Tests Hub.');
  };

  const handleUpdatePublicTestAuthor = async (testId: string, publishedBy: string) => {
    const res = await updatePublicTestAttributionInCloud(testId, publishedBy);
    setPublicTests((prev) =>
      prev.map((t) =>
        t.id === testId
          ? {
              ...t,
              publishedBy: res.publishedBy,
              isOfficialAdmin: res.isOfficialAdmin,
            }
          : t
      )
    );
    showToast(`Updated publisher to ${res.publishedBy}`);
    return res;
  };

  const handlePublishLeaderboard = async (attempt: TestAttemptRecord) => {
    if (!user) throw new Error('Sign in required.');
    const publicLabel =
      userProfile?.username
        ? `@${userProfile.username}`
        : user.displayName || user.email?.split('@')[0] || 'Aspirant';
    const entry = await publishToLeaderboardInCloud(attempt, publicLabel);
    const updated: TestAttemptRecord = { ...attempt, publishedToLeaderboard: true };
    await saveAttemptLocally(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    if (screen.mode === 'report') {
      setScreen({ ...screen, attempt: updated });
    }
    setLeaderboard((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]);
  };

  const handleDeleteLeaderboardEntry = async (entryId: string) => {
    await removeLeaderboardEntryFromCloud(entryId);
    setLeaderboard((prev) => prev.filter((e) => e.id !== entryId));
    showToast('Entry removed from leaderboard.');
  };

  const seasonPodium = useMemo(
    () => computeSeasonPodiumWinners(leaderboard, xpRankings),
    [leaderboard, xpRankings]
  );

  const rankTier = useMemo(() => computeRankTier(xpStats.totalXp), [xpStats.totalXp]);
  const unlockedBadgesCount = useMemo(
    () =>
      evaluateAllBadges({ attempts, xpStats }).filter((b) => b.progress.unlocked).length +
      getUserSeasonPodiumBadges(user?.uid, seasonPodium).length,
    [attempts, xpStats, user?.uid, seasonPodium]
  );

  if (screen.mode === 'exam') {
    return (
      <CBTExamView
        config={screen.config}
        slides={screen.slides}
        initialDraft={screen.initialDraft}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSubmitExam={handleSubmitExam}
        onExitExam={() => {
          setScreen({ mode: 'tabs' });
          setActiveTab('create');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setScreen({ mode: 'tabs' });
        }}
        user={user}
        profile={userProfile}
        totalXp={xpStats.totalXp}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenXPModal={() => setXpModalOpen(true)}
        onOpenProfile={() => {
          setProfileInitialTab('edit');
          setProfileModalOpen(true);
        }}
        onSignIn={handleOpenSignIn}
      />

      {dueBanner && (
        <div className="bg-blue-600 text-white px-4 py-2 text-xs sm:text-sm flex items-center justify-center gap-3">
          <Bell className="w-4 h-4 shrink-0" />
          <span>{dueBanner}</span>
          <button
            type="button"
            onClick={dismissDueBanner}
            aria-label="Dismiss reminder"
            className="p-1 rounded hover:bg-blue-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <main className="flex-1 pb-20 md:pb-6">
        {screen.mode === 'post_submit' ? (
          <PostSubmitChoiceView
            attempt={screen.attempt}
            onSubmitKeyNow={() =>
              setScreen({
                mode: 'answer_key',
                attempt: screen.attempt,
                slides: screen.slides,
              })
            }
            onUploadLater={() => {
              setScreen({ mode: 'tabs' });
              setSavedInitialSubTab('attempts');
              setActiveTab('saved');
              showToast('Test saved! Click "Submit Answer Key" under Tests whenever ready.');
            }}
          />
        ) : screen.mode === 'answer_key' ? (
          <AnswerKeyView
            attempt={screen.attempt}
            onSaveAnswerKey={handleSaveAnswerKey}
            onSkipForNow={() => {
              setScreen({ mode: 'tabs' });
              setSavedInitialSubTab('attempts');
              setActiveTab('saved');
              showToast('Saved! You can submit the answer key later from Tests.');
            }}
          />
        ) : screen.mode === 'report' ? (
          <AnalyticsReportView
            attempt={screen.attempt}
            slides={screen.slides}
            isSignedIn={Boolean(user)}
            celebrationXp={celebrationXp}
            totalXp={xpStats.totalXp}
            streakDays={xpStats.streakDays}
            awardedNonTestKeys={xpStats.awardedNonTestKeys}
            onXPChanged={(next, msg) => {
              setXpStats(next);
              if (msg) showToast(msg);
            }}
            onDismissCelebration={() => setCelebrationXp(null)}
            onBack={() => {
              setCelebrationXp(null);
              setScreen({ mode: 'tabs' });
              setSavedInitialSubTab('attempts');
              setActiveTab('saved');
            }}
            onEnterAnswerKey={() =>
              setScreen({
                mode: 'answer_key',
                attempt: screen.attempt,
                slides: screen.slides,
              })
            }
            onRetake={() => handleRetake(screen.attempt)}
            onPublishLeaderboard={handlePublishLeaderboard}
            onCreateChallengeLink={handleCreateChallengeLink}
            onSignIn={handleOpenSignIn}
          />
        ) : (
          <>
            {activeTab === 'create' && (
              <SetupWizard
                streakDays={xpStats.streakDays}
                streakAtRisk={streakAtRisk}
                streakFreezes={xpStats.streakFreezes}
                rankLevel={rankTier.level}
                unlockedBadgesCount={unlockedBadgesCount}
                activeDraft={savedDraftState?.draft || null}
                isSignedIn={Boolean(user)}
                currentUsername={userProfile?.username}
                isVerifiedAdmin={isVerifiedAdmin}
                isPendingAdmin={isPendingAdmin}
                adminPublishMode={adminPublishMode}
                onExitAdminMode={() => setAdminPublishMode(false)}
                onVerifyAdminPrompt={() => {
                  setProfileInitialTab('edit');
                  setProfileModalOpen(true);
                  showToast('Verify shivangswaraj@gmail.com or sign in with Google to publish Public Tests.');
                }}
                onRequireSignIn={handleOpenSignIn}
                onRequireUsername={() => {
                  if (user) {
                    setPromptUsernameForUser(user);
                    setAuthModalOpen(true);
                  } else {
                    handleOpenSignIn();
                  }
                  showToast('Claim your @username first so your name appears under your published test!');
                }}
                onPublishPublicTest={handlePublishPublicTest}
                onResumeDraft={() => {
                  if (!savedDraftState) return;
                  setScreen({
                    mode: 'exam',
                    config: savedDraftState.draft.config,
                    slides: savedDraftState.slides,
                    initialDraft: savedDraftState.draft,
                  });
                }}
                onDiscardDraft={async () => {
                  await clearActiveExamDraft();
                  setSavedDraftState(null);
                  showToast('Saved exam draft discarded.');
                }}
                onOpenPlanner={() => {
                  setActiveTab('planner');
                  setScreen({ mode: 'tabs' });
                }}
                onOpenBadges={() => {
                  setProfileInitialTab('badges');
                  setProfileModalOpen(true);
                }}
                onStartExam={handleStartExam}
              />
            )}
            {activeTab === 'planner' && (
              <PlannerView
                xpStats={xpStats}
                syncRevision={progressSyncRev}
                currentUid={user?.uid || null}
                currentDisplayName={
                  userProfile?.displayName || user?.displayName || 'Aspirant'
                }
                currentUsername={userProfile?.username}
                initialFocusDuelId={pendingFocusDuelId}
                onClearInitialFocusDuel={() => setPendingFocusDuelId(null)}
                onRequireSignIn={handleOpenSignIn}
                onXPChanged={(next, msg) => {
                  setXpStats(next);
                  if (msg) showToast(msg);
                }}
                onPlannerDataChanged={() => scheduleCloudProgressPush()}
              />
            )}
            {activeTab === 'saved' && (
              <SavedTestsView
                attempts={attempts}
                loading={attemptsLoading}
                publicTests={publicTests}
                publicTestsLoading={publicTestsLoading}
                initialSubTab={savedInitialSubTab}
                currentUid={user?.uid || null}
                isSignedIn={Boolean(user)}
                isVerifiedAdmin={isVerifiedAdmin}
                isPendingAdmin={isPendingAdmin}
                onRefreshPublicTests={refreshPublicTests}
                onAttemptPublicTest={handleAttemptPublicTest}
                onDeletePublicTest={handleDeletePublicTest}
                onUpdatePublicTestAuthor={handleUpdatePublicTestAuthor}
                onOpenAdminPublish={() => {
                  setAdminPublishMode(true);
                  setActiveTab('create');
                  setScreen({ mode: 'tabs' });
                }}
                onVerifyAdminPrompt={() => {
                  setProfileInitialTab('edit');
                  setProfileModalOpen(true);
                  showToast('Verify shivangswaraj@gmail.com once via Google or Email link for Admin privileges.');
                }}
                onRequireSignIn={handleOpenSignIn}
                onViewReport={handleOpenReport}
                onEnterKey={handleOpenEnterKey}
                onRetake={handleRetake}
                onDelete={handleDeleteAttempt}
                onCreateNew={() => {
                  setAdminPublishMode(false);
                  setActiveTab('create');
                }}
              />
            )}
            {activeTab === 'leaderboard' && (
              <LeaderboardView
                entries={leaderboard}
                xpRankings={xpRankings}
                xpLoading={xpRankingsLoading}
                publicProfiles={publicProfilesMap}
                seasonPodium={seasonPodium}
                loading={leaderboardLoading}
                isSignedIn={Boolean(user)}
                currentUid={user?.uid || null}
                onRefresh={refreshLeaderboard}
                onSignIn={handleOpenSignIn}
                onDeleteEntry={handleDeleteLeaderboardEntry}
                onVisitProfile={(p) => setVisitedStudent(p)}
                onSearchStudents={searchPublicProfiles}
              />
            )}
            {activeTab === 'about' && (
              <AboutCreatorView
                reminderSettings={reminderSettings}
                notificationPermission={notificationPermission}
                onUpdateReminderSettings={updateReminderSettings}
                onSendTestNotification={sendTestNotification}
              />
            )}
          </>
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        existingUserWithoutUsername={promptUsernameForUser}
        onClose={() => {
          setAuthModalOpen(false);
          setPromptUsernameForUser(null);
        }}
        onSuccess={(profile, notice) => {
          if (profile) {
            setUserProfile(profile);
            setPromptUsernameForUser(null);
            setPublicProfilesMap((prev) => ({
              ...prev,
              [profile.uid]: {
                uid: profile.uid,
                username: profile.username,
                displayName: profile.displayName,
                photoURL: profile.photoURL,
                avatarId: profile.avatarId,
              },
            }));
            showToast(notice || `Signed in as @${profile.username}!`);
          } else {
            showToast(notice || 'Signed in! Your tests and analytics will sync.');
          }
        }}
      />

      <MyProfileModal
        open={profileModalOpen}
        initialTab={profileInitialTab}
        user={user}
        profile={userProfile}
        attempts={attempts}
        xpStats={xpStats}
        seasonPodium={seasonPodium}
        onClose={() => setProfileModalOpen(false)}
        onProfileUpdated={(updated) => {
          setUserProfile(updated);
          setPublicProfilesMap((prev) => ({
            ...prev,
            [updated.uid]: {
              uid: updated.uid,
              username: updated.username,
              displayName: updated.displayName,
              photoURL: updated.photoURL,
              avatarId: updated.avatarId,
            },
          }));
          showToast('Profile saved! Other students only see your Name, @username & Photo.');
        }}
        onSignOut={handleSignOut}
      />

      <PublicStudentModal
        profile={visitedStudent}
        seasonPodium={seasonPodium}
        currentUid={user?.uid || null}
        onChallengeTest={handleStartChallengeOrProfileTest}
        onClose={() => setVisitedStudent(null)}
      />

      <TwoFactorModal
        open={twoFactorPending}
        profile={userProfile}
        onVerified={(nextTrustedIds, nextBackupHashes) => {
          setTwoFactorPending(false);
          setUserProfile((prev) =>
            prev
              ? {
                  ...prev,
                  ...(nextTrustedIds ? { trustedDeviceIds: nextTrustedIds } : {}),
                  ...(nextBackupHashes ? { twoFactorBackupHashes: nextBackupHashes } : {}),
                }
              : prev
          );
          showToast('2-Step Verification passed!');
        }}
        onCancelSignOut={handleSignOut}
      />

      <XPModal
        open={xpModalOpen}
        stats={xpStats}
        onXPChanged={(next, msg) => {
          setXpStats(next);
          if (msg) showToast(msg);
        }}
        onClose={() => setXpModalOpen(false)}
      />

      {incomingChallenge && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => {
            setIncomingChallenge(null);
            window.history.replaceState({}, '', window.location.pathname);
          }}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-orange-600 text-white flex items-center justify-center shrink-0">
                  <Swords className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-orange-600 dark:text-orange-400">
                    1v1 Duel Invitation
                  </p>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {incomingChallenge.testTitle}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close 1v1 challenge modal"
                onClick={() => {
                  setIncomingChallenge(null);
                  window.history.replaceState({}, '', window.location.pathname);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Challenger:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {incomingChallenge.creatorUsername
                    ? `@${incomingChallenge.creatorUsername}`
                    : incomingChallenge.creatorDisplayName}
                </strong>
              </p>
              <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-center">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2">
                  <p className="text-[10px] text-slate-400">SCORE</p>
                  <p className="font-extrabold text-blue-600 dark:text-blue-400">
                    {incomingChallenge.creatorScore}/{incomingChallenge.creatorMaxScore}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2">
                  <p className="text-[10px] text-slate-400">ACCURACY</p>
                  <p className="font-extrabold text-emerald-600 dark:text-emerald-400">
                    {incomingChallenge.creatorAccuracyPercent}%
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2">
                  <p className="text-[10px] text-slate-400">TIME</p>
                  <p className="font-extrabold text-slate-800 dark:text-slate-200">
                    {formatDuration(incomingChallenge.creatorTimeSec)}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                Beat this score &amp; earn full Assessment XP + <strong>+10 Duel Victory Bonus XP</strong>!
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={acceptingChallenge}
                onClick={async () => {
                  const ch = incomingChallenge;
                  setAcceptingChallenge(true);
                  try {
                    await handleStartChallengeOrProfileTest({
                      ...(ch.publicTestId ? { publicTestId: ch.publicTestId } : {}),
                      challengeId: ch.id,
                      testTitle: ch.testTitle,
                      ...(ch.stream ? { stream: ch.stream } : {}),
                      challengerUid: ch.ownerId,
                      challengerName: ch.creatorUsername
                        ? `@${ch.creatorUsername}`
                        : ch.creatorDisplayName,
                      challengerScore: ch.creatorScore,
                      challengerMaxScore: ch.creatorMaxScore,
                      challengerAccuracyPercent: ch.creatorAccuracyPercent,
                      challengerTimeSec: ch.creatorTimeSec,
                    });
                    setIncomingChallenge(null);
                    window.history.replaceState({}, '', window.location.pathname);
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : 'Unable to start 1v1 challenge.'
                    );
                  } finally {
                    setAcceptingChallenge(false);
                  }
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                {acceptingChallenge ? 'Loading Paper...' : 'Accept 1v1 Challenge'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingExamPayload && (
        <ExamInstructionsView
          config={pendingExamPayload.config}
          onBack={() => setPendingExamPayload(null)}
          onStartExamNow={() => {
            const payload = pendingExamPayload;
            setPendingExamPayload(null);
            setScreen({ mode: 'exam', config: payload.config, slides: payload.slides });
          }}
        />
      )}

      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto z-50 sm:max-w-sm rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 text-xs sm:text-sm font-medium shadow-lg border border-slate-700">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
