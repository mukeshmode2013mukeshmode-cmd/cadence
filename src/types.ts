export type VoiceId = 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr';

export type TtsEngine = 'expressive' | 'fast';

export interface SpeechSegment {
  startSec: number;
  endSec: number;
}

export interface AcousticProfile {
  durationSec: number;
  sampleRate: number;
  channels: number;
  peakDbfs: number;
  avgRmsDbfs: number;
  activeRmsDbfs: number;
  segmentCount: number;
  segments: SpeechSegment[];
  pausesSec: number[];
  avgPauseSec: number;
  activeSpeechRatio: number;
  f0MinP10: number;
  f0Median: number;
  f0MaxP90: number;
  rangeSemitones: number;
  wordCount: number;
  wpmTotal: number;
  wpmActive: number;
}

export interface DeliverySettings {
  voice: VoiceId;
  engine: TtsEngine;
  targetWpm: number;
  energy: number; // 0 = calm documentary, 50 = crisp explainer (matched), 100 = high-energy host
  pauseScale: number; // 0.20s to 0.75s avg clause pause
  pitchExpressiveness: number; // 0 = level, 50 = matched (14.7 st), 100 = animated
  warmth: number; // 0 = neutral, 50 = warm broadcast, 100 = rich close-mic
  masteringEnabled: boolean;
  playbackRate: number; // 0.80 to 1.30
  styleDirective: string;
}

export interface VoiceProfile {
  id: string;
  name: string;
  audioUrl: string;
  sourceLabel: string;
  isDefault: boolean;
  transcript: string;
  personaSummary: string;
  toneTags: string[];
  pacingNote: string;
  recommendedVoice: VoiceId;
  defaultStyleDirective: string;
  acoustics: AcousticProfile;
  waveformPeaks: number[];
}

export interface TakeRecord {
  id: string;
  title: string;
  script: string;
  voice: VoiceId;
  engine: TtsEngine;
  targetWpm: number;
  styleDirective: string;
  masteringEnabled: boolean;
  createdAt: string;
  durationSec: number;
  wordCount: number;
  isReference?: boolean;
  audioUrl?: string; // populated for reference or runtime object URL
  acoustics: AcousticProfile;
  waveformPeaks: number[];
  referenceProfileId: string;
}

export interface SentenceMetric {
  index: number;
  text: string;
  wordCount: number;
  status: 'short' | 'matched' | 'long';
}

export interface CadenceReport {
  wordCount: number;
  sentenceCount: number;
  avgWordsPerSentence: number;
  referenceAvgWordsPerSentence: number;
  estimatedDurationSec: number;
  pauseCueCount: number;
  explicitPauseSec: number;
  commaCount: number;
  sentences: SentenceMetric[];
  notes: string[];
}

export interface AdaptedScriptResult {
  adaptedScript: string;
  rationale: string;
  changesSummary: string[];
  estimatedDurationSec: number;
}

export type ActiveView = 'studio' | 'match' | 'coach' | 'transcribe' | 'library';

export interface ScriptPreset {
  id: string;
  title: string;
  topic: string;
  text: string;
}
