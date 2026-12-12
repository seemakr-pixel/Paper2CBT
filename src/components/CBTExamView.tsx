import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  LayoutGrid,
  Moon,
  PenTool,
  RotateCcw,
  RotateCw,
  Send,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clearActiveExamDraft,
  saveActiveExamDraft,
  type ActiveExamDraft,
} from '../lib/localStore';
import { formatDuration } from '../lib/scoring';
import type { AnswerOption, QuestionSlide, TestConfig } from '../types';

interface CBTExamViewProps {
  config: TestConfig;
  slides: QuestionSlide[];
  initialDraft?: Partial<ActiveExamDraft>;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSubmitExam: (payload: {
    answers: AnswerOption[];
    markedForReview: boolean[];
    timePerQuestionSec: number[];
    totalTimeSec: number;
  }) => void;
  onExitExam: () => void;
}

const OPTIONS: Array<{ key: 'A' | 'B' | 'C' | 'D'; label: string; indexNum: number }> = [
  { key: 'A', label: 'A', indexNum: 1 },
  { key: 'B', label: 'B', indexNum: 2 },
  { key: 'C', label: 'C', indexNum: 3 },
  { key: 'D', label: 'D', indexNum: 4 },
];

function playGentleLowTimeChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 450);
  } catch {
    // Silent fallback if browser blocks Web Audio
  }
}

export const CBTExamView: React.FC<CBTExamViewProps> = ({
  config,
  slides,
  initialDraft,
  theme,
  onToggleTheme,
  onSubmitExam,
  onExitExam,
}) => {
  const total = slides.length;
  const sections = config.sections && config.sections.length > 0 ? config.sections : [];

  const [currentIndex, setCurrentIndex] = useState(() => {
    const idx = initialDraft?.currentIndex ?? 0;
    return Math.max(0, Math.min(Math.max(0, total - 1), idx));
  });
  const [answers, setAnswers] = useState<AnswerOption[]>(() =>
    initialDraft?.answers && initialDraft.answers.length === total
      ? [...initialDraft.answers]
      : Array.from({ length: total }, () => '')
  );
  const [markedForReview, setMarkedForReview] = useState<boolean[]>(() =>
    initialDraft?.markedForReview && initialDraft.markedForReview.length === total
      ? [...initialDraft.markedForReview]
      : Array.from({ length: total }, () => false)
  );
  const [timePerQuestionSec, setTimePerQuestionSec] = useState<number[]>(() =>
    initialDraft?.timePerQuestionSec && initialDraft.timePerQuestionSec.length === total
      ? [...initialDraft.timePerQuestionSec]
      : Array.from({ length: total }, () => 0)
  );
  const [remainingSec, setRemainingSec] = useState<number>(() =>
    typeof initialDraft?.remainingSec === 'number' && initialDraft.remainingSec > 0
      ? initialDraft.remainingSec
      : config.durationMinutes * 60
  );

  // Vision-friendly zoom (50%..250%) + Landscape/Portrait layout switcher
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [orientationMode, setOrientationMode] = useState<'portrait' | 'landscape'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'landscape' : 'portrait'
  );

  // Fullscreen Question Palette Drawer & Section / Status Filters
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteFilter, setPaletteFilter] = useState<'all' | 'marked' | 'unattended'>('all');
  const [paletteSectionId, setPaletteSectionId] = useState<string>('all');

  // Optional Mini Rough Sheet Overlay Canvas
  const [scratchOpen, setScratchOpen] = useState(false);
  const [scratchTool, setScratchTool] = useState<'pen' | 'eraser'>('pen');
  const scratchCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);

  // Clean Submit & Safe Exit Confirmation Modals + Low-Time Banner
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [timeAlert, setTimeAlert] = useState<string | null>(null);
  const shown5MinRef = useRef(false);
  const shown1MinRef = useRef(false);

  const slideScrollRef = useRef<HTMLDivElement>(null);
  const stripItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const submittedRef = useRef(false);
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const markedRef = useRef(markedForReview);
  markedRef.current = markedForReview;
  const timeRef = useRef(timePerQuestionSec);
  timeRef.current = timePerQuestionSec;
  const remainingRef = useRef(remainingSec);
  remainingRef.current = remainingSec;

  const buildDraftSnapshot = (): ActiveExamDraft => ({
    config,
    currentIndex: currentIndexRef.current,
    answers: answersRef.current,
    markedForReview: markedRef.current,
    timePerQuestionSec: timeRef.current,
    remainingSec: remainingRef.current,
    savedAtMs: Date.now(),
  });

  const finishExam = () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    void clearActiveExamDraft();
    const totalUsed = Math.max(0, config.durationMinutes * 60 - remainingRef.current);
    onSubmitExam({
      answers: answersRef.current,
      markedForReview: markedRef.current,
      timePerQuestionSec: timeRef.current,
      totalTimeSec: totalUsed,
    });
  };

  // Save slides once on mount and auto-save live progress every 4s
  useEffect(() => {
    void saveActiveExamDraft(buildDraftSnapshot(), slides);
    const saveTimer = window.setInterval(() => {
      if (!submittedRef.current) {
        void saveActiveExamDraft(buildDraftSnapshot());
      }
    }, 4000);
    return () => window.clearInterval(saveTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Also persist immediately on navigation or option change
  useEffect(() => {
    if (!submittedRef.current) {
      void saveActiveExamDraft(buildDraftSnapshot());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, answers, markedForReview]);

  // Main 1-second exam countdown + active question timer + low-time alerts
  useEffect(() => {
    const interval = window.setInterval(() => {
      setTimePerQuestionSec((prev) => {
        const next = [...prev];
        const idx = currentIndexRef.current;
        next[idx] = (next[idx] || 0) + 1;
        return next;
      });

      setRemainingSec((prev) => {
        const nextVal = prev - 1;
        if (nextVal <= 300 && nextVal > 60 && config.durationMinutes > 5 && !shown5MinRef.current) {
          shown5MinRef.current = true;
          setTimeAlert('5 minutes left — start reviewing marked questions.');
          playGentleLowTimeChime();
        }
        if (nextVal <= 60 && nextVal > 0 && config.durationMinutes > 1 && !shown1MinRef.current) {
          shown1MinRef.current = true;
          setTimeAlert('Final 60 seconds remaining! Wrap up your choices.');
          playGentleLowTimeChime();
        }
        if (prev <= 1) {
          window.clearInterval(interval);
          window.setTimeout(() => finishExam(), 0);
          return 0;
        }
        return nextVal;
      });
    }, 1000);

    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-center active question button in horizontal top strip & reset scroll
  useEffect(() => {
    slideScrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    const btn = stripItemRefs.current[currentIndex];
    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [currentIndex]);

  // Keyboard shortcuts (ArrowLeft, ArrowRight, A-D)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (confirmSubmit || confirmExit || paletteOpen) return;
      if (e.key === 'ArrowRight') {
        setCurrentIndex((i) => Math.min(total - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (['a', 'b', 'c', 'd', 'A', 'B', 'C', 'D'].includes(e.key)) {
        const opt = e.key.toUpperCase() as AnswerOption;
        const idx = currentIndexRef.current;
        setAnswers((prev) => prev.map((v, i) => (i === idx ? opt : v)));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [total, confirmSubmit, confirmExit, paletteOpen]);

  // Resize & initialize Rough Sheet canvas cleanly when toggled on
  useEffect(() => {
    if (!scratchOpen) return;
    const canvas = scratchCanvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(rect.width));
    canvas.height = Math.max(260, Math.floor(rect.height));
  }, [scratchOpen, orientationMode]);

  const toggleOrientation = async () => {
    const next = orientationMode === 'portrait' ? 'landscape' : 'portrait';
    setOrientationMode(next);
    // Try native device orientation lock softly where browser allows; layout switches immediately either way
    try {
      const orientationApi = (
        screen as unknown as { orientation?: { lock?: (mode: string) => Promise<void> } }
      ).orientation;
      if (orientationApi?.lock) {
        if (next === 'landscape' && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen().catch(() => undefined);
        }
        await orientationApi.lock(next === 'landscape' ? 'landscape' : 'portrait').catch(() => undefined);
      }
    } catch {
      // Safe fallback handled by CSS layout mode
    }
  };

  const currentSlide = slides[currentIndex];
  const currentAnswer = answers[currentIndex];
  const isCurrentMarked = markedForReview[currentIndex];
  const currentQTime = timePerQuestionSec[currentIndex] || 0;

  const activeSectionName = useMemo(() => {
    if (currentSlide?.sectionName) return currentSlide.sectionName;
    const qNum = currentSlide?.questionNumber ?? currentIndex + 1;
    const hit = sections.find((s) => qNum >= s.startQuestion && qNum <= s.endQuestion);
    return hit?.name;
  }, [currentSlide, currentIndex, sections]);

  const selectOption = (opt: 'A' | 'B' | 'C' | 'D') => {
    setAnswers((prev) => prev.map((v, i) => (i === currentIndex ? (v === opt ? '' : opt) : v)));
  };

  const clearResponse = () => {
    setAnswers((prev) => prev.map((v, i) => (i === currentIndex ? '' : v)));
  };

  const toggleMarkForReview = () => {
    setMarkedForReview((prev) => prev.map((v, i) => (i === currentIndex ? !v : v)));
  };

  // Horizontal swipe handler on slide (only when zoom is 100% and scratchpad is closed)
  const handleSlideTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (zoomPercent > 100 || scratchOpen || e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleSlideTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || zoomPercent > 100 || scratchOpen || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0 && currentIndex < total - 1) {
        setCurrentIndex((i) => Math.min(total - 1, i + 1));
      } else if (dx > 0 && currentIndex > 0) {
        setCurrentIndex((i) => Math.max(0, i - 1));
      }
    }
  };

  const handleImageTap = () => {
    if (scratchOpen) return;
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setZoomPercent((z) => (z > 105 ? 100 : 180));
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  // Scratchpad drawing pointer handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = scratchCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleScratchDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = scratchCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    isDrawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleScratchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = scratchCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getCanvasPoint(e);
    if (scratchTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 18;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2.4;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleScratchUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDrawingRef.current && scratchCanvasRef.current) {
      scratchCanvasRef.current.releasePointerCapture(e.pointerId);
    }
    isDrawingRef.current = false;
  };

  const clearScratchCanvas = () => {
    const canvas = scratchCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  let greenCount = 0;
  let redCount = 0;
  let reviewEmptyCount = 0;
  let greyCount = 0;

  for (let i = 0; i < total; i++) {
    const hasAns = Boolean(answers[i]);
    const isMarked = Boolean(markedForReview[i]);
    if (isMarked && hasAns) greenCount++;
    else if (isMarked && !hasAns) reviewEmptyCount++;
    else if (!isMarked && hasAns) redCount++;
    else greyCount++;
  }

  const answeredCount = greenCount + redCount;
  const markedTotalCount = greenCount + reviewEmptyCount;
  const unansweredCount = greyCount + reviewEmptyCount;
  const completionPct = Math.round((answeredCount / Math.max(1, total)) * 100);

  const timerUrgency =
    remainingSec <= 60
      ? 'text-rose-600 dark:text-rose-400 font-extrabold'
      : remainingSec <= 300
        ? 'text-amber-600 dark:text-amber-400 font-extrabold'
        : 'text-slate-900 dark:text-white font-bold';

  const getPaletteButtonStyle = (idx: number, isCurrent: boolean) => {
    const hasAns = Boolean(answers[idx]);
    const isMarked = Boolean(markedForReview[idx]);
    let colorClass =
      'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400';

    if (isMarked && hasAns) {
      colorClass = 'bg-emerald-500 border border-emerald-600 text-white';
    } else if (isMarked && !hasAns) {
      colorClass = 'bg-amber-500 border border-amber-600 text-white';
    } else if (!isMarked && hasAns) {
      colorClass = 'bg-rose-500 border border-rose-600 text-white';
    }

    return `${colorClass} ${
      isCurrent ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900' : ''
    }`;
  };

  const visiblePaletteIndices = slides
    .map((_, idx) => idx)
    .filter((idx) => {
      if (paletteSectionId !== 'all') {
        const sec = sections.find((s) => s.id === paletteSectionId);
        const qNum = slides[idx].questionNumber;
        if (sec && (qNum < sec.startQuestion || qNum > sec.endQuestion)) return false;
      }
      if (paletteFilter === 'marked') return Boolean(markedForReview[idx]);
      if (paletteFilter === 'unattended') return !answers[idx] && !markedForReview[idx];
      return true;
    });

  const isLandscape = orientationMode === 'landscape';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Ultra-Clean Compact Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              aria-label="Exit test"
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {config.testTitle}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeSectionName ? `${activeSectionName} · ` : ''}
                Q.{currentIndex + 1}/{total}
              </p>
            </div>
          </div>

          {/* Center-Right Timer + Orientation + Theme + Top-Right Submit */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs sm:text-sm tabular-nums ${timerUrgency}`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{formatDuration(remainingSec)}</span>
            </div>

            <button
              type="button"
              onClick={toggleOrientation}
              title={`Switch to ${isLandscape ? 'Portrait' : 'Landscape'} view`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isLandscape ? 'Landscape' : 'Portrait'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle Dark Mode"
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              className="px-3 sm:px-4 py-2 rounded-lg border border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-500 hover:bg-blue-600 hover:text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Submit
            </button>
          </div>
        </div>

        {/* Sleek Live Progress Line */}
        <div className="h-0.5 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-blue-600 transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </header>

      {/* Direct Section Switcher + PW-Style Horizontal Question Number Strip */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {sections.length > 0 && (
          <div className="max-w-7xl mx-auto px-3 sm:px-5 pt-2 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {sections.map((sec) => {
              const currentQNum = currentSlide?.questionNumber ?? currentIndex + 1;
              const isActiveSec =
                currentQNum >= sec.startQuestion && currentQNum <= sec.endQuestion;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() =>
                    setCurrentIndex(
                      Math.min(total - 1, Math.max(0, sec.startQuestion - 1))
                    )
                  }
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    isActiveSec
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                  }`}
                >
                  {sec.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2 flex items-center gap-2">
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-0.5">
            {slides.map((s, idx) => {
              const isMarked = Boolean(markedForReview[idx]);
              const hasAns = Boolean(answers[idx]);
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={idx}
                  ref={(el) => {
                    stripItemRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`min-w-[38px] h-9 px-2 rounded-lg font-mono text-xs font-bold flex items-center justify-center gap-0.5 shrink-0 transition-transform cursor-pointer ${getPaletteButtonStyle(
                    idx,
                    isCurrent
                  )}`}
                >
                  <span>{s.questionNumber}</span>
                  {isMarked && !hasAns && <span className="text-[12px] font-extrabold">¿</span>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open full question palette"
            className="w-10 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-blue-500 shrink-0 cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Subtle Low-Time Alert Banner */}
      {timeAlert && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/70 px-4 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              {timeAlert}
            </span>
            <button
              type="button"
              onClick={() => setTimeAlert(null)}
              aria-label="Dismiss time alert"
              className="p-1 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Clean CBT Stage: Portrait (half-screen question + stacked PW options) OR Landscape split */}
      <main
        className={`flex-1 max-w-7xl w-full mx-auto px-2.5 py-2.5 sm:p-5 ${
          isLandscape
            ? 'grid grid-cols-12 gap-4 items-start'
            : 'flex flex-col gap-3 pb-24'
        }`}
      >
        {/* Question Slide Card — occupies ~45-50% viewport cleanly on mobile */}
        <section
          className={`${
            isLandscape ? 'col-span-7' : 'w-full'
          } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col shadow-xs`}
        >
          {/* Compact Single-Row Slide Toolbar (never wraps on 360px phones) */}
          <div className="px-3 sm:px-4 h-11 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-900 shrink-0">
            <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm">
              <span className="px-2 py-0.5 rounded-md bg-slate-800 dark:bg-slate-700 text-white font-mono font-bold shrink-0">
                Q.{currentSlide?.questionNumber ?? currentIndex + 1}
              </span>
              {activeSectionName && (
                <span className="font-semibold text-blue-600 dark:text-blue-400 truncate max-w-[85px] sm:max-w-[170px]">
                  {activeSectionName}
                </span>
              )}
              <span className="font-mono text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {formatDuration(currentQTime)}
              </span>
              {currentAnswer && (
                <span className="hidden xs:inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {currentAnswer}
                </span>
              )}
            </div>

            {/* Compact Single-Line Zoom & Rough Controls */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(70, z - 20))}
                aria-label="Zoom out question"
                className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPercent(100)}
                title="Reset zoom to 100%"
                className="px-1.5 h-7 rounded-md text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-0.5 tabular-nums"
              >
                {zoomPercent}%
                {zoomPercent !== 100 && <RotateCcw className="w-2.5 h-2.5" />}
              </button>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(260, z + 20))}
                aria-label="Zoom in question"
                className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => (z >= 180 ? 100 : 200))}
                title="Quick 2x Vision Zoom"
                className={`px-2 h-7 rounded-md border text-[11px] font-bold cursor-pointer transition-colors ${
                  zoomPercent >= 180
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                }`}
              >
                2x
              </button>

              <button
                type="button"
                onClick={() => setScratchOpen((s) => !s)}
                title="Toggle Rough Sheet"
                aria-label="Toggle Rough Sheet"
                className={`inline-flex items-center gap-1 px-2 h-7 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                  scratchOpen
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                }`}
              >
                <PenTool className="w-3 h-3" />
                <span className="hidden sm:inline">Rough</span>
              </button>
            </div>
          </div>

          {/* Spacious White Paper Question Stage (Half-Screen Presence on Mobile) */}
          <div className="relative bg-white flex-1 flex flex-col">
            <div
              ref={slideScrollRef}
              onTouchStart={handleSlideTouchStart}
              onTouchEnd={handleSlideTouchEnd}
              onClick={handleImageTap}
              className={`px-2.5 py-4 sm:p-5 overflow-auto flex-1 ${
                zoomPercent <= 100 ? 'flex items-center justify-center' : 'block'
              } ${
                isLandscape
                  ? 'min-h-[60vh] max-h-[72vh]'
                  : 'min-h-[42dvh] sm:min-h-[46vh] max-h-[55dvh]'
              }`}
            >
              {currentSlide ? (
                <img
                  src={currentSlide.imageDataUrl}
                  alt={`Question ${currentIndex + 1}`}
                  referrerPolicy="no-referrer"
                  style={{ width: `${zoomPercent}%` }}
                  className="max-w-none mx-auto object-contain select-none"
                />
              ) : (
                <div className="py-12 text-center text-sm text-slate-500">
                  Question slide not available.
                </div>
              )}
            </div>

            {/* Translucent Rough Work Scratchpad Overlay */}
            {scratchOpen && (
              <div className="absolute inset-0 z-10 bg-amber-50/45 dark:bg-slate-900/45 flex flex-col">
                <div className="flex items-center justify-between px-3 py-1.5 bg-white/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-700 text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Rough Sheet (draw over question)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setScratchTool('pen')}
                      className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                        scratchTool === 'pen'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Pen
                    </button>
                    <button
                      type="button"
                      onClick={() => setScratchTool('eraser')}
                      className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                        scratchTool === 'eraser'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Eraser
                    </button>
                    <button
                      type="button"
                      onClick={clearScratchCanvas}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setScratchOpen(false)}
                      className="px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-700 text-white font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
                <canvas
                  ref={scratchCanvasRef}
                  onPointerDown={handleScratchDown}
                  onPointerMove={handleScratchMove}
                  onPointerUp={handleScratchUp}
                  className="flex-1 w-full h-full touch-none cursor-crosshair"
                />
              </div>
            )}
          </div>
        </section>

        {/* Unmistakable Mark for Review + Clear + PW-Style Stacked Options Panel */}
        <section
          className={`${
            isLandscape ? 'col-span-5 sticky top-32' : 'w-full'
          } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-3`}
        >
          {/* Clear Action Row: Mark for Review & Clear Answer */}
          <div className="flex items-center justify-between gap-2 pb-1">
            <button
              type="button"
              onClick={toggleMarkForReview}
              className={`min-h-[42px] px-3.5 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                isCurrentMarked
                  ? currentAnswer
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                    : 'border-amber-500 bg-amber-500 text-white shadow-xs'
                  : 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50'
              }`}
            >
              <Bookmark className={`w-4 h-4 shrink-0 ${isCurrentMarked ? 'fill-current' : ''}`} />
              <span>
                {isCurrentMarked
                  ? currentAnswer
                    ? 'Marked & Answered'
                    : 'Marked for Review'
                  : 'Mark for Review'}
              </span>
            </button>

            <button
              type="button"
              onClick={clearResponse}
              disabled={!currentAnswer}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Eraser className="w-4 h-4 shrink-0" />
              <span>Clear</span>
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
            <span className="font-medium">Select Option (tap again to unselect)</span>
            <span className="hidden sm:inline font-mono">Keys: A–D · ← / →</span>
          </div>

          {/* PW / DeltaStudy Clean Stacked Option Rows (eliminates empty screen void) */}
          <div className={isLandscape ? 'space-y-2.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
            {OPTIONS.map((opt) => {
              const selected = currentAnswer === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => selectOption(opt.key)}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border font-semibold text-sm sm:text-base flex items-center justify-between transition-colors active:scale-[0.99] cursor-pointer ${
                    selected
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-7 text-center font-mono text-sm font-bold border-r pr-2.5 ${
                        selected
                          ? 'border-blue-400 text-blue-100'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.indexNum}
                    </span>
                    <span className="font-bold tracking-wide">Option {opt.label}</span>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selected ? 'border-white bg-white' : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {selected && <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />}
                  </span>
                </button>
              );
            })}
          </div>

          {/* In Landscape Mode, keep Prev / Save & Next right inside the right panel */}
          {isLandscape && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center justify-center gap-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Prev
                </button>
                {currentIndex < total - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((i) => Math.min(total - 1, i + 1))}
                    className="inline-flex items-center justify-center gap-1 px-4 py-3 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 cursor-pointer"
                  >
                    Save &amp; Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmit(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Submit
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Sticky Bottom Navigation Bar (Portrait Mode — Clean, Spacious, Zero Clutter) */}
      {!isLandscape && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 py-2.5">
          <div className="max-w-4xl mx-auto grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>

            {currentIndex < total - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(total - 1, i + 1))}
                className="min-h-[46px] px-4 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-[0.99] transition-transform"
              >
                Save &amp; Next
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmSubmit(true)}
                className="min-h-[46px] px-4 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Submit Test
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen PW-Style Color-Coded Question Palette Drawer (⊞) */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 bg-white dark:bg-slate-950 flex flex-col">
          <div className="px-4 sm:px-6 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Question Palette ({answeredCount}/{total} Answered)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setPaletteOpen(false)}
              aria-label="Close palette"
              className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto max-w-4xl w-full mx-auto p-4 sm:p-6 space-y-5">
            {/* Exact Rule #6 4-Color Legend */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-emerald-500 text-white font-mono font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {greenCount}
                </span>
                <span>Marked &amp; Ans</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-rose-500 text-white font-mono font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {redCount}
                </span>
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-amber-500 text-white font-mono font-bold flex items-center justify-center shrink-0">
                  ¿
                </span>
                <span>Review ({reviewEmptyCount})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-mono font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {greyCount}
                </span>
                <span>Unattended</span>
              </div>
            </div>

            {/* Filters (Status + Section tabs if paper has sections) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                {(
                  [
                    { id: 'all', label: `All (${total})` },
                    { id: 'marked', label: `Marked (${markedTotalCount})` },
                    { id: 'unattended', label: `Left (${greyCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPaletteFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                      paletteFilter === f.id
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {sections.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setPaletteSectionId('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                      paletteSectionId === 'all'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    All Sections
                  </button>
                  {sections.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setPaletteSectionId(sec.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                        paletteSectionId === sec.id
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {sec.name} ({sec.startQuestion}-{sec.endQuestion})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Number Grid */}
            <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2.5">
              {visiblePaletteIndices.map((idx) => {
                const s = slides[idx];
                const hasAns = Boolean(answers[idx]);
                const isMarked = Boolean(markedForReview[idx]);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setPaletteOpen(false);
                    }}
                    className={`h-11 rounded-xl font-mono text-sm font-bold flex items-center justify-center gap-0.5 cursor-pointer ${getPaletteButtonStyle(
                      idx,
                      idx === currentIndex
                    )}`}
                  >
                    <span>{s.questionNumber}</span>
                    {isMarked && !hasAns && <span className="text-[13px] font-extrabold">¿</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 border-t border-slate-200 dark:border-slate-800 max-w-4xl w-full mx-auto">
            <button
              type="button"
              onClick={() => {
                setPaletteOpen(false);
                setConfirmSubmit(true);
              }}
              className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 cursor-pointer"
            >
              Submit Test
            </button>
          </div>
        </div>
      )}

      {/* PW-Style Structured Submit Confirmation Card */}
      {confirmSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Submit Test
              </h3>
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                aria-label="Close confirmation"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 text-center">
              Are you sure you want to submit your paper?
            </p>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 divide-y divide-slate-200/70 dark:divide-slate-700/70 text-sm">
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-600 dark:text-slate-300">Total Questions</span>
                <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {total}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-600 dark:text-slate-300">Answered</span>
                <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {answeredCount}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-600 dark:text-slate-300">Marked for Review</span>
                <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                  {markedTotalCount}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-600 dark:text-slate-300">Not Answered</span>
                <span className="font-mono font-extrabold text-slate-700 dark:text-slate-200 tabular-nums">
                  {unansweredCount}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                className="py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={finishExam}
                className="py-3 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 cursor-pointer"
              >
                Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Exit Confirmation Modal */}
      {confirmExit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Pause or Exit Exam?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                aria-label="Close exit dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              You have answered{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {answeredCount}/{total}
              </strong>{' '}
              questions. Save your progress to continue later, or discard this session.
            </p>
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await saveActiveExamDraft(buildDraftSnapshot(), slides);
                  setConfirmExit(false);
                  onExitExam();
                }}
                className="w-full py-3 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 cursor-pointer"
              >
                Save Draft &amp; Exit
              </button>
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="w-full py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Continue Exam
              </button>
              <button
                type="button"
                onClick={async () => {
                  submittedRef.current = true;
                  await clearActiveExamDraft();
                  setConfirmExit(false);
                  onExitExam();
                }}
                className="w-full py-2.5 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                Discard Test
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
