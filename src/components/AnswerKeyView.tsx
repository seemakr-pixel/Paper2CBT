import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Sparkles,
} from 'lucide-react';
import { AnimatedQuoteDeck } from './AnimatedQuoteDeck';
import { pickFreshSessionQuotes } from '../data/quotesAndDrops';
import { formatAnswerKeyString, formatDuration, parseAnswerKeyInput } from '../lib/scoring';
import type { AnswerOption, TestAttemptRecord } from '../types';

interface AnswerKeyViewProps {
  attempt: TestAttemptRecord;
  onSaveAnswerKey: (answerKey: AnswerOption[]) => void;
  onSkipForNow: () => void;
}

type InputMode = 'dropdown' | 'bubbles' | 'paste';

export const AnswerKeyView: React.FC<AnswerKeyViewProps> = ({
  attempt,
  onSaveAnswerKey,
  onSkipForNow,
}) => {
  const total = attempt.totalQuestions;
  const sessionQuotes = useMemo(() => pickFreshSessionQuotes('post_test', 5), []);
  const [inputMode, setInputMode] = useState<InputMode>('dropdown');
  const [textInput, setTextInput] = useState(() =>
    attempt.answerKey.some(Boolean) ? formatAnswerKeyString(attempt.answerKey) : ''
  );
  const [bubbles, setBubbles] = useState<AnswerOption[]>(() =>
    attempt.answerKey.length === total
      ? [...attempt.answerKey]
      : Array.from({ length: total }, () => '')
  );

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

  const encouragementText =
    filledCount === 0
      ? `You are doing great! Pick the right answer for each question — just ${total} to go!`
      : remaining === 0
        ? `Boom! All ${total} answers locked in — tap Analyze My Performance to reveal your score & XP!`
        : remaining <= 5
          ? `Final stretch bro! Just ${remaining} left — report & XP reward ready hone hi wala hai!`
          : `You are doing great — just ${remaining} left!`;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        {/* Engaging Sketch-Inspired Hero Banner */}
        <div className="bg-gradient-to-br from-blue-50 via-emerald-50/70 to-amber-50/80 dark:from-slate-900 dark:via-blue-950/40 dark:to-emerald-950/30 p-6 sm:p-8 border-b border-slate-200/80 dark:border-slate-800 space-y-5">
          <div className="flex flex-col md:flex-row items-center gap-6">
            <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0">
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
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <Sparkles className="w-4 h-4" />
                Thank You! You Have Submitted Your Test
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-tight">
                Now Give Me the Answer Key — Let&rsquo;s Expose the Score!
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Select right answers below to unlock your{' '}
                <strong className="text-slate-900 dark:text-white">
                  total time, per-question speed, right vs wrong map
                </strong>{' '}
                &amp; net marks.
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Select Only Right Answer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pick A, B, C, or D — switch view anytime.
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {(
                [
                  { id: 'dropdown', label: 'Dropdown (1 [▾])' },
                  { id: 'bubbles', label: 'Tap A/B/C/D' },
                  { id: 'paste', label: 'Paste 1-A, 2-C' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInputMode(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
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
                        className={`w-full appearance-none pl-3 pr-7 py-1.5 rounded-lg border font-mono text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer ${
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
                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 w-9">
                    Q.{idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleBubbleClick(idx, opt)}
                        className={`w-8 h-8 rounded-lg font-mono text-xs font-bold transition-colors cursor-pointer ${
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

          <div className="rounded-2xl border-2 border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                {encouragementText}
              </p>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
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
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Cancel &amp; Upload Later
            </button>

            <button
              type="button"
              disabled={filledCount === 0}
              onClick={() => onSaveAnswerKey(bubbles)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-extrabold hover:bg-emerald-700 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              Analyze My Performance &amp; Save Score
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
