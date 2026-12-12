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

SECOND — DETECT EVERY SINGLE INDIVIDUAL QUESTION ON QUESTION PAGES (pageType = "questions"):
1. STRICT 1-QUESTION-PER-BOX & ZERO SKIPPED QUESTIONS:
   - Inspect top-to-bottom (and BOTH left and right columns if 2-column) so ZERO printed questions on this page are skipped or missed.
   - NEVER put two DIFFERENT numbered questions (e.g. Q.14 and Q.15, or end of Section A + start of Section B) in the same box! Every numbered question MUST have its own separate box.
   - NEVER split sub-lists inside a single question: chronological, statement, or matching questions often contain indented items like "1. ... 2. ... 3. ... 4. ..." or "Statement I / II" BEFORE options (A)-(D) or (1)-(4). All sub-items, diagrams, tables, AND all 4 options belong inside ONE SINGLE box for that question!
2. NUMERIC OR LETTER OPTIONS:
   - Include ALL options whether labeled (A)(B)(C)(D), A) B) C) D), (1)(2)(3)(4), or 1) 2) 3) 4), plus any figures/circuits/tables above or beside the question stem.
3. MULTI-SECTION PAPERS & NUMBERING RESTARTS:
   - Papers often divide into sections (e.g., "SECTION A: PHYSICS", "PART II: CHEMISTRY", "IQ"). Question numbering may continue (1..80) OR restart at Q.1 for a new section. Always detect every question regardless of numbering resets!
   - If a Section/Subject heading sits directly above a question, put its concise name in sectionTitle; otherwise "".
4. LAYOUT & TIGHT MARGINS:
   - Set column = "full" for single-column pages.
   - Set column = "left" or "right" ONLY if the page has two side-by-side columns of questions (even if a wide section banner sits at the top!). Read full left column top-to-bottom first, then right column.
   - Keep ymin/xmin/ymax/xmax tight around actual text & diagrams with modest padding, trimming big empty margins so fonts stay big on mobile.
5. CROSS-PAGE CONTINUATIONS:
   - ONLY if the very top of the page starts mid-sentence or with leftover options (like C/D or 3/4) or a continuation diagram from the previous page's unfinished question (with NO new question number at top), return that fragment with questionNumber = 0 and isContinuationFromPrevious = true.
   - NEVER mark a Section Heading, running coaching/test header ("Page 2", "Mock Test"), or Direction/Passage paragraph belonging to the first numbered question as isContinuationFromPrevious!
   - If the last question at page bottom (or column bottom) is incomplete (missing options or unfinished stem), set continuesOnNextPage = true.
6. Ignore running page headers, watermarks, page numbers, and footers.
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
              let xmin = Math.max(0, Math.round(item.xmin) - 12);
              let xmax = Math.min(1000, Math.round(item.xmax) + 14);
              const ymin = Math.max(0, Math.round(item.ymin) - 5);
              const ymax = Math.min(1000, Math.round(item.ymax) + 6);

              if (col === 'left') {
                xmax = Math.min(525, Math.max(xmax, Math.round(item.xmax) + 14));
              } else if (col === 'right') {
                xmin = Math.max(465, Math.min(xmin, Math.round(item.xmin) - 12));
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
