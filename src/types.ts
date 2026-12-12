export type AnswerOption = 'A' | 'B' | 'C' | 'D' | '';

export interface NormalizedBox {
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

export interface ExamSection {
  id: string;
  name: string;
  startQuestion: number; // 1-based inclusive
  endQuestion: number; // 1-based inclusive
}

export interface QuestionSlide {
  index: number; // 0-based
  questionNumber: number; // 1-based display number
  pageNumber: number; // 1-based PDF page
  box: NormalizedBox;
  parts?: Array<{ pageNumber: number; box: NormalizedBox }>;
  imageDataUrl: string;
  sectionName?: string;
}

export interface TestConfig {
  testTitle: string;
  pdfFileName: string;
  totalQuestions: number;
  durationMinutes: number;
  marksCorrect: number;
  marksNegative: number;
  sections?: ExamSection[];
  detectedAnswerKey?: AnswerOption[];
}

export interface TestAttemptRecord {
  id: string;
  ownerId: string;
  testTitle: string;
  pdfFileName: string;
  totalQuestions: number;
  durationMinutes: number;
  marksCorrect: number;
  marksNegative: number;
  sections?: ExamSection[];
  status: 'awaiting_key' | 'completed';
  answers: AnswerOption[];
  markedForReview: boolean[];
  timePerQuestionSec: number[];
  answerKey: AnswerOption[];
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  totalTimeSec: number;
  createdAtMs: number;
  updatedAtMs: number;
  syncedToCloud?: boolean;
  publishedToLeaderboard?: boolean;
  detectedAnswerKey?: AnswerOption[];
}

export interface LeaderboardEntryRecord {
  id: string;
  ownerId: string;
  attemptId: string;
  displayName: string;
  testTitle: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  totalTimeSec: number;
  isPublic: boolean;
  createdAtMs: number;
}

export interface DailyReminderSettings {
  enabled: boolean;
  timeHHMM: string;
  lastNotifiedDate: string;
}

export interface UserProfile {
  uid: string;
  username?: string;
  displayName: string;
  email: string;
  photoURL?: string;
  avatarId?: string;
  phone?: string;
  address?: string;
  targetExam?: string;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string;
  twoFactorBackupHashes?: string[];
  trustedDeviceIds?: string[];
}

export interface UserProgressRecord {
  uid: string;
  totalXp: number;
  streakDays: number;
  xpStatsJson: string;
  plannerTasksJson: string;
  dailyMoodsJson: string;
  updatedAtMs: number;
}

export interface PublicProfile {
  uid: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  avatarId?: string;
  updatedAtMs?: number;
}

export type PlannerTag = 'Physics' | 'Chemistry' | 'Maths' | 'Biology' | 'Revision' | 'PYQs' | 'General';
export type PlannerPriority = 'must' | 'focus' | 'quick';

export interface PlannerTask {
  id: string;
  dateKey: string; // YYYY-MM-DD
  title: string;
  tag: PlannerTag;
  priority: PlannerPriority;
  completed: boolean;
  createdAtMs: number;
  completedAtMs?: number;
}
