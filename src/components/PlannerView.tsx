import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BellOff,
  Brain,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Headphones,
  Lock,
  NotebookPen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  createFocusDuelInCloud,
  deleteFocusDuelInCloud,
  joinFocusDuelInCloud,
  subscribeFocusDuel,
  updateFocusDuelStateInCloud,
} from '../firebase';
import {
  computeFocusInsights,
  createPlannerTask,
  DISTRACTION_APPS,
  getSavedDailyMood,
  getTodaysWarmup,
  loadBrainDumpNotes,
  loadFocusLogs,
  loadPlannerTasks,
  loadPledgeApps,
  recordFocusLog,
  saveBrainDumpNotes,
  saveDailyMood,
  savePlannerTasks,
  savePledgeApps,
} from '../lib/plannerStore';
import { formatDuration } from '../lib/scoring';
import {
  STUDY_SOUND_PRESETS,
  StudyAudioEngine,
  type StudySoundPreset,
} from '../lib/studyAudio';
import {
  awardDailyCheckInXP,
  awardFlashRecallXP,
  awardFocusDuelWinXP,
  awardFocusSprintXP,
  awardPlannerTaskXP,
  buyStreakFreezeWithXP,
  formatLocalDateKey,
  isStreakAtRisk,
  MAX_STREAK_FREEZES,
  revokePlannerTaskXP,
  STREAK_FREEZE_COST_XP,
  todayDateKey,
  type XPStats,
} from '../lib/xpStore';
import type {
  BrainDumpNote,
  DistractionAppId,
  FocusDuelRecord,
  FocusSessionLog,
  PlannerPriority,
  PlannerTag,
  PlannerTask,
} from '../types';
import { MonkModeOverlay } from './MonkModeOverlay';

interface PlannerViewProps {
  xpStats: XPStats;
  syncRevision?: number;
  currentUid?: string | null;
  currentDisplayName?: string;
  currentUsername?: string;
  initialFocusDuelId?: string | null;
  onClearInitialFocusDuel?: () => void;
  onRequireSignIn?: () => void;
  onXPChanged: (next: XPStats, toastMsg?: string) => void;
  onPlannerDataChanged?: () => void;
}

const SUBJECT_TAGS: PlannerTag[] = [
  'Physics',
  'Chemistry',
  'Maths',
  'Biology',
  'Revision',
  'PYQs',
  'General',
];

const QUICK_PRESETS: Array<{ title: string; tag: PlannerTag; priority: PlannerPriority }> = [
  { title: 'Revise 15 Formula Cards', tag: 'Revision', priority: 'must' },
  { title: 'Solve 20 PYQs under 25 mins', tag: 'PYQs', priority: 'focus' },
  { title: 'Analyze mistakes from last mock test', tag: 'General', priority: 'must' },
  { title: 'Read 1 NCERT / Core Chapter cleanly', tag: 'Revision', priority: 'quick' },
];

const MOODS = [
  { id: 'locked', label: 'Locked In' },
  { id: 'coffee', label: 'Chai / Coffee Mode' },
  { id: 'chill', label: 'Steady Pace' },
  { id: 'comeback', label: 'Comeback Era' },
];

const FOCUS_PRESETS_MIN = [15, 25, 45, 50];
const VIBE_INTENTS = ['Zero-distraction MCQ sprint', 'Late Night PYQ Grind', 'Mistake Repair Drill'];

function getTomorrowKey(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatLocalDateKey(d);
}

export const PlannerView: React.FC<PlannerViewProps> = ({
  xpStats,
  syncRevision = 0,
  currentUid = null,
  currentDisplayName = 'Aspirant',
  currentUsername,
  initialFocusDuelId = null,
  onClearInitialFocusDuel,
  onRequireSignIn,
  onXPChanged,
  onPlannerDataChanged,
}) => {
  const todayKey = todayDateKey();
  const tomorrowKey = useMemo(() => getTomorrowKey(), []);

  const [selectedDay, setSelectedDay] = useState<'today' | 'tomorrow'>('today');
  const activeDateKey = selectedDay === 'today' ? todayKey : tomorrowKey;

  const [tasks, setTasks] = useState<PlannerTask[]>(() => loadPlannerTasks());
  const [newTitle, setNewTitle] = useState('');
  const [newTag, setNewTag] = useState<PlannerTag>('Physics');
  const [newPriority, setNewPriority] = useState<PlannerPriority>('must');

  // Daily Vibe Check-in state
  const [savedMood, setSavedMood] = useState<string | null>(() => getSavedDailyMood(todayKey));
  const checkedInToday = xpStats.awardedNonTestKeys.includes(`checkin_${todayKey}`);

  // Daily Flash Warmup state
  const warmup = useMemo(() => getTodaysWarmup(), []);
  const [warmupFlipped, setWarmupFlipped] = useState(false);
  const warmupDoneToday = xpStats.awardedNonTestKeys.includes(`recall_${todayKey}`);

  // Focus Lock & Monk Mode State
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [monkModeOpen, setMonkModeOpen] = useState(false);
  const [focusGoalLabel, setFocusGoalLabel] = useState('Zero-distraction MCQ sprint');
  const [soundPreset, setSoundPreset] = useState<StudySoundPreset>('off');
  const [soundVolume, setSoundVolume] = useState(60);
  const [alwaysPlaySound, setAlwaysPlaySound] = useState(true);

  const [pledgedApps, setPledgedApps] = useState<DistractionAppId[]>(() => loadPledgeApps());
  const [dndReady, setDndReady] = useState(false);
  const [sessionBreaksCount, setSessionBreaksCount] = useState(0);
  const sessionBreaksRef = useRef(0);
  const sessionBreakHoursRef = useRef<number[]>([]);
  const monkWasOpenRef = useRef(false);

  // Brain-Dump Scratchpad + Focus Insights
  const [brainDumpNotes, setBrainDumpNotes] = useState<BrainDumpNote[]>(() => loadBrainDumpNotes());
  const [brainDumpInput, setBrainDumpInput] = useState('');
  const [focusLogs, setFocusLogs] = useState<FocusSessionLog[]>(() => loadFocusLogs());

  // 1v1 Live Focus Duel State
  const [activeDuel, setActiveDuel] = useState<FocusDuelRecord | null>(null);
  const [duelCodeInput, setDuelCodeInput] = useState('');
  const [duelBusy, setDuelBusy] = useState(false);
  const [duelFeedback, setDuelFeedback] = useState<string | null>(null);
  const [duelCopied, setDuelCopied] = useState(false);

  const audioEngineRef = useRef<StudyAudioEngine | null>(null);
  const isFirstRenderRef = useRef(true);
  const onPlannerDataChangedRef = useRef(onPlannerDataChanged);
  onPlannerDataChangedRef.current = onPlannerDataChanged;
  const onXPChangedRef = useRef(onXPChanged);
  onXPChangedRef.current = onXPChanged;

  useEffect(() => {
    if (syncRevision > 0) {
      setTasks(loadPlannerTasks());
      setSavedMood(getSavedDailyMood(todayKey));
    }
  }, [syncRevision, todayKey]);

  useEffect(() => {
    savePlannerTasks(tasks);
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    onPlannerDataChangedRef.current?.();
  }, [tasks]);

  useEffect(() => {
    savePledgeApps(pledgedApps);
  }, [pledgedApps]);

  useEffect(() => {
    saveBrainDumpNotes(brainDumpNotes);
  }, [brainDumpNotes]);

  // Manage pure Web Audio Study Vibes
  useEffect(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudyAudioEngine();
    }
    const engine = audioEngineRef.current;
    const shouldPlay = soundPreset !== 'off' && (alwaysPlaySound || timerRunning || monkModeOpen);
    if (shouldPlay) {
      engine.start(soundPreset, soundVolume / 100);
    } else {
      engine.stop();
    }
  }, [soundPreset, alwaysPlaySound, timerRunning, monkModeOpen]);

  useEffect(() => {
    audioEngineRef.current?.setVolume(soundVolume / 100);
  }, [soundVolume]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.stop();
    };
  }, []);

  // Auto-join ?focusDuel=<id> link when signed in
  useEffect(() => {
    if (!initialFocusDuelId || !currentUid) return;
    let cancelled = false;
    setDuelBusy(true);
    setDuelFeedback(null);
    joinFocusDuelInCloud({
      duelId: initialFocusDuelId,
      challengerName: currentDisplayName,
      challengerUsername: currentUsername,
    })
      .then((joined) => {
        if (cancelled) return;
        setActiveDuel(joined);
        setFocusMinutes(joined.durationMinutes);
        setSecondsLeft(joined.durationMinutes * 60);
        setFocusGoalLabel(joined.goalLabel);
        setDuelFeedback(`Joined 1v1 Focus Duel with ${joined.hostUsername ? '@' + joined.hostUsername : joined.hostName}!`);
        onClearInitialFocusDuel?.();
      })
      .catch((err) => {
        if (cancelled) return;
        setDuelFeedback(err instanceof Error ? err.message : 'Unable to join Focus Duel.');
        onClearInitialFocusDuel?.();
      })
      .finally(() => {
        if (!cancelled) setDuelBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    initialFocusDuelId,
    currentUid,
    currentDisplayName,
    currentUsername,
    onClearInitialFocusDuel,
  ]);

  // Real-time Firestore listener for Active Focus Duel
  const activeDuelId = activeDuel?.id || null;
  useEffect(() => {
    if (!activeDuelId || !currentUid) return;
    const unsub = subscribeFocusDuel(
      activeDuelId,
      (updated) => {
        if (!updated) {
          setActiveDuel(null);
          return;
        }
        setActiveDuel(updated);
      },
      (err) => {
        setDuelFeedback(err.message || 'Live Focus Duel connection lost.');
      }
    );
    return unsub;
  }, [activeDuelId, currentUid]);

  // Track Monk Mode open state in ref for timer completion handler
  useEffect(() => {
    monkWasOpenRef.current = monkModeOpen;
  }, [monkModeOpen]);

  const activeDuelRef = useRef<FocusDuelRecord | null>(null);
  activeDuelRef.current = activeDuel;

  const completeSprintReward = useCallback(
    (minutesDone: number, usedMonkMode: boolean, exitReason?: string) => {
      const breaks = sessionBreaksRef.current;
      const unbroken = breaks === 0 && !exitReason;
      const nextLogs = recordFocusLog({
        hourOfDay: new Date().getHours(),
        durationMinutes: focusMinutes,
        completedMinutes: minutesDone,
        monkMode: usedMonkMode,
        breaksCount: breaks,
        breakHours: [...sessionBreakHoursRef.current],
        ...(exitReason ? { exitReason } : {}),
        unbroken,
      });
      setFocusLogs(nextLogs);

      let latestStats = xpStats;
      let toastParts: string[] = [];

      if (minutesDone >= 5) {
        const sprintId = `${Date.now()}_${minutesDone}`;
        const sprintRes = awardFocusSprintXP(sprintId, minutesDone, unbroken);
        latestStats = sprintRes.stats;
        toastParts.push(
          unbroken
            ? `Focus Sprint unbroken! +${sprintRes.earnedXp} XP${sprintRes.armedBoost ? ' + 1.25x Next-Test Boost armed!' : '!'}`
            : `Logged ${minutesDone}m sprint (+${sprintRes.earnedXp} XP).`
        );
      }

      const duel = activeDuelRef.current;
      if (duel && currentUid && minutesDone >= focusMinutes) {
        const isHost = duel.hostUid === currentUid;
        const myBreaks = breaks;
        const oppBreaks = isHost ? duel.challengerBreaks : duel.hostBreaks;
        const duelCleanWin = duel.challengerUid && (myBreaks <= oppBreaks || unbroken);
        void updateFocusDuelStateInCloud(duel, {
          status:
            (isHost && duel.challengerFinished) || (!isHost && duel.hostFinished)
              ? 'completed'
              : duel.status,
          ...(isHost ? { hostFinished: true } : { challengerFinished: true }),
        }).catch(() => undefined);

        if (duelCleanWin) {
          const winRes = awardFocusDuelWinXP(duel.id);
          latestStats = winRes.stats;
          if (winRes.earnedXp > 0) {
            toastParts.push(`+${winRes.earnedXp} Focus Duel Win XP!`);
          }
        }
      }

      sessionBreaksRef.current = 0;
      sessionBreakHoursRef.current = [];
      setSessionBreaksCount(0);

      if (toastParts.length > 0) {
        onXPChangedRef.current(latestStats, toastParts.join(' · '));
      } else {
        onXPChangedRef.current(latestStats);
      }
    },
    [focusMinutes, currentUid, xpStats]
  );

  // Countdown tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setTimerRunning(false);
          const usedMonk = monkWasOpenRef.current;
          setMonkModeOpen(false);
          completeSprintReward(focusMinutes, usedMonk);
          return focusMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, focusMinutes, completeSprintReward]);

  const dayTasks = useMemo(
    () => tasks.filter((t) => t.dateKey === activeDateKey),
    [tasks, activeDateKey]
  );

  const completedTodayCount = useMemo(
    () => dayTasks.filter((t) => t.completed).length,
    [dayTasks]
  );

  const focusInsights = useMemo(() => computeFocusInsights(focusLogs), [focusLogs]);

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const item = createPlannerTask(newTitle, newTag, newPriority, activeDateKey);
    setTasks((prev) => [item, ...prev]);
    setNewTitle('');
  };

  const handleAddPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    const exists = dayTasks.some((t) => t.title.toLowerCase() === preset.title.toLowerCase());
    if (exists) return;
    const item = createPlannerTask(preset.title, preset.tag, preset.priority, activeDateKey);
    setTasks((prev) => [item, ...prev]);
  };

  const handleToggleTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextCompleted = !target.completed;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: nextCompleted,
              completedAtMs: nextCompleted ? Date.now() : undefined,
            }
          : t
      )
    );

    if (nextCompleted) {
      const { earnedXp, stats } = awardPlannerTaskXP(taskId);
      onXPChanged(
        stats,
        earnedXp > 0
          ? `Task ticked! +${earnedXp} XP boost unlocked!`
          : 'Task ticked off!'
      );
    } else {
      const { removedXp, stats } = revokePlannerTaskXP(taskId);
      onXPChanged(
        stats,
        removedXp > 0 ? `Task unchecked · -${removedXp} XP adjusted` : undefined
      );
    }
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    const { removedXp, stats } = revokePlannerTaskXP(taskId);
    if (removedXp > 0) {
      onXPChanged(stats, `Task deleted · -${removedXp} XP removed from balance`);
    }
  };

  const handleDailyCheckIn = (moodId: string) => {
    setSavedMood(moodId);
    saveDailyMood(todayKey, moodId);
    onPlannerDataChanged?.();
    if (!checkedInToday) {
      const { earnedXp, stats } = awardDailyCheckInXP(todayKey);
      onXPChanged(stats, `Daily Check-in locked! +${earnedXp} XP added to your Rank!`);
    }
  };

  const handleCompleteWarmup = () => {
    if (warmupDoneToday) return;
    const { earnedXp, stats } = awardFlashRecallXP(todayKey);
    onXPChanged(stats, `Daily Brain Warmup done! +${earnedXp} XP earned!`);
  };

  const elapsedMin = Math.floor((focusMinutes * 60 - secondsLeft) / 60);

  const handleFinishSprintEarly = () => {
    if (elapsedMin < 5) return;
    setTimerRunning(false);
    setMonkModeOpen(false);
    completeSprintReward(elapsedMin, monkModeOpen);
    setSecondsLeft(focusMinutes * 60);
  };

  const handleTogglePledgeApp = (appId: DistractionAppId) => {
    setPledgedApps((prev) =>
      prev.includes(appId) ? prev.filter((a) => a !== appId) : [...prev, appId]
    );
  };

  const handleArmDndReadiness = async () => {
    setDndReady((v) => !v);
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // ignore denied notification permission
      }
    }
  };

  const handleLaunchMonkMode = () => {
    if (secondsLeft === focusMinutes * 60) {
      sessionBreaksRef.current = 0;
      sessionBreakHoursRef.current = [];
      setSessionBreaksCount(0);
    }
    setTimerRunning(true);
    setMonkModeOpen(true);

    if (activeDuel && currentUid === activeDuel.hostUid && activeDuel.status === 'waiting') {
      void updateFocusDuelStateInCloud(activeDuel, {
        status: 'active',
        startedAtMs: Date.now(),
      }).catch(() => undefined);
    }
  };

  const handleMonkBreakDetected = useCallback((hourOfDay: number) => {
    sessionBreaksRef.current += 1;
    sessionBreakHoursRef.current = [...sessionBreakHoursRef.current, hourOfDay];
    setSessionBreaksCount(sessionBreaksRef.current);

    const duel = activeDuelRef.current;
    if (duel && currentUid) {
      const isHost = duel.hostUid === currentUid;
      void updateFocusDuelStateInCloud(
        duel,
        isHost ? { hostBreaks: sessionBreaksRef.current } : { challengerBreaks: sessionBreaksRef.current }
      ).catch(() => undefined);
    }
  }, [currentUid]);

  const handleMonkConfirmExit = (reason: string, claimIfEligible: boolean) => {
    setTimerRunning(false);
    setMonkModeOpen(false);
    const doneMin = claimIfEligible ? elapsedMin : 0;
    completeSprintReward(doneMin, true, reason);
    setSecondsLeft(focusMinutes * 60);
  };

  const handleAddBrainDump = (text: string) => {
    const clean = text.trim().slice(0, 160);
    if (!clean) return;
    setBrainDumpNotes((prev) => [
      { id: `bd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: clean, createdAtMs: Date.now(), done: false },
      ...prev,
    ]);
  };

  const handleToggleBrainDump = (id: string) => {
    setBrainDumpNotes((prev) => prev.map((n) => (n.id === id ? { ...n, done: !n.done } : n)));
  };

  const handleDeleteBrainDump = (id: string) => {
    setBrainDumpNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleCreateFocusDuel = async () => {
    if (!currentUid) {
      onRequireSignIn?.();
      return;
    }
    setDuelBusy(true);
    setDuelFeedback(null);
    try {
      const created = await createFocusDuelInCloud({
        goalLabel: focusGoalLabel,
        durationMinutes: Math.max(15, focusMinutes),
        hostName: currentDisplayName,
        hostUsername: currentUsername,
      });
      setActiveDuel(created);
      setDuelFeedback('1v1 Focus Duel room created! Share the link with a friend to lock in together.');
    } catch (err) {
      setDuelFeedback(err instanceof Error ? err.message : 'Unable to create Focus Duel room.');
    } finally {
      setDuelBusy(false);
    }
  };

  const handleJoinFocusDuelByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUid) {
      onRequireSignIn?.();
      return;
    }
    const raw = duelCodeInput.trim();
    if (!raw) return;
    let extractedId = raw;
    try {
      if (raw.includes('focusDuel=')) {
        extractedId = new URL(raw).searchParams.get('focusDuel') || raw;
      }
    } catch {
      extractedId = raw;
    }

    setDuelBusy(true);
    setDuelFeedback(null);
    try {
      const joined = await joinFocusDuelInCloud({
        duelId: extractedId,
        challengerName: currentDisplayName,
        challengerUsername: currentUsername,
      });
      setActiveDuel(joined);
      setFocusMinutes(joined.durationMinutes);
      setSecondsLeft(joined.durationMinutes * 60);
      setFocusGoalLabel(joined.goalLabel);
      setDuelCodeInput('');
      setDuelFeedback(`Locked into 1v1 Focus Duel! Hit Launch Monk Mode when ready.`);
    } catch (err) {
      setDuelFeedback(err instanceof Error ? err.message : 'Could not join Focus Duel room.');
    } finally {
      setDuelBusy(false);
    }
  };

  const handleCopyDuelInvite = async () => {
    if (!activeDuel) return;
    const link = `${window.location.origin}/?focusDuel=${encodeURIComponent(activeDuel.id)}`;
    try {
      await navigator.clipboard.writeText(link);
      setDuelCopied(true);
      window.setTimeout(() => setDuelCopied(false), 2500);
    } catch {
      setDuelFeedback(`Share code: ${activeDuel.id}`);
    }
  };

  const handleCloseDuelRoom = async () => {
    if (!activeDuel) return;
    const idToDelete = activeDuel.id;
    const isHost = currentUid === activeDuel.hostUid;
    setActiveDuel(null);
    if (isHost) {
      await deleteFocusDuelInCloud(idToDelete).catch(() => undefined);
    }
  };

  const completionPct =
    dayTasks.length === 0 ? 0 : Math.round((completedTodayCount / dayTasks.length) * 100);
  const streakAtRisk = isStreakAtRisk(xpStats);
  const freezeSavedToday = xpStats.lastFreezeSavedDate === todayKey;

  const handleEquipFreeze = () => {
    const res = buyStreakFreezeWithXP();
    if (res.ok) {
      onXPChanged(
        res.stats,
        `Freeze Shield equipped (${res.stats.streakFreezes}/${MAX_STREAK_FREEZES})!`
      );
    } else if (res.reason) {
      onXPChanged(res.stats, res.reason);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <CalendarDays className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            Daily Study Planner &amp; Monk Mode
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Lock out distractions in Monk Mode, park stray thoughts, and earn +25% XP on your next test.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-orange-500" />
            <strong className="font-mono tabular-nums">{xpStats.streakDays}d</strong> Streak
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-sky-500" />
            <strong className="font-mono tabular-nums">
              {xpStats.streakFreezes}/{MAX_STREAK_FREEZES}
            </strong>{' '}
            Freeze Shields
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
              +{xpStats.todayXp} XP
            </strong>{' '}
            Today
          </span>
        </div>
      </div>

      {/* 1.25x Deep Work Test Boost Armed Banner */}
      {xpStats.focusBoostArmed && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/80 dark:bg-emerald-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-950 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 font-bold">
            <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            1.25x Deep Work Test Boost Armed — your next graded mock test automatically earns +25% bonus Rank XP!
          </span>
        </div>
      )}

      {/* Streak Oxygen Warning or Freeze Protection Notice */}
      {freezeSavedToday && (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-sky-50/80 dark:bg-sky-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-sky-900 dark:text-sky-200">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Shield className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            Freeze Shield activated automatically — your {xpStats.streakDays}d streak stayed alive! Complete 1 task today to extend it.
          </span>
        </div>
      )}

      {streakAtRisk && (
        <div className="rounded-2xl border border-orange-200 dark:border-orange-900 bg-orange-50/80 dark:bg-orange-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-orange-950 dark:text-orange-200">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Flame className="w-4 h-4 text-orange-500 shrink-0" />
            Streak on Oxygen ({xpStats.streakDays}d)! Tap your Daily Vibe below or finish 1 task to lock today in.
          </span>
        </div>
      )}

      {/* Main 12-Col Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Daily To-Do List + Brain-Dump Scratchpad + Focus Insights */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setSelectedDay('today')}
                  className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${
                    selectedDay === 'today'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDay('tomorrow')}
                  className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${
                    selectedDay === 'tomorrow'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Tomorrow
                </button>
              </div>

              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                  {completedTodayCount}/{dayTasks.length}
                </span>{' '}
                Done ({completionPct}%)
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>

            <form onSubmit={handleAddTask} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  maxLength={140}
                  placeholder="Add today's target (e.g., Electrostatics 30 PYQs)..."
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={!newTitle.trim()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Add Task
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Subject tag"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value as PlannerTag)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {SUBJECT_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Task priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as PlannerPriority)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="must">Must Do</option>
                  <option value="focus">Deep Focus</option>
                  <option value="quick">Quick Win</option>
                </select>
              </div>
            </form>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Quick Add Study Goals:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRESETS.map((p) => (
                  <button
                    key={p.title}
                    type="button"
                    onClick={() => handleAddPreset(p)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                  >
                    + {p.title}
                  </button>
                ))}
              </div>
            </div>

            {dayTasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  No tasks planned for {selectedDay} yet.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add your study goals above and tick them off to grow your streak &amp; XP!
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                {dayTasks.map((task) => (
                  <div
                    key={task.id}
                    className="py-3 flex items-center justify-between gap-3 group"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task.id)}
                      className="flex-1 flex items-center gap-3 text-left min-w-0 cursor-pointer"
                    >
                      <span
                        className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors ${
                          task.completed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-blue-500'
                        }`}
                      >
                        {task.completed && <Check className="w-4 h-4 stroke-[3]" />}
                      </span>

                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            task.completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {task.tag} ·{' '}
                          {task.priority === 'must'
                            ? 'Must Do'
                            : task.priority === 'focus'
                              ? 'Deep Focus'
                              : 'Quick Win'}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Brain-Dump Scratchpad Card */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <NotebookPen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Brain-Dump Scratchpad
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Jot stray doubts here during Monk Mode so you never break flow to Google something.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {brainDumpNotes.filter((n) => !n.done).length} open
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!brainDumpInput.trim()) return;
                handleAddBrainDump(brainDumpInput);
                setBrainDumpInput('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={brainDumpInput}
                onChange={(e) => setBrainDumpInput(e.target.value)}
                maxLength={160}
                placeholder="Park a quick thought (e.g., Revise Nernst equation edge case)..."
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!brainDumpInput.trim()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
              >
                Save Note
              </button>
            </form>

            {brainDumpNotes.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 max-h-56 overflow-y-auto pr-1">
                {brainDumpNotes.map((note) => (
                  <div key={note.id} className="py-2.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleBrainDump(note.id)}
                      className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          note.done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {note.done && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <span
                        className={`text-xs sm:text-sm truncate ${
                          note.done
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {note.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBrainDump(note.id)}
                      aria-label="Delete note"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Focus & Distraction Analytics Card */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Focus &amp; Distraction Insights
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {focusInsights.totalSessions} sprint{focusInsights.totalSessions === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Unbroken Rate
                </p>
                <p className="text-lg font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {focusInsights.unbrokenRatePct}%
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Deep Focus
                </p>
                <p className="text-lg font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
                  {focusInsights.totalFocusMinutes}m
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Best Hour
                </p>
                <p className="text-lg font-extrabold font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                  {focusInsights.bestFocusHourLabel || '--'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Peak Breaks
                </p>
                <p className="text-lg font-extrabold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                  {focusInsights.peakDistractionHourLabel || '0 breaks'}
                </p>
              </div>
            </div>

            {focusLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete a Focus Lock or Monk Mode sprint to map your distraction hours and deep-work streak.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                {focusLogs.slice(0, 4).map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {log.monkMode ? 'Monk Mode' : 'Focus Timer'} ·{' '}
                        <span className="font-mono tabular-nums">{log.completedMinutes}m</span>
                        {log.exitReason ? ` (${log.exitReason})` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {new Date(log.createdAtMs).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}{' '}
                        · {log.dateKey}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        log.unbroken
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {log.unbroken ? 'Unbroken' : `${log.breaksCount} break(s)`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Focus Lock, Monk Mode, 1v1 Focus Duel, Check-In, Shield & Warmup */}
        <div className="lg:col-span-5 space-y-5">
          {/* 1. Focus Lock Pomodoro + Strict Monk Mode */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Headphones className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Focus Lock &amp; Monk Mode
              </h2>
              <button
                type="button"
                onClick={() => setAlwaysPlaySound((v) => !v)}
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
              >
                {alwaysPlaySound ? 'Audio: Continuous' : 'Audio: Timer Only'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {VIBE_INTENTS.map((intent) => (
                <button
                  key={intent}
                  type="button"
                  onClick={() => setFocusGoalLabel(intent)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    focusGoalLabel === intent
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-blue-400'
                  }`}
                >
                  {intent}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={focusGoalLabel}
              onChange={(e) => setFocusGoalLabel(e.target.value)}
              maxLength={80}
              placeholder="What are you locking in on?"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
            />

            <div className="text-center py-1 space-y-1">
              <p className="text-4xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums tracking-tight">
                {formatDuration(secondsLeft)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                15m+ unbroken sprint arms a <strong className="text-emerald-600 dark:text-emerald-400">1.25x XP boost</strong> for your next mock test
              </p>
            </div>

            <div className="flex items-center justify-center gap-1.5">
              {FOCUS_PRESETS_MIN.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={timerRunning}
                  onClick={() => {
                    setFocusMinutes(m);
                    setSecondsLeft(m * 60);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer disabled:opacity-50 ${
                    focusMinutes === m
                      ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>

            {/* Blocked-App Pledge & DND Readiness */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-rose-500" />
                  Apps You Pledge to Lock Out
                </span>
                <button
                  type="button"
                  onClick={handleArmDndReadiness}
                  className={`inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer ${
                    dndReady
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-blue-600'
                  }`}
                >
                  <BellOff className="w-3 h-3" />
                  {dndReady ? 'DND Ready ✓' : 'Enable DND Alert'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {DISTRACTION_APPS.map((app) => {
                  const selected = pledgedApps.includes(app.id);
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleTogglePledgeApp(app.id)}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold truncate cursor-pointer transition-colors ${
                        selected
                          ? 'border-rose-500/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {app.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Study Soundscape Selector + Volume */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
                  Soundscape
                </span>
                <span className="font-mono tabular-nums">Volume: {soundVolume}%</span>
              </div>

              <div className="grid grid-cols-5 gap-1">
                {STUDY_SOUND_PRESETS.map((preset) => {
                  const active = soundPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.tagline}
                      onClick={() => setSoundPreset(preset.id)}
                      className={`py-1.5 px-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer truncate ${
                        active
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                      }`}
                    >
                      {preset.id === 'off'
                        ? 'Off'
                        : preset.id === 'brown'
                          ? 'Brown'
                          : preset.id === 'rain'
                            ? 'Rain'
                            : preset.id === 'library'
                              ? 'Library'
                              : 'Lo-Fi'}
                    </button>
                  );
                })}
              </div>

              {soundPreset !== 'off' && (
                <input
                  type="range"
                  aria-label="Study sound volume"
                  min={10}
                  max={100}
                  step={5}
                  value={soundVolume}
                  onChange={(e) => setSoundVolume(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleLaunchMonkMode}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-extrabold hover:opacity-90 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
                Launch Strict Monk Mode
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 cursor-pointer"
                >
                  {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {timerRunning ? 'Pause' : 'Standard Timer'}
                </button>

                {elapsedMin >= 5 && (
                  <button
                    type="button"
                    onClick={handleFinishSprintEarly}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    Claim ({elapsedMin}m)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setSecondsLeft(focusMinutes * 60);
                    sessionBreaksRef.current = 0;
                    sessionBreakHoursRef.current = [];
                    setSessionBreaksCount(0);
                  }}
                  aria-label="Reset focus timer"
                  className="min-h-[42px] p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

          {/* 2. Live 1v1 Focus Duel Room */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Swords className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                1v1 Live Focus Duel
              </h2>
              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                +8 Bonus XP
              </span>
            </div>

            {!activeDuel ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Study side-by-side in real time. Whoever completes the sprint with fewer distraction breaks wins!
                </p>

                <button
                  type="button"
                  disabled={duelBusy}
                  onClick={handleCreateFocusDuel}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {duelBusy ? 'Preparing Room...' : `Create ${Math.max(15, focusMinutes)}m Focus Duel Link`}
                </button>

                <form onSubmit={handleJoinFocusDuelByCode} className="flex gap-2">
                  <input
                    type="text"
                    value={duelCodeInput}
                    onChange={(e) => setDuelCodeInput(e.target.value)}
                    placeholder="Paste room link or ID..."
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={duelBusy || !duelCodeInput.trim()}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-500 disabled:opacity-40 cursor-pointer"
                  >
                    Join
                  </button>
                </form>
              </div>
            ) : (
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/35 p-3.5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-indigo-950 dark:text-indigo-200 truncate">
                    {activeDuel.goalLabel} ({activeDuel.durationMinutes}m)
                  </span>
                  <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">
                    {activeDuel.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-2.5">
                    <p className="text-[11px] font-sans font-bold text-slate-800 dark:text-slate-200 truncate">
                      {activeDuel.hostUsername ? `@${activeDuel.hostUsername}` : activeDuel.hostName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {activeDuel.hostBreaks} breaks · {activeDuel.hostFinished ? 'Done' : 'Active'}
                    </p>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-2.5">
                    <p className="text-[11px] font-sans font-bold text-slate-800 dark:text-slate-200 truncate">
                      {activeDuel.challengerUid
                        ? activeDuel.challengerUsername
                          ? `@${activeDuel.challengerUsername}`
                          : activeDuel.challengerName || 'Friend'
                        : 'Waiting for friend...'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {activeDuel.challengerUid
                        ? `${activeDuel.challengerBreaks} breaks · ${activeDuel.challengerFinished ? 'Done' : 'Active'}`
                        : 'Share link below'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDuelInvite}
                    className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 cursor-pointer"
                  >
                    {duelCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {duelCopied ? 'Invite Copied' : 'Copy Invite Link'}
                  </button>

                  <button
                    type="button"
                    onClick={handleLaunchMonkMode}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    Enter Duel
                  </button>

                  <button
                    type="button"
                    onClick={handleCloseDuelRoom}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
                  >
                    Leave
                  </button>
                </div>
              </div>
            )}

            {duelFeedback && (
              <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
                {duelFeedback}
              </p>
            )}
          </section>

          {/* 3. Daily Vibe Check-In */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                Daily Vibe Check-In
              </h2>
              {checkedInToday && (
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Done Today
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap your energy mode today to protect your streak and claim your daily check-in XP.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {MOODS.map((m) => {
                const active = savedMood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleDailyCheckIn(m.id)}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Streak Freeze Shield Armour */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-sky-500" />
                Streak Freeze Shield
              </h2>
              <span className="font-mono text-xs font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                {xpStats.streakFreezes}/{MAX_STREAK_FREEZES} Ready
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Automatically saves your streak if you miss 1 day! Earn a free shield every 5-day streak or equip one below.
            </p>
            <button
              type="button"
              disabled={xpStats.streakFreezes >= MAX_STREAK_FREEZES}
              onClick={handleEquipFreeze}
              className="w-full py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-xs font-bold text-sky-800 dark:text-sky-300 hover:border-sky-500 disabled:opacity-50 cursor-pointer"
            >
              {xpStats.streakFreezes >= MAX_STREAK_FREEZES
                ? `Max Shields Equipped (${MAX_STREAK_FREEZES}/${MAX_STREAK_FREEZES})`
                : `Equip +1 Freeze Shield (${STREAK_FREEZE_COST_XP} XP)`}
            </button>
          </section>

          {/* 5. Daily 30-Second Brain Warmup */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Brain className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Daily Brain Warmup
              </h2>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {warmup.subject}
              </span>
            </div>

            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {warmup.question}
            </p>

            {warmupFlipped ? (
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5 space-y-2 text-xs">
                <p className="font-bold text-emerald-900 dark:text-emerald-200">{warmup.answer}</p>
                <p className="text-emerald-700 dark:text-emerald-300">{warmup.vibeTip}</p>
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWarmupFlipped((f) => !f)}
                className="flex-1 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
              >
                {warmupFlipped ? 'Hide Answer' : 'Reveal Formula'}
              </button>

              <button
                type="button"
                disabled={warmupDoneToday}
                onClick={handleCompleteWarmup}
                className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {warmupDoneToday ? 'Warmup Claimed' : 'Got It · Claim XP'}
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Fullscreen Strict Monk Mode Overlay */}
      <MonkModeOverlay
        open={monkModeOpen}
        timerRunning={timerRunning}
        secondsLeft={secondsLeft}
        focusMinutes={focusMinutes}
        focusGoalLabel={focusGoalLabel}
        pledgedApps={pledgedApps}
        dndReady={dndReady}
        soundPreset={soundPreset}
        soundVolume={soundVolume}
        brainDumpNotes={brainDumpNotes}
        sessionBreaksCount={sessionBreaksCount}
        activeDuel={activeDuel}
        currentUid={currentUid}
        onChangeSoundPreset={setSoundPreset}
        onChangeSoundVolume={setSoundVolume}
        onToggleTimerRunning={() => setTimerRunning((r) => !r)}
        onAddBrainDump={handleAddBrainDump}
        onToggleBrainDump={handleToggleBrainDump}
        onDeleteBrainDump={handleDeleteBrainDump}
        onBreakDetected={handleMonkBreakDetected}
        onConfirmExit={handleMonkConfirmExit}
      />
    </div>
  );
};
