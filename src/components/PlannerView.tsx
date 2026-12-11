import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  CalendarDays,
  Check,
  CheckCircle2,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  createPlannerTask,
  getSavedDailyMood,
  getTodaysWarmup,
  loadPlannerTasks,
  saveDailyMood,
  savePlannerTasks,
} from '../lib/plannerStore';
import { formatDuration } from '../lib/scoring';
import {
  awardDailyCheckInXP,
  awardFlashRecallXP,
  awardFocusSprintXP,
  awardPlannerTaskXP,
  todayDateKey,
  type XPStats,
} from '../lib/xpStore';
import type { PlannerPriority, PlannerTag, PlannerTask } from '../types';

interface PlannerViewProps {
  xpStats: XPStats;
  syncRevision?: number;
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

function getTomorrowKey(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export const PlannerView: React.FC<PlannerViewProps> = ({
  xpStats,
  syncRevision = 0,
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

  // Focus Lock Pomodoro Timer + Optional Web Audio Ambient Noise
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusGoalLabel, setFocusGoalLabel] = useState('Zero-distraction MCQ sprint');
  const [ambientOn, setAmbientOn] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseNodeRef = useRef<AudioNode | null>(null);
  const isFirstRenderRef = useRef(true);
  const onPlannerDataChangedRef = useRef(onPlannerDataChanged);
  onPlannerDataChangedRef.current = onPlannerDataChanged;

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

  // Manage soft brown-noise study ambience using pure Web Audio API
  useEffect(() => {
    if (!ambientOn || !timerRunning) {
      if (noiseNodeRef.current) {
        try {
          noiseNodeRef.current.disconnect();
        } catch {
          // ignore
        }
        noiseNodeRef.current = null;
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }

      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= 0.14;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      source.connect(filter);
      filter.connect(ctx.destination);
      source.start();
      noiseNodeRef.current = source;

      return () => {
        try {
          source.stop();
          source.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // Safe fallback if browser blocks Web Audio
    }
  }, [ambientOn, timerRunning]);

  // Countdown tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setTimerRunning(false);
          const sprintId = `${Date.now()}_${focusMinutes}`;
          const { earnedXp, stats } = awardFocusSprintXP(sprintId, focusMinutes);
          onXPChanged(stats, `Focus Sprint finished! +${earnedXp} XP earned!`);
          return focusMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, focusMinutes, onXPChanged]);

  const dayTasks = useMemo(
    () => tasks.filter((t) => t.dateKey === activeDateKey),
    [tasks, activeDateKey]
  );

  const completedTodayCount = useMemo(
    () => dayTasks.filter((t) => t.completed).length,
    [dayTasks]
  );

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
    }
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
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
    const { earnedXp, stats } = awardFocusSprintXP(`${Date.now()}_early`, elapsedMin);
    setSecondsLeft(focusMinutes * 60);
    onXPChanged(stats, `Logged ${elapsedMin} min focus sprint! +${earnedXp} XP!`);
  };

  const completionPct =
    dayTasks.length === 0 ? 0 : Math.round((completedTodayCount / dayTasks.length) * 100);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <CalendarDays className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            Daily Study Planner &amp; XP Zone
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Tick off your daily targets, run distraction-free focus sprints, and level up even on non-test days.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-orange-500" />
            <strong className="font-mono tabular-nums">{xpStats.streakDays}d</strong> Streak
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

      {/* Main 12-Col Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Daily To-Do List */}
        <section className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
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

          {/* Progress Bar */}
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>

          {/* Add To-Do Form */}
          <form onSubmit={handleAddTask} className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                maxLength={140}
                placeholder="Add today's target (e.g., Electrostatics 30 PYQs)..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-40 cursor-pointer shrink-0"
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

          {/* 1-Tap Study Preset Buttons */}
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

          {/* Interactive Task List */}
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

        {/* Right 5 Cols: Non-Test XP Boosters */}
        <div className="lg:col-span-5 space-y-5">
          {/* 1. Daily Vibe Check-In */}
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

          {/* 2. Focus Lock Pomodoro Sprint */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Focus Lock Timer
              </h2>
              <button
                type="button"
                onClick={() => setAmbientOn((a) => !a)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  ambientOn
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {ambientOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {ambientOn ? 'Brown Noise On' : 'Focus Sound'}
              </button>
            </div>

            <input
              type="text"
              value={focusGoalLabel}
              onChange={(e) => setFocusGoalLabel(e.target.value)}
              maxLength={80}
              placeholder="What are you locking in on?"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
            />

            <div className="text-center py-2 space-y-1">
              <p className="text-4xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums tracking-tight">
                {formatDuration(secondsLeft)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Complete a sprint to unlock extra Rank XP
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

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 cursor-pointer"
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {timerRunning ? 'Pause' : 'Start Focus'}
              </button>

              {elapsedMin >= 5 && (
                <button
                  type="button"
                  onClick={handleFinishSprintEarly}
                  className="px-3 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  Claim ({elapsedMin}m)
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(focusMinutes * 60);
                }}
                aria-label="Reset focus timer"
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </section>

          {/* 3. Daily 30-Second Brain Warmup */}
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
    </div>
  );
};
