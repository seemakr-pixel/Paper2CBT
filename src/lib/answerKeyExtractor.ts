import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { AnswerOption } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Extracts Q.No -> Option (A/B/C/D) pairs from printed answer-key lines.
 * Handles CBSE/NTA/PW/coaching table rows like:
 *   "16 D) India A large country..."
 *   "1. (B)   2. (C)"
 *   "Q12: A"
 *   "12 - C"
 */
export function extractAnswerKeyFromTextLines(
  rawLines: string[],
  totalQuestions: number
): { answerKey: AnswerOption[]; count: number } {
  const cap = Math.max(1, totalQuestions);
  const result: AnswerOption[] = Array.from({ length: cap }, () => '');

  const assignIfValid = (qNum: number, optRaw: string) => {
    const opt = optRaw.toUpperCase() as AnswerOption;
    if (
      qNum >= 1 &&
      qNum <= cap &&
      (opt === 'A' || opt === 'B' || opt === 'C' || opt === 'D') &&
      !result[qNum - 1]
    ) {
      result[qNum - 1] = opt;
    }
  };

  for (const rawLine of rawLines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) continue;

    // 1. Multiple pairs on one line, e.g. "1. (A)  2. B)  3 - C  Q.4: D"
    const multiPairRe =
      /(?:^|\s)(?:Q\.?\s*)?(\d{1,3})\s*(?:[-:.)|]|\s)\s*\(?([A-Da-d])\)?(?=\s|[.)\]:-]|$)/g;
    let m: RegExpExecArray | null;
    while ((m = multiPairRe.exec(line)) !== null) {
      const qNum = parseInt(m[1], 10);
      const opt = m[2];
      // Avoid accidental false matches like "1919 A" or "2024 B"
      if (qNum >= 1 && qNum <= cap) {
        assignIfValid(qNum, opt);
      }
    }

    // 2. Fallback for start-of-line table row like "16   D) ..." or "16 | (B) ..."
    const rowMatch = line.match(
      /^(?:Q\.?\s*)?(\d{1,3})[.)\]:|\s]+\(?([A-Da-d])\)?(?:\s|[.)\]]|$)/i
    );
    if (rowMatch) {
      const qNum = parseInt(rowMatch[1], 10);
      assignIfValid(qNum, rowMatch[2]);
    }
  }

  const count = result.filter(Boolean).length;
  return { answerKey: result, count };
}

/**
 * Reads an uploaded Answer Key PDF file (text layer first, Gemini Vision fallback for scanned PDFs)
 * and extracts A-D answers up to totalQuestions.
 */
export async function extractAnswerKeyFromPdfFile(
  file: File,
  totalQuestions: number
): Promise<{ answerKey: AnswerOption[]; count: number; usedAi: boolean }> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const pageCount = Math.min(pdf.numPages, 15);

  const collectedLines: string[] = [];
  const pageCanvases: HTMLCanvasElement[] = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.5 });
    const textContent = await page.getTextContent();

    const chunks: Array<{ str: string; y: number; x: number }> = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [vx, vy] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      chunks.push({ str: item.str.trim(), y: Math.round(vy), x: Math.round(vx) });
    }
    chunks.sort((a, b) => a.y - b.y || a.x - b.x);

    const pageLines: Array<{ y: number; text: string }> = [];
    for (const c of chunks) {
      const prev = pageLines[pageLines.length - 1];
      if (prev && Math.abs(prev.y - c.y) <= 10) {
        prev.text += ' ' + c.str;
      } else {
        pageLines.push({ y: c.y, text: c.str });
      }
    }
    for (const l of pageLines) {
      collectedLines.push(l.text);
    }

    if (p <= 6) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        pageCanvases.push(canvas);
      }
    }
  }

  const localParsed = extractAnswerKeyFromTextLines(collectedLines, totalQuestions);
  if (localParsed.count >= Math.min(3, totalQuestions)) {
    return { ...localParsed, usedAi: false };
  }

  // Fallback to Vision AI for scanned/image-only Answer Key PDFs
  if (navigator.onLine && pageCanvases.length > 0) {
    try {
      const aiResult: AnswerOption[] = [...localParsed.answerKey];
      for (let i = 0; i < Math.min(pageCanvases.length, 4); i++) {
        const img = pageCanvases[i].toDataURL('image/jpeg', 0.85);
        const resp = await fetch('/api/extract-answer-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pageImageBase64: img,
            totalQuestions,
          }),
        });
        if (!resp.ok) continue;
        const data = (await resp.json()) as {
          answers?: Array<{ questionNumber: number; option: string }>;
        };
        for (const row of data.answers || []) {
          const opt = String(row.option || '').trim().toUpperCase() as AnswerOption;
          const q = Math.round(row.questionNumber);
          if (
            q >= 1 &&
            q <= totalQuestions &&
            (opt === 'A' || opt === 'B' || opt === 'C' || opt === 'D') &&
            !aiResult[q - 1]
          ) {
            aiResult[q - 1] = opt;
          }
        }
      }
      const aiCount = aiResult.filter(Boolean).length;
      if (aiCount > localParsed.count) {
        return { answerKey: aiResult, count: aiCount, usedAi: true };
      }
    } catch {
      // Fall back quietly to whatever local parser extracted
    }
  }

  return { ...localParsed, usedAi: false };
}
