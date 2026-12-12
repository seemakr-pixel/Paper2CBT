import type {
  AnswerOption,
  DailyReminderSettings,
  QuestionSlide,
  TestAttemptRecord,
  TestConfig,
} from '../types';

const DB_NAME = 'paper2cbt-offline-v1';
const DB_VERSION = 1;
const STORE_ATTEMPTS = 'attempts';
const STORE_SLIDES = 'slides';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ATTEMPTS)) {
        db.createObjectStore(STORE_ATTEMPTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SLIDES)) {
        db.createObjectStore(STORE_SLIDES, { keyPath: 'attemptId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAttemptLocally(attempt: TestAttemptRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ATTEMPTS, 'readwrite');
    tx.objectStore(STORE_ATTEMPTS).put(attempt);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllAttemptsLocally(): Promise<TestAttemptRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ATTEMPTS, 'readonly');
    const req = tx.objectStore(STORE_ATTEMPTS).getAll();
    req.onsuccess = () => {
      const list = (req.result as TestAttemptRecord[]) || [];
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteAttemptLocally(attemptId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ATTEMPTS, STORE_SLIDES], 'readwrite');
    tx.objectStore(STORE_ATTEMPTS).delete(attemptId);
    tx.objectStore(STORE_SLIDES).delete(attemptId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveSlidesLocally(
  attemptId: string,
  slides: QuestionSlide[]
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SLIDES, 'readwrite');
    tx.objectStore(STORE_SLIDES).put({ attemptId, slides });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSlidesLocally(attemptId: string): Promise<QuestionSlide[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SLIDES, 'readonly');
    const req = tx.objectStore(STORE_SLIDES).get(attemptId);
    req.onsuccess = () => {
      const record = req.result as { attemptId: string; slides: QuestionSlide[] } | undefined;
      resolve(record?.slides || []);
    };
    req.onerror = () => reject(req.error);
  });
}

const THEME_KEY = 'paper2cbt_theme';
const REMINDER_KEY = 'paper2cbt_reminder';

export function getSavedTheme(): 'light' | 'dark' {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function setSavedTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem(THEME_KEY, theme);
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

export function getReminderSettings(): DailyReminderSettings {
  try {
    const raw = localStorage.getItem(REMINDER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyReminderSettings>;
      return {
        enabled: Boolean(parsed.enabled),
        timeHHMM: typeof parsed.timeHHMM === 'string' ? parsed.timeHHMM : '19:00',
        lastNotifiedDate: typeof parsed.lastNotifiedDate === 'string' ? parsed.lastNotifiedDate : '',
      };
    }
  } catch {
    // ignore
  }
  return { enabled: false, timeHHMM: '19:00', lastNotifiedDate: '' };
}

export function saveReminderSettings(settings: DailyReminderSettings): void {
  localStorage.setItem(REMINDER_KEY, JSON.stringify(settings));
}

const ACTIVE_DRAFT_KEY = 'paper2cbt_active_draft_v1';
const ACTIVE_DRAFT_SLIDES_ID = '__active_exam_draft__';

export interface ActiveExamDraft {
  config: TestConfig;
  currentIndex: number;
  answers: AnswerOption[];
  markedForReview: boolean[];
  timePerQuestionSec: number[];
  remainingSec: number;
  savedAtMs: number;
}

export async function saveActiveExamDraft(
  draft: ActiveExamDraft,
  slides?: QuestionSlide[]
): Promise<void> {
  try {
    localStorage.setItem(ACTIVE_DRAFT_KEY, JSON.stringify(draft));
    if (slides && slides.length > 0) {
      await saveSlidesLocally(ACTIVE_DRAFT_SLIDES_ID, slides);
    }
  } catch {
    // ignore storage quota failure silently
  }
}

export async function getActiveExamDraft(): Promise<{
  draft: ActiveExamDraft;
  slides: QuestionSlide[];
} | null> {
  try {
    const raw = localStorage.getItem(ACTIVE_DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ActiveExamDraft;
    if (!draft?.config || !Array.isArray(draft.answers)) return null;
    const slides = await getSlidesLocally(ACTIVE_DRAFT_SLIDES_ID);
    if (slides.length === 0) return null;
    return { draft, slides };
  } catch {
    return null;
  }
}

export async function clearActiveExamDraft(): Promise<void> {
  try {
    localStorage.removeItem(ACTIVE_DRAFT_KEY);
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SLIDES, 'readwrite');
      tx.objectStore(STORE_SLIDES).delete(ACTIVE_DRAFT_SLIDES_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

