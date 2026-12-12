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
    type: Type.OBJECT,
    properties: {
      pageType: {
        type: Type.STRING,
        description:
          'Classify the page: "questions" if it contains actual exam questions to solve, "answer_key" if it is an Answer Key / Solutions / Explanations table, "instructions" if it is cover/general instructions only, or "other".',
      },
      boxes: {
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
              description:
                'If a new Section, Part, or Subject heading (e.g., "IQ", "Physics", "Section B - Chemistry", "Mathematics") sits right above this question on this page, put its concise clean name here; otherwise "".',
            },
          },
          required: ['questionNumber', 'ymin', 'xmin', 'ymax', 'xmax'],
        },
      },
    },
    required: ['pageType', 'boxes'],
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

      const prompt = `You are analyzing page ${pageNumber ?? 1} of an exam question paper PDF (JEE, NEET, CBSE, SSC, UPSC, or mock tests).

FIRST — NON-QUESTION PAGE FILTER (CRITICAL):
- Check if this page is an ANSWER KEY, SOLUTIONS / BRIEF EXPLANATIONS table (e.g., columns like "Q. No. | Correct Option | Explanation"), HINTS & SOLUTIONS, OMR sheet, Cover/Title page, or General Instructions page with NO actual exam questions to attempt.
- If it IS an answer key, solutions, cover, or instructions page: set pageType = "answer_key" (or "instructions" / "other") and return boxes = [].
- If only the top portion has questions and the bottom portion starts an "ANSWER KEY" or "SOLUTIONS" section, return ONLY the actual questions and EXCLUDE the answer key/solutions section completely.

SECOND — DETECT EVERY INDIVIDUAL QUESTION ON QUESTION PAGES (pageType = "questions"):
1. ONE COMPLETE QUESTION PER BOX — NEVER SPLIT SUB-LISTS:
   - Chronological, matching, and statement questions often have indented numbered items INSIDE them like:
     "3. Arrange the following: 1. Chauri Chaura  2. Khilafat  3. Dandi March  4. Second Round Table  A) 2,1,3,4  B) 1,2,3,4  C) ... D) ..."
     All of those numbered sub-items (1, 2, 3, 4 / I, II, III / Statement 1, 2), diagrams, AND all options (A)-(D) belong inside ONE SINGLE box for Question 3!
   - NEVER merge two DIFFERENT numbered questions (e.g. Q.3 and Q.4) into one box.
2. TIGHT BUT UNCLIPPED MARGINS:
   - Include the question number on the left and the rightmost option/diagram edge on the right with modest padding, avoiding huge empty outer page margins so text stays large on mobile screens.
   - Keep ymin and ymax tight around actual printed text/diagrams.
3. LAYOUT AWARENESS:
   - Set column = "full" for single-column pages.
   - Set column = "left" or "right" ONLY if the page truly has two side-by-side columns of questions. Read entire left column top-to-bottom first, then right column.
4. CROSS-PAGE QUESTIONS:
   - If the top of the page begins with leftover text, a diagram, or options belonging to the last question from the PREVIOUS page (no new question number at top), return that block with questionNumber = 0 and isContinuationFromPrevious = true. (Never mark a standalone Section heading or running page title as continuation!)
   - If the last question at the bottom is incomplete (missing options or unfinished sentence), set continuesOnNextPage = true.
5. SECTION / SUBJECT HEADINGS:
   - If a new Section, Part, or Subject header (e.g. "Section A: History", "SECTION II - PHYSICS") sits directly above a question, set sectionTitle to its concise clean name; otherwise "".
6. Ignore running page headers, page numbers, and footers.
Return normalized integer coordinates in [0, 1000] (ymin, xmin, ymax, xmax).`;

      const response = await generateDetectionWithRetry(ai, cleanBase64, prompt);

      const rawText = (response.text ?? '{}').trim();
      let parsedObj: {
        pageType?: string;
        boxes?: Array<{
          questionNumber: number;
          ymin: number;
          xmin: number;
          ymax: number;
          xmax: number;
          column?: string;
          isContinuationFromPrevious?: boolean;
          continuesOnNextPage?: boolean;
          sectionTitle?: string;
        }>;
      } = {};

      try {
        const tmp = JSON.parse(rawText);
        if (Array.isArray(tmp)) {
          parsedObj = { pageType: 'questions', boxes: tmp };
        } else if (tmp && typeof tmp === 'object') {
          parsedObj = tmp;
        }
      } catch {
        parsedObj = { pageType: 'questions', boxes: [] };
      }

      const pageType =
        typeof parsedObj.pageType === 'string' ? parsedObj.pageType.toLowerCase().trim() : 'questions';

      if (
        pageType === 'answer_key' ||
        pageType === 'solutions' ||
        pageType === 'instructions' ||
        pageType === 'cover' ||
        pageType === 'other'
      ) {
        res.json({ pageType, boxes: [] });
        return;
      }

      const parsed = parsedObj.boxes || [];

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
              let xmin = Math.max(0, Math.round(item.xmin) - 16);
              let xmax = Math.min(1000, Math.round(item.xmax) + 18);
              const ymin = Math.max(0, Math.round(item.ymin) - 6);
              const ymax = Math.min(1000, Math.round(item.ymax) + 8);

              if (col === 'left') {
                xmax = Math.max(xmax, Math.min(505, Math.round(item.xmax) + 18));
              } else if (col === 'right') {
                xmin = Math.min(xmin, Math.max(480, Math.round(item.xmin) - 16));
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

      res.json({ pageType: 'questions', boxes: sanitized });
    } catch (err) {
      const transient = isTransientHighDemandError(err);
      const readable = formatReadableAiError(err);
      console.error('Error in /api/detect-questions:', readable);
      res.status(transient ? 503 : 500).json({ error: readable });
    }
  });

  app.post('/api/extract-answer-key', async (req, res) => {
    try {
      const { pageImageBase64, totalQuestions } = req.body as {
        pageImageBase64?: string;
        totalQuestions?: number;
      };

      if (!pageImageBase64 || typeof pageImageBase64 !== 'string') {
        res.status(400).json({ error: 'pageImageBase64 is required.' });
        return;
      }

      const cleanBase64 = pageImageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
      const ai = getGeminiClient();

      const keySchema = {
        type: Type.OBJECT,
        properties: {
          answers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionNumber: { type: Type.INTEGER },
                option: { type: Type.STRING, description: 'Single uppercase letter A, B, C, or D' },
              },
              required: ['questionNumber', 'option'],
            },
          },
        },
        required: ['answers'],
      };

      const parts = [
        { inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } },
        {
          text: `Read the Answer Key or Solutions table in this exam image and extract every (questionNumber, option) pair up to question ${totalQuestions ?? 200}. Normalize numeric options 1/2/3/4 ONLY if explicitly an answer key table (1->A, 2->B, 3->C, 4->D). Otherwise output A, B, C, or D. Ignore headings or non-answer numbers.`,
        },
      ];

      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: keySchema,
          },
        });
      } catch (err) {
        if (isTransientHighDemandError(err)) {
          response = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: { parts },
            config: {
              responseMimeType: 'application/json',
              responseSchema: keySchema,
            },
          });
        } else {
          throw err;
        }
      }

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        answers?: Array<{ questionNumber: number; option: string }>;
      };

      const cleanAnswers = (parsed.answers || [])
        .map((a) => ({
          questionNumber: Math.round(Number(a.questionNumber)),
          option: String(a.option || '').trim().toUpperCase(),
        }))
        .filter(
          (a) =>
            Number.isFinite(a.questionNumber) &&
            a.questionNumber >= 1 &&
            ['A', 'B', 'C', 'D'].includes(a.option)
        );

      res.json({ answers: cleanAnswers });
    } catch (err) {
      const transient = isTransientHighDemandError(err);
      const readable = formatReadableAiError(err);
      console.error('Error in /api/extract-answer-key:', readable);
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
