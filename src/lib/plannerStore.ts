import type { PlannerPriority, PlannerTag, PlannerTask } from '../types';
import { todayDateKey } from './xpStore';

const PLANNER_STORAGE_KEY = 'paper2cbt_daily_planner_v1';
const CHECKIN_MOOD_KEY = 'paper2cbt_daily_mood_v1';

export interface FlashWarmupCard {
  id: string;
  subject: string;
  question: string;
  answer: string;
  vibeTip: string;
}

export const DAILY_WARMUPS: FlashWarmupCard[] = [
  {
    id: 'w1',
    subject: 'Physics',
    question: 'Convex lens + one silvered plane side: effective focal length formula?',
    answer: '1/f_eq = 2/f_lens + 1/f_mirror  =>  f_eq = R / 2(mu - 1) (for plano-convex silvered on flat face)',
    vibeTip: 'Classic JEE ray optics trap — draw the 2-refraction + 1-reflection path!',
  },
  {
    id: 'w2',
    subject: 'Chemistry',
    question: 'Spontaneous reaction at all temperatures: signs of delta H and delta S?',
    answer: 'delta H < 0 (Exothermic) and delta S > 0 (Entropy increases) => delta G is always negative.',
    vibeTip: '10-second free marks in Thermodynamics.',
  },
  {
    id: 'w3',
    subject: 'Maths',
    question: 'Wait — what is the value of i^i (iota power iota) principal value?',
    answer: 'e^(-pi / 2) ≈ 0.2078 — surprisingly a completely REAL number!',
    vibeTip: 'Write i = e^(i * pi/2) and raise to i.',
  },
  {
    id: 'w4',
    subject: 'Biology',
    question: 'In C4 plants, which enzyme fixes CO2 first inside mesophyll cells?',
    answer: 'PEP carboxylase (PEPcase) -> forms OAA (4-carbon). RuBisCO sits in bundle sheath cells!',
    vibeTip: 'NCERT line-by-line goldmine.',
  },
  {
    id: 'w5',
    subject: 'Physics',
    question: 'Time period of a simple pendulum inside a freely falling lift?',
    answer: 'Infinite (g_eff = 0, so it does not oscillate!).',
    vibeTip: 'Remember g_eff = g - a for downward acceleration.',
  },
  {
    id: 'w6',
    subject: 'General Aptitude',
    question: 'If you improve speed by 1% daily for 70 days, roughly how much stronger do you get?',
    answer: '(1.01)^70 ≈ 2.0x — twice as sharp just by showing up every day!',
    vibeTip: 'Compound consistency beats 12-hour Sunday panic.',
  },
];

export function getTodaysWarmup(): FlashWarmupCard {
  const now = new Date();
  const localEpochDays = Math.floor(
    new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / (1000 * 60 * 60 * 24)
  );
  return DAILY_WARMUPS[Math.abs(localEpochDays) % DAILY_WARMUPS.length];
}

export function loadPlannerTasks(): PlannerTask[] {
  try {
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePlannerTasks(tasks: PlannerTask[]): void {
  try {
    localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(tasks.slice(-300)));
  } catch {
    // ignore storage errors
  }
}

export function createPlannerTask(
  title: string,
  tag: PlannerTag,
  priority: PlannerPriority,
  dateKey = todayDateKey()
): PlannerTask {
  return {
    id: `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    dateKey,
    title: title.trim().slice(0, 140),
    tag,
    priority,
    completed: false,
    createdAtMs: Date.now(),
  };
}

export function loadAllDailyMoods(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CHECKIN_MOOD_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getSavedDailyMood(dateKey: string): string | null {
  return loadAllDailyMoods()[dateKey] || null;
}

export function saveDailyMood(dateKey: string, moodId: string): void {
  try {
    const parsed = loadAllDailyMoods();
    parsed[dateKey] = moodId;
    localStorage.setItem(CHECKIN_MOOD_KEY, JSON.stringify(parsed));
  } catch {
    // ignore
  }
}

export function mergePlannerStateFromCloud(
  cloudTasks: PlannerTask[],
  cloudMoods: Record<string, string>
): { tasks: PlannerTask[]; moods: Record<string, string> } {
  const localTasks = loadPlannerTasks();
  const byId = new Map<string, PlannerTask>();
  for (const t of cloudTasks) {
    if (t && typeof t.id === 'string') byId.set(t.id, t);
  }
  for (const t of localTasks) {
    if (!t || typeof t.id !== 'string') continue;
    const prev = byId.get(t.id);
    if (!prev || (t.completed && !prev.completed)) {
      byId.set(t.id, t);
    }
  }
  const mergedTasks = Array.from(byId.values())
    .sort((a, b) => a.createdAtMs - b.createdAtMs)
    .slice(-300);
  savePlannerTasks(mergedTasks);

  const localMoods = loadAllDailyMoods();
  const mergedMoods = { ...cloudMoods, ...localMoods };
  try {
    localStorage.setItem(CHECKIN_MOOD_KEY, JSON.stringify(mergedMoods));
  } catch {
    // ignore
  }
  return { tasks: mergedTasks, moods: mergedMoods };
}

// =========================================================================
// Monk Mode Pledge Apps, Brain-Dump Scratchpad & Distraction Analytics
// =========================================================================

import type { BrainDumpNote, DistractionAppId, FocusSessionLog } from '../types';

const PLEDGE_APPS_KEY = 'paper2cbt_pledge_apps_v1';
const BRAIN_DUMP_KEY = 'paper2cbt_brain_dump_v1';
const FOCUS_LOGS_KEY = 'paper2cbt_focus_logs_v1';

export const DISTRACTION_APPS: Array<{
  id: DistractionAppId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'instagram', label: 'Instagram Reels', shortLabel: 'Instagram' },
  { id: 'snapchat', label: 'Snapchat', shortLabel: 'Snapchat' },
  { id: 'youtube_shorts', label: 'YouTube Shorts', shortLabel: 'YT Shorts' },
  { id: 'games', label: 'BGMI / Games', shortLabel: 'Games' },
  { id: 'twitter', label: 'X / Twitter', shortLabel: 'X / Twitter' },
  { id: 'whatsapp', label: 'WhatsApp Chats', shortLabel: 'WhatsApp' },
];

export function loadPledgeApps(): DistractionAppId[] {
  try {
    const raw = localStorage.getItem(PLEDGE_APPS_KEY);
    if (!raw) return ['instagram', 'snapchat', 'youtube_shorts'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DistractionAppId[]) : ['instagram', 'youtube_shorts'];
  } catch {
    return ['instagram', 'youtube_shorts'];
  }
}

export function savePledgeApps(apps: DistractionAppId[]): void {
  try {
    localStorage.setItem(PLEDGE_APPS_KEY, JSON.stringify(apps));
  } catch {
    // ignore
  }
}

export function loadBrainDumpNotes(): BrainDumpNote[] {
  try {
    const raw = localStorage.getItem(BRAIN_DUMP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BrainDumpNote[]) : [];
  } catch {
    return [];
  }
}

export function saveBrainDumpNotes(notes: BrainDumpNote[]): void {
  try {
    localStorage.setItem(BRAIN_DUMP_KEY, JSON.stringify(notes.slice(0, 80)));
  } catch {
    // ignore
  }
}

export function loadFocusLogs(): FocusSessionLog[] {
  try {
    const raw = localStorage.getItem(FOCUS_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FocusSessionLog[]) : [];
  } catch {
    return [];
  }
}

export function saveFocusLogs(logs: FocusSessionLog[]): void {
  try {
    localStorage.setItem(FOCUS_LOGS_KEY, JSON.stringify(logs.slice(-120)));
  } catch {
    // ignore
  }
}

export function recordFocusLog(entry: Omit<FocusSessionLog, 'id' | 'dateKey' | 'createdAtMs'>): FocusSessionLog[] {
  const full: FocusSessionLog = {
    ...entry,
    id: `flog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateKey: todayDateKey(),
    createdAtMs: Date.now(),
  };
  const updated = [full, ...loadFocusLogs()].slice(0, 120);
  saveFocusLogs(updated);
  return updated;
}

function formatHourWindow(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${suffix}`;
}

export interface FocusInsightsSummary {
  totalSessions: number;
  unbrokenSessions: number;
  unbrokenRatePct: number;
  totalFocusMinutes: number;
  totalBreaks: number;
  peakDistractionHourLabel: string | null;
  bestFocusHourLabel: string | null;
  hourlyBuckets: Array<{ hour: number; focusMins: number; breaks: number }>;
}

export function computeFocusInsights(logs: FocusSessionLog[]): FocusInsightsSummary {
  const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    focusMins: 0,
    breaks: 0,
  }));

  let unbrokenSessions = 0;
  let totalFocusMinutes = 0;
  let totalBreaks = 0;

  for (const log of logs) {
    if (log.unbroken && log.completedMinutes > 0) unbrokenSessions++;
    totalFocusMinutes += Math.max(0, log.completedMinutes);
    totalBreaks += Math.max(0, log.breaksCount);
    const h = Math.max(0, Math.min(23, log.hourOfDay));
    hourlyBuckets[h].focusMins += Math.max(0, log.completedMinutes);
    if (Array.isArray(log.breakHours) && log.breakHours.length > 0) {
      for (const bh of log.breakHours) {
        const cleanBh = Math.max(0, Math.min(23, bh));
        hourlyBuckets[cleanBh].breaks += 1;
      }
    } else if (log.breaksCount > 0) {
      hourlyBuckets[h].breaks += log.breaksCount;
    }
  }

  let peakDistractionHour: number | null = null;
  let peakBreaks = 0;
  let bestFocusHour: number | null = null;
  let bestScore = -1;

  for (const b of hourlyBuckets) {
    if (b.breaks > peakBreaks) {
      peakBreaks = b.breaks;
      peakDistractionHour = b.hour;
    }
    if (b.focusMins > 0) {
      const score = b.focusMins - b.breaks * 10;
      if (score > bestScore) {
        bestScore = score;
        bestFocusHour = b.hour;
      }
    }
  }

  const totalSessions = logs.length;
  const unbrokenRatePct =
    totalSessions === 0 ? 100 : Math.round((unbrokenSessions / totalSessions) * 100);

  return {
    totalSessions,
    unbrokenSessions,
    unbrokenRatePct,
    totalFocusMinutes,
    totalBreaks,
    peakDistractionHourLabel:
      peakDistractionHour !== null ? formatHourWindow(peakDistractionHour) : null,
    bestFocusHourLabel: bestFocusHour !== null ? formatHourWindow(bestFocusHour) : null,
    hourlyBuckets,
  };
}
