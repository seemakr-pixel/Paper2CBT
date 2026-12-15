import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  Check,
  Maximize2,
  Minimize2,
  NotebookPen,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { DISTRACTION_APPS } from '../lib/plannerStore';
import { formatDuration } from '../lib/scoring';
import { STUDY_SOUND_PRESETS, type StudySoundPreset } from '../lib/studyAudio';
import type { BrainDumpNote, DistractionAppId, FocusDuelRecord } from '../types';

interface MonkModeOverlayProps {
  open: boolean;
  timerRunning: boolean;
  secondsLeft: number;
  focusMinutes: number;
  focusGoalLabel: string;
  pledgedApps: DistractionAppId[];
  dndReady: boolean;
  soundPreset: StudySoundPreset;
  soundVolume: number;
  brainDumpNotes: BrainDumpNote[];
  sessionBreaksCount: number;
  activeDuel: FocusDuelRecord | null;
  currentUid: string | null;
  onChangeSoundPreset: (preset: StudySoundPreset) => void;
  onChangeSoundVolume: (vol: number) => void;
  onToggleTimerRunning: () => void;
  onAddBrainDump: (text: string) => void;
  onToggleBrainDump: (id: string) => void;
  onDeleteBrainDump: (id: string) => void;
  onBreakDetected: (hourOfDay: number) => void;
  onConfirmExit: (reason: string, claimIfEligible: boolean) => void;
}

const EXIT_REASONS = [
  'Urgent real-world task',
  'Need water / short rest',
  'Switched study subject',
  'Got tempted / distracted',
];

export const MonkModeOverlay: React.FC<MonkModeOverlayProps> = ({
  open,
  timerRunning,
  secondsLeft,
  focusMinutes,
  focusGoalLabel,
  pledgedApps,
  dndReady,
  soundPreset,
  soundVolume,
  brainDumpNotes,
  sessionBreaksCount,
  activeDuel,
  currentUid,
  onChangeSoundPreset,
  onChangeSoundVolume,
  onToggleTimerRunning,
  onAddBrainDump,
  onToggleBrainDump,
  onDeleteBrainDump,
  onBreakDetected,
  onConfirmExit,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [frictionOpen, setFrictionOpen] = useState(false);
  const [frictionCountdown, setFrictionCountdown] = useState(10);
  const [selectedReason, setSelectedReason] = useState(EXIT_REASONS[0]);
  const [returnedWarning, setReturnedWarning] = useState(false);

  const mountedAtRef = useRef<number>(Date.now());
  const lastBreakAtRef = useRef<number>(0);
  const fullscreenTransitionAtRef = useRef<number>(0);
  const onBreakDetectedRef = useRef(onBreakDetected);
  onBreakDetectedRef.current = onBreakDetected;

  const pledgedLabels = DISTRACTION_APPS.filter((a) => pledgedApps.includes(a.id)).map(
    (a) => a.shortLabel
  );

  // Request Fullscreen & Screen Wake Lock while Monk Mode is active
  useEffect(() => {
    if (!open) return;
    mountedAtRef.current = Date.now();
    setReturnedWarning(false);
    setFrictionOpen(false);

    let wakeSentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const enterImmersion = async () => {
      try {
        if (document.fullscreenEnabled && !document.fullscreenElement) {
          fullscreenTransitionAtRef.current = Date.now();
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Browsers may block auto-fullscreen if async chain loses gesture; manual toggle still works
      }

      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && !cancelled) {
          wakeSentinel = await nav.wakeLock.request('screen');
          if (!cancelled) setWakeLockActive(true);
        }
      } catch {
        setWakeLockActive(false);
      }
    };

    void enterImmersion();

    const onFsChange = () => {
      fullscreenTransitionAtRef.current = Date.now();
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    setIsFullscreen(Boolean(document.fullscreenElement));

    return () => {
      cancelled = true;
      document.removeEventListener('fullscreenchange', onFsChange);
      if (wakeSentinel) {
        void wakeSentinel.release().catch(() => undefined);
      }
      setWakeLockActive(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [open]);

  // Anti-cheat Tab / App Switch Guard (debounced & ignoring initial fullscreen grace window)
  useEffect(() => {
    if (!open || !timerRunning) return;

    const recordDistractionLeave = () => {
      const now = Date.now();
      if (now - mountedAtRef.current < 1600) return;
      if (now - fullscreenTransitionAtRef.current < 1500) return;
      if (now - lastBreakAtRef.current < 2600) return;
      lastBreakAtRef.current = now;

      const hour = new Date(now).getHours();
      onBreakDetectedRef.current(hour);
      setReturnedWarning(true);

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('Come back to Paper2CBT Monk Mode', {
            body: 'Focus Lock noticed you left the study screen. Lock back in to protect your sprint!',
          });
        } catch {
          // ignore notification runtime block
        }
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        recordDistractionLeave();
      }
    };

    const handleBlur = () => {
      recordDistractionLeave();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
    };
  }, [open, timerRunning]);

  // 10-second mindful breathing countdown inside Exit Friction dialog
  useEffect(() => {
    if (!frictionOpen || frictionCountdown <= 0) return;
    const t = window.setTimeout(() => {
      setFrictionCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [frictionOpen, frictionCountdown]);

  if (!open) return null;

  const totalSec = Math.max(1, focusMinutes * 60);
  const elapsedSec = Math.max(0, totalSec - secondsLeft);
  const elapsedMin = Math.floor(elapsedSec / 60);
  const progressPct = Math.min(100, Math.round((elapsedSec / totalSec) * 100));

  const toggleManualFullscreen = async () => {
    try {
      fullscreenTransitionAtRef.current = Date.now();
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // ignore unsupported fullscreen errors
    }
  };

  const openExitFriction = () => {
    setFrictionCountdown(10);
    setSelectedReason(EXIT_REASONS[0]);
    setFrictionOpen(true);
  };

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftNote.trim()) return;
    onAddBrainDump(draftNote.trim());
    setDraftNote('');
  };

  const isHostInDuel = Boolean(activeDuel && currentUid && activeDuel.hostUid === currentUid);
  const myDuelName = activeDuel
    ? isHostInDuel
      ? activeDuel.hostUsername
        ? `@${activeDuel.hostUsername}`
        : activeDuel.hostName
      : activeDuel.challengerUsername
        ? `@${activeDuel.challengerUsername}`
        : activeDuel.challengerName || 'You'
    : '';
  const oppDuelName = activeDuel
    ? isHostInDuel
      ? activeDuel.challengerUsername
        ? `@${activeDuel.challengerUsername}`
        : activeDuel.challengerName || 'Waiting for friend...'
      : activeDuel.hostUsername
        ? `@${activeDuel.hostUsername}`
        : activeDuel.hostName
    : '';
  const myDuelBreaks = activeDuel
    ? isHostInDuel
      ? activeDuel.hostBreaks
      : activeDuel.challengerBreaks
    : 0;
  const oppDuelBreaks = activeDuel
    ? isHostInDuel
      ? activeDuel.challengerBreaks
      : activeDuel.hostBreaks
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Monk Mode Focus Sanctuary"
      className="fixed inset-0 z-50 bg-slate-950 text-slate-50 flex flex-col overflow-y-auto"
    >
      {/* Top Bar */}
      <header className="px-4 sm:px-8 py-4 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Monk Mode Sanctuary
            </p>
            <p className="text-xs text-slate-400 truncate">
              {dndReady ? 'Phone DND armed' : 'Reminder: keep notifications silenced'}
              {wakeLockActive ? ' · Screen stays awake' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowScratchpad((v) => !v)}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              showScratchpad
                ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                : 'border-slate-800 bg-slate-900 text-slate-200 hover:border-slate-700'
            }`}
          >
            <NotebookPen className="w-4 h-4" />
            Brain Dump ({brainDumpNotes.filter((n) => !n.done).length})
          </button>

          <button
            type="button"
            onClick={toggleManualFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={openExitFriction}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-200 hover:border-rose-500 hover:text-rose-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
            End Session
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className={`${showScratchpad ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-7 max-w-2xl mx-auto w-full`}>
          {/* Live 1v1 Focus Duel Strip */}
          {activeDuel && (
            <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/35 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                <Swords className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Live 1v1 Focus Duel</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <span>
                  <strong className="text-white">{myDuelName}</strong>:{' '}
                  <span className={myDuelBreaks === 0 ? 'text-emerald-400' : 'text-amber-400'}>
                    {myDuelBreaks} breaks
                  </span>
                </span>
                <span className="text-slate-500">vs</span>
                <span>
                  <strong className="text-slate-200">{oppDuelName}</strong>:{' '}
                  <span className={oppDuelBreaks === 0 ? 'text-emerald-400' : 'text-amber-400'}>
                    {oppDuelBreaks} breaks
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* Distraction Warning Banner if user switched away */}
          {returnedWarning && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Distraction Break Logged ({sessionBreaksCount} total this sprint)
                </p>
                <p className="text-xs text-amber-300/90">
                  You left the Monk Mode screen. Stay right here to finish strong — this sprint will no longer arm the 1.25x Unbroken Test Boost.
                </p>
              </div>
            </div>
          )}

          {/* Goal & Unbroken Bonus Status */}
          <div className="text-center space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
              Current Target
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              {focusGoalLabel || 'Deep Study Sprint'}
            </h1>
            <p className="text-xs text-slate-400">
              {sessionBreaksCount === 0 ? (
                focusMinutes >= 15 ? (
                  <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Unbroken Streak Active · Arms 1.25x XP on your next test
                  </span>
                ) : (
                  <span className="text-emerald-400 font-semibold">
                    Unbroken Session · Stay on screen until the clock hits 00:00
                  </span>
                )
              ) : (
                <span className="text-amber-400 font-semibold font-mono tabular-nums">
                  {sessionBreaksCount} distraction break(s) logged
                </span>
              )}
            </p>
          </div>

          {/* Large Calm Countdown */}
          <div className="text-center space-y-4">
            <p className="text-6xl sm:text-8xl font-extrabold font-mono tabular-nums tracking-tight text-white">
              {formatDuration(secondsLeft)}
            </p>
            <div className="h-2.5 w-full max-w-md mx-auto rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-xs font-mono tabular-nums text-slate-400">
              {progressPct}% complete · {elapsedMin}m focused of {focusMinutes}m target
            </p>
          </div>

          {/* Primary Play/Pause Control */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onToggleTimerRunning}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer transition-colors"
            >
              {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {timerRunning ? 'Pause Timer' : 'Resume Focus'}
            </button>

            <button
              type="button"
              onClick={openExitFriction}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-slate-700 bg-slate-900 hover:border-slate-500 text-slate-200 text-sm font-bold cursor-pointer transition-colors"
            >
              Finish / Exit
            </button>
          </div>

          {/* Blocked-App Pledge Reminder (Zero-pill clean inline list) */}
          {pledgedLabels.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-center space-y-1">
              <p className="text-xs font-bold text-slate-300 inline-flex items-center gap-1.5 justify-center">
                <BellOff className="w-3.5 h-3.5 text-rose-400" />
                Locked-Out Distraction Pledge
              </p>
              <p className="text-xs text-slate-400">
                Hands off: <strong className="text-slate-200">{pledgedLabels.join(' · ')}</strong>
              </p>
            </div>
          )}

          {/* Ambient Soundscape Bar */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-emerald-400" />
                Focus Soundscape
              </span>
              <span className="font-mono tabular-nums text-slate-400">{soundVolume}%</span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {STUDY_SOUND_PRESETS.map((preset) => {
                const active = soundPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeSoundPreset(preset.id)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors truncate ${
                      active
                        ? 'border-emerald-500 bg-emerald-600 text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600'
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
                aria-label="Monk Mode ambient volume"
                min={10}
                max={100}
                step={5}
                value={soundVolume}
                onChange={(e) => onChangeSoundVolume(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            )}
          </div>
        </div>

        {/* Collapsible Brain-Dump Scratchpad */}
        {showScratchpad && (
          <aside className="lg:col-span-5 rounded-3xl border border-slate-800 bg-slate-900 p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <NotebookPen className="w-4 h-4 text-blue-400" />
                Brain-Dump Scratchpad
              </h2>
              <p className="text-xs text-slate-400">
                Park stray doubts or thoughts here instead of leaving the app to search them.
              </p>
            </div>

            <form onSubmit={handleAddNoteSubmit} className="flex gap-2">
              <input
                type="text"
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                maxLength={160}
                placeholder="e.g., Check Lenz law question later..."
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!draftNote.trim()}
                aria-label="Add brain dump thought"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {brainDumpNotes.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No parked thoughts yet — stay locked in!
              </p>
            ) : (
              <div className="divide-y divide-slate-800 max-h-64 overflow-y-auto pr-1">
                {brainDumpNotes.map((note) => (
                  <div key={note.id} className="py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleBrainDump(note.id)}
                      className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          note.done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-600 bg-slate-950'
                        }`}
                      >
                        {note.done && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <span
                        className={`text-xs sm:text-sm truncate ${
                          note.done ? 'line-through text-slate-500' : 'text-slate-200'
                        }`}
                      >
                        {note.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBrainDump(note.id)}
                      aria-label="Delete brain dump note"
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </main>

      {/* Regain-style 10-Second Mindful Exit Friction Modal */}
      {frictionOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setFrictionOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-700 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5 text-center">
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                Mindful Pause Check
              </p>
              <h2 className="text-lg sm:text-xl font-extrabold text-white">
                Take one deep breath before quitting
              </h2>
              <p className="text-xs text-slate-400">
                {frictionCountdown > 0
                  ? `Confirm button unlocks in ${frictionCountdown}s — most urges pass in 10 seconds.`
                  : 'Countdown complete. Choose whether to stay locked in or exit now.'}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-300">Why are you ending early?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {EXIT_REASONS.map((reason) => {
                  const active = selectedReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedReason(reason)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold text-left cursor-pointer transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setFrictionOpen(false)}
                className="min-h-[48px] w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold cursor-pointer transition-colors"
              >
                Stay Locked In ({formatDuration(secondsLeft)} left)
              </button>

              {elapsedMin >= 5 && (
                <button
                  type="button"
                  disabled={frictionCountdown > 0}
                  onClick={() => {
                    setFrictionOpen(false);
                    onConfirmExit(selectedReason, true);
                  }}
                  className="min-h-[44px] w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  {frictionCountdown > 0
                    ? `Wait ${frictionCountdown}s to Claim ${elapsedMin}m Sprint`
                    : `Finish & Claim ${elapsedMin}m Focus XP`}
                </button>
              )}

              <button
                type="button"
                disabled={frictionCountdown > 0}
                onClick={() => {
                  setFrictionOpen(false);
                  onConfirmExit(selectedReason, false);
                }}
                className="min-h-[44px] w-full py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-xs font-bold text-rose-300 hover:border-rose-500 disabled:opacity-40 cursor-pointer"
              >
                {frictionCountdown > 0
                  ? `Confirm Stop (${frictionCountdown}s)`
                  : 'Confirm Stop Session'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
