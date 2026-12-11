import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExamSection, NormalizedBox, QuestionSlide } from '../types';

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
  markers: Array<{
    qNum: number;
    y: number;
    xStart: number;
    col: 'full' | 'left' | 'right';
    sectionTitle?: string;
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

  for (let py = 0; py < bh; py += 2) {
    for (let px = 0; px < bw; px += 2) {
      const idx = (py * bw + px) * 4;
      if (data[idx] < 232 || data[idx + 1] < 232 || data[idx + 2] < 232) {
        darkPixels++;
        if (py < minPy) minPy = py;
        if (py > maxPy) maxPy = py;
        if (px < minPx) minPx = px;
        if (px > maxPx) maxPx = px;
      }
    }
  }

  const sampledTotal = Math.max(1, Math.ceil(bh / 2) * Math.ceil(bw / 2));
  const density = darkPixels / sampledTotal;
  const inkSpanY = ((maxPy - minPy) / h) * 1000;

  const hasInk = darkPixels > 18 && density > 0.0025 && inkSpanY > 14;
  return {
    hasInk,
    inkTopY: Math.max(0, Math.round(((sy + minPy) / h) * 1000)),
    inkBottomY: Math.min(1000, Math.round(((sy + maxPy) / h) * 1000)),
    inkMinX: Math.max(0, Math.round(((sx + minPx) / w) * 1000)),
    inkMaxX: Math.min(1000, Math.round(((sx + maxPx) / w) * 1000)),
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
 * Expands box horizontally so no left/right ink (text, diagrams, options) is ever clipped.
 */
function expandHorizontalBoundsByInk(
  canvas: HTMLCanvasElement,
  box: NormalizedBox,
  limitMinX: number,
  limitMaxX: number
): NormalizedBox {
  const scan = findInkRegionInBand(canvas, box.ymin, box.ymax, limitMinX, limitMaxX);
  if (!scan.hasInk) {
    return {
      ...box,
      xmin: Math.min(box.xmin, limitMinX + 8),
      xmax: Math.max(box.xmax, limitMaxX - 8),
    };
  }
  return {
    ...box,
    xmin: Math.max(limitMinX, Math.min(box.xmin, scan.inkMinX - 18)),
    xmax: Math.min(limitMaxX, Math.max(box.xmax, scan.inkMaxX + 22)),
  };
}

function detectColumnGutterX(chunks: TextChunk[]): number | null {
  const usable = chunks.filter((c) => c.y >= 45 && c.y <= 945);
  const leftCount = usable.filter((c) => c.xEnd <= 495).length;
  const rightCount = usable.filter((c) => c.xStart >= 505).length;
  if (leftCount < 12 || rightCount < 12) return null;

  let bestX = 500;
  let minCrossings = Infinity;
  for (let x = 440; x <= 560; x += 5) {
    const crossings = usable.filter((c) => c.xStart < x - 4 && c.xEnd > x + 4).length;
    if (crossings < minCrossings) {
      minCrossings = crossings;
      bestX = x;
    }
  }

  if (minCrossings > Math.max(3, Math.floor(usable.length * 0.04))) {
    return null;
  }
  return bestX;
}

function parseQuestionNumberFromLine(
  text: string
): { qNum: number; explicitQ: boolean; isBare: boolean } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Explicit prefix: "Q69 ...", "Q. 69", "Question 69:", "Prashn 69)"
  const explicitMatch = trimmed.match(
    /^(?:Q\.?\s*|Question\s*|Prashn\s*)(\d{1,3})(?:\s*[\.)\]:-]|\s+|$)/i
  );
  if (explicitMatch) {
    const n = parseInt(explicitMatch[1], 10);
    if (n >= 1 && n <= 300) return { qNum: n, explicitQ: true, isBare: false };
  }

  // Standard numbered start: "69. Find...", "69) Find...", "69: Find..."
  // Avoid "(1)".."(4)" since those are almost always MCQ options or sub-items
  const numberedMatch = trimmed.match(/^(?:\((\d{1,3})\)|(\d{1,3})\s*[\.)\]:-])(?:\s+|$)/);
  if (numberedMatch) {
    const isParen = Boolean(numberedMatch[1]);
    const n = parseInt(numberedMatch[1] || numberedMatch[2], 10);
    if (n >= 1 && n <= 300 && !(isParen && n <= 4)) {
      return { qNum: n, explicitQ: false, isBare: false };
    }
  }

  return null;
}

const KNOWN_SUBJECT_REGEX =
  /^(?:IQ|I\.Q\.|MENTAL ABILITY|GENERAL INTELLIGENCE|REASONING|LOGICAL REASONING|VERBAL REASONING|PHYSICS|CHEMISTRY|MATHEMATICS|MATHS|MATH|BIOLOGY|BOTANY|ZOOLOGY|ENGLISH|ENGLISH COMPREHENSION|GENERAL KNOWLEDGE|GENERAL AWARENESS|GENERAL STUDIES|GK|APTITUDE|QUANTITATIVE APTITUDE|NUMERICAL ABILITY|DATA INTERPRETATION|COMPUTER SCIENCE|COMPUTER|CURRENT AFFAIRS|HINDI|SOCIAL SCIENCE|SCIENCE)$/i;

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
  if (!line || line.length > 68) return null;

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
    // Format nicely (preserve IQ / GK uppercase, Title Case others)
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

  const rawMarkers: Array<{
    qNum: number;
    y: number;
    xStart: number;
    col: 'full' | 'left' | 'right';
    explicitQ: boolean;
  }> = [];

  for (const line of lines) {
    if (line.y < 30 || line.y > 960) continue;
    const col: 'full' | 'left' | 'right' =
      gutterX === null ? 'full' : line.xStart < gutterX ? 'left' : 'right';
    const colLeftEdge = col === 'right' && gutterX !== null ? gutterX : 0;

    if (line.xStart > colLeftEdge + 215) continue;

    const parsed = parseQuestionNumberFromLine(line.text);
    if (parsed) {
      const prevSameCol = [...rawMarkers].reverse().find((mk) => mk.col === col);
      if (!prevSameCol || Math.abs(line.y - prevSameCol.y) > 22) {
        rawMarkers.push({
          qNum: parsed.qNum,
          y: Math.max(12, line.y - 14),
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

  // Keep strictly monotonic sequential markers (prevents sub-items 1., 2., 3. inside Q.61 from slicing Q.61!)
  const orderedRaw = [...rawMarkers];
  if (verifiedGutter !== null) {
    orderedRaw.sort((a, b) => {
      if (a.col !== b.col) return a.col === 'left' ? -1 : 1;
      return a.y - b.y;
    });
  } else {
    orderedRaw.sort((a, b) => a.y - b.y);
  }

  const filteredMarkers: Array<{
    qNum: number;
    y: number;
    xStart: number;
    col: 'full' | 'left' | 'right';
    sectionTitle?: string;
  }> = [];
  for (const mk of orderedRaw) {
    const colVal: 'full' | 'left' | 'right' = verifiedGutter === null ? 'full' : mk.col;
    const prev = filteredMarkers[filteredMarkers.length - 1];
    const prevSameCol = [...filteredMarkers].reverse().find((p) => p.col === colVal);
    const minSearchY = prevSameCol ? prevSameCol.y + 12 : 20;
    const sectionTitle = findSectionHeaderAboveMarker(
      lines,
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
        ...(sectionTitle ? { sectionTitle } : {}),
      });
      continue;
    }
    if (mk.qNum > prev.qNum && (mk.qNum <= prev.qNum + 12 || mk.explicitQ)) {
      filteredMarkers.push({
        qNum: mk.qNum,
        y: mk.y,
        xStart: mk.xStart,
        col: colVal,
        ...(sectionTitle ? { sectionTitle } : {}),
      });
    } else if (mk.explicitQ && mk.qNum > prev.qNum) {
      filteredMarkers.push({
        qNum: mk.qNum,
        y: mk.y,
        xStart: mk.xStart,
        col: colVal,
        ...(sectionTitle ? { sectionTitle } : {}),
      });
    }
  }

  return { chunks, lines, gutterX: verifiedGutter, markers: filteredMarkers };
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

  // Find wide blank gaps (>= 32px) separating content blocks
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

function buildOfflineRegionsFromAnalysis(
  analysis: PageTextAnalysis,
  canvas: HTMLCanvasElement,
  pageNumber: number
): DetectedRegion[] {
  const { lines, chunks, gutterX, markers } = analysis;

  // Image-only page fallback: split by large horizontal whitespace bands
  if (markers.length === 0 && chunks.length < 4) {
    const ink = findInkRegionInBand(canvas, 30, 965, 10, 990);
    if (!ink.hasInk) return [];
    const splits = detectHorizontalWhitespaceSplits(
      canvas,
      ink.inkTopY,
      ink.inkBottomY,
      ink.inkMinX,
      ink.inkMaxX
    );
    const bounds = [Math.max(15, ink.inkTopY - 8), ...splits, Math.min(988, ink.inkBottomY + 8)];
    const regions: DetectedRegion[] = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      if (bounds[i + 1] - bounds[i] < 45) continue;
      const tightened = tightenVerticalBoundsByInk(canvas, {
        ymin: bounds[i],
        xmin: 8,
        ymax: bounds[i + 1],
        xmax: 992,
      });
      const expanded = expandHorizontalBoundsByInk(canvas, tightened, 4, 996);
      regions.push({
        questionNumber: 0,
        pageNumber,
        column: 'full',
        box: expanded,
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

    if (colMarkers.length > 0 && pageNumber > 1) {
      const topGapEnd = colMarkers[0].y - 8;
      if (topGapEnd > 48) {
        const ink = findInkRegionInBand(canvas, 40, topGapEnd, boundMinX, boundMaxX);
        if (ink.hasInk) {
          const tight = tightenVerticalBoundsByInk(canvas, {
            ymin: Math.max(20, ink.inkTopY - 8),
            xmin: boundMinX + 8,
            ymax: Math.min(topGapEnd, ink.inkBottomY + 8),
            xmax: boundMaxX - 8,
          });
          const box = expandHorizontalBoundsByInk(canvas, tight, boundMinX, boundMaxX);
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
      const startY = colMarkers[i].y;
      const isLast = i === colMarkers.length - 1;
      const lastLineY = colLines[colLines.length - 1]?.y ?? 950;
      const rawEndY = !isLast
        ? Math.max(startY + 40, colMarkers[i + 1].y - 6)
        : Math.min(985, Math.max(startY + 80, lastLineY + 28));

      const rawBox: NormalizedBox = {
        ymin: startY,
        xmin: boundMinX + 8,
        ymax: Math.min(990, rawEndY),
        xmax: boundMaxX - 8,
      };
      const tight = tightenVerticalBoundsByInk(canvas, rawBox);
      const expanded = expandHorizontalBoundsByInk(canvas, tight, boundMinX, boundMaxX);
      results.push({
        questionNumber: colMarkers[i].qNum,
        pageNumber,
        column: colType,
        continuesOnNextPage: isLast && expanded.ymax > 800,
        ...(colMarkers[i].sectionTitle ? { sectionTitle: colMarkers[i].sectionTitle } : {}),
        box: expanded,
      });
    }

    return results;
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
 * 1) Validates single-col vs 2-col so single-column questions NEVER get clipped down the middle.
 * 2) Splits any merged box whenever PDF text markers show 2+ questions inside it (including missing sequential numbers!).
 * 3) Captures uncaptured OR swallowed top-of-page continuations (diagrams + options from previous page).
 * 4) Tightens vertical ink & expands horizontal bounds so zero edges clip and zero blank whitespace remains.
 */
function refinePageBoxesWithTextAndInk(
  aiBoxes: DetectedRegion[],
  analysis: PageTextAnalysis,
  canvas: HTMLCanvasElement,
  pageNumber: number
): DetectedRegion[] {
  const nonContBoxes = aiBoxes.filter((b) => !b.isContinuationFromPrevious);
  const hasWideBox = nonContBoxes.some((b) => b.box.xmax - b.box.xmin > 580);
  const hasNarrowLeft = nonContBoxes.some((b) => b.box.xmin < 250 && b.box.xmax <= 535);
  const hasNarrowRight = nonContBoxes.some((b) => b.box.xmin >= 460 && b.box.xmax > 650);
  const isTwoCol =
    analysis.gutterX !== null || (!hasWideBox && hasNarrowLeft && hasNarrowRight);
  const gutter = analysis.gutterX ?? 500;

  let working: DetectedRegion[] = aiBoxes.map((b) => {
    if (!isTwoCol) {
      return {
        ...b,
        column: 'full',
        box: {
          ...b.box,
          xmin: Math.min(b.box.xmin, 12),
          xmax: Math.max(b.box.xmax, 988),
        },
      };
    }
    const inferredCol: 'left' | 'right' | 'full' =
      b.box.xmin < 320 && b.box.xmax > 650
        ? 'full'
        : b.box.xmin >= gutter - 50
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

  // Pass 1: Split any box containing multiple PDF text question markers
  const splitList: DetectedRegion[] = [];
  for (let rIdx = 0; rIdx < working.length; rIdx++) {
    const reg = working[rIdx];
    if (reg.isContinuationFromPrevious) {
      splitList.push(reg);
      continue;
    }

    const insideMarkers = analysis.markers
      .filter((m) => {
        const inY = m.y >= reg.box.ymin + 14 && m.y <= reg.box.ymax - 22;
        const inX = !isTwoCol || reg.column === 'full' || m.col === reg.column;
        return inY && inX;
      })
      .sort((a, b) => a.y - b.y);

    const topMarker = analysis.markers.find((m) => {
      const nearTop = Math.abs(m.y - reg.box.ymin) <= 24;
      const inX = !isTwoCol || reg.column === 'full' || m.col === reg.column;
      return nearTop && inX;
    });

    const baseQ = topMarker?.qNum ?? reg.questionNumber;
    const baseSection = reg.sectionTitle || topMarker?.sectionTitle;
    const splitPoints = insideMarkers.filter((m) => {
      if (topMarker && m.qNum === topMarker.qNum) return false;
      if (baseQ >= 1) {
        return m.qNum > baseQ && m.qNum <= baseQ + 5;
      }
      return true;
    });

    if (splitPoints.length === 0 && baseQ >= 1) {
      const expectedNext = baseQ + 1;
      const nextReg = working[rIdx + 1];
      const nextSkippedIt = !nextReg || nextReg.questionNumber >= expectedNext + 1;
      if (nextSkippedIt || reg.box.ymax - reg.box.ymin > 280) {
        const seqRegex = new RegExp(`^(?:Q\\.?\\s*)?${expectedNext}(?:\\s*[\\.)\\]:-]|\\s+)`, 'i');
        const seqLine = analysis.lines.find((l) => {
          const inY = l.y >= reg.box.ymin + 36 && l.y <= reg.box.ymax - 24;
          const colEdge = isTwoCol && reg.column === 'right' ? gutter : 0;
          const inCol = !isTwoCol || reg.column === 'full' || (l.xStart < gutter) === (reg.column === 'left');
          return inY && inCol && l.xStart <= colEdge + 260 && seqRegex.test(l.text.trim());
        });
        if (seqLine) {
          splitPoints.push({
            qNum: expectedNext,
            y: Math.max(12, seqLine.y - 14),
            xStart: seqLine.xStart,
            col: reg.column || 'full',
          });
        }
      }
    }

    if (splitPoints.length === 0) {
      splitList.push(baseSection ? { ...reg, sectionTitle: baseSection } : reg);
    } else {
      let curY = reg.box.ymin;
      let curQ = baseQ;
      let curSec = baseSection;
      for (const sp of splitPoints) {
        if (sp.y - curY >= 32) {
          splitList.push({
            ...reg,
            questionNumber: curQ,
            ...(curSec ? { sectionTitle: curSec } : {}),
            box: { ...reg.box, ymin: curY, ymax: Math.max(curY + 30, sp.y - 4) },
          });
          curY = Math.max(curY + 30, sp.y - 2);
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

  // Merge accidental partial fragments (boxes with no new questionNumber on the SAME page right after a question)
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

  working = coalesced;

  // Pass 2: Catch uncaptured OR swallowed top-of-page continuation fragments (diagram + 4 options on page N+1)
  if (pageNumber > 1 && working.length > 0) {
    const alreadyHasCont = working.some((w) => w.isContinuationFromPrevious);
    if (!alreadyHasCont) {
      const nonCont = working.filter((w) => !w.isContinuationFromPrevious);
      const firstBox = nonCont[0];
      if (firstBox) {
        const limitMinX = isTwoCol && firstBox.column === 'right' ? gutter - 10 : 4;
        const limitMaxX = isTwoCol && firstBox.column === 'left' ? gutter + 10 : 996;
        const matchingMarkers = analysis.markers.filter(
          (m) => !isTwoCol || firstBox.column === 'full' || m.col === firstBox.column
        );
        const firstMarker = matchingMarkers[0];

        if (firstBox.box.ymin > 75) {
          const topInk = findInkRegionInBand(
            canvas,
            40,
            firstBox.box.ymin - 10,
            limitMinX,
            limitMaxX
          );
          if (topInk.hasInk) {
            working.unshift({
              questionNumber: 0,
              pageNumber,
              column: firstBox.column,
              isContinuationFromPrevious: true,
              box: {
                ymin: Math.max(18, topInk.inkTopY - 8),
                xmin: limitMinX + 6,
                ymax: Math.min(firstBox.box.ymin - 6, topInk.inkBottomY + 8),
                xmax: limitMaxX - 6,
              },
            });
          }
        } else if (firstMarker && firstBox.box.ymin < firstMarker.y - 45) {
          const swallowedInk = findInkRegionInBand(
            canvas,
            38,
            firstMarker.y - 12,
            limitMinX,
            limitMaxX
          );
          if (swallowedInk.hasInk) {
            const origYmin = firstBox.box.ymin;
            firstBox.box = {
              ...firstBox.box,
              ymin: Math.max(origYmin + 20, firstMarker.y - 2),
            };
            working.unshift({
              questionNumber: 0,
              pageNumber,
              column: firstBox.column,
              isContinuationFromPrevious: true,
              box: {
                ymin: Math.max(18, swallowedInk.inkTopY - 8),
                xmin: limitMinX + 6,
                ymax: Math.min(firstMarker.y - 6, swallowedInk.inkBottomY + 8),
                xmax: limitMaxX - 6,
              },
            });
          }
        }
      }
    }
  }

  // Final pass: tighten vertical ink (removes excess blank margin!) & expand horizontal bounds
  return working.map((reg) => {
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

    const expanded = expandHorizontalBoundsByInk(canvas, reg.box, limitMinX, limitMaxX);
    const tightened = tightenVerticalBoundsByInk(canvas, expanded);
    return {
      ...reg,
      box: tightened,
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
    parts: Array<{ pageNumber: number; box: NormalizedBox }>;
  }> = [];
  let stitchedCount = 0;

  for (const reg of regions) {
    const isContinuation =
      reg.isContinuationFromPrevious ||
      (reg.questionNumber === 0 && grouped.length > 0 && reg.box.ymin < 420);

    if (isContinuation && grouped.length > 0) {
      const prev = grouped[grouped.length - 1];
      prev.parts.push({ pageNumber: reg.pageNumber, box: reg.box });
      stitchedCount++;
    } else {
      grouped.push({
        questionNumber: reg.questionNumber > 0 ? reg.questionNumber : grouped.length + 1,
        ...(reg.sectionTitle ? { sectionTitle: reg.sectionTitle } : {}),
        parts: [{ pageNumber: reg.pageNumber, box: reg.box }],
      });
    }
  }

  return { grouped, stitchedCount };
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

  // Only propose sections if at least 2 distinct sections exist in the PDF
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
  aiWarning?: string;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const totalPages = pdf.numPages;

  const pages: RenderedPage[] = [];
  const pageCanvases = new Map<number, HTMLCanvasElement>();
  const pageAnalyses = new Map<number, PageTextAnalysis>();
  const offlineBoxesByPage = new Map<number, DetectedRegion[]>();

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
    pageAnalyses.set(pageNum, analysis);
    offlineBoxesByPage.set(
      pageNum,
      buildOfflineRegionsFromAnalysis(analysis, canvas, pageNum)
    );
  }

  let usedMode: 'ai' | 'offline' = preferAI && navigator.onLine ? 'ai' : 'offline';
  let aiWarning: string | undefined;

  const detectedByPage = new Map<number, DetectedRegion[]>();
  let runningCount = 0;

  if (usedMode === 'ai') {
    const CONCURRENCY = 2;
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
        if (idx >= pages.length) return;
        const p = pages[idx];
        const analysis = pageAnalyses.get(p.pageNumber)!;
        const canvas = pageCanvases.get(p.pageNumber)!;

        try {
          const data = await callDetectApi(p.imageDataUrl, p.pageNumber);
          consecutiveFailures = 0;
          aiSuccessCount++;

          const rawAiBoxes: DetectedRegion[] = (data.boxes || []).map((b) => ({
            questionNumber: b.questionNumber,
            pageNumber: p.pageNumber,
            column: b.column || 'full',
            isContinuationFromPrevious: Boolean(b.isContinuationFromPrevious || b.questionNumber === 0),
            continuesOnNextPage: Boolean(b.continuesOnNextPage),
            ...(b.sectionTitle ? { sectionTitle: b.sectionTitle } : {}),
            box: {
              ymin: Math.max(0, b.ymin - 6),
              xmin: Math.max(0, b.xmin - 12),
              ymax: Math.min(1000, b.ymax + 8),
              xmax: Math.min(1000, b.xmax + 14),
            },
          }));

          const refined =
            rawAiBoxes.length > 0
              ? refinePageBoxesWithTextAndInk(rawAiBoxes, analysis, canvas, p.pageNumber)
              : offlineBoxesByPage.get(p.pageNumber) || [];

          detectedByPage.set(p.pageNumber, refined);
          runningCount += refined.filter((b) => !b.isContinuationFromPrevious).length;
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

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pages.length) }, () => worker()));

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
    const perPage = Math.max(1, Math.ceil(targetTotalQuestions / pages.length));
    let qCursor = 1;
    for (const p of pages) {
      const remaining = Math.max(0, targetTotalQuestions - (qCursor - 1));
      const countForThisPage = Math.min(perPage, remaining || perPage);
      flatRegions.push(...buildEqualSlicesForPage(p.pageNumber, countForThisPage, qCursor));
      qCursor += countForThisPage;
      if (flatRegions.length >= targetTotalQuestions) break;
    }
  }

  const { grouped, stitchedCount } = groupAndStitchRegions(flatRegions);
  const itemsToRender = grouped.slice(0, Math.max(grouped.length, targetTotalQuestions));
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
    aiWarning,
  };
}
