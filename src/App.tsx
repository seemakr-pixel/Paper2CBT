import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Bell, X } from 'lucide-react';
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
import { MyProfileModal, PublicStudentModal } from './components/ProfileModal';
import { SavedTestsView } from './components/SavedTestsView';
import { SetupWizard } from './components/SetupWizard';
import { TwoFactorModal } from './components/TwoFactorModal';
import { XPModal } from './components/XPModal';
import {
  auth,
  deleteAttemptFromCloud,
  fetchLeaderboardFromCloud,
  fetchPublicProfilesMap,
  fetchUserAttemptsFromCloud,
  fetchUserProgressFromCloud,
  getUserProfile,
  publishToLeaderboardInCloud,
  removeLeaderboardEntryFromCloud,
  saveTestAttemptToCloud,
  saveUserProgressToCloud,
  searchPublicProfiles,
  signOutUser,
  updateTestAttemptGradingInCloud,
  upsertUserProfile,
} from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useStudyReminder } from './hooks/useStudyReminder';
import { evaluateAllBadges } from './lib/badgeEngine';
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
import { computeAnalytics } from './lib/scoring';
import {
  awardFinalAssessmentXP,
  computeRankTier,
  getXPStats,
  isStreakAtRisk,
  mergeXPStatsFromCloud,
  reconcileXPFromAttempts,
  recordAttemptSubmissionXP,
  todayDateKey,
  type XPStats,
} from './lib/xpStore';
import type {
  AnswerOption,
  LeaderboardEntryRecord,
  PlannerTask,
  PublicProfile,
  QuestionSlide,
  TestAttemptRecord,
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
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryRecord[]>([]);
  const [publicProfilesMap, setPublicProfilesMap] = useState<Record<string, PublicProfile>>({});
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [xpStats, setXpStats] = useState<XPStats>(() => getXPStats());
  const [xpModalOpen, setXpModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<'edit' | 'badges' | 'security'>('edit');
  const [visitedStudent, setVisitedStudent] = useState<PublicProfile | null>(null);
  const [twoFactorPending, setTwoFactorPending] = useState(false);
  const [progressSyncRev, setProgressSyncRev] = useState(0);
  const [progressLoadedFromCloud, setProgressLoadedFromCloud] = useState(false);
  const progressPushTimerRef = useRef<number | null>(null);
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

  const refreshLeaderboard = useCallback(async () => {
    if (!authReady || !user || !isOnline || twoFactorPending) {
      setLeaderboard([]);
      setPublicProfilesMap({});
      return;
    }
    setLeaderboardLoading(true);
    try {
      const list = await fetchLeaderboardFromCloud();
      setLeaderboard(list);
      const map = await fetchPublicProfilesMap(list.map((e) => e.ownerId));
      setPublicProfilesMap(map);
    } catch (err) {
      console.error('Error loading leaderboard:', err);
    } finally {
      setLeaderboardLoading(false);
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
          await saveAttemptLocally(updated);
        }
      } catch (err) {
        console.error('Cloud grading update error:', err);
      }
    }

    const { celebrationXp: rewardXp, stats: nextXpStats } = awardFinalAssessmentXP(
      attempt.id,
      stats.attemptedCount,
      stats.correctCount,
      stats.wrongCount
    );
    setXpStats(nextXpStats);
    setCelebrationXp(rewardXp > 0 ? rewardXp : null);

    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setScreen({ mode: 'report', attempt: updated, slides });
    showToast('Score calculated and saved!');
  };

  const handleOpenReport = async (attempt: TestAttemptRecord) => {
    setCelebrationXp(null);
    const slides = await getSlidesLocally(attempt.id);
    setScreen({ mode: 'report', attempt, slides });
  };

  const handleOpenEnterKey = async (attempt: TestAttemptRecord) => {
    const slides = await getSlidesLocally(attempt.id);
    setScreen({ mode: 'answer_key', attempt, slides });
  };

  const handleRetake = async (attempt: TestAttemptRecord) => {
    const slides = await getSlidesLocally(attempt.id);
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
      },
      slides,
    });
  };

  const handleDeleteAttempt = async (attemptId: string) => {
    await deleteAttemptLocally(attemptId);
    setAttempts((prev) => prev.filter((a) => a.id !== attemptId));
    if (user && isOnline) {
      try {
        await deleteAttemptFromCloud(attemptId);
      } catch (err) {
        console.error('Cloud delete error:', err);
      }
    }
    showToast('Saved test deleted.');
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

  const rankTier = useMemo(() => computeRankTier(xpStats.totalXp), [xpStats.totalXp]);
  const unlockedBadgesCount = useMemo(
    () => evaluateAllBadges({ attempts, xpStats }).filter((b) => b.progress.unlocked).length,
    [attempts, xpStats]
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
              setActiveTab('saved');
              showToast('Test saved! Click "Submit Answer Key" in Saved Tests whenever ready.');
            }}
          />
        ) : screen.mode === 'answer_key' ? (
          <AnswerKeyView
            attempt={screen.attempt}
            onSaveAnswerKey={handleSaveAnswerKey}
            onSkipForNow={() => {
              setScreen({ mode: 'tabs' });
              setActiveTab('saved');
              showToast('Saved! You can submit the answer key later from Saved Tests.');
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
                onViewReport={handleOpenReport}
                onEnterKey={handleOpenEnterKey}
                onRetake={handleRetake}
                onDelete={handleDeleteAttempt}
                onCreateNew={() => setActiveTab('create')}
              />
            )}
            {activeTab === 'leaderboard' && (
              <LeaderboardView
                entries={leaderboard}
                publicProfiles={publicProfilesMap}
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
