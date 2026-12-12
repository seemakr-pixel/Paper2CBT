import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileUp,
  Loader2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { AnimatedQuoteDeck } from './AnimatedQuoteDeck';
import { pickFreshSessionQuotes } from '../data/quotesAndDrops';
import { extractAnswerKeyFromPdfFile } from '../lib/answerKeyExtractor';
import { formatAnswerKeyString, formatDuration, parseAnswerKeyInput } from '../lib/scoring';
import type { AnswerOption, TestAttemptRecord } from '../types';

interface AnswerKeyViewProps {
  attempt: TestAttemptRecord;
  onSaveAnswerKey: (answerKey: AnswerOption[]) => void;
  onSkipForNow: () => void;
}

type InputMode = 'dropdown' | 'bubbles' | 'paste' | 'pdf';

export const AnswerKeyView: React.FC<AnswerKeyViewProps> = ({
  attempt,
  onSaveAnswerKey,
  onSkipForNow,
}) => {
  const total = attempt.totalQuestions;
  const sessionQuotes = useMemo(() => pickFreshSessionQuotes('post_test', 5), []);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [inputMode, setInputMode] = useState<InputMode>('dropdown');
  const [textInput, setTextInput] = useState(() =>
    attempt.answerKey.some(Boolean) ? formatAnswerKeyString(attempt.answerKey) : ''
  );
  const [bubbles, setBubbles] = useState<AnswerOption[]>(() =>
    attempt.answerKey.length === total
      ? [...attempt.answerKey]
      : Array.from({ length: total }, () => '')
  );

  const [extractingPdf, setExtractingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const detectedKeyCount = useMemo(
    () => (attempt.detectedAnswerKey ? attempt.detectedAnswerKey.filter(Boolean).length : 0),
    [attempt.detectedAnswerKey]
  );

  const applyDetectedKey = () => {
    if (!attempt.detectedAnswerKey || detectedKeyCount === 0) return;
    const normalized = Array.from(
      { length: total },
      (_, idx) => attempt.detectedAnswerKey?.[idx] || ''
    ) as AnswerOption[];
    setBubbles(normalized);
    setTextInput(formatAnswerKeyString(normalized));
    setPdfFeedback({
      type: 'success',
      message: `Auto-filled ${normalized.filter(Boolean).length} answers found inside your question PDF. Review or adjust before saving.`,
    });
  };

  const handleAnswerKeyPdfUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setPdfFeedback({ type: 'error', message: 'Please upload a valid PDF (.pdf) file.' });
      return;
    }
    setExtractingPdf(true);
    setPdfFeedback(null);
    try {
      const { answerKey, count, usedAi } = await extractAnswerKeyFromPdfFile(file, total);
      if (count === 0) {
        setPdfFeedback({
          type: 'error',
          message:
            'No clear A/B/C/D answer pairs detected in this PDF. Try pasting text or tapping answers manually.',
        });
        return;
      }
      const merged = bubbles.map((existing, idx) => answerKey[idx] || existing);
      setBubbles(merged);
      setTextInput(formatAnswerKeyString(merged));
      setPdfFeedback({
        type: 'success',
        message: `Extracted ${count} of ${total} answers${usedAi ? ' via smart scan' : ''}. You can review or edit any answer below.`,
      });
    } catch (err) {
      setPdfFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to read this PDF.',
      });
    } finally {
      setExtractingPdf(false);
    }
  };

  const handleSelectKey = (idx: number, opt: AnswerOption) => {
    const next = bubbles.map((v, i) => (i === idx ? opt : v));
    setBubbles(next);
    setTextInput(formatAnswerKeyString(next));
  };

  const handleBubbleClick = (idx: number, opt: 'A' | 'B' | 'C' | 'D') => {
    const next = bubbles.map((v, i) => (i === idx ? (v === opt ? '' : opt) : v));
    setBubbles(next);
    setTextInput(formatAnswerKeyString(next));
  };

  const handleTextChange = (val: string) => {
    setTextInput(val);
    if (!val.trim()) {
      setBubbles(Array.from({ length: total }, () => ''));
      return;
    }
    setBubbles(parseAnswerKeyInput(val, total));
  };

  const filledCount = bubbles.filter(Boolean).length;
  const remaining = Math.max(0, total - filledCount);
  const progressPct = Math.round((filledCount / Math.max(1, total)) * 100);

  const progressText =
    filledCount === 0
      ? `Select or import the right options for ${total} questions.`
      : remaining === 0
        ? `All ${total} answers are ready — tap Analyze My Performance below.`
        : remaining <= 5
          ? `Almost done — just ${remaining} answer${remaining === 1 ? '' : 's'} remaining.`
          : `${filledCount} entered — ${remaining} left.`;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {/* Clean Minimalist Header */}
        <div className="bg-slate-50/90 dark:bg-slate-900/90 p-6 sm:p-8 border-b border-slate-200/80 dark:border-slate-800 space-y-5">
          <div className="flex flex-col md:flex-row items-center gap-6">
            <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
                <rect
                  x="16"
                  y="14"
                  width="76"
                  height="92"
                  rx="14"
                  className="fill-white dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600"
                  strokeWidth="2.5"
                />
                <circle cx="54" cy="34" r="11" className="fill-amber-300 dark:fill-amber-400" />
                <circle cx="50" cy="32" r="1.5" className="fill-slate-900" />
                <circle cx="58" cy="32" r="1.5" className="fill-slate-900" />
                <path
                  d="M49 36C50.5 38.5 57.5 38.5 59 36"
                  stroke="#0F172A"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <rect x="28" y="54" width="16" height="10" rx="3" className="fill-emerald-500" />
                <rect x="49" y="56" width="32" height="6" rx="3" className="fill-slate-200 dark:fill-slate-600" />
                <rect x="28" y="70" width="16" height="10" rx="3" className="fill-blue-500" />
                <rect x="49" y="72" width="28" height="6" rx="3" className="fill-slate-200 dark:fill-slate-600" />
                <rect x="28" y="86" width="16" height="10" rx="3" className="fill-amber-500" />
                <rect x="49" y="88" width="24" height="6" rx="3" className="fill-slate-200 dark:fill-slate-600" />
                <circle cx="92" cy="86" r="18" className="fill-emerald-600" />
                <path
                  d="M84 86L90 92L101 80"
                  stroke="#FFFFFF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="flex-1 text-center md:text-left space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <Sparkles className="w-4 h-4" />
                Test Submitted Successfully
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                Enter Answer Key to Unlock Your Score
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Choose answers manually, paste text, or upload an Answer Key PDF to generate your speed &amp; accuracy report.
              </p>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-1 text-xs font-mono text-slate-600 dark:text-slate-300">
                <span className="font-sans font-bold text-slate-800 dark:text-slate-100 truncate max-w-[220px]">
                  {attempt.testTitle}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Attempted {attempt.attemptedCount}/{total}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  {formatDuration(attempt.totalTimeSec)}
                </span>
              </div>
            </div>
          </div>

          <AnimatedQuoteDeck quotes={sessionQuotes} holdMs={13000} />
        </div>

        {/* Main Answer Key Input Workspace */}
        <div className="p-5 sm:p-8 space-y-5">
          {/* 1-Tap Auto-Fill Banner when Question PDF included an Answer Key page */}
          {detectedKeyCount > 0 && (
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-blue-950 dark:text-blue-100">
                  Answer key detected inside your PDF ({detectedKeyCount} of {total} answers)
                </p>
                <p className="text-xs text-blue-700 dark:text-blue-300">
                  Auto-fill the detected answers and quickly review them before calculating your score.
                </p>
              </div>
              <button
                type="button"
                onClick={applyDetectedKey}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 whitespace-nowrap cursor-pointer"
              >
                <Wand2 className="w-4 h-4" />
                Auto-Fill Detected Key
              </button>
            </div>
          )}

          {pdfFeedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium ${
                pdfFeedback.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
              }`}
            >
              {pdfFeedback.message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Select Right Answers
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pick A, B, C, or D — or upload an Answer Key PDF.
              </p>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {(
                [
                  { id: 'dropdown', label: 'Dropdown' },
                  { id: 'bubbles', label: 'Tap A/B/C/D' },
                  { id: 'paste', label: 'Paste Text' },
                  { id: 'pdf', label: 'Upload Key PDF' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInputMode(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    inputMode === tab.id
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {inputMode === 'dropdown' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
              {bubbles.map((selectedKey, idx) => {
                const isSelected = Boolean(selectedKey);
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-emerald-400 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60'
                    }`}
                  >
                    <span className="text-xs font-mono font-extrabold text-slate-700 dark:text-slate-200">
                      {idx + 1}.
                    </span>
                    <div className="relative flex-1">
                      <select
                        aria-label={`Answer key for Question ${idx + 1}`}
                        value={selectedKey}
                        onChange={(e) => handleSelectKey(idx, e.target.value as AnswerOption)}
                        className={`w-full min-h-[38px] appearance-none pl-3 pr-7 py-1.5 rounded-lg border font-mono text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <option value="" className="bg-white text-slate-900">
                          Pick
                        </option>
                        <option value="A" className="bg-white text-slate-900">
                          A
                        </option>
                        <option value="B" className="bg-white text-slate-900">
                          B
                        </option>
                        <option value="C" className="bg-white text-slate-900">
                          C
                        </option>
                        <option value="D" className="bg-white text-slate-900">
                          D
                        </option>
                      </select>
                      <ChevronDown
                        className={`w-3.5 h-3.5 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${
                          isSelected ? 'text-white' : 'text-slate-400'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {inputMode === 'bubbles' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
              {bubbles.map((selectedKey, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60"
                >
                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 w-9 shrink-0">
                    Q.{idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleBubbleClick(idx, opt)}
                        className={`min-w-[42px] min-h-[42px] rounded-xl font-mono text-xs font-bold transition-colors cursor-pointer ${
                          selectedKey === opt
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {inputMode === 'paste' && (
            <div className="space-y-2">
              <label
                htmlFor="answer-key-textarea"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Paste Answer Key String (Format: 1-A, 2-C, 3-B...)
              </label>
              <textarea
                id="answer-key-textarea"
                rows={5}
                value={textInput}
                onChange={(e) => handleTextChange(e.target.value)}
                placeholder="Example: 1-A, 2-C, 3-B, 4-D, 5-A, 6-B..."
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {inputMode === 'pdf' && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleAnswerKeyPdfUpload(file);
              }}
              onClick={() => !extractingPdf && pdfInputRef.current?.click()}
              className="border-2 border-dashed border-blue-300 dark:border-blue-800 rounded-2xl bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/35 p-8 sm:p-10 text-center space-y-3 transition-colors cursor-pointer"
            >
              <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center">
                {extractingPdf ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <FileUp className="w-6 h-6" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {extractingPdf
                    ? 'Reading Answer Key PDF...'
                    : 'Upload Official Answer Key PDF'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Works with printed tables, coachings answer keys, and scanned key pages.
                </p>
              </div>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleAnswerKeyPdfUpload(file);
                }}
              />
            </div>
          )}

          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                {progressText}
              </p>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {filledCount} / {total} ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-emerald-200/70 dark:bg-emerald-950 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onSkipForNow}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Save &amp; Upload Later
            </button>

            <button
              type="button"
              disabled={filledCount === 0}
              onClick={() => onSaveAnswerKey(bubbles)}
              className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              Analyze My Performance
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
