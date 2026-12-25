import type { DeliverySettings, ScriptPreset, VoiceId, VoiceProfile } from '../types';
import { buildStyleDirective } from '../utils/scriptCadence';

export const DEFAULT_REFERENCE_AUDIO_URL =
  '/assets/aistudio/suspension_bridge_narration_6c98791c.wav';

export const DEFAULT_REFERENCE_TRANSCRIPT =
  "Imagine you want to cross a deep valley. You could build a long road across it, but without support in the middle, it would bend and break. So you build two large towers, one on each side, and stretch steel cables between them. But the road still needs to be held up, so you hang it from those cables using vertical hangers. Now the cables need something to hold them in place, so you anchor their ends in large concrete blocks in the ground. Finally, you add a steel truss underneath the road to stop it twisting in the wind. You've just built a suspension bridge.";

export const VOICE_CATALOG: Array<{
  id: VoiceId;
  name: string;
  register: string;
  character: string;
  recommended?: boolean;
}> = [
  {
    id: 'Charon',
    name: 'Charon',
    register: 'Baritone · Warm & steady',
    character: 'Closest natural match to the 126 Hz measured reference pitch and calm explainer authority.',
    recommended: true,
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    register: 'Low-Mid · Punchy & crisp',
    character: 'Adds tighter consonant attack and slightly higher forward energy for brisk explainers.',
  },
  {
    id: 'Puck',
    name: 'Puck',
    register: 'Tenor · Bright & lively',
    character: 'Lighter, upbeat educational delivery with wider upward pitch inflection.',
  },
  {
    id: 'Kore',
    name: 'Kore',
    register: 'Alto · Clear & articulate',
    character: 'Balanced neutral female narrator for clean technical walkthroughs.',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    register: 'Mezzo · Smooth & airy',
    character: 'Warm conversational female voice suited to documentary storytelling.',
  },
];

// Measured directly from public/assets/aistudio/suspension_bridge_narration_6c98791c.wav
export const DEFAULT_REFERENCE_PROFILE: VoiceProfile = {
  id: 'ref-suspension-bridge',
  name: 'Suspension Bridge Explainer',
  audioUrl: DEFAULT_REFERENCE_AUDIO_URL,
  sourceLabel: 'suspension_bridge_narration_6c98791c.wav',
  isDefault: true,
  transcript: DEFAULT_REFERENCE_TRANSCRIPT,
  personaSummary:
    'Crisp, conversational baritone-tenor explainer voice. Builds concepts step-by-step with tight sentence beats, zero fluff, clean consonant clarity, and a subtle upward lift on each causal reveal.',
  toneTags: ['Crisp explainer', 'Conversational', 'Forward momentum', 'Close-mic warm'],
  pacingNote:
    '208 WPM overall (250 WPM active articulation) with 13 short breathing pauses averaging 0.39s — faster at clauses (0.20–0.32s) and wider between major engineering steps (0.44–0.66s).',
  recommendedVoice: 'Charon',
  defaultStyleDirective: buildStyleDirective(
    {
      targetWpm: 208,
      energy: 52,
      pauseScale: 0.39,
      pitchExpressiveness: 52,
      warmth: 55,
    },
    {
      wpmTotal: 208,
      avgPauseSec: 0.39,
      f0Median: 126,
      rangeSemitones: 14.7,
    }
  ),
  acoustics: {
    durationSec: 30.52,
    sampleRate: 24000,
    channels: 1,
    peakDbfs: -1.1,
    avgRmsDbfs: -16.4,
    activeRmsDbfs: -15.1,
    segmentCount: 14,
    segments: [
      { startSec: 0, endSec: 2.0 },
      { startSec: 2.44, endSec: 3.98 },
      { startSec: 4.3, endSec: 5.56 },
      { startSec: 5.78, endSec: 6.82 },
      { startSec: 7.34, endSec: 10.1 },
      { startSec: 10.38, endSec: 12.0 },
      { startSec: 12.56, endSec: 14.2 },
      { startSec: 14.56, endSec: 17.34 },
      { startSec: 17.88, endSec: 20.18 },
      { startSec: 20.42, endSec: 23.66 },
      { startSec: 24.32, endSec: 26.8 },
      { startSec: 27.0, endSec: 28.34 },
      { startSec: 28.86, endSec: 29.06 },
      { startSec: 29.22, endSec: 30.46 },
    ],
    pausesSec: [0.44, 0.32, 0.22, 0.52, 0.28, 0.56, 0.36, 0.54, 0.24, 0.66, 0.2, 0.52, 0.16],
    avgPauseSec: 0.39,
    activeSpeechRatio: 0.83,
    f0MinP10: 90,
    f0Median: 126,
    f0MaxP90: 211,
    rangeSemitones: 14.7,
    wordCount: 106,
    wpmTotal: 208,
    wpmActive: 250,
  },
  waveformPeaks: [], // Populated live from decoding the actual WAV file
};

export function createDefaultDeliverySettings(profile: VoiceProfile): DeliverySettings {
  return {
    voice: profile.recommendedVoice,
    engine: 'expressive',
    targetWpm: profile.acoustics.wpmTotal || 208,
    energy: 52,
    pauseScale: profile.acoustics.avgPauseSec || 0.39,
    pitchExpressiveness: 52,
    warmth: 55,
    masteringEnabled: true,
    playbackRate: 1.0,
    styleDirective: profile.defaultStyleDirective,
  };
}

export const SCRIPT_PRESETS: ScriptPreset[] = [
  {
    id: 'preset-bridge',
    title: 'Suspension Bridge (Reference)',
    topic: 'Civil Engineering',
    text: DEFAULT_REFERENCE_TRANSCRIPT,
  },
  {
    id: 'preset-fiber',
    title: 'Fiber Optic Cables',
    topic: 'Photonics',
    text: "Imagine you want to send a message across an ocean in milliseconds. Copper wires lose signal quickly, so you switch to light inside a hair-thin strand of pure glass. [pause 0.4s] Problem is, light wants to shoot straight out the side when the cable bends. So you wrap the glass core in a slightly different layer that reflects every beam back inward. Now a single flash can travel miles without dimming, pulsing billions of times a second. Finally, you armor the bundle in steel and drop it onto the seafloor. You've just built the backbone of the internet.",
  },
  {
    id: 'preset-wing',
    title: 'How Airplane Wings Lift',
    topic: 'Aerodynamics',
    text: "Imagine you stick your flat hand out of a moving car window. Tilt it slightly upward, and the air shoves it straight toward the sky. An airplane wing scales that exact trick up to carry hundreds of tons. [pause 0.4s] Its smooth curved top guides air down along the surface, bending the whole stream toward the ground. Because the wing pushes air downward, the air pushes the wing right back up. Add smooth jet engines to keep that airflow roaring forward, and add flaps to stretch the curve on takeoff. You've just made metal fly.",
  },
  {
    id: 'preset-dam',
    title: 'Arch Dams',
    topic: 'Structural Design',
    text: "Imagine you need to hold back an entire lake inside a narrow stone canyon. A straight concrete wall fights all that water weight by itself, so it has to be impossibly thick. [pause 0.4s] Instead, you curve the wall upstream, pointing right into the reservoir like a sideways arch. Now the pressure of the water squeezes the concrete blocks tighter together instead of pushing them apart. That force travels sideways straight into the solid rock walls of the canyon. Finally, you taper the top where pressure is light and thicken the base. You've just built an arch dam.",
  },
];
