import type { AcousticProfile, SpeechSegment } from '../types';

export interface AnalyzeAudioOptions {
  sampleRate: number;
  channels?: number;
  wordCount?: number;
  activeThreshold?: number;
}

export interface AcousticDelta {
  key: string;
  label: string;
  unit: string;
  referenceValue: number;
  takeValue: number;
  delta: number;
  formattedRef: string;
  formattedTake: string;
  formattedDelta: string;
  status: 'matched' | 'close' | 'drift';
  note: string;
}

function toDbfs(amplitude: number): number {
  if (!Number.isFinite(amplitude) || amplitude <= 1e-6) {
    return -96;
  }
  return Number((20 * Math.log10(amplitude)).toFixed(1));
}

export function countWords(text: string): number {
  const cleaned = text
    .replace(/\[pause\s+[\d.]+s?\]/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\|[^|]+\|/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function computeWaveformPeaks(samples: Float32Array, bins = 180): number[] {
  if (samples.length === 0 || bins <= 0) {
    return Array.from({ length: Math.max(0, bins) }, () => 0);
  }
  const blockSize = Math.max(1, Math.floor(samples.length / bins));
  const peaks: number[] = [];
  let maxPeak = 0;

  for (let b = 0; b < bins; b++) {
    const start = b * blockSize;
    const end = b === bins - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let peak = 0;
    for (let i = start; i < end; i++) {
      const abs = Math.abs(samples[i]);
      if (abs > peak) peak = abs;
    }
    if (peak > maxPeak) maxPeak = peak;
    peaks.push(peak);
  }

  const normalizer = maxPeak > 1e-5 ? maxPeak : 1;
  return peaks.map((p) => Number((p / normalizer).toFixed(3)));
}

function estimatePitchHz(
  samples: Float32Array,
  sampleRate: number,
  activeThreshold: number
): { f0MinP10: number; f0Median: number; f0MaxP90: number; rangeSemitones: number } {
  const win = Math.floor(sampleRate * 0.04); // 40ms
  const hop = Math.floor(sampleRate * 0.02); // 20ms
  const minLag = Math.max(1, Math.floor(sampleRate / 320));
  const maxLag = Math.min(win - 2, Math.floor(sampleRate / 70));
  const rmsGate = Math.max(0.035, activeThreshold * 2.2);

  if (samples.length < win || maxLag <= minLag) {
    return { f0MinP10: 0, f0Median: 0, f0MaxP90: 0, rangeSemitones: 0 };
  }

  const pitches: number[] = [];
  for (let start = 0; start + win <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) {
      const s = samples[start + i];
      energy += s * s;
    }
    if (Math.sqrt(energy / win) < rmsGate) continue;

    let bestLag = 0;
    let bestCorr = 0;
    const step = sampleRate >= 24000 ? 2 : 1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0;
      let n1 = 0;
      let n2 = 0;
      for (let i = 0; i < win - lag; i += step) {
        const a = samples[start + i];
        const b = samples[start + i + lag];
        c += a * b;
        n1 += a * a;
        n2 += b * b;
      }
      const denom = Math.sqrt(n1 * n2);
      const corr = denom > 1e-8 ? c / denom : 0;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }

    if (bestCorr > 0.55 && bestLag > 0) {
      pitches.push(sampleRate / bestLag);
    }
  }

  if (pitches.length < 3) {
    return { f0MinP10: 0, f0Median: 0, f0MaxP90: 0, rangeSemitones: 0 };
  }

  pitches.sort((a, b) => a - b);
  const p10 = pitches[Math.floor(pitches.length * 0.1)];
  const median = pitches[Math.floor(pitches.length * 0.5)];
  const p90 = pitches[Math.min(pitches.length - 1, Math.floor(pitches.length * 0.9))];
  const rangeSemitones = p10 > 0 ? 12 * Math.log2(p90 / p10) : 0;

  return {
    f0MinP10: Math.round(p10),
    f0Median: Math.round(median),
    f0MaxP90: Math.round(p90),
    rangeSemitones: Number(Math.max(0, rangeSemitones).toFixed(1)),
  };
}

export function analyzePcmSamples(
  samples: Float32Array,
  options: AnalyzeAudioOptions
): AcousticProfile {
  const sampleRate = options.sampleRate || 24000;
  const channels = options.channels ?? 1;
  const activeThreshold = options.activeThreshold ?? 0.015;
  const durationSec = samples.length / sampleRate;

  if (samples.length === 0) {
    return {
      durationSec: 0,
      sampleRate,
      channels,
      peakDbfs: -96,
      avgRmsDbfs: -96,
      activeRmsDbfs: -96,
      segmentCount: 0,
      segments: [],
      pausesSec: [],
      avgPauseSec: 0,
      activeSpeechRatio: 0,
      f0MinP10: 0,
      f0Median: 0,
      f0MaxP90: 0,
      rangeSemitones: 0,
      wordCount: options.wordCount ?? 0,
      wpmTotal: 0,
      wpmActive: 0,
    };
  }

  const frameSize = Math.max(1, Math.floor(sampleRate * 0.02)); // 20ms
  const frameCount = Math.floor(samples.length / frameSize);
  const rmsFrames: number[] = new Array(frameCount);
  let maxPeak = 0;
  let sumSqTotal = 0;

  for (let f = 0; f < frameCount; f++) {
    let sum = 0;
    const base = f * frameSize;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[base + i];
      const abs = Math.abs(s);
      if (abs > maxPeak) maxPeak = abs;
      sum += s * s;
    }
    rmsFrames[f] = Math.sqrt(sum / frameSize);
    sumSqTotal += sum / frameSize;
  }

  const activeFrames = rmsFrames.filter((r) => r > activeThreshold);
  const avgRms = frameCount > 0 ? Math.sqrt(sumSqTotal / frameCount) : 0;
  const activeRms =
    activeFrames.length > 0
      ? Math.sqrt(activeFrames.reduce((acc, r) => acc + r * r, 0) / activeFrames.length)
      : avgRms;

  const segments: SpeechSegment[] = [];
  let inSpeech = false;
  let speechStart = 0;

  for (let f = 0; f < frameCount; f++) {
    const isActive = rmsFrames[f] > activeThreshold;
    if (isActive && !inSpeech) {
      inSpeech = true;
      speechStart = f * 0.02;
    } else if (!isActive && inSpeech) {
      let hasSoon = false;
      for (let k = f; k < Math.min(frameCount, f + 8); k++) {
        if (rmsFrames[k] > activeThreshold) {
          hasSoon = true;
          break;
        }
      }
      if (!hasSoon) {
        inSpeech = false;
        const endSec = f * 0.02;
        if (endSec - speechStart > 0.1) {
          segments.push({
            startSec: Number(speechStart.toFixed(2)),
            endSec: Number(endSec.toFixed(2)),
          });
        }
      }
    }
  }

  if (inSpeech) {
    const endSec = frameCount * 0.02;
    if (endSec - speechStart > 0.1) {
      segments.push({
        startSec: Number(speechStart.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
      });
    }
  }

  const pausesSec: number[] = [];
  for (let i = 1; i < segments.length; i++) {
    const gap = segments[i].startSec - segments[i - 1].endSec;
    if (gap > 0.05) {
      pausesSec.push(Number(gap.toFixed(2)));
    }
  }

  const avgPauseSec =
    pausesSec.length > 0
      ? Number((pausesSec.reduce((a, b) => a + b, 0) / pausesSec.length).toFixed(2))
      : 0;

  const totalSpeechSec = segments.reduce((sum, seg) => sum + (seg.endSec - seg.startSec), 0);
  const activeSpeechRatio = durationSec > 0 ? Number(Math.min(1, totalSpeechSec / durationSec).toFixed(2)) : 0;

  const pitch = estimatePitchHz(samples, sampleRate, activeThreshold);
  const wordCount = options.wordCount ?? 0;
  const wpmTotal = durationSec > 0 && wordCount > 0 ? Math.round(wordCount / (durationSec / 60)) : 0;
  const wpmActive = totalSpeechSec > 0 && wordCount > 0 ? Math.round(wordCount / (totalSpeechSec / 60)) : 0;

  return {
    durationSec: Number(durationSec.toFixed(2)),
    sampleRate,
    channels,
    peakDbfs: toDbfs(maxPeak),
    avgRmsDbfs: toDbfs(avgRms),
    activeRmsDbfs: toDbfs(activeRms),
    segmentCount: segments.length,
    segments,
    pausesSec,
    avgPauseSec,
    activeSpeechRatio,
    ...pitch,
    wordCount,
    wpmTotal,
    wpmActive,
  };
}

function formatSigned(val: number, decimals = 0, unit = ''): string {
  const rounded = decimals > 0 ? Number(val.toFixed(decimals)) : Math.round(val);
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${decimals > 0 ? rounded.toFixed(decimals) : rounded}${unit}`;
}

export function compareAcousticProfiles(
  reference: AcousticProfile,
  take: AcousticProfile
): AcousticDelta[] {
  const wpmDelta = take.wpmTotal - reference.wpmTotal;
  const pauseDelta = take.avgPauseSec - reference.avgPauseSec;
  const f0Delta = take.f0Median - reference.f0Median;
  const rangeDelta = take.rangeSemitones - reference.rangeSemitones;
  const rmsDelta = take.activeRmsDbfs - reference.activeRmsDbfs;
  const peakDelta = take.peakDbfs - reference.peakDbfs;

  return [
    {
      key: 'wpm',
      label: 'Overall Pace',
      unit: 'WPM',
      referenceValue: reference.wpmTotal,
      takeValue: take.wpmTotal,
      delta: wpmDelta,
      formattedRef: `${reference.wpmTotal} WPM`,
      formattedTake: `${take.wpmTotal} WPM`,
      formattedDelta: formatSigned(wpmDelta, 0, ' WPM'),
      status: Math.abs(wpmDelta) <= 14 ? 'matched' : Math.abs(wpmDelta) <= 28 ? 'close' : 'drift',
      note:
        Math.abs(wpmDelta) <= 14
          ? 'Aligned with reference cadence'
          : wpmDelta > 0
            ? 'Faster than reference — nudge pace down'
            : 'Slower than reference — raise target WPM',
    },
    {
      key: 'pause',
      label: 'Average Pause',
      unit: 's',
      referenceValue: reference.avgPauseSec,
      takeValue: take.avgPauseSec,
      delta: Number(pauseDelta.toFixed(2)),
      formattedRef: `${reference.avgPauseSec.toFixed(2)}s`,
      formattedTake: `${take.avgPauseSec.toFixed(2)}s`,
      formattedDelta: formatSigned(pauseDelta, 2, 's'),
      status: Math.abs(pauseDelta) <= 0.08 ? 'matched' : Math.abs(pauseDelta) <= 0.16 ? 'close' : 'drift',
      note:
        Math.abs(pauseDelta) <= 0.08
          ? 'Clause breath timing matches closely'
          : pauseDelta > 0
            ? 'Longer gaps between phrases'
            : 'Tighter phrasing than reference',
    },
    {
      key: 'f0',
      label: 'Median Pitch (F0)',
      unit: 'Hz',
      referenceValue: reference.f0Median,
      takeValue: take.f0Median,
      delta: f0Delta,
      formattedRef: `${reference.f0Median} Hz`,
      formattedTake: take.f0Median > 0 ? `${take.f0Median} Hz` : '—',
      formattedDelta: take.f0Median > 0 ? formatSigned(f0Delta, 0, ' Hz') : '—',
      status:
        take.f0Median === 0
          ? 'drift'
          : Math.abs(f0Delta) <= 18
            ? 'matched'
            : Math.abs(f0Delta) <= 36
              ? 'close'
              : 'drift',
      note:
        take.f0Median === 0
          ? 'Not enough voiced frames'
          : Math.abs(f0Delta) <= 18
            ? 'Same vocal register'
            : f0Delta > 0
              ? 'Higher register than reference'
              : 'Deeper register than reference',
    },
    {
      key: 'range',
      label: 'Pitch Range',
      unit: 'st',
      referenceValue: reference.rangeSemitones,
      takeValue: take.rangeSemitones,
      delta: Number(rangeDelta.toFixed(1)),
      formattedRef: `${reference.rangeSemitones.toFixed(1)} st`,
      formattedTake: `${take.rangeSemitones.toFixed(1)} st`,
      formattedDelta: formatSigned(rangeDelta, 1, ' st'),
      status: Math.abs(rangeDelta) <= 2.5 ? 'matched' : Math.abs(rangeDelta) <= 5 ? 'close' : 'drift',
      note:
        Math.abs(rangeDelta) <= 2.5
          ? 'Matching melodic contour'
          : rangeDelta > 0
            ? 'More expressive swing than reference'
            : 'Flatter contour — raise expressiveness',
    },
    {
      key: 'rms',
      label: 'Active Loudness',
      unit: 'dBFS',
      referenceValue: reference.activeRmsDbfs,
      takeValue: take.activeRmsDbfs,
      delta: Number(rmsDelta.toFixed(1)),
      formattedRef: `${reference.activeRmsDbfs.toFixed(1)} dBFS`,
      formattedTake: `${take.activeRmsDbfs.toFixed(1)} dBFS`,
      formattedDelta: formatSigned(rmsDelta, 1, ' dB'),
      status: Math.abs(rmsDelta) <= 2.0 ? 'matched' : Math.abs(rmsDelta) <= 4.5 ? 'close' : 'drift',
      note:
        Math.abs(rmsDelta) <= 2.0
          ? 'Consistent broadcast loudness'
          : 'Enable Broadcast Mastering to level match',
    },
    {
      key: 'peak',
      label: 'Peak Ceiling',
      unit: 'dBFS',
      referenceValue: reference.peakDbfs,
      takeValue: take.peakDbfs,
      delta: Number(peakDelta.toFixed(1)),
      formattedRef: `${reference.peakDbfs.toFixed(1)} dBFS`,
      formattedTake: `${take.peakDbfs.toFixed(1)} dBFS`,
      formattedDelta: formatSigned(peakDelta, 1, ' dB'),
      status: Math.abs(peakDelta) <= 1.5 ? 'matched' : Math.abs(peakDelta) <= 3.5 ? 'close' : 'drift',
      note:
        Math.abs(peakDelta) <= 1.5
          ? 'Matched headroom ceiling'
          : 'Normalize peak to -1.1 dBFS on export',
    },
  ];
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds - Math.floor(seconds)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
