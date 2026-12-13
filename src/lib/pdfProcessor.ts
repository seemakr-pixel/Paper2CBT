import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { AnswerOption, ExamSection, NormalizedBox, QuestionSlide } from '../types';
import { extractAnswerKeyFromTextLines } from './answerKeyExtractor';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RenderedPage {
  pageNumber: number;
  imageDataUrl: string;
  width: number;
  height: number;
}

export interface DetectionProgress {
  stage: 'rendering' | 'detecting' | 'cropping' | 'done';
  currentPage: number;
  totalPages: number;
  detectedCount: number;
  stitchedCount: number;
  mode: 'ai' | 'offline';
}

interface DetectedRegion {
  questionNumber: number;
  pageNumber: number;
  box: NormalizedBox;
  column?: 'full' | 'left' | 'right';
  isContinuationFromPrevious?: boolean;
  continuesOnNextPage?: boolean;
  sectionTitle?: string;
}

interface TextChunk {
  str: string;
  y: number; // top-down normalized 0..1000
  xStart: number; // 0..1000
  xEnd: number; // 0..1000
}

interface PageTextAnalysis {
  chunks: TextChunk[];
  lines: Array<{ y: number; xStart: number; xEnd: number; text: string }>;
  gutterX: number | null;
  pageKind: 'questions' | 'answer_key' | 'instructions';
  answerKeyCutY: number | null;
  hasOptionBlocks: boolean;
  answerRowCount: number;
  markers: Array<{
    qNum: number;
    y: number;
    xStart: number;
    col: 'full' | 'left' | 'right';
    sectionTitle?: string;
    explicitQ?: boolean;
  }>;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load rendered page image'));
    img.src = src;
  });
}

function cropRegionToCanvas(
  img: HTMLImageElement,
  box: NormalizedBox
): HTMLCanvasElement {
  const sx = Math.max(0, Math.floor((box.xmin / 1000) * img.width));
  const sy = Math.max(0, Math.floor((box.ymin / 1000) * img.height));
  const sw = Math.max(24, Math.floor(((box.xmax - box.xmin) / 1000) * img.width));
  const sh = Math.max(24, Math.floor(((box.ymax - box.ymin) / 1000) * img.height));

  const clampedW = Math.min(sw, img.width - sx);
  const clampedH = Math.min(sh, img.height - sy);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, clampedW);
  canvas.height = Math.max(1, clampedH);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, sx, sy, clampedW, clampedH, 0, 0, clampedW, clampedH);
  }
  return canvas;
}

/**
 * Trims excess blank top and bottom whitespace from a cropped canvas so
 * cross-page stitched slides never have an awkward vertical gap between parts.
 */
function trimCanvasVerticalWhitespace(
  canvas: HTMLCanvasElement,
  paddingPx = 8
): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.height < 28 || canvas.width < 16) return canvas;

  const w = canvas.width;
  const h = canvas.height;
  const data = ctx.getImageData(0, 0, w, h).data;

  let firstInkRow = h;
  let lastInkRow = -1;

  for (let y = 0; y < h; y++) {
    let rowDarkCount = 0;
    for (let x = 0; x < w; x += 3) {
      const idx = (y * w + x) * 4;
      if (data[idx] < 232 || data[idx + 1] < 232 || data[idx + 2] < 232) {
        rowDarkCount++;
        if (rowDarkCount >= 2) {
          if (y < firstInkRow) firstInkRow = y;
          lastInkRow = y;
          break;
        }
      }
    }
  }

  if (lastInkRow < 0 || lastInkRow <= firstInkRow + 4) {
    return canvas;
  }

  const startY = Math.max(0, firstInkRow - paddingPx);
  const endY = Math.min(h, lastInkRow + paddingPx + 1);
  const trimmedH = endY - startY;

  if (trimmedH >= h - 8) return canvas;

  const trimmed = document.createElement('canvas');
  trimmed.width = w;
  trimmed.height = Math.max(12, trimmedH);
  const tctx = trimmed.getContext('2d');
  if (tctx) {
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(0, 0, w, trimmed.height);
    tctx.drawImage(canvas, 0, startY, w, trimmedH, 0, 0, w, trimmedH);
  }
  return trimmed;
}

/**
 * Crops a normalized [0..1000] bounding box from a rendered page dataURL.
 */
export async function cropBoxFromPageImage(
  pageImageDataUrl: string,
  box: NormalizedBox
): Promise<string> {
  const img = await loadImage(pageImageDataUrl);
  const canvas = cropRegionToCanvas(img, box);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Stitches one or more page regions vertically into a single seamless question slide,
 * automatically trimming blank margins between parts so diagrams/options join tightly.
 */
export async function stitchPartsIntoSingleImage(
  parts: Array<{ pageImageDataUrl: string; box: NormalizedBox }>
): Promise<string> {
  if (parts.length === 1) {
    return cropBoxFromPageImage(parts[0].pageImageDataUrl, parts[0].box);
  }

  const canvases: HTMLCanvasElement[] = [];
  let maxWidth = 1;

  for (const part of parts) {
    const img = await loadImage(part.pageImageDataUrl);
    const rawCanvas = cropRegionToCanvas(img, part.box);
    const trimmed = trimCanvasVerticalWhitespace(rawCanvas, 8);
    canvases.push(trimmed);
    maxWidth = Math.max(maxWidth, trimmed.width);
  }

  const scaledHeights = canvases.map((c) => Math.round((c.height / c.width) * maxWidth));
  const dividerHeight = 6;
  const totalHeight =
    scaledHeights.reduce((acc, h) => acc + h, 0) + dividerHeight * (canvases.length - 1);

  const merged = document.createElement('canvas');
  merged.width = maxWidth;
  merged.height = Math.max(1, totalHeight);
  const ctx = merged.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable for stitching');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, merged.width, merged.height);

  let yCursor = 0;
  for (let i = 0; i < canvases.length; i++) {
    const c = canvases[i];
    const h = scaledHeights[i];
    ctx.drawImage(c, 0, 0, c.width, c.height, 0, yCursor, maxWidth, h);
    yCursor += h;

    if (i < canvases.length - 1) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(24, yCursor + Math.floor(dividerHeight / 2));
      ctx.lineTo(maxWidth - 24, yCursor + Math.floor(dividerHeight / 2));
      ctx.stroke();
      ctx.setLineDash([]);
      yCursor += dividerHeight;
    }
  }

  return merged.toDataURL('image/jpeg', 0.92);
}

/**
 * Scans canvas pixels in a vertical band [ymin..ymax] to see if diagrams or text exist
 * (even when the PDF has image-only diagrams with zero selectable text).
 */
function findInkRegionInBand(
  canvas: HTMLCanvasElement,
  yminNorm: number,
  ymaxNorm: number,
  xminNorm: number,
  xmaxNorm: number
): { hasInk: boolean; inkTopY: number; inkBottomY: number; inkMinX: number; inkMaxX: number } {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { hasInk: false, inkTopY: yminNorm, inkBottomY: ymaxNorm, inkMinX: xminNorm, inkMaxX: xmaxNorm };

  const w = canvas.width;
  const h = canvas.height;
  const sy = Math.max(0, Math.floor((yminNorm / 1000) * h));
  const ey = Math.min(h - 1, Math.floor((ymaxNorm / 1000) * h));
  const sx = Math.max(0, Math.floor((xminNorm / 1000) * w));
  const ex = Math.min(w - 1, Math.floor((xmaxNorm / 1000) * w));

  if (ey <= sy + 6 || ex <= sx + 6) {
    return { hasInk: false, inkTopY: yminNorm, inkBottomY: ymaxNorm, inkMinX: xminNorm, inkMaxX: xmaxNorm };
  }

  const data = ctx.getImageData(sx, sy, ex - sx, ey - sy).data;
  const bw = ex - sx;
  const bh = ey - sy;

  let darkPixels = 0;
  let minPy = bh;
  let maxPy = 0;
  let minPx = bw;
  let maxPx = 0;

  const stepY = bh > 260 ? 2 : 1;
  const stepX = bw > 260 ? 2 : 1;
  for (let py = 0; py < bh; py += stepY) {
    for (let px = 0; px < bw; px += stepX) {
      const idx = (py * bw + px) * 4;
      if (data[idx] < 238 || data[idx + 1] < 238 || data[idx + 2] < 238) {
        darkPixels++;
        if (py < minPy) minPy = py;
        if (py > maxPy) maxPy = py;
        if (px < minPx) minPx = px;
        if (px > maxPx) maxPx = px;
      }
    }
  }

  const sampledTotal = Math.max(1, Math.ceil(bh / stepY) * Math.ceil(bw / stepX));
  const density = darkPixels / sampledTotal;
  const inkSpanY = ((maxPy - minPy) / h) * 1000;

  const hasInk = darkPixels > 12 && density > 0.0018 && inkSpanY > 10;
  return {
    hasInk,
    inkTopY: Math.max(0, Math.round(((sy + minPy) / h) * 1000)),
    inkBottomY: Math.min(1000, Math.round(((sy + maxPy) / h) * 1000)),
    inkMinX: Math.max(0, Math.round(((sx + minPx) / w) * 1000)),
    inkMaxX: Math.min(1000, Math.round(((sx + maxPx) / w) * 1000)),
  };
}

/**
 * Ensures cropped edges never slice through selectable text chunks inside the box's band.
 */
function clampBoxWithTextChunks(
  box: NormalizedBox,
  chunks: TextChunk[],
  limitMinX: number,
  limitMaxX: number
): NormalizedBox {
  const insideChunks = chunks.filter(
    (c) =>
      c.y >= box.ymin - 4 &&
      c.y <= box.ymax + 4 &&
      c.xEnd > limitMinX + 4 &&
      c.xStart < limitMaxX - 4
  );
  if (insideChunks.length === 0) return box;

  let textMinX = box.xmin;
  let textMaxX = box.xmax;
  let textMinY = box.ymin;
  let textMaxY = box.ymax;

  for (const c of insideChunks) {
    if (c.xStart - 6 < textMinX) textMinX = Math.max(limitMinX, c.xStart - 6);
    if (c.xEnd + 8 > textMaxX) textMaxX = Math.min(limitMaxX, c.xEnd + 8);
    if (c.y - 12 < textMinY) textMinY = Math.max(box.ymin - 8, c.y - 12);
    if (c.y + 8 > textMaxY) textMaxY = Math.min(box.ymax + 8, c.y + 8);
  }

  return {
    ymin: Math.max(0, Math.min(box.ymin, textMinY)),
    xmin: Math.max(limitMinX, Math.min(box.xmin, textMinX)),
    ymax: Math.min(1000, Math.max(box.ymax, textMaxY)),
    xmax: Math.min(limitMaxX, Math.max(box.xmax, textMaxX)),
  };
}

/**
 * Tightens ymin/ymax tightly around actual ink inside a box so bottom/top page
 * whitespace is never included in cropped slides.
 */
function tightenVerticalBoundsByInk(
  canvas: HTMLCanvasElement,
  box: NormalizedBox
): NormalizedBox {
  const scan = findInkRegionInBand(canvas, box.ymin, box.ymax, box.xmin, box.xmax);
  if (!scan.hasInk) return box;
  return {
    ...box,
    ymin: Math.max(box.ymin, scan.inkTopY - 8),
    ymax: Math.min(box.ymax, Math.max(scan.inkTopY + 18, scan.inkBottomY + 8)),
  };
}

/**
 * Fits box horizontally around actual printed ink within column limits so outer blank
 * page margins are trimmed (making question text 20-30% bigger on mobile screens!)
 * while never clipping left/right text or diagrams.
 */
function fitHorizontalBoundsByInk(
  canvas: HTMLCanvasElement,
  box: NormalizedBox,
  limitMinX: number,
  limitMaxX: number
): NormalizedBox {
  const scan = findInkRegionInBand(canvas, box.ymin, box.ymax, limitMinX, limitMaxX);
  if (!scan.hasInk) {
    return {
      ...box,
      xmin: Math.max(limitMinX, box.xmin),
      xmax: Math.min(limitMaxX, box.xmax),
    };
  }
  return {
    ...box,
    xmin: Math.max(limitMinX, Math.min(box.xmin, scan.inkMinX - 12)),
    xmax: Math.min(limitMaxX, Math.max(box.xmax, scan.inkMaxX + 14)),
  };
}

function detectColumnGutterX(chunks: TextChunk[]): number | null {
  // Group preliminary full-width lines so wide section headers don't break 2-column gutter detection
  const sorted = [...chunks]
    .filter((c) => c.y >= 42 && c.y <= 945)
    .sort((a, b) => a.y - b.y || a.xStart - b.xStart);

  const roughLines: Array<{ y: number; text: string }> = [];
  for (const c of sorted) {
    const last = roughLines[roughLines.length - 1];
    if (last && Math.abs(last.y - c.y) <= 8) {
      last.text += ' ' + c.str;
    } else {
      roughLines.push({ y: c.y, text: c.str });
    }
  }
  const bannerYs = new Set(
    roughLines.filter((l) => Boolean(parseSectionHeaderLine(l.text))).map((l) => l.y)
  );

  const usable = chunks.filter(
    (c) =>
      c.y >= 45 &&
      c.y <= 945 &&
      !Array.from(bannerYs).some((by) => Math.abs(by - c.y) <= 9)
  );
  const leftCount = usable.filter((c) => c.xEnd <= 495).length;
  const rightCount = usable.filter((c) => c.xStart >= 505).length;
  if (leftCount < 10 || rightCount < 10) return null;

  let bestX = 500;
  let minCrossings = Infinity;
  for (let x = 440; x <= 560; x += 5) {
    const crossings = usable.filter((c) => c.xStart < x - 4 && c.xEnd > x + 4).length;
    if (crossings < minCrossings) {
      minCrossings = crossings;
      bestX = x;
    }
  }

  if (minCrossings > Math.max(4, Math.floor(usable.length * 0.05))) {
    return null;
  }
  return bestX;
}

function parseQuestionNumberFromLine(
  text: string
): { qNum: number; explicitQ: boolean; isBare: boolean } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Explicit prefix: "Q69 ...", "Q. 69", "Q.No. 69", "Ques. 69", "Question 69:", "Prashn 69)"
  const explicitMatch = trimmed.match(
    /^(?:Q\.?\s*No\.?\s*|Ques\.?\s*|Q\.?\s*|Question\s*|Prashn\s*)(\d{1,3})(?:\s*[\.)\]:-]|\s+|$)/i
  );
  if (explicitMatch) {
    const n = parseInt(explicitMatch[1], 10);
    if (n >= 1 && n <= 300) return { qNum: n, explicitQ: true, isBare: false };
  }

  // Standard numbered start: "69. Find...", "69) Find...", "(69) Find...", "[69] Find..."
  // Avoid math expressions starting with digits like "25 - 10 = ..." or "50:50"
  if (/^\d{1,3}\s*[-:]\s*(?:\d|=|\+)/.test(trimmed)) {
    return null;
  }
  // Avoid inline decimal numbers like "12.5 kg..."
  if (/^\d{1,3}\.\d/.test(trimmed)) {
    return null;
  }

  const numberedMatch = trimmed.match(
    /^(?:\((\d{1,3})\)|\[(\d{1,3})\]|(\d{1,3})\s*(?:[\.)\]:]|-\s+(?=[A-Za-z(])))(?:\s+|$)/
  );
  if (numberedMatch) {
    const isParen = Boolean(numberedMatch[1] || numberedMatch[2]);
    const n = parseInt(numberedMatch[1] || numberedMatch[2] || numberedMatch[3], 10);
    // Avoid "(1)".."(4)" since those are almost always MCQ options or sub-items
    if (n >= 1 && n <= 300 && !(isParen && n <= 4)) {
      return { qNum: n, explicitQ: false, isBare: false };
    }
  }

  return null;
}

function lineHasMcqOptions(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  // Detect "(A) ... (B) ...", "A) ... B) ...", "A. ... B. ...", "(1) ... (2) ...", "1) ... 2) ..."
  return (
    /(?:^|\s)\(?[A-D]\)\s+\S/i.test(t) ||
    /(?:^|\s)\([A-D]\)\s*\S/i.test(t) ||
    /^(?:[A-D]|[a-d])[\.\)]\s+\S/.test(t) ||
    /(?:\([1-4]\)|[1-4]\))\s*\S.*(?:\([2-4]\)|[2-4]\))\s*\S/.test(t) ||
    /^(?:\([1-4]\)|[1-4]\))\s+\S/.test(t)
  );
}

const KNOWN_SUBJECT_REGEX =
  /^(?:IQ|I\.Q\.|MENTAL ABILITY|GENERAL INTELLIGENCE|REASONING|LOGICAL REASONING|VERBAL REASONING|PHYSICS|CHEMISTRY|MATHEMATICS|MATHS|MATH|BIOLOGY|BOTANY|ZOOLOGY|ENGLISH|ENGLISH COMPREHENSION|GENERAL KNOWLEDGE|GENERAL AWARENESS|GENERAL STUDIES|GK|APTITUDE|QUANTITATIVE APTITUDE|NUMERICAL ABILITY|DATA INTERPRETATION|COMPUTER SCIENCE|COMPUTER|CURRENT AFFAIRS|HINDI|SOCIAL SCIENCE|SCIENCE|HISTORY|GEOGRAPHY|POLITICAL SCIENCE|ECONOMICS|CIVICS)$/i;

function cleanSectionLabel(raw: string): string {
  return raw
    .replace(/\s*\(?\s*(?:Q\.?\s*\d+\s*[-–to]+\s*\d+|Marks?\s*[:=-]?\s*\d+.*|\d+\s*Questions?)\s*\)?/gi, '')
    .replace(/^[\s:\-–—.)]+|[\s:\-–—.(]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

function parseSectionHeaderLine(rawText: string): string | null {
  const line = rawText.replace(/\s+/g, ' ').trim();
  if (!line || line.length > 76) return null;

  // Pattern 1: "SECTION - A : PHYSICS", "Section 1 (IQ)", "PART-II MATHEMATICS", "SUBJECT: CHEMISTRY"
  const secMatch = line.match(
    /^(?:SECTION|PART|SUBJECT|GROUP)\s*[-–—:\s]*([A-Z0-9IVX]{1,4})?(?:\s*[-–—:()|/]+\s*(.+))?$/i
  );
  if (secMatch) {
    const labelNum = (secMatch[1] || '').trim();
    const rest = cleanSectionLabel(secMatch[2] || '');
    if (rest && rest.length >= 2) {
      return rest;
    }
    if (labelNum) {
      return `Section ${labelNum.toUpperCase()}`;
    }
  }

  // Pattern 2: Standalone subject title e.g. "PHYSICS", "IQ", "MENTAL ABILITY"
  const stripped = cleanSectionLabel(line);
  if (KNOWN_SUBJECT_REGEX.test(stripped)) {
    if (/^(IQ|I\.Q\.|GK)$/i.test(stripped)) {
      return stripped.toUpperCase().replace(/\./g, '');
    }
    return stripped
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  return null;
}

function findSectionHeaderAboveMarker(
  lines: Array<{ y: number; xStart: number; xEnd: number; text: string }>,
  minY: number,
  markerY: number,
  col: 'full' | 'left' | 'right',
  gutterX: number | null
): string | undefined {
  const candidates = lines.filter((l) => {
    if (l.y < minY || l.y > markerY - 4) return false;
    if (col === 'full' || gutterX === null) return true;
    const center = (l.xStart + l.xEnd) / 2;
    return col === 'left' ? center < gutterX : center >= gutterX;
  });

  for (let i = candidates.length - 1; i >= 0; i--) {
    const parsed = parseSectionHeaderLine(candidates[i].text);
    if (parsed) return parsed;
  }
  return undefined;
}

function isAnswerKeyRowLine(text: string): boolean {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return false;
  // Matches rows like:
  // "16  D) India  A large country divides..."
  // "1. (A)  2. (C)  3. (B)"
  // "16. B" / "16) C" / "Q.16 - D" / "16 (A) Explanation..."
  if (/^(?:Q\.?\s*)?\d{1,3}\s*[\.)\-:]?\s*\(?[A-D]\)(?:\s|$)/i.test(t)) return true;
  if (/^(?:Q\.?\s*)?\d{1,3}\s*[\.)\-:]\s*[A-D](?:\s*[,;.]|\s*$)/i.test(t)) return true;
  if (/^(?:Q\.?\s*)?\d{1,3}\s*[:\-–]\s*(?:Option\s*)?\(?[A-D1-4]\)?(?:\s|$)/i.test(t)) return true;
  if (/(?:\d{1,3}\s*[\.)\-:]?\s*\(?[A-D]\)?[\s,;]+){2,}/i.test(t)) return true;
  return false;
}

const ANSWER_KEY_HEADING_RE =
  /\b(answer\s*key|answer\s*sheet|answers?\s*(?:&|and)?\s*explanations?|hints?\s*(?:&|and)\s*solutions?|detailed\s*solutions?|marking\s*scheme|brief\s*explanation|correct\s*option|key\s*note|solutions?\s*to\s*(?:the\s*)?questions?)\b/i;

const INSTRUCTIONS_HEADING_RE =
  /\b(general\s*instructions|instructions\s*(?:to|for)\s*(?:the\s*)?candidates?|read\s*the\s*following\s*instructions|important\s*instructions\s*for\s*test)\b/i;

async function analyzePageText(
  page: pdfjsLib.PDFPageProxy,
  viewport: pdfjsLib.PageViewport
): Promise<PageTextAnalysis> {
  const textContent = await page.getTextContent();
  const chunks: TextChunk[] = [];

  for (const item of textContent.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const tx = item.transform;
    const [vx, vy] = viewport.convertToViewportPoint(tx[4], tx[5]);
    const widthPx = Math.max(4, (item.width || 0) * viewport.scale);

    const xStart = Math.max(0, Math.min(995, Math.round((vx / viewport.width) * 1000)));
    const xEnd = Math.max(
      xStart + 4,
      Math.min(1000, Math.round(((vx + widthPx) / viewport.width) * 1000))
    );
    const y = Math.max(0, Math.min(1000, Math.round((vy / viewport.height) * 1000)));
    chunks.push({ str: item.str.trim(), y, xStart, xEnd });
  }

  const gutterX = detectColumnGutterX(chunks);

  const sorted = [...chunks].sort((a, b) => a.y - b.y || a.xStart - b.xStart);
  const lines: Array<{ y: number; xStart: number; xEnd: number; text: string }> = [];
  for (const c of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - c.y) <= 10) {
      const sameSide =
        gutterX === null ||
        ((last.xStart + last.xEnd) / 2 < gutterX) === ((c.xStart + c.xEnd) / 2 < gutterX);
      if (sameSide) {
        last.text += ' ' + c.str;
        last.xStart = Math.min(last.xStart, c.xStart);
        last.xEnd = Math.max(last.xEnd, c.xEnd);
        continue;
      }
    }
    lines.push({ y: c.y, xStart: c.xStart, xEnd: c.xEnd, text: c.str });
  }

  const optionLines = lines.filter((l) => lineHasMcqOptions(l.text));
  const hasOptionBlocks = optionLines.length >= 2;
  const answerRowCount = lines.filter((l) => isAnswerKeyRowLine(l.text)).length;

  // Detect Answer Key / Solutions header (full page OR mid-page split!)
  let pageKind: 'questions' | 'answer_key' | 'instructions' = 'questions';
  let answerKeyCutY: number | null = null;

  const keyHeaderLine = lines.find((l) => ANSWER_KEY_HEADING_RE.test(l.text));
  if (keyHeaderLine) {
    if (keyHeaderLine.y < 230 || !hasOptionBlocks) {
      pageKind = 'answer_key';
    } else {
      answerKeyCutY = Math.max(50, keyHeaderLine.y - 12);
    }
  } else if (answerRowCount >= 4 && !hasOptionBlocks) {
    // Continuation page of an Answer Key / Solutions table (like Page 7 of 7 without top title)
    pageKind = 'answer_key';
  } else if (
    lines.some((l) => INSTRUCTIONS_HEADING_RE.test(l.text)) &&
    !hasOptionBlocks &&
    lines.filter((l) => Boolean(parseQuestionNumberFromLine(l.text))).length <= 3
  ) {
    pageKind = 'instructions';
  }

  const usableLines =
    answerKeyCutY !== null ? lines.filter((l) => l.y < answerKeyCutY) : lines;

  const rawMarkers: Array<{
    qNum: number;
    y: number;
    xStart: number;
    col: 'full' | 'left' | 'right';
    explicitQ: boolean;
  }> = [];

  for (const line of usableLines) {
    if (line.y < 26 || line.y > 965) continue;
    const col: 'full' | 'left' | 'right' =
      gutterX === null ? 'full' : line.xStart < gutterX ? 'left' : 'right';
    const colLeftEdge = col === 'right' && gutterX !== null ? gutterX : 0;

    if (line.xStart > colLeftEdge + 410) continue;

    const parsed = parseQuestionNumberFromLine(line.text);
    if (parsed) {
      const prevSameCol = [...rawMarkers].reverse().find((mk) => mk.col === col);
      if (!prevSameCol || Math.abs(line.y - prevSameCol.y) > 14) {
        rawMarkers.push({
          qNum: parsed.qNum,
          y: Math.max(10, line.y - 18),
          xStart: line.xStart,
          col,
          explicitQ: parsed.explicitQ,
        });
      }
    }
  }

  const hasLeftMarkers = rawMarkers.some((m) => m.col === 'left');
  const hasRightMarkers = rawMarkers.some((m) => m.col === 'right');
  const verifiedGutter = gutterX !== null && hasLeftMarkers && hasRightMarkers ? gutterX : null;

  const orderedRaw = rawMarkers.map((m) => ({
    ...m,
    col: (verifiedGutter === null ? 'full' : m.col) as 'full' | 'left' | 'right',
  }));

  if (verifiedGutter !== null) {
    orderedRaw.sort((a, b) => {
      if (a.col !== b.col) return a.col === 'left' ? -1 : 1;
      return a.y - b.y;
    });
  } else {
    orderedRaw.sort((a, b) => a.y - b.y);
  }

  // Estimate primary left margin per column so indented sub-lists ("1., 2., 3., 4.")
  // inside chronological/statement questions NEVER split a question!
  const getColBaseX = (colVal: 'full' | 'left' | 'right'): number => {
    const colXs = orderedRaw.filter((m) => m.col === colVal).map((m) => m.xStart).sort((a, b) => a - b);
    if (colXs.length === 0) return 0;
    return colXs[Math.min(colXs.length - 1, Math.floor(colXs.length * 0.15))];
  };

  const baseXByCol = {
    full: getColBaseX('full'),
    left: getColBaseX('left'),
    right: getColBaseX('right'),
  };

  const hasOptionsBetweenY = (y1: number, y2: number, colVal: 'full' | 'left' | 'right'): boolean => {
    return optionLines.some((ol) => {
      if (ol.y <= y1 + 8 || ol.y >= y2 - 4) return false;
      if (colVal === 'full' || verifiedGutter === null) return true;
      const center = (ol.xStart + ol.xEnd) / 2;
      return colVal === 'left' ? center < verifiedGutter : center >= verifiedGutter;
    });
  };

  // Detect consecutive sub-list runs (e.g. 1. ... 2. ... 3. ... 4. ... inside a statement Q)
  // Carefully avoid filtering real Q.1..Q.80 or multi-section Q.1..Q.5!
  const isPartOfSubList = new Set<number>();
  for (let i = 0; i < orderedRaw.length; i++) {
    const cur = orderedRaw[i];
    if (cur.explicitQ) continue;

    const baseX = baseXByCol[cur.col];
    const hasLaterSameQAtBaseMargin = orderedRaw.some(
      (other, j) => j > i && other.qNum === cur.qNum && other.xStart < cur.xStart - 10
    );

    const prevInCol = i > 0 && orderedRaw[i - 1].col === cur.col ? orderedRaw[i - 1] : null;
    const optionsSincePrev = prevInCol ? hasOptionsBetweenY(prevInCol.y, cur.y, cur.col) : true;
    const sectionAboveCur = Boolean(
      findSectionHeaderAboveMarker(
        usableLines,
        prevInCol ? prevInCol.y + 10 : 20,
        cur.y + 14,
        cur.col,
        verifiedGutter
      )
    );

    if (sectionAboveCur || optionsSincePrev) {
      // Has MCQ options before it OR sits directly under a section header => definitely a real question!
      continue;
    }

    // Case A: Small sub-list marker indented well to the right of main question margin
    if ((cur.qNum <= 8 && cur.xStart > baseX + 26) || hasLaterSameQAtBaseMargin) {
      isPartOfSubList.add(i);
      continue;
    }

    // Case B: Sequence 1 -> 2 -> 3 -> 4 closely packed WITHOUT MCQ options between them
    if (cur.qNum >= 1 && cur.qNum <= 5 && prevInCol) {
      let prevInChainIdx = -1;
      for (let k = i - 1; k >= 0; k--) {
        if (orderedRaw[k].col !== cur.col) break;
        if (orderedRaw[k].qNum === cur.qNum - 1 && cur.y - orderedRaw[k].y < 75) {
          prevInChainIdx = k;
          break;
        }
      }
      if (prevInChainIdx >= 0 && isPartOfSubList.has(prevInChainIdx)) {
        isPartOfSubList.add(i);
        continue;
      }
      const subItemLinesBefore = usableLines.filter(
        (l) =>
          l.y > prevInCol.y &&
          l.y < cur.y + 8 &&
          /^(?:1|2|3|I|II|III)\s*[\.)\]]\s+\S/i.test(l.text.trim())
      );
      if (subItemLinesBefore.length >= 2) {
        isPartOfSubList.add(i);
        continue;
      }
    }
  }

  const filteredMarkers: Array<{
    qNum: number;
    y: number;
    xStart: number;
    col: 'full' | 'left' | 'right';
    sectionTitle?: string;
    explicitQ?: boolean;
  }> = [];

  for (let i = 0; i < orderedRaw.length; i++) {
    if (isPartOfSubList.has(i)) continue;
    const mk = orderedRaw[i];
    const colVal = mk.col;
    const prev = filteredMarkers[filteredMarkers.length - 1];
    const prevSameCol = [...filteredMarkers].reverse().find((p) => p.col === colVal);
    const minSearchY = prevSameCol ? prevSameCol.y + 12 : 20;
    const sectionTitle = findSectionHeaderAboveMarker(
      usableLines,
      minSearchY,
      mk.y + 16,
      colVal,
      verifiedGutter
    );

    if (!prev) {
      filteredMarkers.push({
        qNum: mk.qNum,
        y: mk.y,
        xStart: mk.xStart,
        col: colVal,
        explicitQ: mk.explicitQ,
        ...(sectionTitle ? { sectionTitle } : {}),
      });
      continue;
    }

    // Lookahead guard: avoid letting a stray inline number (e.g. "120. cm") hijack prev.qNum
    if (mk.qNum > prev.qNum + 15 && !mk.explicitQ) {
      const nextReal = orderedRaw
        .slice(i + 1, i + 4)
        .some((nxt) => nxt.qNum > prev.qNum && nxt.qNum <= prev.qNum + 6);
      if (nextReal) continue;
    }

    // Allow:
    // 1) Normal ascending sequence (prev -> mk)
    // 2) Section numbering restart (e.g. Sec A Q.20 -> Sec B Q.1) when under a Section header OR new column OR spaced with options
    const isSectionRestart =
      (mk.qNum <= 3 && (Boolean(sectionTitle) || prev.qNum >= 5 || mk.col !== prev.col)) ||
      Boolean(sectionTitle && mk.qNum <= 5);

    const hasGapOrOptions =
      mk.col !== prev.col ||
      mk.y - prev.y >= 34 ||
      hasOptionsBetweenY(prev.y, mk.y, colVal);

    if (
      (mk.qNum > prev.qNum && (mk.qNum <= prev.qNum + 20 || mk.explicitQ)) ||
      (isSectionRestart && hasGapOrOptions)
    ) {
      filteredMarkers.push({
        qNum: mk.qNum,
        y: mk.y,
        xStart: mk.xStart,
        col: colVal,
        explicitQ: mk.explicitQ,
        ...(sectionTitle ? { sectionTitle } : {}),
      });
    }
  }

  return {
    chunks,
    lines: usableLines,
    gutterX: verifiedGutter,
    pageKind,
    answerKeyCutY,
    hasOptionBlocks,
    answerRowCount,
    markers: filteredMarkers,
  };
}

/**
 * Fallback whitespace-band detector for scanned / image-only PDF pages that lack a text layer.
 */
function detectHorizontalWhitespaceSplits(
  canvas: HTMLCanvasElement,
  yminNorm: number,
  ymaxNorm: number,
  xminNorm: number,
  xmaxNorm: number
): number[] {
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  const w = canvas.width;
  const h = canvas.height;
  const sy = Math.max(0, Math.floor((yminNorm / 1000) * h));
  const ey = Math.min(h - 1, Math.floor((ymaxNorm / 1000) * h));
  const sx = Math.max(0, Math.floor((xminNorm / 1000) * w));
  const ex = Math.min(w - 1, Math.floor((xmaxNorm / 1000) * w));
  const bw = ex - sx;
  const bh = ey - sy;
  if (bh < 120 || bw < 40) return [];

  const data = ctx.getImageData(sx, sy, bw, bh).data;
  const rowHasInk: boolean[] = [];
  for (let py = 0; py < bh; py++) {
    let dark = 0;
    for (let px = 0; px < bw; px += 4) {
      const idx = (py * bw + px) * 4;
      if (data[idx] < 232 || data[idx + 1] < 232 || data[idx + 2] < 232) {
        dark++;
        if (dark >= 2) break;
      }
    }
    rowHasInk.push(dark >= 2);
  }

  const splitNorms: number[] = [];
  let inGap = false;
  let gapStart = 0;
  let seenInkBefore = false;

  for (let py = 0; py < bh; py++) {
    if (rowHasInk[py]) {
      if (inGap && seenInkBefore && py - gapStart >= 36) {
        const midNorm = Math.round(((sy + gapStart + (py - gapStart) * 0.6) / h) * 1000);
        splitNorms.push(midNorm);
      }
      inGap = false;
      seenInkBefore = true;
    } else if (!inGap && seenInkBefore) {
      inGap = true;
      gapStart = py;
    }
  }
  return splitNorms;
}

/**
 * Finds the cleanest horizontal whitespace split row between [searchMinY, searchMaxY]
 * in 0-1000 normalized units so adjacent questions never clip or bleed into each other.
 */
function findBestHorizontalSplitY(
  canvas: HTMLCanvasElement,
  searchMinY: number,
  searchMaxY: number,
  xminNorm: number,
  xmaxNorm: number,
  preferredY: number
): number {
  const ctx = canvas.getContext('2d');
  if (!ctx || searchMaxY - searchMinY < 4) return preferredY;
  const w = canvas.width;
  const h = canvas.height;
  const sy = Math.max(0, Math.floor((searchMinY / 1000) * h));
  const ey = Math.min(h - 1, Math.ceil((searchMaxY / 1000) * h));
  const sx = Math.max(0, Math.floor((xminNorm / 1000) * w));
  const ex = Math.min(w - 1, Math.ceil((xmaxNorm / 1000) * w));
  const bw = ex - sx;
  const bh = ey - sy + 1;
  if (bw < 24 || bh < 4) return preferredY;

  const data = ctx.getImageData(sx, sy, bw, bh).data;
  const prefPy = Math.round(((preferredY - searchMinY) / Math.max(1, searchMaxY - searchMinY)) * (bh - 1));

  // Track runs of clean white rows and score by run length - distance from preferredY
  const isCleanRow: boolean[] = [];
  for (let py = 0; py < bh; py++) {
    let dark = 0;
    for (let px = 0; px < bw; px += 3) {
      const idx = (py * bw + px) * 4;
      if (data[idx] < 236 || data[idx + 1] < 236 || data[idx + 2] < 236) {
        dark++;
        if (dark >= 2) break;
      }
    }
    isCleanRow.push(dark < 2);
  }

  let bestPy = -1;
  let bestScore = -Infinity;
  let py = 0;
  while (py < bh) {
    if (!isCleanRow[py]) {
      py++;
      continue;
    }
    const start = py;
    while (py < bh && isCleanRow[py]) py++;
    const end = py - 1;
    const len = end - start + 1;
    const mid = Math.round((start + end) / 2);
    const dist = Math.abs(mid - prefPy);
    const score = len * 2 - dist * 0.4;
    if (score > bestScore) {
      bestScore = score;
      bestPy = mid;
    }
  }

  if (bestPy < 0) return preferredY;
  return Math.max(0, Math.min(1000, Math.round(((sy + bestPy) / h) * 1000)));
}

function resolveColumnOverlapsAndValleys(
  regions: DetectedRegion[],
  canvas: HTMLCanvasElement,
  isTwoCol: boolean,
  gutter: number
): DetectedRegion[] {
  const ordered = [...regions].sort((a, b) => {
    if (a.isContinuationFromPrevious !== b.isContinuationFromPrevious) {
      return a.isContinuationFromPrevious ? -1 : 1;
    }
    if (isTwoCol) {
      const rank = (col?: string) => (col === 'left' ? 0 : col === 'right' ? 1 : 0);
      const ra = rank(a.column);
      const rb = rank(b.column);
      if (ra !== rb) return ra - rb;
    }
    return a.box.ymin - b.box.ymin;
  });

  const out: DetectedRegion[] = [];
  for (const curr of ordered) {
    const prev = out[out.length - 1];
    const sameCol =
      prev &&
      prev.pageNumber === curr.pageNumber &&
      (!isTwoCol || prev.column === curr.column || prev.column === 'full' || curr.column === 'full');

    if (prev && sameCol) {
      // Deduplicate identical stacked boxes for the same question number
      if (
        !prev.isContinuationFromPrevious &&
        !curr.isContinuationFromPrevious &&
        curr.questionNumber > 0 &&
        prev.questionNumber === curr.questionNumber &&
        Math.abs(curr.box.ymin - prev.box.ymin) <= 28
      ) {
        prev.box = {
          ymin: Math.min(prev.box.ymin, curr.box.ymin),
          xmin: Math.min(prev.box.xmin, curr.box.xmin),
          ymax: Math.max(prev.box.ymax, curr.box.ymax),
          xmax: Math.max(prev.box.xmax, curr.box.xmax),
        };
        if (curr.continuesOnNextPage) prev.continuesOnNextPage = true;
        continue;
      }

      if (prev.box.ymax > curr.box.ymin - 2) {
        const limitMinX =
          !isTwoCol || curr.column === 'full'
            ? 8
            : curr.column === 'right'
              ? Math.max(460, gutter - 8)
              : 8;
        const limitMaxX =
          !isTwoCol || curr.column === 'full'
            ? 992
            : curr.column === 'left'
              ? Math.min(540, gutter + 8)
              : 992;

        const searchMin = Math.max(prev.box.ymin + 20, curr.box.ymin - 20);
        const searchMax = Math.min(curr.box.ymax - 16, Math.max(searchMin + 6, curr.box.ymin + 14));
        const splitY = findBestHorizontalSplitY(
          canvas,
          searchMin,
          searchMax,
          limitMinX,
          limitMaxX,
          curr.box.ymin
        );
        prev.box = {
          ...prev.box,
          ymax: Math.max(prev.box.ymin + 22, splitY - 1),
        };
        curr.box = {
          ...curr.box,
          ymin: Math.min(curr.box.ymax - 22, Math.max(prev.box.ymax + 2, splitY + 1)),
        };
      }
    }
    out.push({ ...curr, box: { ...curr.box } });
  }
  return out;
}

function bandHasRealQuestionContinuation(
  lines: Array<{ y: number; xStart: number; xEnd: number; text: string }>,
  ymin: number,
  ymax: number,
  col: 'full' | 'left' | 'right' = 'full',
  gutterX: number | null = null
): boolean {
  const inside = lines.filter((l) => {
    if (l.y < ymin || l.y > ymax) return false;
    if (col === 'full' || gutterX === null) return true;
    const center = (l.xStart + l.xEnd) / 2;
    return col === 'left' ? center < gutterX : center >= gutterX;
  });

  if (inside.length === 0) {
    // Only treat blank text area as possible continuation diagram if band is comfortably below typical running headers
    return ymin >= 60 && ymax - ymin >= 55;
  }

  const meaningful = inside.filter((l) => {
    const t = l.text.trim();
    if (!t || t.length < 2) return false;
    if (parseSectionHeaderLine(t)) return false;
    if (/^(?:directions?|comprehension|passage)\b/i.test(t)) return false;
    if (/^(?:page\s*\d+|section\s*[a-z0-9]+|cbse|jee|neet|mock\s*test|test\s*series|top\s+\d+|time\s*[:=])/i.test(t)) {
      return false;
    }
    if (l.y < 52 && inside.length <= 2 && t.length < 65) return false;
    return true;
  });

  return meaningful.length > 0;
}

function buildOfflineRegionsFromAnalysis(
  analysis: PageTextAnalysis,
  canvas: HTMLCanvasElement,
  pageNumber: number
): DetectedRegion[] {
  if (analysis.pageKind !== 'questions') {
    return [];
  }

  const { lines, chunks, gutterX, markers, answerKeyCutY } = analysis;
  const maxPageY = answerKeyCutY ? Math.min(985, answerKeyCutY) : 985;

  // Image-only page fallback: split by large horizontal whitespace bands
  if (markers.length === 0 && chunks.length < 4) {
    const ink = findInkRegionInBand(canvas, 30, Math.min(965, maxPageY), 10, 990);
    if (!ink.hasInk) return [];
    const splits = detectHorizontalWhitespaceSplits(
      canvas,
      ink.inkTopY,
      ink.inkBottomY,
      ink.inkMinX,
      ink.inkMaxX
    );
    const bounds = [Math.max(15, ink.inkTopY - 8), ...splits, Math.min(maxPageY, ink.inkBottomY + 8)];
    const regions: DetectedRegion[] = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      if (bounds[i + 1] - bounds[i] < 45) continue;
      const tightened = tightenVerticalBoundsByInk(canvas, {
        ymin: bounds[i],
        xmin: 8,
        ymax: bounds[i + 1],
        xmax: 992,
      });
      const fitted = fitHorizontalBoundsByInk(canvas, tightened, 4, 996);
      regions.push({
        questionNumber: 0,
        pageNumber,
        column: 'full',
        box: fitted,
      });
    }
    return regions;
  }

  const buildCol = (
    colType: 'full' | 'left' | 'right',
    boundMinX: number,
    boundMaxX: number
  ): DetectedRegion[] => {
    const colMarkers = markers.filter((m) => (colType === 'full' ? true : m.col === colType));
    const colLines = lines.filter((l) =>
      colType === 'full'
        ? true
        : colType === 'left'
          ? (l.xStart + l.xEnd) / 2 < (gutterX ?? 500)
          : (l.xStart + l.xEnd) / 2 >= (gutterX ?? 500)
    );

    const results: DetectedRegion[] = [];

    if (colMarkers.length > 0 && (pageNumber > 1 || colType === 'right')) {
      const topGapEnd = colMarkers[0].y - 6;
      if (
        topGapEnd > 62 &&
        bandHasRealQuestionContinuation(colLines, 44, topGapEnd, colType, gutterX)
      ) {
        const ink = findInkRegionInBand(canvas, 44, topGapEnd, boundMinX, boundMaxX);
        if (ink.hasInk) {
          const tight = tightenVerticalBoundsByInk(canvas, {
            ymin: Math.max(26, ink.inkTopY - 8),
            xmin: boundMinX + 6,
            ymax: Math.min(topGapEnd, ink.inkBottomY + 8),
            xmax: boundMaxX - 6,
          });
          const withText = clampBoxWithTextChunks(tight, chunks, boundMinX, boundMaxX);
          const box = fitHorizontalBoundsByInk(canvas, withText, boundMinX, boundMaxX);
          results.push({
            questionNumber: 0,
            pageNumber,
            column: colType,
            isContinuationFromPrevious: true,
            box,
          });
        }
      }
    }

    for (let i = 0; i < colMarkers.length; i++) {
      const prevMarkerEnd =
        i > 0
          ? findBestHorizontalSplitY(
              canvas,
              Math.max(20, colMarkers[i].y - 14),
              Math.min(980, colMarkers[i].y + 10),
              boundMinX + 6,
              boundMaxX - 6,
              colMarkers[i].y
            )
          : colMarkers[i].y;

      const startY =
        i === 0
          ? Math.max(12, colMarkers[0].y - 4)
          : Math.max(colMarkers[i - 1].y + 24, prevMarkerEnd);

      const isLast = i === colMarkers.length - 1;
      const lastLineY = colLines[colLines.length - 1]?.y ?? maxPageY - 25;
      let rawEndY: number;
      if (!isLast) {
        const nextSplit = findBestHorizontalSplitY(
          canvas,
          Math.max(startY + 24, colMarkers[i + 1].y - 16),
          Math.min(maxPageY, colMarkers[i + 1].y + 6),
          boundMinX + 6,
          boundMaxX - 6,
          colMarkers[i + 1].y - 3
        );
        rawEndY = Math.max(startY + 32, nextSplit - 1);
      } else {
        rawEndY = Math.min(maxPageY, Math.max(startY + 75, lastLineY + 28));
      }

      const rawBox: NormalizedBox = {
        ymin: startY,
        xmin: boundMinX + 6,
        ymax: Math.min(maxPageY + 4, rawEndY),
        xmax: boundMaxX - 6,
      };
      const tight = tightenVerticalBoundsByInk(canvas, rawBox);
      const withText = clampBoxWithTextChunks(tight, chunks, boundMinX, boundMaxX);
      const fitted = fitHorizontalBoundsByInk(canvas, withText, boundMinX, boundMaxX);
      const hasOptionsInLastBox =
        isLast &&
        colLines.some(
          (l) => l.y >= startY && l.y <= fitted.ymax + 8 && lineHasMcqOptions(l.text)
        );
      results.push({
        questionNumber: colMarkers[i].qNum,
        pageNumber,
        column: colType,
        continuesOnNextPage: isLast && (fitted.ymax > 745 || !hasOptionsInLastBox),
        ...(colMarkers[i].sectionTitle ? { sectionTitle: colMarkers[i].sectionTitle } : {}),
        box: fitted,
      });
    }

    return resolveColumnOverlapsAndValleys(results, canvas, gutterX !== null, gutterX ?? 500);
  };

  if (gutterX !== null) {
    return [
      ...buildCol('left', 4, Math.min(540, gutterX + 10)),
      ...buildCol('right', Math.max(460, gutterX - 10), 996),
    ];
  }

  return buildCol('full', 4, 996);
}

/**
 * Post-processes AI-detected boxes on a page:
 * 1) Drops any boxes below mid-page Answer Key / Solutions cutoff.
 * 2) Detects 2-col accurately even when section banners span full width.
 * 3) Splits merged multi-question boxes at EVERY verified question start (including section resets).
 * 4) Recovers any verified printed question missed by AI.
 * 5) Captures top continuations cleanly without slicing Section Headers or diagrams belonging to Q1.
 * 6) Tightens margins using ink + text-chunk envelope so nothing ever clips.
 */
function refinePageBoxesWithTextAndInk(
  aiBoxes: DetectedRegion[],
  analysis: PageTextAnalysis,
  canvas: HTMLCanvasElement,
  pageNumber: number
): DetectedRegion[] {
  if (analysis.pageKind !== 'questions') {
    return [];
  }

  const maxCutY = analysis.answerKeyCutY ?? 1000;
  const clippedAiBoxes = aiBoxes
    .filter((b) => b.box.ymin < maxCutY - 16)
    .map((b) => ({
      ...b,
      box: {
        ...b.box,
        ymax: Math.min(b.box.ymax, maxCutY),
      },
    }));

  if (clippedAiBoxes.length === 0) return [];

  const nonContBoxes = clippedAiBoxes.filter((b) => !b.isContinuationFromPrevious);
  const hasWideBox = nonContBoxes.some((b) => b.box.xmax - b.box.xmin > 560);
  const hasNarrowLeft = nonContBoxes.some((b) => b.box.xmin < 250 && b.box.xmax <= 535);
  const hasNarrowRight = nonContBoxes.some((b) => b.box.xmin >= 460 && b.box.xmax > 650);
  const hasSideBySideOverlap = nonContBoxes.some((a) =>
    nonContBoxes.some(
      (b) =>
        a !== b &&
        a.box.xmax <= 535 &&
        b.box.xmin >= 465 &&
        Math.min(a.box.ymax, b.box.ymax) - Math.max(a.box.ymin, b.box.ymin) > 30
    )
  );

  const isTwoCol =
    analysis.gutterX !== null ||
    hasSideBySideOverlap ||
    (!hasWideBox && hasNarrowLeft && hasNarrowRight);
  const gutter = analysis.gutterX ?? 500;

  let working: DetectedRegion[] = clippedAiBoxes.map((b) => {
    if (!isTwoCol) {
      return { ...b, column: 'full' };
    }
    const inferredCol: 'left' | 'right' | 'full' =
      b.box.xmin < 300 && b.box.xmax > 670
        ? 'full'
        : (b.box.xmin + b.box.xmax) / 2 >= gutter
          ? 'right'
          : 'left';
    return { ...b, column: inferredCol };
  });

  working.sort((a, b) => {
    if (a.isContinuationFromPrevious !== b.isContinuationFromPrevious) {
      return a.isContinuationFromPrevious ? -1 : 1;
    }
    if (isTwoCol) {
      const rank = (col?: string) => (col === 'left' ? 0 : col === 'right' ? 1 : 0);
      const ra = rank(a.column);
      const rb = rank(b.column);
      if (ra !== rb) return ra - rb;
    }
    return a.box.ymin - b.box.ymin;
  });

  // Pass 1: Split ANY merged multi-question box at verified real question markers
  const splitList: DetectedRegion[] = [];
  for (let rIdx = 0; rIdx < working.length; rIdx++) {
    const reg = working[rIdx];
    if (reg.isContinuationFromPrevious) {
      splitList.push(reg);
      continue;
    }

    const insideMarkers = analysis.markers
      .filter((m) => {
        const inY = m.y >= reg.box.ymin + 14 && m.y <= reg.box.ymax - 14;
        const inX = !isTwoCol || reg.column === 'full' || m.col === reg.column;
        return inY && inX;
      })
      .sort((a, b) => a.y - b.y);

    const topMarker = analysis.markers.find((m) => {
      const nearTop = Math.abs(m.y - reg.box.ymin) <= 36;
      const inX = !isTwoCol || reg.column === 'full' || m.col === reg.column;
      return nearTop && inX;
    });

    const baseQ = topMarker?.qNum ?? reg.questionNumber;
    const baseSection = reg.sectionTitle || topMarker?.sectionTitle;

    const splitPoints = insideMarkers.filter((m) => {
      if (topMarker && Math.abs(m.y - topMarker.y) <= 18) return false;
      if (!topMarker && m.qNum === reg.questionNumber && m.y <= reg.box.ymin + 55) return false;

      // Do NOT split on m if another box in same column on this page already owns this vertical marker
      const claimedByOtherBox = working.some(
        (other, j) =>
          j !== rIdx &&
          (!isTwoCol || other.column === 'full' || other.column === m.col) &&
          m.y >= other.box.ymin - 18 &&
          m.y <= other.box.ymax - 12 &&
          other.questionNumber === m.qNum
      );
      if (claimedByOtherBox) return false;

      return true;
    });

    if (splitPoints.length === 0) {
      splitList.push(baseSection ? { ...reg, sectionTitle: baseSection } : reg);
    } else {
      let curY = reg.box.ymin;
      let curQ = baseQ;
      let curSec = baseSection;
      for (const sp of splitPoints) {
        if (sp.y - curY >= 28) {
          splitList.push({
            ...reg,
            questionNumber: curQ,
            continuesOnNextPage: false,
            ...(curSec ? { sectionTitle: curSec } : {}),
            box: { ...reg.box, ymin: curY, ymax: Math.max(curY + 28, sp.y - 4) },
          });
          curY = Math.max(curY + 28, sp.y - 2);
          curQ = sp.qNum;
          curSec = sp.sectionTitle;
        }
      }
      if (reg.box.ymax - curY >= 24) {
        splitList.push({
          ...reg,
          questionNumber: curQ,
          ...(curSec ? { sectionTitle: curSec } : {}),
          box: { ...reg.box, ymin: curY, ymax: reg.box.ymax },
        });
      }
    }
  }

  // Pass 1B: Recover any verified printed question markers skipped by AI (require >= 42 vertical span)
  const coveredMarkerSet = new Set<number>();
  analysis.markers.forEach((m, mIdx) => {
    const isCovered = splitList.some((b) => {
      if (b.isContinuationFromPrevious) return false;
      const sameCol = !isTwoCol || b.column === 'full' || b.column === m.col;
      return sameCol && m.y >= b.box.ymin - 24 && b.box.ymax - m.y >= 42;
    });
    if (isCovered) coveredMarkerSet.add(mIdx);
  });

  if (analysis.markers.length > 0 && coveredMarkerSet.size < analysis.markers.length) {
    for (let mIdx = 0; mIdx < analysis.markers.length; mIdx++) {
      if (coveredMarkerSet.has(mIdx)) continue;
      const m = analysis.markers[mIdx];
      const colVal: 'full' | 'left' | 'right' = isTwoCol ? m.col : 'full';
      const boundMinX = colVal === 'right' ? Math.max(460, gutter - 10) : 4;
      const boundMaxX = colVal === 'left' ? Math.min(540, gutter + 10) : 996;

      const nextMarkerInCol = analysis.markers
        .slice(mIdx + 1)
        .find((nm) => !isTwoCol || nm.col === colVal);
      const nextBoxInCol = splitList.find(
        (b) =>
          !b.isContinuationFromPrevious &&
          (!isTwoCol || b.column === 'full' || b.column === colVal) &&
          b.box.ymin > m.y + 20
      );

      let rawEndY = Math.min(maxCutY, 975);
      if (nextMarkerInCol) rawEndY = Math.min(rawEndY, nextMarkerInCol.y - 4);
      if (nextBoxInCol) rawEndY = Math.min(rawEndY, nextBoxInCol.box.ymin - 4);

      if (rawEndY - m.y >= 26) {
        splitList.push({
          questionNumber: m.qNum,
          pageNumber,
          column: colVal,
          ...(m.sectionTitle ? { sectionTitle: m.sectionTitle } : {}),
          box: {
            ymin: Math.max(12, m.y),
            xmin: boundMinX + 6,
            ymax: rawEndY,
            xmax: boundMaxX - 6,
          },
        });
      }
    }

    splitList.sort((a, b) => {
      if (a.isContinuationFromPrevious !== b.isContinuationFromPrevious) {
        return a.isContinuationFromPrevious ? -1 : 1;
      }
      if (isTwoCol) {
        const rank = (col?: string) => (col === 'left' ? 0 : col === 'right' ? 1 : 0);
        const ra = rank(a.column);
        const rb = rank(b.column);
        if (ra !== rb) return ra - rb;
      }
      return a.box.ymin - b.box.ymin;
    });
  }

  // Merge accidental unnumbered partial fragments on the SAME column/page right after a question
  const coalesced: DetectedRegion[] = [];
  for (const reg of splitList) {
    const prev = coalesced[coalesced.length - 1];
    const hasOwnQuestionNumber = reg.questionNumber > 0;
    const isUnnumberedSamePageFragment =
      !reg.isContinuationFromPrevious &&
      !hasOwnQuestionNumber &&
      prev &&
      prev.pageNumber === reg.pageNumber &&
      (!isTwoCol || prev.column === reg.column);

    if (isUnnumberedSamePageFragment) {
      prev.box = {
        ymin: Math.min(prev.box.ymin, reg.box.ymin),
        xmin: Math.min(prev.box.xmin, reg.box.xmin),
        ymax: Math.max(prev.box.ymax, reg.box.ymax),
        xmax: Math.max(prev.box.xmax, reg.box.xmax),
      };
      if (reg.continuesOnNextPage) prev.continuesOnNextPage = true;
    } else {
      coalesced.push(reg);
    }
  }

  // Resolve any adjacent overlaps or merged boundaries using pixel whitespace valleys
  working = resolveColumnOverlapsAndValleys(coalesced, canvas, isTwoCol, gutter);

  // Pass 2: Catch ONLY genuine uncaptured top-of-page OR top-of-right-column continuation fragments
  if (working.length > 0) {
    const colCandidates: Array<'full' | 'left' | 'right'> = isTwoCol ? ['left', 'right'] : ['full'];
    for (const targetCol of colCandidates) {
      if (pageNumber === 1 && targetCol !== 'right') continue;
      const alreadyHasCont = working.some(
        (w) => w.isContinuationFromPrevious && (!isTwoCol || w.column === targetCol || w.column === 'full')
      );
      if (alreadyHasCont) continue;

      const firstInCol = working.find(
        (w) => !w.isContinuationFromPrevious && (!isTwoCol || w.column === targetCol || w.column === 'full')
      );
      if (!firstInCol || firstInCol.box.ymin <= 68) continue;

      const limitMinX = isTwoCol && targetCol === 'right' ? Math.max(460, gutter - 10) : 4;
      const limitMaxX = isTwoCol && targetCol === 'left' ? Math.min(540, gutter + 10) : 996;

      if (
        bandHasRealQuestionContinuation(
          analysis.lines,
          44,
          firstInCol.box.ymin - 8,
          targetCol,
          analysis.gutterX
        )
      ) {
        const topInk = findInkRegionInBand(
          canvas,
          44,
          firstInCol.box.ymin - 8,
          limitMinX,
          limitMaxX
        );
        if (topInk.hasInk) {
          working.push({
            questionNumber: 0,
            pageNumber,
            column: targetCol,
            isContinuationFromPrevious: true,
            box: {
              ymin: Math.max(24, topInk.inkTopY - 8),
              xmin: limitMinX + 6,
              ymax: Math.min(firstInCol.box.ymin - 4, topInk.inkBottomY + 8),
              xmax: limitMaxX - 6,
            },
          });
        }
      }
    }
  }

  // Re-sort after Pass 2 continuations & tighten vertical/horizontal ink with safe text-chunk margins
  const finalSorted = resolveColumnOverlapsAndValleys(working, canvas, isTwoCol, gutter);
  return finalSorted.map((reg) => {
    const limitMinX =
      !isTwoCol || reg.column === 'full'
        ? 4
        : reg.column === 'right'
          ? Math.max(460, gutter - 12)
          : 4;
    const limitMaxX =
      !isTwoCol || reg.column === 'full'
        ? 996
        : reg.column === 'left'
          ? Math.min(540, gutter + 12)
          : 996;

    const tightenedV = tightenVerticalBoundsByInk(canvas, {
      ...reg.box,
      xmin: Math.max(limitMinX, reg.box.xmin),
      xmax: Math.min(limitMaxX, reg.box.xmax),
    });
    const withText = clampBoxWithTextChunks(tightenedV, analysis.chunks, limitMinX, limitMaxX);
    const fitted = fitHorizontalBoundsByInk(canvas, withText, limitMinX, limitMaxX);
    return {
      ...reg,
      box: fitted,
    };
  });
}

function buildEqualSlicesForPage(
  pageNumber: number,
  slicesCount: number,
  startingQuestionNumber: number
): DetectedRegion[] {
  const count = Math.max(1, Math.min(12, slicesCount));
  const topMargin = 28;
  const usable = 944;
  const step = Math.floor(usable / count);
  const res: DetectedRegion[] = [];
  for (let i = 0; i < count; i++) {
    res.push({
      questionNumber: startingQuestionNumber + i,
      pageNumber,
      column: 'full',
      box: {
        ymin: topMargin + i * step,
        xmin: 6,
        ymax: Math.min(992, topMargin + (i + 1) * step + 8),
        xmax: 994,
      },
    });
  }
  return res;
}

function groupAndStitchRegions(regions: DetectedRegion[]): {
  grouped: Array<{
    questionNumber: number;
    sectionTitle?: string;
    parts: Array<{ pageNumber: number; box: NormalizedBox }>;
  }>;
  stitchedCount: number;
} {
  const grouped: Array<{
    questionNumber: number;
    sectionTitle?: string;
    parts: Array<{ pageNumber: number; box: NormalizedBox; column?: 'full' | 'left' | 'right' }>;
  }> = [];
  let lastContinues = false;
  let stitchedCount = 0;

  for (const reg of regions) {
    const prev = grouped[grouped.length - 1];
    const prevLastPart = prev?.parts[prev.parts.length - 1];
    const isNextPage = Boolean(prevLastPart && reg.pageNumber === prevLastPart.pageNumber + 1);
    const isSamePageRightColTop = Boolean(
      prevLastPart &&
        reg.pageNumber === prevLastPart.pageNumber &&
        prevLastPart.column === 'left' &&
        reg.column === 'right' &&
        reg.box.ymin < 320
    );

    const isSameNumberContinuation =
      Boolean(prev && prevLastPart && (isNextPage || isSamePageRightColTop) && !reg.sectionTitle) &&
      reg.questionNumber > 0 &&
      reg.questionNumber === prev.questionNumber &&
      (lastContinues || prevLastPart.box.ymax >= 740) &&
      reg.box.ymin < 360;

    const isContinuation =
      Boolean(prev) &&
      (reg.isContinuationFromPrevious ||
        (reg.questionNumber === 0 && reg.box.ymin < 450 && (isNextPage || isSamePageRightColTop)) ||
        isSameNumberContinuation);

    if (isContinuation && prev) {
      prev.parts.push({ pageNumber: reg.pageNumber, box: reg.box, column: reg.column });
      stitchedCount++;
      lastContinues = Boolean(reg.continuesOnNextPage);
    } else {
      grouped.push({
        questionNumber: reg.questionNumber > 0 ? reg.questionNumber : grouped.length + 1,
        ...(reg.sectionTitle ? { sectionTitle: reg.sectionTitle } : {}),
        parts: [{ pageNumber: reg.pageNumber, box: reg.box, column: reg.column }],
      });
      lastContinues = Boolean(reg.continuesOnNextPage);
    }
  }

  return {
    grouped: grouped.map((g) => ({
      questionNumber: g.questionNumber,
      ...(g.sectionTitle ? { sectionTitle: g.sectionTitle } : {}),
      parts: g.parts.map(({ pageNumber, box }) => ({ pageNumber, box })),
    })),
    stitchedCount,
  };
}

function deriveDetectedSections(
  items: Array<{ sectionTitle?: string }>,
  totalSlides: number
): ExamSection[] {
  if (totalSlides < 2) return [];

  const transitions: Array<{ startIdx: number; name: string }> = [];
  let lastSeenName = '';

  for (let i = 0; i < totalSlides; i++) {
    const raw = items[i]?.sectionTitle?.trim();
    if (!raw) continue;
    const cleaned = cleanSectionLabel(raw);
    if (!cleaned) continue;
    if (cleaned.toLowerCase() !== lastSeenName.toLowerCase()) {
      transitions.push({ startIdx: i, name: cleaned });
      lastSeenName = cleaned;
    }
  }

  if (transitions.length < 2) return [];

  const result: ExamSection[] = [];
  if (transitions[0].startIdx > 0) {
    result.push({
      id: 'sec_1',
      name: 'Section 1',
      startQuestion: 1,
      endQuestion: transitions[0].startIdx,
    });
  }

  for (let t = 0; t < transitions.length; t++) {
    const startQ = transitions[t].startIdx + 1;
    const endQ =
      t < transitions.length - 1 ? transitions[t + 1].startIdx : totalSlides;
    if (endQ >= startQ) {
      result.push({
        id: `sec_${result.length + 1}`,
        name: transitions[t].name,
        startQuestion: startQ,
        endQuestion: endQ,
      });
    }
  }

  return result;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function processPdfToQuestionSlides(
  file: File,
  targetTotalQuestions: number,
  preferAI: boolean,
  onProgress: (p: DetectionProgress) => void
): Promise<{
  pages: RenderedPage[];
  slides: QuestionSlide[];
  detectedSections: ExamSection[];
  detectionMode: 'ai' | 'offline';
  stitchedCount: number;
  skippedNonQuestionPages: number[];
  detectedAnswerKey?: AnswerOption[];
  aiWarning?: string;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const totalPages = pdf.numPages;

  const pages: RenderedPage[] = [];
  const pageCanvases = new Map<number, HTMLCanvasElement>();
  const pageAnalyses = new Map<number, PageTextAnalysis>();
  const offlineBoxesByPage = new Map<number, DetectedRegion[]>();
  const skippedPageSet = new Set<number>();

  let highestQuestionNumberSeen = 0;

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress({
      stage: 'rendering',
      currentPage: pageNum,
      totalPages,
      detectedCount: 0,
      stitchedCount: 0,
      mode: preferAI && navigator.onLine ? 'ai' : 'offline',
    });

    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.9 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to create PDF canvas context');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const imageDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    pages.push({
      pageNumber: pageNum,
      imageDataUrl,
      width: canvas.width,
      height: canvas.height,
    });
    pageCanvases.set(pageNum, canvas);

    const analysis = await analyzePageText(page, viewport);

    // Cross-page Answer Key / Solutions continuation check:
    // Only mark as answer_key if it has actual answer-key rows and NO section banners or long question stems!
    const hasSectionBanner = analysis.lines.some((l) => Boolean(parseSectionHeaderLine(l.text)));
    const hasLongQuestionText =
      analysis.lines.filter((l) => l.text.length > 52).length >= 3 && analysis.answerRowCount < 2;
    if (
      analysis.pageKind === 'questions' &&
      highestQuestionNumberSeen >= 8 &&
      !analysis.hasOptionBlocks &&
      !hasSectionBanner &&
      !hasLongQuestionText &&
      analysis.answerRowCount >= 2 &&
      analysis.markers.length >= 4 &&
      analysis.markers[0].qNum <= highestQuestionNumberSeen
    ) {
      analysis.pageKind = 'answer_key';
    }

    pageAnalyses.set(pageNum, analysis);

    if (analysis.pageKind !== 'questions') {
      skippedPageSet.add(pageNum);
      offlineBoxesByPage.set(pageNum, []);
    } else {
      for (const m of analysis.markers) {
        if (m.qNum > highestQuestionNumberSeen) {
          highestQuestionNumberSeen = m.qNum;
        }
      }
      offlineBoxesByPage.set(
        pageNum,
        buildOfflineRegionsFromAnalysis(analysis, canvas, pageNum)
      );
    }
  }

  let usedMode: 'ai' | 'offline' = preferAI && navigator.onLine ? 'ai' : 'offline';
  let aiWarning: string | undefined;

  const detectedByPage = new Map<number, DetectedRegion[]>();
  let runningCount = 0;

  if (usedMode === 'ai') {
    const CONCURRENCY = 2;
    const questionPages = pages.filter((p) => pageAnalyses.get(p.pageNumber)?.pageKind === 'questions');
    for (const p of pages) {
      if (pageAnalyses.get(p.pageNumber)?.pageKind !== 'questions') {
        detectedByPage.set(p.pageNumber, []);
      }
    }

    let nextIdx = 0;
    let consecutiveFailures = 0;
    let aiAborted = false;
    let aiSuccessCount = 0;
    let pageFallbackCount = 0;

    const callDetectApi = async (imageDataUrl: string, pageNumber: number) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const resp = await fetch('/api/detect-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pageImageBase64: imageDataUrl,
            pageNumber,
          }),
        });

        if (resp.ok) {
          return (await resp.json()) as {
            pageType?: string;
            boxes?: Array<{
              questionNumber: number;
              ymin: number;
              xmin: number;
              ymax: number;
              xmax: number;
              column?: 'full' | 'left' | 'right';
              isContinuationFromPrevious?: boolean;
              continuesOnNextPage?: boolean;
              sectionTitle?: string;
            }>;
          };
        }

        if (resp.status === 503 && attempt === 0) {
          await sleep(1200);
          continue;
        }

        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Server status ${resp.status}`);
      }
      throw new Error('Detection service temporarily busy.');
    };

    const worker = async () => {
      while (!aiAborted) {
        const idx = nextIdx++;
        if (idx >= questionPages.length) return;
        const p = questionPages[idx];
        const analysis = pageAnalyses.get(p.pageNumber)!;
        const canvas = pageCanvases.get(p.pageNumber)!;

        try {
          const data = await callDetectApi(p.imageDataUrl, p.pageNumber);
          consecutiveFailures = 0;
          aiSuccessCount++;

          const aiPageType = (data.pageType || 'questions').toLowerCase().trim();
          const localFallback = offlineBoxesByPage.get(p.pageNumber) || [];
          if (aiPageType !== 'questions' && !(analysis.pageKind === 'questions' && analysis.markers.length >= 2)) {
            skippedPageSet.add(p.pageNumber);
            detectedByPage.set(p.pageNumber, []);
          } else {
            const rawAiBoxes: DetectedRegion[] = (data.boxes || []).map((b) => ({
              questionNumber: b.questionNumber,
              pageNumber: p.pageNumber,
              column: b.column || 'full',
              isContinuationFromPrevious: Boolean(b.isContinuationFromPrevious || b.questionNumber === 0),
              continuesOnNextPage: Boolean(b.continuesOnNextPage),
              ...(b.sectionTitle ? { sectionTitle: b.sectionTitle } : {}),
              box: {
                ymin: Math.max(0, b.ymin - 4),
                xmin: Math.max(0, b.xmin - 8),
                ymax: Math.min(1000, b.ymax + 6),
                xmax: Math.min(1000, b.xmax + 10),
              },
            }));

            const refined =
              rawAiBoxes.length > 0
                ? refinePageBoxesWithTextAndInk(rawAiBoxes, analysis, canvas, p.pageNumber)
                : localFallback;
            const finalBoxes = refined.length > 0 ? refined : localFallback;

            detectedByPage.set(p.pageNumber, finalBoxes);
            runningCount += finalBoxes.filter((b) => !b.isContinuationFromPrevious).length;
          }
        } catch {
          consecutiveFailures++;
          pageFallbackCount++;
          const localBoxes = offlineBoxesByPage.get(p.pageNumber) || [];
          detectedByPage.set(p.pageNumber, localBoxes);
          runningCount += localBoxes.filter((b) => !b.isContinuationFromPrevious).length;

          if (consecutiveFailures >= 3) {
            aiAborted = true;
          }
        }

        onProgress({
          stage: 'detecting',
          currentPage: Math.min(totalPages, detectedByPage.size),
          totalPages,
          detectedCount: runningCount,
          stitchedCount: 0,
          mode: aiAborted ? 'offline' : 'ai',
        });
      }
    };

    if (questionPages.length > 0) {
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, questionPages.length) }, () => worker())
      );
    }

    if (aiAborted) {
      for (const p of pages) {
        if (!detectedByPage.has(p.pageNumber)) {
          detectedByPage.set(p.pageNumber, offlineBoxesByPage.get(p.pageNumber) || []);
        }
      }
      if (aiSuccessCount === 0) {
        usedMode = 'offline';
        aiWarning =
          'Smart AI vision was temporarily busy, so high-accuracy local layout & ink cropping was used. You can fine-tune any slide below.';
      } else {
        aiWarning =
          'AI vision was busy on a few pages, so local layout cropping stepped in automatically to finish without delay.';
      }
    } else if (pageFallbackCount > 0) {
      aiWarning = `${pageFallbackCount} busy page(s) used automatic local layout cropping alongside AI detection.`;
    }
  } else {
    for (const p of pages) {
      const fallback = offlineBoxesByPage.get(p.pageNumber) || [];
      detectedByPage.set(p.pageNumber, fallback);
      runningCount += fallback.filter((b) => !b.isContinuationFromPrevious).length;
      onProgress({
        stage: 'detecting',
        currentPage: p.pageNumber,
        totalPages,
        detectedCount: runningCount,
        stitchedCount: 0,
        mode: 'offline',
      });
    }
  }

  const flatRegions: DetectedRegion[] = [];
  for (const p of pages) {
    const items = detectedByPage.get(p.pageNumber) || [];
    flatRegions.push(...items);
  }

  if (flatRegions.length === 0 && pages.length > 0) {
    const questionOnlyPages = pages.filter((p) => !skippedPageSet.has(p.pageNumber));
    const slicePages = questionOnlyPages.length > 0 ? questionOnlyPages : pages;
    const perPage = Math.max(1, Math.ceil(targetTotalQuestions / slicePages.length));
    let qCursor = 1;
    for (const p of slicePages) {
      const remaining = Math.max(0, targetTotalQuestions - (qCursor - 1));
      const countForThisPage = Math.min(perPage, remaining || perPage);
      flatRegions.push(...buildEqualSlicesForPage(p.pageNumber, countForThisPage, qCursor));
      qCursor += countForThisPage;
      if (flatRegions.length >= targetTotalQuestions) break;
    }
  }

  const { grouped, stitchedCount } = groupAndStitchRegions(flatRegions);
  const itemsToRender = grouped;
  const detectedSections = deriveDetectedSections(itemsToRender, itemsToRender.length);

  const findSectionForQuestion = (qNum: number): string | undefined => {
    const hit = detectedSections.find((s) => qNum >= s.startQuestion && qNum <= s.endQuestion);
    return hit?.name;
  };

  const slides: QuestionSlide[] = [];
  for (let idx = 0; idx < itemsToRender.length; idx++) {
    const item = itemsToRender[idx];
    const partsWithImages: Array<{ pageImageDataUrl: string; box: NormalizedBox }> = [];

    for (const part of item.parts) {
      const page = pages.find((pg) => pg.pageNumber === part.pageNumber);
      if (page) {
        partsWithImages.push({
          pageImageDataUrl: page.imageDataUrl,
          box: part.box,
        });
      }
    }

    if (partsWithImages.length === 0) continue;

    onProgress({
      stage: 'cropping',
      currentPage: item.parts[0].pageNumber,
      totalPages,
      detectedCount: itemsToRender.length,
      stitchedCount,
      mode: usedMode,
    });

    const slideImage = await stitchPartsIntoSingleImage(partsWithImages);
    const qNumber = idx + 1;
    const secName = findSectionForQuestion(qNumber);
    slides.push({
      index: idx,
      questionNumber: qNumber,
      pageNumber: item.parts[0].pageNumber,
      box: item.parts[0].box,
      parts: item.parts,
      imageDataUrl: slideImage,
      ...(secName ? { sectionName: secName } : {}),
    });
  }

  const skippedNonQuestionPages = Array.from(skippedPageSet).sort((a, b) => a - b);

  // Extract answer key quietly from any detected answer_key pages or bottom key sections
  const keyCandidateLines: string[] = [];
  for (const p of pages) {
    const analysis = pageAnalyses.get(p.pageNumber);
    if (!analysis) continue;
    if (analysis.pageKind === 'answer_key' || skippedPageSet.has(p.pageNumber)) {
      for (const l of analysis.lines) keyCandidateLines.push(l.text);
    } else if (analysis.answerKeyCutY !== null) {
      for (const l of analysis.lines) {
        if (l.y >= analysis.answerKeyCutY) keyCandidateLines.push(l.text);
      }
    }
  }
  const extractedKey =
    keyCandidateLines.length > 0 && slides.length > 0
      ? extractAnswerKeyFromTextLines(keyCandidateLines, slides.length)
      : { answerKey: [] as AnswerOption[], count: 0 };

  onProgress({
    stage: 'done',
    currentPage: totalPages,
    totalPages,
    detectedCount: slides.length,
    stitchedCount,
    mode: usedMode,
  });

  return {
    pages,
    slides,
    detectedSections,
    detectionMode: usedMode,
    stitchedCount,
    skippedNonQuestionPages,
    ...(extractedKey.count >= Math.min(3, slides.length)
      ? { detectedAnswerKey: extractedKey.answerKey }
      : {}),
    aiWarning,
  };
}
