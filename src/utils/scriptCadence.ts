import type {
  AcousticProfile,
  CadenceReport,
  DeliverySettings,
  SentenceMetric,
} from '../types';
import { countWords } from './audioAnalysis';

export type ScriptSegment =
  | { type: 'text'; text: string }
  | { type: 'pause'; seconds: number };

const PAUSE_TOKEN_REGEX = /\[pause\s+(\d+(?:\.\d+)?)s?\]/gi;

export function parseScriptSegments(script: string): ScriptSegment[] {
  const segments: ScriptSegment[] = [];
  let lastIndex = 0;

  PAUSE_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PAUSE_TOKEN_REGEX.exec(script)) !== null) {
    const textPart = script.slice(lastIndex, match.index).trim();
    if (textPart) {
      segments.push({ type: 'text', text: textPart });
    }
    const seconds = Math.max(0.1, Math.min(3.0, Number.parseFloat(match[1])));
    if (Number.isFinite(seconds)) {
      segments.push({ type: 'pause', seconds: Number(seconds.toFixed(2)) });
    }
    lastIndex = match.index + match[0].length;
  }

  const trailing = script.slice(lastIndex).trim();
  if (trailing) {
    segments.push({ type: 'text', text: trailing });
  }

  return segments;
}

export function stripPauseTokens(script: string): string {
  return script
    .replace(/\[pause\s+[\d.]+s?\]/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function analyzeScriptCadence(
  script: string,
  targetWpm: number,
  referenceAvgWordsPerSentence = 15.1
): CadenceReport {
  const segments = parseScriptSegments(script);
  const pauseCues = segments.filter((s): s is { type: 'pause'; seconds: number } => s.type === 'pause');
  const explicitPauseSec = Number(pauseCues.reduce((sum, p) => sum + p.seconds, 0).toFixed(2));

  const cleanText = stripPauseTokens(script);
  const wordCount = countWords(cleanText);
  const commaCount = (cleanText.match(/,/g) || []).length;

  const rawSentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sentences: SentenceMetric[] = rawSentences.map((text, index) => {
    const wc = countWords(text);
    const status: SentenceMetric['status'] =
      wc < 7 ? 'short' : wc <= 22 ? 'matched' : 'long';
    return {
      index: index + 1,
      text,
      wordCount: wc,
      status,
    };
  });

  const sentenceCount = sentences.length;
  const avgWordsPerSentence =
    sentenceCount > 0 ? Number((wordCount / sentenceCount).toFixed(1)) : 0;

  const safeWpm = Math.max(80, targetWpm || 208);
  const estimatedDurationSec = Number(((wordCount / safeWpm) * 60 + explicitPauseSec).toFixed(1));

  const notes: string[] = [];
  if (wordCount === 0) {
    notes.push('Enter a narration script to measure pacing and beat structure.');
  } else {
    const longSentences = sentences.filter((s) => s.status === 'long');
    if (longSentences.length > 0) {
      notes.push(
        `${longSentences.length} sentence${longSentences.length > 1 ? 's run' : ' runs'} over 22 words — split for cleaner breath beats.`
      );
    } else {
      notes.push('Sentence lengths fit the tight, single-breath explainer rhythm.');
    }

    if (avgWordsPerSentence > referenceAvgWordsPerSentence + 4) {
      notes.push('Average sentence is denser than the reference (~15 words). Shorten clauses for punchier momentum.');
    } else if (avgWordsPerSentence < referenceAvgWordsPerSentence - 5 && sentenceCount >= 3) {
      notes.push('Very brisk micro-sentences — connect related ideas with "so" or "but" for smoother flow.');
    }

    if (pauseCues.length > 0) {
      notes.push(`Includes ${pauseCues.length} explicit pause cue${pauseCues.length > 1 ? 's' : ''} totaling ${explicitPauseSec.toFixed(2)}s of exact silence.`);
    } else {
      notes.push('Relying on punctuation for breaths. Add [pause 0.4s] cues where you want exact dramatic beats.');
    }
  }

  return {
    wordCount,
    sentenceCount,
    avgWordsPerSentence,
    referenceAvgWordsPerSentence,
    estimatedDurationSec,
    pauseCueCount: pauseCues.length,
    explicitPauseSec,
    commaCount,
    sentences,
    notes,
  };
}

export function buildStyleDirective(
  settings: Pick<
    DeliverySettings,
    'targetWpm' | 'energy' | 'pauseScale' | 'pitchExpressiveness' | 'warmth'
  >,
  reference?: Pick<AcousticProfile, 'wpmTotal' | 'avgPauseSec' | 'f0Median' | 'rangeSemitones'>
): string {
  const wpm = Math.round(settings.targetWpm);
  const pause = settings.pauseScale.toFixed(2);

  const energyDesc =
    settings.energy < 30
      ? 'calm, measured documentary narrator'
      : settings.energy < 65
        ? 'crisp, engaging science and engineering explainer narrator with forward momentum'
        : 'energetic, bright educational host with buoyant curiosity';

  const warmthDesc =
    settings.warmth < 30
      ? 'dry, crisp studio presence'
      : settings.warmth < 65
        ? 'warm, clear close-mic baritone-tenor studio tone'
        : 'rich, resonant broadcast warmth';

  const pitchDesc =
    settings.pitchExpressiveness < 30
      ? 'even, restrained intonation with subtle cadence drops'
      : settings.pitchExpressiveness < 65
        ? `natural expressive pitch lift (~${reference?.rangeSemitones ? reference.rangeSemitones.toFixed(1) : '14.7'} semitone range) highlighting key nouns and the closing reveal`
        : 'vivid, dynamic pitch movement emphasizing contrasts and payoffs';

  const paceDesc =
    wpm < 165
      ? `unhurried deliberate pace around ${wpm} words per minute`
      : wpm < 195
        ? `steady conversational pace around ${wpm} words per minute`
        : wpm < 220
          ? `brisk, articulated explainer pace around ${wpm} words per minute without sounding rushed`
          : `rapid, tight punchy pace around ${wpm} words per minute with razor-sharp diction`;

  const pauseDesc =
    settings.pauseScale < 0.3
      ? `tight micro-pauses (~${pause}s) between clauses`
      : settings.pauseScale < 0.48
        ? `clean rhythmic pauses (~${pause}s) between sentences and brisk ~0.25s clause commas`
        : `deliberate breathing pauses (~${pause}s) giving each concept space to land`;

  return [
    `Speak as a ${energyDesc}.`,
    `Vocal timbre: ${warmthDesc}, clean broadcast diction, conversational yet authoritative.`,
    `Pacing: ${paceDesc}.`,
    `Rhythm: ${pauseDesc}.`,
    `Intonation: ${pitchDesc}.`,
    'No exaggerated radio-announcer hype; keep it clear, human, and effortlessly informative.',
  ].join(' ');
}

export function estimateDurationAtWpm(text: string, wpm: number): number {
  const segments = parseScriptSegments(text);
  const pauseSec = segments.reduce((sum, s) => sum + (s.type === 'pause' ? s.seconds : 0), 0);
  const words = countWords(stripPauseTokens(text));
  const safeWpm = Math.max(80, wpm || 208);
  return Number(((words / safeWpm) * 60 + pauseSec).toFixed(1));
}
