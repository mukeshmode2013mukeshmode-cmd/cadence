import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr']);

// Shared Gemini client for multimodal analysis and script adaptation
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini 3.5 Transcribe & Gemini 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

type ScriptPart =
  | { type: 'text'; text: string }
  | { type: 'pause'; seconds: number };

function splitScriptWithPauses(script: string): ScriptPart[] {
  const parts: ScriptPart[] = [];
  const regex = /\[pause\s+(\d+(?:\.\d+)?)s?\]/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(script)) !== null) {
    const textChunk = script.slice(lastIndex, match.index).trim();
    if (textChunk) {
      parts.push({ type: 'text', text: textChunk });
    }
    const seconds = Math.max(0.1, Math.min(3.0, Number.parseFloat(match[1])));
    if (Number.isFinite(seconds)) {
      parts.push({ type: 'pause', seconds });
    }
    lastIndex = match.index + match[0].length;
  }

  const tail = script.slice(lastIndex).trim();
  if (tail) {
    parts.push({ type: 'text', text: tail });
  }
  return parts;
}

function parseWavDataChunk(wavBuf: Buffer): { pcm: Buffer; sampleRate: number; channels: number } {
  if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
    return { pcm: wavBuf, sampleRate: 24000, channels: 1 };
  }
  let offset = 12;
  let sampleRate = 24000;
  let channels = 1;
  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ') {
      channels = wavBuf.readUInt16LE(offset + 10);
      sampleRate = wavBuf.readUInt32LE(offset + 12);
    } else if (chunkId === 'data') {
      const start = offset + 8;
      const end = Math.min(wavBuf.length, start + chunkSize);
      return { pcm: wavBuf.subarray(start, end), sampleRate, channels };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return { pcm: wavBuf.subarray(44), sampleRate, channels };
}

function wrapPcm16AsWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const header = Buffer.alloc(44);
  const blockAlign = channels * 2;
  const byteRate = sampleRate * blockAlign;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const statusMatch =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;

  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || statusMatch === 403) {
    return {
      status: 403,
      message: 'Gemini API access was denied. Please check your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || statusMatch === 429) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached. Please wait a moment or check billing settings in Settings > Secrets.',
    };
  }
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message: 'No GEMINI_API_KEY is configured on the server. Add one in Settings > Secrets.',
    };
  }
  const status = Number.isFinite(statusMatch) && statusMatch >= 400 && statusMatch < 600 ? statusMatch : 500;
  return {
    status,
    message: raw.length > 260 ? `${raw.slice(0, 260)}…` : raw,
  };
}

async function synthesizeSegment(params: {
  text: string;
  voice: string;
  model: string;
  styleDirective: string;
  language: string;
}): Promise<Buffer> {
  const interaction = await audioAi.interactions.create({
    model: params.model,
    input: [
      {
        type: 'text',
        text: params.text,
        annotations: params.styleDirective
          ? [
              {
                type: 'speech_metadata',
                style: params.styleDirective,
              },
            ]
          : undefined,
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: params.language,
          voice: params.voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Speech generation returned no audio output.');
  }
  return Buffer.from(audio.data, 'base64');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      const voice = typeof body.voice === 'string' && ALLOWED_VOICES.has(body.voice) ? body.voice : 'Charon';
      const engine = body.engine === 'fast' ? 'fast' : 'expressive';
      const model = engine === 'fast' ? 'gemini-3.8-flash-lite-tts' : 'gemini-3.8-flash-tts';
      const styleDirective =
        typeof body.styleDirective === 'string' ? body.styleDirective.trim().slice(0, 1200) : '';
      const language = typeof body.language === 'string' && body.language.trim() ? body.language.trim() : 'en-US';

      if (!text) {
        res.status(400).json({ error: 'Please enter a narration script before generating audio.' });
        return;
      }
      if (text.length > 6000) {
        res.status(400).json({ error: 'Script is too long (maximum 6,000 characters per take).' });
        return;
      }

      const parts = splitScriptWithPauses(text);
      const textParts = parts.filter((p): p is { type: 'text'; text: string } => p.type === 'text');
      const pauseCount = parts.filter((p) => p.type === 'pause').length;

      if (textParts.length === 0) {
        res.status(400).json({ error: 'Script must include spoken text in addition to pause cues.' });
        return;
      }

      // Fast unary path when no explicit pause cues need exact silence insertion
      if (pauseCount === 0 && textParts.length === 1) {
        const wavBuffer = await synthesizeSegment({
          text: textParts[0].text,
          voice,
          model,
          styleDirective,
          language,
        });
        res.json({
          audioBase64: wavBuffer.toString('base64'),
          mimeType: 'audio/wav',
          voice,
          engine,
          segmentCount: 1,
          pauseCount: 0,
        });
        return;
      }

      // Multi-segment stitch path for sample-accurate [pause Xs] timing
      const pcmBuffers: Buffer[] = [];
      let sampleRate = 24000;
      let channels = 1;

      for (const part of parts) {
        if (part.type === 'pause') {
          const silenceSamples = Math.round(part.seconds * sampleRate);
          pcmBuffers.push(Buffer.alloc(silenceSamples * channels * 2));
        } else {
          const segWav = await synthesizeSegment({
            text: part.text,
            voice,
            model,
            styleDirective,
            language,
          });
          const parsed = parseWavDataChunk(segWav);
          sampleRate = parsed.sampleRate || 24000;
          channels = parsed.channels || 1;
          pcmBuffers.push(parsed.pcm);
        }
      }

      const stitchedWav = wrapPcm16AsWav(Buffer.concat(pcmBuffers), sampleRate, channels);
      res.json({
        audioBase64: stitchedWav.toString('base64'),
        mimeType: 'audio/wav',
        voice,
        engine,
        segmentCount: textParts.length,
        pauseCount,
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
          ? body.mimeType.trim()
          : 'audio/wav';

      if (!audioBase64) {
        res.status(400).json({ error: 'Please upload or record an audio clip to transcribe.' });
        return;
      }

      const transcribeRes = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe this audio accurately with natural punctuation and paragraph breaks.',
          },
        ],
        store: false,
      });

      res.json({
        transcript: (transcribeRes.output_text || '').trim(),
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/voice/analyze', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
          ? body.mimeType.trim()
          : 'audio/wav';
      const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : 'Reference clip';

      if (!audioBase64) {
        res.status(400).json({ error: 'Audio data is required for voice analysis.' });
        return;
      }

      // Run transcription and multimodal voice-style profiling in parallel
      const [transcribeRes, styleRes] = await Promise.all([
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: mimeType,
            },
            {
              type: 'text',
              text: 'Transcribe this audio accurately with natural punctuation.',
            },
          ],
          store: false,
        }),
        ai.interactions.create({
          model: 'gemini-helium',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: mimeType,
            },
            {
              type: 'text',
              text: [
                'Analyze this narrator voice recording as a veteran broadcast voice director.',
                'Describe the vocal persona, timbre, articulation, emotional energy, pacing, and pause cadence so a TTS voice director can reproduce the exact same style and rhythm.',
                'Choose the closest matching base voice from: Charon (warm steady baritone), Fenrir (punchy low-mid), Puck (bright lively tenor), Kore (clear balanced alto), Zephyr (smooth warm mezzo).',
                'Also write a crisp 3-5 sentence style directive ready for speech_metadata.style.',
              ].join(' '),
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                suggestedName: { type: 'string' },
                personaSummary: { type: 'string' },
                toneTags: { type: 'array', items: { type: 'string' } },
                pacingNote: { type: 'string' },
                recommendedVoice: {
                  type: 'string',
                  enum: ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'],
                },
                defaultStyleDirective: { type: 'string' },
                energy: { type: 'number' },
                warmth: { type: 'number' },
                pitchExpressiveness: { type: 'number' },
              },
              required: [
                'suggestedName',
                'personaSummary',
                'toneTags',
                'pacingNote',
                'recommendedVoice',
                'defaultStyleDirective',
              ],
            },
          },
          store: false,
        }),
      ]);

      const rawJson = styleRes.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson) as {
        suggestedName?: string;
        personaSummary?: string;
        toneTags?: string[];
        pacingNote?: string;
        recommendedVoice?: string;
        defaultStyleDirective?: string;
        energy?: number;
        warmth?: number;
        pitchExpressiveness?: number;
      };

      const recommendedVoice =
        parsed.recommendedVoice && ALLOWED_VOICES.has(parsed.recommendedVoice)
          ? parsed.recommendedVoice
          : 'Charon';

      res.json({
        suggestedName: parsed.suggestedName || fileName.replace(/\.[^.]+$/, ''),
        transcript: (transcribeRes.output_text || '').trim(),
        personaSummary: parsed.personaSummary || 'Clear studio narration profile extracted from uploaded audio.',
        toneTags: Array.isArray(parsed.toneTags) ? parsed.toneTags.slice(0, 4) : ['Explainer', 'Clear diction'],
        pacingNote: parsed.pacingNote || 'Balanced phrase pacing with crisp clause breaks.',
        recommendedVoice,
        defaultStyleDirective:
          parsed.defaultStyleDirective ||
          'Speak with clear broadcast diction, balanced pacing, and natural rhythmic pauses.',
        energy:
          typeof parsed.energy === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.energy))) : 52,
        warmth:
          typeof parsed.warmth === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.warmth))) : 55,
        pitchExpressiveness:
          typeof parsed.pitchExpressiveness === 'number'
            ? Math.max(0, Math.min(100, Math.round(parsed.pitchExpressiveness)))
            : 52,
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/script/adapt', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : '';
      const targetWpm = typeof body.targetWpm === 'number' ? Math.max(110, Math.min(250, body.targetWpm)) : 208;
      const avgPauseSec =
        typeof body.avgPauseSec === 'number' ? Math.max(0.18, Math.min(0.85, body.avgPauseSec)) : 0.39;
      const personaSummary =
        typeof body.personaSummary === 'string' && body.personaSummary.trim()
          ? body.personaSummary.trim()
          : 'Crisp, conversational engineering explainer with forward momentum.';
      const referenceTranscript =
        typeof body.referenceTranscript === 'string' ? body.referenceTranscript.trim().slice(0, 1500) : '';
      const goalDurationSec =
        typeof body.goalDurationSec === 'number' && body.goalDurationSec >= 10
          ? Math.round(body.goalDurationSec)
          : null;

      if (!rawText) {
        res.status(400).json({ error: 'Paste a draft script or topic notes to adapt.' });
        return;
      }

      const targetWordsHint = goalDurationSec
        ? `Aim for roughly ${Math.round((goalDurationSec / 60) * targetWpm)} words so the read lands near ${goalDurationSec} seconds at ${targetWpm} WPM.`
        : `Keep the script concise and natural for a ${targetWpm} WPM explainer read.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: [
          'You are an expert narration script editor who rewrites rough prose to match a specific speaker cadence and storytelling rhythm.',
          'Preserve every factual detail from the source while reshaping sentence lengths, transitions, and breath beats.',
          'Include 1 to 2 explicit [pause 0.4s] (or similar 0.3s-0.5s) markers only at key structural pivots — never overuse them.',
          'Avoid filler phrases, emojis, markdown headers, or bullet lists in adaptedScript.',
        ].join(' '),
        input: [
          `Target voice style: ${personaSummary}`,
          `Reference cadence example (match its exact sentence rhythm, clarity, and build-up flow — do NOT copy its topic):\n"${referenceTranscript}"`,
          `Target pace: ${targetWpm} WPM with ~${avgPauseSec.toFixed(2)}s natural pauses. ${targetWordsHint}`,
          `Source text to rewrite:\n"""\n${rawText}\n"""`,
        ].join('\n\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              adaptedScript: { type: 'string' },
              rationale: { type: 'string' },
              changesSummary: { type: 'array', items: { type: 'string' } },
            },
            required: ['adaptedScript', 'rationale', 'changesSummary'],
          },
        },
        store: false,
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
        adaptedScript?: string;
        rationale?: string;
        changesSummary?: string[];
      };

      res.json({
        adaptedScript: (parsed.adaptedScript || '').trim(),
        rationale: (parsed.rationale || '').trim(),
        changesSummary: Array.isArray(parsed.changesSummary) ? parsed.changesSummary.slice(0, 4) : [],
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const httpServer = createHttpServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      plugins: [
        {
          name: 'silence-disabled-hmr-client-ws',
          transform(code, id) {
            // In Express middleware mode with HMR disabled, Vite 8 still injects @vite/client
            // which attempts a WebSocket connection to port 24678 and throws an unhandled rejection.
            if (id.includes('vite/dist/client/client.mjs')) {
              return code
                .replace('await wsTransport.connect(handlers);', 'return;')
                .replace('throw e;', 'return;');
            }
            return null;
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
