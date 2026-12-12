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
