export type AnswerOption = 'A' | 'B' | 'C' | 'D' | '';

export type ExamStream = 'JEE' | 'NEET' | '10th' | '12th' | 'SSC' | 'UPSC' | 'Other';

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

export type TestSection = ExamSection;

export interface QuestionSlide {
  index: number; // 0-based
  questionNumber: number; // 1-based display number
  pageNumber: number; // 1-based PDF page
  box: NormalizedBox;
  parts?: Array<{ pageNumber: number; box: NormalizedBox }>;
  imageDataUrl: string;
  sectionName?: string;
}

export interface ChallengeDuelMeta {
  challengeId: string;
  challengerUid: string;
  challengerName: string;
  challengerScore: number;
  challengerMaxScore: number;
  challengerAccuracyPercent: number;
  challengerTimeSec: number;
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
  publicTestId?: string;
  stream?: ExamStream;
  challengeMeta?: ChallengeDuelMeta;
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
  publicTestId?: string;
  stream?: ExamStream;
  challengeId?: string;
  challengeMeta?: ChallengeDuelMeta;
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
  publicTestId?: string;
  stream?: ExamStream;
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
  emailVerified?: boolean;
  photoURL?: string;
  avatarId?: string;
  phone?: string;
  phoneVerified?: boolean;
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

export interface PublicTestSummaryItem {
  id: string;
  testTitle: string;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  totalQuestions: number;
  totalTimeSec?: number;
  stream?: ExamStream;
  publicTestId?: string;
  challengeId?: string;
  status?: 'awaiting_key' | 'completed';
  createdAtMs: number;
}

export interface PublicProfile {
  uid: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  avatarId?: string;
  targetExam?: string;
  seasonId?: string;
  seasonXp?: number;
  prevSeasonId?: string;
  prevSeasonXp?: number;
  totalXp?: number;
  streakDays?: number;
  unlockedBadgeIds?: string[];
  testsCompletedTotal?: number;
  recentTests?: PublicTestSummaryItem[];
  updatedAtMs?: number;
}

export interface PublicTestRecord {
  id: string;
  ownerId: string;
  testTitle: string;
  stream: ExamStream;
  institution: string;
  publishedBy: string;
  bestFor: string;
  totalQuestions: number;
  durationMinutes: number;
  marksCorrect: number;
  marksNegative: number;
  sections?: ExamSection[];
  chunkCount: number;
  hasAnswerKey: boolean;
  isPublished: boolean;
  isOfficialAdmin?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TestChallengeRecord {
  id: string;
  ownerId: string;
  attemptId: string;
  creatorDisplayName: string;
  creatorUsername?: string;
  testTitle: string;
  stream?: ExamStream;
  publicTestId?: string;
  totalQuestions: number;
  durationMinutes: number;
  marksCorrect: number;
  marksNegative: number;
  sections?: ExamSection[];
  creatorScore: number;
  creatorMaxScore: number;
  creatorAccuracyPercent: number;
  creatorTimeSec: number;
  answerKey: AnswerOption[];
  chunkCount: number;
  isPublic: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type DistractionAppId =
  | 'instagram'
  | 'snapchat'
  | 'youtube_shorts'
  | 'games'
  | 'twitter'
  | 'whatsapp';

export interface BrainDumpNote {
  id: string;
  text: string;
  createdAtMs: number;
  done: boolean;
}

export interface FocusSessionLog {
  id: string;
  dateKey: string;
  hourOfDay: number;
  durationMinutes: number;
  completedMinutes: number;
  monkMode: boolean;
  breaksCount: number;
  breakHours: number[];
  exitReason?: string;
  unbroken: boolean;
  createdAtMs: number;
}

export interface FocusDuelRecord {
  id: string;
  hostUid: string;
  hostName: string;
  hostUsername?: string;
  goalLabel: string;
  durationMinutes: number;
  status: 'waiting' | 'active' | 'completed';
  startedAtMs: number;
  hostBreaks: number;
  hostFinished: boolean;
  challengerUid: string;
  challengerName?: string;
  challengerUsername?: string;
  challengerBreaks: number;
  challengerFinished: boolean;
  createdAtMs: number;
  updatedAtMs: number;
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
