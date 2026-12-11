import type { AnswerOption } from '../types';

/**
 * Parses formats like:
 *   1-A, 2-C, 3-B, 4-D
 *   1:A 2:C 3:B
 *   1. A, 2. C
 *   A, C, B, D (sequential fallback if no numbers provided)
 */
export function parseAnswerKeyInput(raw: string, totalQuestions: number): AnswerOption[] {
  const result: AnswerOption[] = Array.from({ length: totalQuestions }, () => '');
  const trimmed = raw.trim();
  if (!trimmed) return result;

  // Try numbered pairs first: e.g. 1-A, 2:C, 3.B, 4) D, 5 A
  const pairRegex = /(\d{1,3})\s*[-:.)\s]\s*([A-Da-d])\b/g;
  let match: RegExpExecArray | null;
  let matchedCount = 0;

  while ((match = pairRegex.exec(trimmed)) !== null) {
    const qNum = parseInt(match[1], 10);
    const opt = match[2].toUpperCase() as AnswerOption;
    if (qNum >= 1 && qNum <= totalQuestions) {
      result[qNum - 1] = opt;
      matchedCount++;
    }
  }

  if (matchedCount > 0) {
    return result;
  }

  // Fallback: plain list of letters e.g. "A, C, B, D" or "ACBD"
  const letters = trimmed.toUpperCase().match(/[ABCD]/g) || [];
  for (let i = 0; i < Math.min(letters.length, totalQuestions); i++) {
    result[i] = letters[i] as AnswerOption;
  }
  return result;
}

export function formatAnswerKeyString(answerKey: AnswerOption[]): string {
  return answerKey
    .map((opt, idx) => (opt ? `${idx + 1}-${opt}` : null))
    .filter(Boolean)
    .join(', ');
}

export interface QuestionAnalyticsRow {
  questionNumber: number;
  selected: AnswerOption;
  correct: AnswerOption;
  outcome: 'correct' | 'wrong' | 'unattempted';
  timeSec: number;
  marks: number;
  markedForReview: boolean;
}

export interface ComputedAnalytics {
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  positiveMarks: number;
  negativeDeduction: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  totalTimeSec: number;
  avgTimeSec: number;
  fastestCorrectSec: number | null;
  slowestQuestionNumber: number | null;
  slowestQuestionSec: number;
  rows: QuestionAnalyticsRow[];
}

export function computeAnalytics(
  answers: AnswerOption[],
  markedForReview: boolean[],
  timePerQuestionSec: number[],
  answerKey: AnswerOption[],
  marksCorrect: number,
  marksNegative: number
): ComputedAnalytics {
  const n = Math.max(answers.length, answerKey.length);
  let attemptedCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unattemptedCount = 0;
  let totalTimeSec = 0;
  let fastestCorrectSec: number | null = null;
  let slowestQuestionNumber: number | null = null;
  let slowestQuestionSec = -1;

  const rows: QuestionAnalyticsRow[] = [];

  for (let i = 0; i < n; i++) {
    const selected = answers[i] || '';
    const correct = answerKey[i] || '';
    const timeSec = Math.max(0, Math.round(timePerQuestionSec[i] || 0));
    totalTimeSec += timeSec;

    if (timeSec > slowestQuestionSec) {
      slowestQuestionSec = timeSec;
      slowestQuestionNumber = i + 1;
    }

    let outcome: 'correct' | 'wrong' | 'unattempted' = 'unattempted';
    let marks = 0;

    if (!selected) {
      unattemptedCount++;
    } else {
      attemptedCount++;
      if (correct) {
        if (selected === correct) {
          outcome = 'correct';
          correctCount++;
          marks = marksCorrect;
          if (fastestCorrectSec === null || timeSec < fastestCorrectSec) {
            fastestCorrectSec = timeSec;
          }
        } else {
          outcome = 'wrong';
          wrongCount++;
          marks = -marksNegative;
        }
      }
    }

    rows.push({
      questionNumber: i + 1,
      selected,
      correct,
      outcome,
      timeSec,
      marks,
      markedForReview: Boolean(markedForReview[i]),
    });
  }

  const positiveMarks = Number((correctCount * marksCorrect).toFixed(2));
  const negativeDeduction = Number((wrongCount * marksNegative).toFixed(2));
  const score = Number((positiveMarks - negativeDeduction).toFixed(2));
  const maxScore = Number((n * marksCorrect).toFixed(2));
  const accuracyPercent =
    attemptedCount > 0 ? Number(((correctCount / attemptedCount) * 100).toFixed(1)) : 0;
  const avgTimeSec = n > 0 ? Math.round(totalTimeSec / n) : 0;

  return {
    attemptedCount,
    correctCount,
    wrongCount,
    unattemptedCount,
    positiveMarks,
    negativeDeduction,
    score,
    maxScore,
    accuracyPercent,
    totalTimeSec,
    avgTimeSec,
    fastestCorrectSec,
    slowestQuestionNumber,
    slowestQuestionSec: Math.max(0, slowestQuestionSec),
    rows,
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
