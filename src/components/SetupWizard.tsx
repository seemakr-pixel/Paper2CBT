import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  FileCheck2,
  FileUp,
  Globe,
  Layers,
  Loader2,
  Lock,
  MousePointerClick,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Split,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { extractAnswerKeyFromPdfFile } from '../lib/answerKeyExtractor';
import {
  processPdfToQuestionSlides,
  stitchPartsIntoSingleImage,
  type DetectionProgress,
  type RenderedPage,
} from '../lib/pdfProcessor';
import { formatAnswerKeyString, parseAnswerKeyInput } from '../lib/scoring';
import { pickFreshSessionQuotes, type QuoteDrop } from '../data/quotesAndDrops';
import type { ActiveExamDraft } from '../lib/localStore';
import type {
  AnswerOption,
  ExamSection,
  ExamStream,
  NormalizedBox,
  QuestionSlide,
  TestConfig,
} from '../types';
import { AnimatedQuoteDeck } from './AnimatedQuoteDeck';
import { EXAM_STREAMS, StreamLogo } from './StreamLogo';

export interface PublishPublicTestPayload {
  testTitle: string;
  stream: ExamStream;
  institution: string;
  publishedBy: string;
  bestFor: string;
  durationMinutes: number;
  marksCorrect: number;
  marksNegative: number;
  sections?: ExamSection[];
  slides: QuestionSlide[];
  answerKey: AnswerOption[];
}

interface SetupWizardProps {
  streakDays?: number;
  streakAtRisk?: boolean;
  streakFreezes?: number;
  rankLevel?: number;
  unlockedBadgesCount?: number;
  activeDraft?: ActiveExamDraft | null;
  isSignedIn?: boolean;
  currentUsername?: string;
  isVerifiedAdmin?: boolean;
  isPendingAdmin?: boolean;
  adminPublishMode?: boolean;
  onExitAdminMode?: () => void;
  onVerifyAdminPrompt?: () => void;
  onRequireSignIn?: () => void;
  onRequireUsername?: () => void;
  onPublishPublicTest?: (payload: PublishPublicTestPayload) => Promise<void>;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
  onOpenPlanner?: () => void;
  onOpenBadges?: () => void;
  onStartExam: (config: TestConfig, slides: QuestionSlide[]) => void;
}

const PRESETS = [
  { label: 'JEE Mains (+4 / -1)', totalQuestions: 75, durationMinutes: 180, marksCorrect: 4, marksNegative: 1 },
  { label: 'NEET (+4 / -1)', totalQuestions: 180, durationMinutes: 200, marksCorrect: 4, marksNegative: 1 },
  { label: 'SSC / Board (+1 / -0.25)', totalQuestions: 50, durationMinutes: 60, marksCorrect: 1, marksNegative: 0.25 },
  { label: 'Class 7-10 Practice (+1 / 0)', totalQuestions: 30, durationMinutes: 45, marksCorrect: 1, marksNegative: 0 },
];

interface DraftCropPart {
  pageNumber: number;
  box: NormalizedBox;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  streakDays = 0,
  streakAtRisk = false,
  streakFreezes = 0,
  rankLevel = 1,
  unlockedBadgesCount = 0,
  activeDraft = null,
  isSignedIn = false,
  currentUsername,
  isVerifiedAdmin = false,
  isPendingAdmin = false,
  adminPublishMode = false,
  onExitAdminMode,
  onVerifyAdminPrompt,
  onRequireSignIn,
  onRequireUsername,
  onPublishPublicTest,
  onResumeDraft,
  onDiscardDraft,
  onOpenPlanner,
  onOpenBadges,
  onStartExam,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [step, setStep] = useState<'config' | 'upload' | 'review'>('config');

  // Step 1: Test configuration options FIRST
  const [testTitle, setTestTitle] = useState('Mock Test #1');
  const [totalQuestions, setTotalQuestions] = useState(30);
  const [hasCustomQuestionCount, setHasCustomQuestionCount] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [marksCorrect, setMarksCorrect] = useState(4);
  const [marksNegative, setMarksNegative] = useState(1);

  // Step 2 & 3: PDF processing, cropped slides & smart detected sections/key
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pdfFileName, setPdfFileName] = useState('');
  const [preferAI, setPreferAI] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<DetectionProgress | null>(null);
  const [loadingQuotes, setLoadingQuotes] = useState<QuoteDrop[]>([]);
  const [prepChecks, setPrepChecks] = useState<{ water: boolean; dnd: boolean; breathe: boolean }>({
    water: false,
    dnd: false,
    breathe: false,
  });
  const [errorMessage, setErrorMessage] = useState('');
  const [warningMessage, setWarningMessage] = useState('');
  const [stitchedCount, setStitchedCount] = useState(0);
  const [skippedPages, setSkippedPages] = useState<number[]>([]);
  const [pages, setPages] = useState<RenderedPage[]>([]);
  const [slides, setSlides] = useState<QuestionSlide[]>([]);
  const [detectedAnswerKey, setDetectedAnswerKey] = useState<AnswerOption[] | undefined>(undefined);

  // Detected Sections confirmation state
  const [sectionsEnabled, setSectionsEnabled] = useState(false);
  const [sectionsConfirmed, setSectionsConfirmed] = useState(false);
  const [sectionsAutoDetected, setSectionsAutoDetected] = useState(false);
  const [sections, setSections] = useState<ExamSection[]>([]);

  // Visual Add Slide Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTargetQNum, setAddTargetQNum] = useState<number>(1);
  const [addSelectedPageNum, setAddSelectedPageNum] = useState<number>(1);

  // Minimalistic Multi-page Crop Adjuster Modal state
  const [cropSession, setCropSession] = useState<{
    mode: 'edit' | 'insert';
    slideIdx: number;
    parts: DraftCropPart[];
    activePartIdx: number;
  } | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [savingCrop, setSavingCrop] = useState(false);

  // Admin Public Test Publish Modal State
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [pubTitle, setPubTitle] = useState('');
  const [pubStream, setPubStream] = useState<ExamStream>('JEE');
  const [pubInstitution, setPubInstitution] = useState('');
  const [pubBy, setPubBy] = useState('Admin');
  const [pubBestFor, setPubBestFor] = useState('');
  const [pubKeyText, setPubKeyText] = useState('');
  const [pubPublishing, setPubPublishing] = useState(false);
  const [pubExtractingPdf, setPubExtractingPdf] = useState(false);
  const [pubError, setPubError] = useState('');
  const pubKeyPdfRef = useRef<HTMLInputElement>(null);

  const previewScrollRef = useRef<HTMLDivElement>(null);
  const cropImageContainerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setTotalQuestions(p.totalQuestions);
    setHasCustomQuestionCount(true);
    setDurationMinutes(p.durationMinutes);
    setMarksCorrect(p.marksCorrect);
    setMarksNegative(p.marksNegative);
  };

  const handleFileSelected = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMessage('Please upload a PDF (.pdf) file only.');
      return;
    }

    setErrorMessage('');
    setWarningMessage('');
    setStitchedCount(0);
    setSkippedPages([]);
    setDetectedAnswerKey(undefined);
    setPrepChecks({ water: false, dnd: false, breathe: false });
    setLoadingQuotes(pickFreshSessionQuotes('loading', 8));
    setPdfFileName(file.name);
    if (!testTitle || testTitle === 'Mock Test #1') {
      setTestTitle(file.name.replace(/\.pdf$/i, '').slice(0, 80));
    }
    setProcessing(true);

    try {
      const result = await processPdfToQuestionSlides(
        file,
        totalQuestions,
        preferAI,
        (p) => setProgress(p)
      );
      setPages(result.pages);
      setSlides(result.slides);
      if (!hasCustomQuestionCount && result.slides.length > 0) {
        setTotalQuestions(result.slides.length);
      }
      setStitchedCount(result.stitchedCount);
      setSkippedPages(result.skippedNonQuestionPages);
      setDetectedAnswerKey(result.detectedAnswerKey);

      if (result.detectedSections.length >= 2) {
        setSections(result.detectedSections);
        setSectionsEnabled(true);
        setSectionsAutoDetected(true);
        setSectionsConfirmed(false);
      } else {
        setSections([]);
        setSectionsEnabled(false);
        setSectionsAutoDetected(false);
        setSectionsConfirmed(false);
      }

      if (result.aiWarning) {
        setWarningMessage(result.aiWarning);
      }
      if (result.slides.length === 0) {
        setErrorMessage('No questions could be extracted from this PDF. Try adding slides manually.');
      } else {
        setStep('review');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to process PDF.');
    } finally {
      setProcessing(false);
    }
  };

  const openCropEditor = (idx: number) => {
    const s = slides[idx];
    if (!s) return;
    const initialParts: DraftCropPart[] =
      s.parts && s.parts.length > 0
        ? s.parts.map((p) => ({ pageNumber: p.pageNumber, box: { ...p.box } }))
        : [{ pageNumber: s.pageNumber, box: { ...s.box } }];
    setDrawMode(false);
    setCropSession({
      mode: 'edit',
      slideIdx: idx,
      parts: initialParts,
      activePartIdx: 0,
    });
  };

  const openAddSlideModal = () => {
    if (pages.length === 0) return;
    setAddTargetQNum(slides.length + 1);
    const lastSlide = slides[slides.length - 1];
    setAddSelectedPageNum(lastSlide?.pageNumber ?? pages[0].pageNumber);
    setAddModalOpen(true);
  };

  const launchInsertCropper = (pageOverride?: number) => {
    const clampedPos = Math.max(0, Math.min(slides.length, addTargetQNum - 1));
    const chosenPage = pageOverride ?? addSelectedPageNum;
    setAddModalOpen(false);
    setDrawMode(false);
    setCropSession({
      mode: 'insert',
      slideIdx: clampedPos,
      parts: [
        {
          pageNumber: chosenPage,
          box: { ymin: 80, xmin: 20, ymax: 480, xmax: 980 },
        },
      ],
      activePartIdx: 0,
    });
  };

  const updateActivePart = (updater: (part: DraftCropPart) => DraftCropPart) => {
    setCropSession((prev) => {
      if (!prev) return prev;
      const nextParts = prev.parts.map((p, i) => (i === prev.activePartIdx ? updater(p) : p));
      return { ...prev, parts: nextParts };
    });
  };

  const setEdgeValue = (key: keyof NormalizedBox, rawVal: number) => {
    const val = Math.max(0, Math.min(1000, Math.round(rawVal)));
    updateActivePart((p) => {
      const box = { ...p.box };
      if (key === 'ymin') box.ymin = Math.min(val, box.ymax - 30);
      if (key === 'ymax') box.ymax = Math.max(val, box.ymin + 30);
      if (key === 'xmin') box.xmin = Math.min(val, box.xmax - 30);
      if (key === 'xmax') box.xmax = Math.max(val, box.xmin + 30);
      return { ...p, box };
    });
  };

  const scrollPreviewBy = (deltaY: number) => {
    previewScrollRef.current?.scrollBy({ top: deltaY, behavior: 'smooth' });
  };

  const addSecondPartToCrop = () => {
    setDrawMode(false);
    setCropSession((prev) => {
      if (!prev || prev.parts.length >= 2) return prev;
      const firstPageNum = prev.parts[0].pageNumber;
      const nextPageNum = Math.min(pages.length, firstPageNum + 1);
      const nextParts: DraftCropPart[] = [
        ...prev.parts,
        {
          pageNumber: nextPageNum,
          box: { ymin: 35, xmin: 20, ymax: 360, xmax: 980 },
        },
      ];
      return {
        ...prev,
        parts: nextParts,
        activePartIdx: 1,
      };
    });
  };

  const removeSecondPartFromCrop = () => {
    setDrawMode(false);
    setCropSession((prev) => {
      if (!prev || prev.parts.length <= 1) return prev;
      return {
        ...prev,
        parts: [prev.parts[0]],
        activePartIdx: 0,
      };
    });
  };

  const handleImagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode) return; // Never steal scroll gestures!
    const el = cropImageContainerRef.current;
    if (!el || !cropSession) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
    const ny = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
    dragStartRef.current = { x: nx, y: ny };
    el.setPointerCapture(e.pointerId);
  };

  const handleImagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode) return;
    const start = dragStartRef.current;
    const el = cropImageContainerRef.current;
    if (!start || !el || !cropSession) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
    const ny = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
    const xmin = Math.min(start.x, nx);
    const xmax = Math.max(start.x + 30, nx);
    const ymin = Math.min(start.y, ny);
    const ymax = Math.max(start.y + 30, ny);
    updateActivePart((p) => ({
      ...p,
      box: {
        ymin: Math.max(0, Math.min(970, ymin)),
        xmin: Math.max(0, Math.min(970, xmin)),
        ymax: Math.min(1000, Math.max(ymin + 30, ymax)),
        xmax: Math.min(1000, Math.max(xmin + 30, xmax)),
      },
    }));
  };

  const handleImagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current && cropImageContainerRef.current) {
      cropImageContainerRef.current.releasePointerCapture(e.pointerId);
      setDrawMode(false); // Return safely to Scroll mode after drawing box
    }
    dragStartRef.current = null;
  };

  const saveCropEdit = async () => {
    if (!cropSession) return;
    setSavingCrop(true);
    try {
      const cleanParts = cropSession.parts.map((part) => ({
        pageNumber: part.pageNumber,
        box: {
          ymin: Math.max(0, Math.min(part.box.ymin, part.box.ymax - 20)),
          xmin: Math.max(0, Math.min(part.box.xmin, part.box.xmax - 20)),
          ymax: Math.min(1000, Math.max(part.box.ymax, part.box.ymin + 20)),
          xmax: Math.min(1000, Math.max(part.box.xmax, part.box.xmin + 20)),
        },
      }));

      const stitchInputs = cleanParts
        .map((part) => {
          const pg = pages.find((p) => p.pageNumber === part.pageNumber);
          return pg ? { pageImageDataUrl: pg.imageDataUrl, box: part.box } : null;
        })
        .filter((x): x is { pageImageDataUrl: string; box: NormalizedBox } => Boolean(x));

      if (stitchInputs.length === 0) return;

      const stitchedImg = await stitchPartsIntoSingleImage(stitchInputs);

      if (cropSession.mode === 'edit') {
        setSlides((prev) =>
          prev.map((s, i) =>
            i === cropSession.slideIdx
              ? {
                  ...s,
                  pageNumber: cleanParts[0].pageNumber,
                  box: cleanParts[0].box,
                  parts: cleanParts,
                  imageDataUrl: stitchedImg,
                }
              : s
          )
        );
      } else {
        setSlides((prev) => {
          const copy = [...prev];
          const newSlide: QuestionSlide = {
            index: cropSession.slideIdx,
            questionNumber: cropSession.slideIdx + 1,
            pageNumber: cleanParts[0].pageNumber,
            box: cleanParts[0].box,
            parts: cleanParts,
            imageDataUrl: stitchedImg,
          };
          copy.splice(cropSession.slideIdx, 0, newSlide);
          return copy.map((s, i) => ({ ...s, index: i, questionNumber: i + 1 }));
        });
      }

      setCropSession(null);
    } finally {
      setSavingCrop(false);
    }
  };

  const deleteSlide = (idx: number) => {
    setSlides((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((s, i) => ({ ...s, index: i, questionNumber: i + 1 }))
    );
  };

  const updateSection = (id: string, patch: Partial<ExamSection>) => {
    setSectionsConfirmed(false);
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSection = (id: string) => {
    setSectionsConfirmed(false);
    setSections((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) setSectionsEnabled(false);
      return next;
    });
  };

  const addSectionRow = () => {
    setSectionsConfirmed(false);
    setSectionsEnabled(true);
    setSections((prev) => {
      const maxSlides = Math.max(1, Math.min(slides.length, totalQuestions));
      const lastEnd = prev[prev.length - 1]?.endQuestion ?? 0;
      const startQ = Math.min(maxSlides, lastEnd + 1);
      const endQ = Math.min(maxSlides, startQ + 19);
      return [
        ...prev,
        {
          id: `sec_${Date.now()}_${prev.length + 1}`,
          name: `Section ${prev.length + 1}`,
          startQuestion: startQ,
          endQuestion: Math.max(startQ, endQ),
        },
      ];
    });
  };

  const initializeDefaultSections = () => {
    const maxSlides = Math.max(2, Math.min(slides.length, totalQuestions));
    const mid = Math.max(1, Math.floor(maxSlides / 2));
    setSections([
      { id: 'sec_1', name: 'Section 1', startQuestion: 1, endQuestion: mid },
      { id: 'sec_2', name: 'Section 2', startQuestion: mid + 1, endQuestion: maxSlides },
    ]);
    setSectionsEnabled(true);
    setSectionsConfirmed(false);
  };

  const launchExam = () => {
    const trimmed = slides.slice(0, Math.max(1, totalQuestions));
    const maxCount = trimmed.length;
    const cleanSections: ExamSection[] = sectionsEnabled
      ? sections
          .map((s) => ({
            ...s,
            name: s.name.trim() || 'Section',
            startQuestion: Math.max(1, Math.min(maxCount, s.startQuestion)),
            endQuestion: Math.max(1, Math.min(maxCount, s.endQuestion)),
          }))
          .filter((s) => s.endQuestion >= s.startQuestion)
      : [];

    const finalSlides = trimmed.map((s, i) => {
      const qNum = i + 1;
      const matchedSection = cleanSections.find(
        (sec) => qNum >= sec.startQuestion && qNum <= sec.endQuestion
      );
      return {
        ...s,
        index: i,
        questionNumber: qNum,
        ...(matchedSection ? { sectionName: matchedSection.name } : { sectionName: undefined }),
      };
    });

    onStartExam(
      {
        testTitle: testTitle.trim() || 'Mock Test',
        pdfFileName: pdfFileName || 'question-paper.pdf',
        totalQuestions: finalSlides.length,
        durationMinutes: Math.max(1, durationMinutes),
        marksCorrect: Math.max(0, marksCorrect),
        marksNegative: Math.max(0, marksNegative),
        ...(cleanSections.length > 0 ? { sections: cleanSections } : {}),
        ...(detectedAnswerKey ? { detectedAnswerKey: detectedAnswerKey.slice(0, finalSlides.length) } : {}),
      },
      finalSlides
    );
  };

  const activeCropPart = cropSession ? cropSession.parts[cropSession.activePartIdx] : null;
  const activeCropPage = activeCropPart
    ? pages.find((p) => p.pageNumber === activeCropPart.pageNumber)
    : undefined;

  const trimmedForPublish = slides.slice(0, Math.max(1, totalQuestions));

  const getCleanSections = (): ExamSection[] => {
    const maxCount = trimmedForPublish.length;
    if (!sectionsEnabled) return [];
    return sections
      .map((s) => ({
        ...s,
        name: s.name.trim() || 'Section',
        startQuestion: Math.max(1, Math.min(maxCount, s.startQuestion)),
        endQuestion: Math.max(1, Math.min(maxCount, s.endQuestion)),
      }))
      .filter((s) => s.endQuestion >= s.startQuestion);
  };

  const openPublishPublicModal = () => {
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    if (!isVerifiedAdmin && !currentUsername) {
      onRequireUsername?.();
      return;
    }
    setPubError('');
    setPubTitle(testTitle.trim() || 'Mock Test');
    setPubBy(isVerifiedAdmin ? 'Admin' : `@${currentUsername}`);
    const inferredKey =
      detectedAnswerKey && detectedAnswerKey.some(Boolean)
        ? formatAnswerKeyString(detectedAnswerKey.slice(0, trimmedForPublish.length))
        : '';
    setPubKeyText(inferredKey);
    if (!pubBestFor.trim()) {
      setPubBestFor(
        pubStream === 'JEE'
          ? 'JEE Main & Advanced Aspirants'
          : pubStream === 'NEET'
            ? 'NEET UG Aspirants'
            : `${pubStream} Exam Aspirants`
      );
    }
    setPublishModalOpen(true);
  };

  const handlePublishPublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onPublishPublicTest || trimmedForPublish.length === 0) return;
    if (!pubTitle.trim()) {
      setPubError('Please enter a test name.');
      return;
    }
    const cleanSections = getCleanSections();
    const finalSlides = trimmedForPublish.map((s, i) => {
      const qNum = i + 1;
      const matchedSection = cleanSections.find(
        (sec) => qNum >= sec.startQuestion && qNum <= sec.endQuestion
      );
      return {
        ...s,
        index: i,
        questionNumber: qNum,
        ...(matchedSection ? { sectionName: matchedSection.name } : { sectionName: undefined }),
      };
    });
    const parsedKey = pubKeyText.trim()
      ? parseAnswerKeyInput(pubKeyText, finalSlides.length)
      : Array.from({ length: finalSlides.length }, () => '' as AnswerOption);

    const lockedPublisher = isVerifiedAdmin
      ? pubBy.trim() || 'Admin'
      : `@${currentUsername || ''}`;

    setPubPublishing(true);
    setPubError('');
    try {
      await onPublishPublicTest({
        testTitle: pubTitle.trim(),
        stream: pubStream,
        institution: pubInstitution.trim(),
        publishedBy: lockedPublisher,
        bestFor: pubBestFor.trim() || `${pubStream} Aspirants`,
        durationMinutes: Math.max(1, durationMinutes),
        marksCorrect: Math.max(0, marksCorrect),
        marksNegative: Math.max(0, marksNegative),
        ...(cleanSections.length > 0 ? { sections: cleanSections } : {}),
        slides: finalSlides,
        answerKey: parsedKey,
      });
      setPublishModalOpen(false);
    } catch (err) {
      setPubError(err instanceof Error ? err.message : 'Unable to publish public test.');
    } finally {
      setPubPublishing(false);
    }
  };

  const handlePubKeyPdf = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setPubError('Upload a valid Answer Key PDF (.pdf).');
      return;
    }
    setPubExtractingPdf(true);
    setPubError('');
    try {
      const { answerKey, count } = await extractAnswerKeyFromPdfFile(file, trimmedForPublish.length);
      if (count === 0) {
        setPubError('No clear A/B/C/D answer pairs detected in this PDF.');
      } else {
        setPubKeyText(formatAnswerKeyString(answerKey));
      }
    } catch (err) {
      setPubError(err instanceof Error ? err.message : 'Failed to extract answer key PDF.');
    } finally {
      setPubExtractingPdf(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* Compact Hero + Daily Pulse */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Turn Any PDF into a Real CBT Exam
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl">
            Set timer &amp; marking, drop your question paper PDF, and practice one cropped slide at a time.
          </p>
        </div>

        {(onOpenPlanner || onOpenBadges) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenPlanner && (
              <button
                type="button"
                onClick={onOpenPlanner}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer whitespace-nowrap active:scale-[0.97] transition-transform ${
                  streakAtRisk
                    ? 'border-orange-300 dark:border-orange-800 bg-orange-50/80 dark:bg-orange-950/35 text-orange-800 dark:text-orange-300 hover:border-orange-500'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                }`}
              >
                {streakAtRisk
                  ? `${streakDays}d Streak at Risk · Lock Today`
                  : `${streakDays}d Streak · ${streakFreezes} Shield · Planner`}
              </button>
            )}
            {onOpenBadges && (
              <button
                type="button"
                onClick={onOpenBadges}
                className="px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-bold text-amber-800 dark:text-amber-300 hover:border-amber-500 cursor-pointer whitespace-nowrap active:scale-[0.97] transition-transform"
              >
                Lv.{rankLevel} · {unlockedBadgesCount} Badges
              </button>
            )}
          </div>
        )}
      </div>

      {/* Public Test Publishing Studio Mode Banner */}
      {adminPublishMode && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/80 dark:bg-indigo-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-indigo-950 dark:text-indigo-100">
            <Globe className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              <strong>{isVerifiedAdmin ? 'Admin Public Test Studio:' : 'Community Public Test Studio:'}</strong> Upload your PDF, check crops &amp; sections, then tap{' '}
              <strong>Publish Public Test</strong> in Step 3.
            </span>
          </div>
          {onExitAdminMode && (
            <button
              type="button"
              onClick={onExitAdminMode}
              className="px-3 py-1 rounded-lg bg-white/80 dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              Exit Studio
            </button>
          )}
        </div>
      )}

      {/* Resume Unfinished Exam Draft Card */}
      {activeDraft && onResumeDraft && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/80 dark:bg-blue-950/35 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-sm font-bold text-blue-950 dark:text-blue-100 truncate">
              Resume In-Progress Exam: {activeDraft.config.testTitle}
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-300 font-mono tabular-nums">
              {activeDraft.answers.filter(Boolean).length}/{activeDraft.answers.length} answered ·{' '}
              {Math.max(1, Math.ceil(activeDraft.remainingSec / 60))}m left
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onDiscardDraft && (
              <button
                type="button"
                onClick={onDiscardDraft}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-white/80 dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
              >
                Discard
              </button>
            )}
            <button
              type="button"
              onClick={onResumeDraft}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              Resume Exam
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Clear 3-step indicator */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { id: 'config', num: '01', title: 'Exam Setup' },
          { id: 'upload', num: '02', title: 'Upload PDF' },
          { id: 'review', num: '03', title: 'Crop & Start' },
        ].map((item) => {
          const isCurrent = step === item.id;
          const isCompleted =
            (item.id === 'config' && step !== 'config') ||
            (item.id === 'upload' && step === 'review');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'config') setStep('config');
                if (item.id === 'upload') setStep('upload');
                if (item.id === 'review' && slides.length > 0) setStep('review');
              }}
              className={`flex items-center gap-2.5 px-3 sm:px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                isCurrent
                  ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : isCompleted
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="font-mono text-xs font-bold">{item.num}</span>
              <span className="text-xs sm:text-sm font-semibold truncate">{item.title}</span>
            </button>
          );
        })}
      </div>

      {/* STEP 1: TEST CONFIGURATION */}
      {step === 'config' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-8 space-y-6">
          <div className="space-y-3">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Configure Your Exam Rules
            </h2>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Test Name
              </label>
              <input
                type="text"
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
                placeholder="e.g., JEE Mains 2024 Shift 1 or Class 8 Maths"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Total Number of Questions
              </label>
              <input
                type="number"
                min={1}
                max={300}
                value={totalQuestions}
                onChange={(e) => {
                  setHasCustomQuestionCount(true);
                  setTotalQuestions(Math.max(1, Math.min(300, Number(e.target.value) || 1)));
                }}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Example: 80 questions creates 80 slides.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Exam Timer (in Minutes)
              </label>
              <input
                type="number"
                min={1}
                max={600}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Math.max(1, Math.min(600, Number(e.target.value) || 1)))}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Countdown shows in top-right corner during exam.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                Marks for Correct Answer (+)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.25"
                value={marksCorrect}
                onChange={(e) => setMarksCorrect(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-4 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/30 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-rose-700 dark:text-rose-400">
                Negative Marking for Wrong Answer (-)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.25"
                value={marksNegative}
                onChange={(e) => setMarksNegative(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/30 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter 1 for -1 deduction, 0.25 for -0.25, or 0 for no negative marking.
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => setStep('upload')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
            >
              Next: Upload PDF Paper
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: UPLOAD PDF */}
      {step === 'upload' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                Upload Question Paper PDF
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {totalQuestions} Questions · {durationMinutes} mins · +{marksCorrect} / -{marksNegative} marking
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={preferAI}
                onChange={(e) => setPreferAI(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600"
              />
              Smart AI Question Auto-Crop
            </label>
          </div>

          {!processing ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelected(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-blue-300 dark:border-blue-800 rounded-2xl bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/35 p-10 sm:p-14 text-center space-y-3 transition-colors cursor-pointer"
            >
              <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center">
                <FileUp className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Click to choose PDF or drag and drop
                </p>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Works with single-column &amp; 2-column JEE, NEET, SSC, and school exam PDFs
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                }}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-gradient-to-br from-blue-50/80 via-white to-amber-50/60 dark:from-blue-950/30 dark:via-slate-900 dark:to-slate-900 p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                {/* Animated Laser Document Scanner Graphic */}
                <div className="w-28 h-28 shrink-0 relative flex items-center justify-center rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
                  <svg viewBox="0 0 110 110" className="w-24 h-24" fill="none" aria-hidden="true">
                    <rect
                      x="18"
                      y="10"
                      width="66"
                      height="88"
                      rx="10"
                      className="fill-slate-50 dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-600"
                      strokeWidth="2"
                    />
                    <rect x="28" y="24" width="42" height="5" rx="2.5" className="fill-blue-500/80" />
                    <rect x="28" y="34" width="34" height="4" rx="2" className="fill-slate-300 dark:fill-slate-600" />
                    <rect x="28" y="49" width="46" height="5" rx="2.5" className="fill-emerald-500/80" />
                    <rect x="28" y="59" width="36" height="4" rx="2" className="fill-slate-300 dark:fill-slate-600" />
                    <rect x="28" y="74" width="38" height="5" rx="2.5" className="fill-amber-500/80" />
                    <circle cx="84" cy="82" r="16" className="fill-emerald-600" />
                    <path
                      d="M77 82L82 87L91 77"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  {!prefersReducedMotion && (
                    <motion.div
                      animate={{ y: [-40, 44, -40] }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                      className="pointer-events-none absolute inset-x-3 h-0.5 bg-gradient-to-r from-transparent via-blue-600 to-transparent shadow-sm"
                    />
                  )}
                </div>

                <div className="flex-1 w-full space-y-3 text-center sm:text-left">
                  <div className="space-y-1">
                    <p className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      {progress?.stage === 'rendering' &&
                        `Scanning PDF Pages (${progress.currentPage} of ${progress.totalPages})`}
                      {progress?.stage === 'detecting' &&
                        `Detecting Questions & Sections — Page ${progress.currentPage} of ${progress.totalPages}`}
                      {progress?.stage === 'cropping' &&
                        `Stitching ${progress.detectedCount} Crisp Slides...`}
                      {!progress && 'Booting up question scanner...'}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {progress?.detectedCount ?? 0} questions locked in
                      {progress?.stitchedCount ? ` · ${progress.stitchedCount} multi-page stitched` : ''}
                    </p>
                  </div>

                  {(() => {
                    const total = Math.max(1, progress?.totalPages || 1);
                    const pct =
                      progress?.stage === 'rendering'
                        ? Math.round((progress.currentPage / total) * 30)
                        : progress?.stage === 'detecting'
                          ? 30 + Math.round((progress.currentPage / total) * 55)
                          : progress?.stage === 'cropping'
                            ? 92
                            : progress?.stage === 'done'
                              ? 100
                              : 10;
                    return (
                      <div className="space-y-1.5">
                        <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500"
                            initial={{ width: '8%' }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.35, ease: 'easeOut' }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          <span>1. Scan Pages</span>
                          <span>2. AI Crop &amp; Sections</span>
                          <span>3. Ready ({pct}%)</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Pre-Test 3-Hour Stamina Readiness Checklist */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  3-Hour Sitting Prep:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { key: 'water', label: 'Water bottle ready' },
                      { key: 'dnd', label: 'Phone on DND' },
                      { key: 'breathe', label: 'Deep breath taken' },
                    ] as const
                  ).map((item) => {
                    const checked = prepChecks[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setPrepChecks((p) => ({ ...p, [item.key]: !p[item.key] }))
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium transition-colors cursor-pointer ${
                          checked
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Check className={`w-3.5 h-3.5 ${checked ? 'opacity-100' : 'opacity-30'}`} />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Animated, slow-paced Gen-Z Reality Checks & 3-Hour Stamina Motivation (8 fresh quotes) */}
              <AnimatedQuoteDeck quotes={loadingQuotes} holdMs={12500} variant="amber" />
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep('config')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Back
            </button>
            {slides.length > 0 && (
              <button
                type="button"
                onClick={() => setStep('review')}
                className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 cursor-pointer"
              >
                View {slides.length} Cropped Slides
              </button>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW CROPPED SLIDES & START */}
      {step === 'review' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {slides.length} Complete Question Slides Ready
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Sequential single-question slides ready
                {stitchedCount > 0 ? ` · ${stitchedCount} split cross-page question(s) stitched` : ''}
                {skippedPages.length > 0
                  ? ` · Ignored non-question/answer-key page(s): ${skippedPages.join(', ')}`
                  : ''}
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={openAddSlideModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Slide
              </button>

              {onPublishPublicTest && (
                <button
                  type="button"
                  onClick={openPublishPublicModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs sm:text-sm font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  Publish Public Test
                </button>
              )}

              {isPendingAdmin && !isVerifiedAdmin && onVerifyAdminPrompt && (
                <button
                  type="button"
                  onClick={onVerifyAdminPrompt}
                  className="inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/35 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Verify Admin Email
                </button>
              )}

              <button
                type="button"
                onClick={launchExam}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                Start Exam
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {warningMessage && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-300">
              {warningMessage}
            </div>
          )}

          {slides.length !== totalQuestions && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 text-xs sm:text-sm text-blue-800 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                Detected <strong>{slides.length}</strong> slides (target was{' '}
                <strong>{totalQuestions}</strong>). Starting the test will run{' '}
                <strong>{Math.min(slides.length, totalQuestions)}</strong> slides.
              </span>
              <button
                type="button"
                onClick={() => setTotalQuestions(slides.length)}
                className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
              >
                Use {slides.length} Questions
              </button>
            </div>
          )}

          {/* Minimalistic Smart Section Confirmation / Optional Section Divider */}
          {sectionsEnabled ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Split className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    {sectionsAutoDetected
                      ? 'Sections Found in PDF — Confirm Layout'
                      : 'Paper Sections'}
                    {sectionsConfirmed && (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        · Confirmed
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Used for quick jumps during the exam and section-wise accuracy in your final report.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!sectionsConfirmed && (
                    <button
                      type="button"
                      onClick={() => setSectionsConfirmed(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Looks Good
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSectionsEnabled(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
                  >
                    Turn Off
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  >
                    <span className="text-xs font-mono text-slate-400 w-5">{idx + 1}.</span>
                    <input
                      type="text"
                      value={sec.name}
                      onChange={(e) => updateSection(sec.id, { name: e.target.value })}
                      placeholder="Subject name"
                      className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-blue-500"
                    />
                    <div className="flex items-center gap-1 text-xs font-mono shrink-0">
                      <span className="text-slate-400">Q</span>
                      <input
                        type="number"
                        min={1}
                        max={slides.length}
                        value={sec.startQuestion}
                        onChange={(e) =>
                          updateSection(sec.id, {
                            startQuestion: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        aria-label="Section start question"
                        className="w-11 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-slate-900 dark:text-white"
                      />
                      <span className="text-slate-400">-</span>
                      <input
                        type="number"
                        min={1}
                        max={slides.length}
                        value={sec.endQuestion}
                        onChange={(e) =>
                          updateSection(sec.id, {
                            endQuestion: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        aria-label="Section end question"
                        className="w-11 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-slate-900 dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSection(sec.id)}
                      aria-label={`Remove ${sec.name}`}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addSectionRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Section
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
              <span>No multi-subject sections applied.</span>
              <button
                type="button"
                onClick={initializeDefaultSections}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Split className="w-3.5 h-3.5" />
                Divide into Sections (Optional)
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[540px] overflow-y-auto pr-1">
            {slides.map((slide, idx) => (
              <div
                key={`${slide.pageNumber}-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">
                    Q.{slide.questionNumber} ·{' '}
                    {slide.parts && slide.parts.length > 1
                      ? `Pages ${slide.parts.map((p) => p.pageNumber).join('+')}`
                      : `Page ${slide.pageNumber}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openCropEditor(idx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      Adjust Crop
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSlide(idx)}
                      aria-label={`Remove Q.${slide.questionNumber}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="rounded-lg bg-white overflow-hidden border border-slate-200 dark:border-slate-800">
                  <img
                    src={slide.imageDataUrl}
                    alt={`Question ${slide.questionNumber}`}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-48 object-contain mx-auto"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VISUAL ADD SLIDE PICKER MODAL */}
      {addModalOpen && pages.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Add New Question Slide
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select Question Number &amp; visually choose the PDF page to crop from.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  1. Question Number
                </label>
                <select
                  value={addTargetQNum}
                  onChange={(e) => setAddTargetQNum(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono font-bold text-slate-900 dark:text-white"
                >
                  {Array.from({ length: slides.length + 1 }, (_, i) => i + 1).map((qNum) => (
                    <option key={qNum} value={qNum}>
                      {qNum === slides.length + 1
                        ? `Q.${qNum} (Add at End)`
                        : `Q.${qNum} (Insert before Q.${qNum})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  2. PDF Page
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={addSelectedPageNum}
                    onChange={(e) => setAddSelectedPageNum(Number(e.target.value))}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono font-bold text-blue-600 dark:text-blue-400"
                  >
                    {pages.map((p) => (
                      <option key={p.pageNumber} value={p.pageNumber}>
                        Page {p.pageNumber} of {pages.length}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => launchInsertCropper()}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 cursor-pointer shrink-0"
                  >
                    Crop Page →
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Visual Page Preview — Tap any page to select:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {pages.map((pg) => {
                  const selected = pg.pageNumber === addSelectedPageNum;
                  return (
                    <button
                      key={pg.pageNumber}
                      type="button"
                      onClick={() => setAddSelectedPageNum(pg.pageNumber)}
                      onDoubleClick={() => {
                        setAddSelectedPageNum(pg.pageNumber);
                        launchInsertCropper(pg.pageNumber);
                      }}
                      className={`rounded-xl border-2 p-2 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-blue-400'
                      }`}
                    >
                      <div className="aspect-[3/4] rounded-lg overflow-hidden bg-white border border-slate-200 dark:border-slate-800 mb-1.5">
                        <img
                          src={pg.imageDataUrl}
                          alt={`PDF Page ${pg.pageNumber}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                      <span
                        className={`block text-center text-xs font-mono font-bold ${
                          selected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Page {pg.pageNumber}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MINIMALISTIC MULTI-PAGE CROP MODAL (Safe Scroll by default + Dedicated Scroll Buttons + Calm Stepper Controls) */}
      {cropSession && activeCropPart && activeCropPage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-5xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 max-h-[94vh] flex flex-col">
            {/* Compact Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {cropSession.mode === 'edit'
                    ? `Adjust Crop — Q.${cropSession.slideIdx + 1}`
                    : `New Slide — Q.${cropSession.slideIdx + 1}`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Scroll safely with the buttons or switch pages cleanly. Use sliders or Draw Box to adjust.
                </p>
              </div>

              {/* Part Switcher & Page Switcher */}
              <div className="flex flex-wrap items-center gap-2">
                {cropSession.parts.map((part, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setDrawMode(false);
                      setCropSession((prev) => (prev ? { ...prev, activePartIdx: idx } : prev));
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      cropSession.activePartIdx === idx
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Part {idx + 1} · P.{part.pageNumber}
                  </button>
                ))}

                {cropSession.parts.length === 1 ? (
                  <button
                    type="button"
                    onClick={addSecondPartToCrop}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    + Add Next Page
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={removeSecondPartFromCrop}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 cursor-pointer"
                  >
                    Remove Part 2
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCropSession(null)}
                  aria-label="Close cropper"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Two-Column Clean Workspace */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start overflow-y-auto pr-1">
              {/* Left: Page Preview + Visible Scroll Controls */}
              <div className="md:col-span-7 space-y-2.5">
                {/* Page Navigation & Scroll Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeCropPart.pageNumber <= 1}
                      onClick={() =>
                        updateActivePart((p) => ({ ...p, pageNumber: Math.max(1, p.pageNumber - 1) }))
                      }
                      className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev Pg
                    </button>
                    <select
                      aria-label="Select PDF page"
                      value={activeCropPart.pageNumber}
                      onChange={(e) =>
                        updateActivePart((p) => ({ ...p, pageNumber: Number(e.target.value) }))
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-white"
                    >
                      {pages.map((p) => (
                        <option key={p.pageNumber} value={p.pageNumber}>
                          Page {p.pageNumber} / {pages.length}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={activeCropPart.pageNumber >= pages.length}
                      onClick={() =>
                        updateActivePart((p) => ({
                          ...p,
                          pageNumber: Math.min(pages.length, p.pageNumber + 1),
                        }))
                      }
                      className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Next Pg
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Visible Dedicated Scroll Buttons + Draw Toggle */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollPreviewBy(-220)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-blue-600" />
                      Scroll Up
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollPreviewBy(220)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-blue-600" />
                      Scroll Down
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawMode((d) => !d)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        drawMode
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                      }`}
                    >
                      <MousePointerClick className="w-3.5 h-3.5" />
                      {drawMode ? 'Drawing Box...' : 'Draw Box'}
                    </button>
                  </div>
                </div>

                {/* Scrollable Preview Container (Never triggers accidental crop unless Draw Mode is active!) */}
                <div
                  ref={previewScrollRef}
                  className="max-h-[54vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
                >
                  <div
                    ref={cropImageContainerRef}
                    onPointerDown={handleImagePointerDown}
                    onPointerMove={handleImagePointerMove}
                    onPointerUp={handleImagePointerUp}
                    className={`relative select-none ${
                      drawMode ? 'touch-none cursor-crosshair' : 'cursor-default'
                    }`}
                  >
                    <img
                      src={activeCropPage.imageDataUrl}
                      alt={`Page ${activeCropPart.pageNumber}`}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-auto block pointer-events-none"
                    />
                    <div
                      className="absolute border-2 border-blue-600 bg-blue-500/15 pointer-events-none"
                      style={{
                        top: `${activeCropPart.box.ymin / 10}%`,
                        left: `${activeCropPart.box.xmin / 10}%`,
                        height: `${(activeCropPart.box.ymax - activeCropPart.box.ymin) / 10}%`,
                        width: `${(activeCropPart.box.xmax - activeCropPart.box.xmin) / 10}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Right: Minimalistic Calm Edge Controls */}
              <div className="md:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                    Crop Edges (Part {cropSession.activePartIdx + 1})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePart((p) => ({
                          ...p,
                          box: { ...p.box, xmin: 10, xmax: 990 },
                        }))
                      }
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Full Width
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePart((p) => ({
                          ...p,
                          box: { ...p.box, xmin: 10, xmax: 510 },
                        }))
                      }
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Left
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePart((p) => ({
                          ...p,
                          box: { ...p.box, xmin: 490, xmax: 990 },
                        }))
                      }
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Right
                    </button>
                  </div>
                </div>

                {/* Calm 4-edge steppers + smooth sliders */}
                <div className="space-y-3">
                  {(
                    [
                      { key: 'ymin', label: 'Top Edge' },
                      { key: 'ymax', label: 'Bottom Edge' },
                      { key: 'xmin', label: 'Left Edge' },
                      { key: 'xmax', label: 'Right Edge' },
                    ] as const
                  ).map((ctrl) => (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <span>{ctrl.label}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEdgeValue(ctrl.key, activeCropPart.box[ctrl.key] - 20)}
                            className="w-6 h-6 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs font-bold hover:border-blue-500 cursor-pointer"
                          >
                            -
                          </button>
                          <span className="font-mono w-10 text-center text-[11px]">
                            {Math.round(activeCropPart.box[ctrl.key] / 10)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => setEdgeValue(ctrl.key, activeCropPart.box[ctrl.key] + 20)}
                            className="w-6 h-6 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs font-bold hover:border-blue-500 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1000}
                        step={5}
                        value={activeCropPart.box[ctrl.key]}
                        onChange={(e) => setEdgeValue(ctrl.key, Number(e.target.value))}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCropSession(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingCrop}
                    onClick={saveCropEdit}
                    className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {savingCrop
                      ? 'Stitching...'
                      : cropSession.parts.length > 1
                        ? 'Stitch & Save'
                        : 'Apply Crop'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN PUBLIC TEST PUBLISH MODAL */}
      {publishModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
          onClick={() => !pubPublishing && setPublishModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <StreamLogo stream={pubStream} size="md" />
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Publish Public Test
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {trimmedForPublish.length} slides · {durationMinutes} mins · +{marksCorrect}/-{marksNegative}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={pubPublishing}
                onClick={() => setPublishModalOpen(false)}
                aria-label="Close"
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublishPublicSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Test Name *
                </label>
                <input
                  type="text"
                  required
                  value={pubTitle}
                  onChange={(e) => setPubTitle(e.target.value)}
                  placeholder="e.g., JEE Main Full Mock #4"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Stream * (sets card logo &amp; filter)
                </label>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {EXAM_STREAMS.map((st) => {
                    const selected = pubStream === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setPubStream(st)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <StreamLogo stream={st} size="sm" />
                        <span className="text-[11px] font-bold">{st}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Institution
                  </label>
                  <input
                    type="text"
                    value={pubInstitution}
                    onChange={(e) => setPubInstitution(e.target.value)}
                    placeholder="e.g., ALLEN / NCERT"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    Published By
                    {!isVerifiedAdmin && <Lock className="w-3 h-3 text-slate-400" />}
                  </label>
                  <input
                    type="text"
                    value={isVerifiedAdmin ? pubBy : `@${currentUsername || ''}`}
                    readOnly={!isVerifiedAdmin}
                    disabled={!isVerifiedAdmin}
                    onChange={(e) => {
                      if (isVerifiedAdmin) setPubBy(e.target.value);
                    }}
                    placeholder="Admin"
                    className={`w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm focus:outline-none ${
                      isVerifiedAdmin
                        ? 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500'
                        : 'bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                    }`}
                  />
                  {!isVerifiedAdmin && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Locked to your @username (only Admin can edit)
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Best For *
                </label>
                <input
                  type="text"
                  required
                  value={pubBestFor}
                  onChange={(e) => setPubBestFor(e.target.value)}
                  placeholder="e.g., Class 11 & 12 JEE 2027 Aspirants"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                    Official Answer Key (Auto-Grades &amp; Ranks Students)
                  </label>
                  <button
                    type="button"
                    disabled={pubExtractingPdf}
                    onClick={() => pubKeyPdfRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
                  >
                    {pubExtractingPdf ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    {pubExtractingPdf ? 'Scanning...' : 'Import Key PDF'}
                  </button>
                  <input
                    ref={pubKeyPdfRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePubKeyPdf(f);
                    }}
                  />
                </div>
                <textarea
                  rows={2}
                  value={pubKeyText}
                  onChange={(e) => setPubKeyText(e.target.value)}
                  placeholder="Optional: Paste 1A 2C 3B 4D... or ABCD... Students get instant score + auto-leaderboard sync on submit!"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {pubKeyText.trim()
                    ? `${parseAnswerKeyInput(pubKeyText, trimmedForPublish.length).filter(Boolean).length} / ${trimmedForPublish.length} answers mapped`
                    : 'Leave blank if students will enter their own answer key after submitting.'}
                </p>
              </div>

              {pubError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {pubError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={pubPublishing}
                  onClick={() => setPublishModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pubPublishing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs sm:text-sm font-bold hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {pubPublishing && <Loader2 className="w-4 h-4 animate-spin" />}
                  {pubPublishing ? 'Uploading Slides...' : 'Publish to Tests Hub'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
