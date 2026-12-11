import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientHighDemandError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('overloaded') ||
    msg.toLowerCase().includes('temporarily')
  );
}

function formatReadableAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (isTransientHighDemandError(err)) {
    return 'AI vision service is temporarily busy. Using fast local layout detection for remaining busy pages.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return 'Gemini API key permission issue. Check Settings > Secrets.';
  }
  return 'Temporary connection issue with question detector.';
}

async function generateDetectionWithRetry(
  ai: GoogleGenAI,
  cleanBase64: string,
  prompt: string
) {
  const responseSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        questionNumber: {
          type: Type.INTEGER,
          description: 'Printed question number, or 0 if continuation from previous page.',
        },
        ymin: {
          type: Type.INTEGER,
          description: 'Top coordinate in 0..1000 range.',
        },
        xmin: {
          type: Type.INTEGER,
          description: 'Left coordinate in 0..1000 range.',
        },
        ymax: {
          type: Type.INTEGER,
          description: 'Bottom coordinate in 0..1000 range.',
        },
        xmax: {
          type: Type.INTEGER,
          description: 'Right coordinate in 0..1000 range.',
        },
        column: {
          type: Type.STRING,
          description: 'One of "full", "left", or "right".',
        },
        isContinuationFromPrevious: {
          type: Type.BOOLEAN,
          description: 'True if this top-of-page fragment continues the previous page question.',
        },
        continuesOnNextPage: {
          type: Type.BOOLEAN,
          description: 'True if this question is incomplete at page bottom and continues on next page.',
        },
        sectionTitle: {
          type: Type.STRING,
          description: 'If a new Section, Part, or Subject heading (e.g., "IQ", "Physics", "Section B - Chemistry", "Mathematics") sits right above this question on this page, put its concise clean name here; otherwise "".',
        },
      },
      required: ['questionNumber', 'ymin', 'xmin', 'ymax', 'xmax'],
    },
  };

  const parts = [
    {
      inlineData: {
        mimeType: 'image/jpeg',
        data: cleanBase64,
      },
    },
    { text: prompt },
  ];

  // Try primary model with exponential backoff on 503/429
  const backoffs = [700, 1600, 2800];
  let lastError: unknown;

  for (let attempt = 0; attempt < backoffs.length; attempt++) {
    try {
      return await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
    } catch (err) {
      lastError = err;
      if (!isTransientHighDemandError(err) || attempt === backoffs.length - 1) {
        break;
      }
      await sleep(backoffs[attempt]);
    }
  }

  // Fallback to fast lightweight model if primary is temporarily overloaded (503)
  if (isTransientHighDemandError(lastError)) {
    try {
      return await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
    } catch (fallbackErr) {
      lastError = fallbackErr;
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/detect-questions', async (req, res) => {
    try {
      const { pageImageBase64, pageNumber } = req.body as {
        pageImageBase64?: string;
        pageNumber?: number;
      };

      if (!pageImageBase64 || typeof pageImageBase64 !== 'string') {
        res.status(400).json({ error: 'pageImageBase64 is required.' });
        return;
      }

      const cleanBase64 = pageImageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
      const ai = getGeminiClient();

      const prompt = `You are analyzing page ${pageNumber ?? 1} of an exam question paper (JEE, NEET, SSC, UPSC, or school mock tests).
Detect EVERY individual question or continuation fragment visible on this page.

STRICT RULES:
1. ONE COMPLETE QUESTION PER BOX:
   - NEVER merge two DIFFERENT numbered questions (e.g. Q.69 and Q.70, or Q.77 and Q.78) into one box.
   - EQUALLY IMPORTANT: NEVER split ONE single question into 2 or 3 boxes! A question's stem, statements/assertions (I, II, 1, 2), figure/diagram, and all its options (A)-(D) or (1)-(4) on this page MUST stay together in ONE single bounding box.
2. NEVER clip the left or right sides: include the full question number on the left and the rightmost text, option, or diagram edge on the right with generous margin.
3. Keep ymin and ymax tight around actual printed text/diagrams (avoid large blank whitespace margins at top/bottom).
4. Layout awareness:
   - Set column = "full" if questions span the full page width (single-column). For "full", xmin should be ~10-25 and xmax should be ~975-990.
   - Set column = "left" or "right" ONLY if the page truly has two vertical columns of questions side-by-side. Read the entire "left" column top-to-bottom first, then the entire "right" column top-to-bottom.
5. Cross-page questions (VERY IMPORTANT):
   - If the top of the page begins with leftover text, a diagram/figure, or options (e.g. (A), (B), (C), (D) or (1)-(4)) belonging to the last question from the PREVIOUS page (with NO new question number at the top), return that entire top block (diagram + options) as an item with questionNumber = 0 and isContinuationFromPrevious = true.
   - If the last question on a page is incomplete at the bottom (missing options or sentence unfinished), set continuesOnNextPage = true.
6. Section / Subject Headings:
   - If a new Section, Part, or Subject header (e.g. "Section 1: IQ", "SECTION II - PHYSICS", "Part B: Chemistry", "MATHEMATICS", "REASONING") appears directly above a question on this page, set sectionTitle to its concise clean name (e.g. "IQ", "Physics", "Chemistry"); otherwise "".
7. Ignore running page headers, page numbers, and footers.
Return normalized integer coordinates in [0, 1000] (ymin, xmin, ymax, xmax). If no questions exist on this page, return [].`;

      const response = await generateDetectionWithRetry(ai, cleanBase64, prompt);

      const rawText = (response.text ?? '[]').trim();
      let parsed: Array<{
        questionNumber: number;
        ymin: number;
        xmin: number;
        ymax: number;
        xmax: number;
        column?: string;
        isContinuationFromPrevious?: boolean;
        continuesOnNextPage?: boolean;
        sectionTitle?: string;
      }> = [];

      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = [];
      }

      const sanitized = Array.isArray(parsed)
        ? parsed
            .filter(
              (item) =>
                item &&
                typeof item.ymin === 'number' &&
                typeof item.xmin === 'number' &&
                typeof item.ymax === 'number' &&
                typeof item.xmax === 'number' &&
                item.ymax > item.ymin &&
                item.xmax > item.xmin
            )
            .map((item) => {
              const col = item.column === 'left' || item.column === 'right' ? item.column : 'full';
              let xmin = Math.round(item.xmin) - 22;
              let xmax = Math.round(item.xmax) + 26;
              const ymin = Math.max(0, Math.round(item.ymin) - 8);
              const ymax = Math.min(1000, Math.round(item.ymax) + 10);

              if (col === 'full' || (item.xmin < 320 && item.xmax > 620)) {
                xmin = Math.min(xmin, 15);
                xmax = Math.max(xmax, 985);
              } else if (col === 'left') {
                xmin = Math.min(xmin, 15);
                xmax = Math.max(xmax, Math.min(505, Math.round(item.xmax) + 26));
              } else if (col === 'right') {
                xmin = Math.min(xmin, Math.max(480, Math.round(item.xmin) - 22));
                xmax = Math.max(xmax, 985);
              }

              const cleanSection =
                typeof item.sectionTitle === 'string'
                  ? item.sectionTitle.replace(/\s+/g, ' ').trim().slice(0, 60)
                  : '';

              return {
                questionNumber: Number.isFinite(item.questionNumber) ? Math.round(item.questionNumber) : 0,
                ymin: Math.max(0, Math.min(990, ymin)),
                xmin: Math.max(0, Math.min(980, xmin)),
                ymax: Math.max(10, Math.min(1000, ymax)),
                xmax: Math.max(20, Math.min(1000, xmax)),
                column: col,
                isContinuationFromPrevious: Boolean(item.isContinuationFromPrevious || item.questionNumber === 0),
                continuesOnNextPage: Boolean(item.continuesOnNextPage),
                ...(cleanSection ? { sectionTitle: cleanSection } : {}),
              };
            })
        : [];

      res.json({ boxes: sanitized });
    } catch (err) {
      const transient = isTransientHighDemandError(err);
      const readable = formatReadableAiError(err);
      console.error('Error in /api/detect-questions:', readable);
      res.status(transient ? 503 : 500).json({ error: readable });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Paper2CBT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
