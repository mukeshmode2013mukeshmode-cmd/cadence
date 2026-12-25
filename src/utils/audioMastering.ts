import { analyzePcmSamples, computeWaveformPeaks } from './audioAnalysis';
import { encodeWavFromFloat32, normalizePeakFloat32 } from './wavUtils';
import type { AcousticProfile } from '../types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  const ctx = getAudioContext();
  return ctx.decodeAudioData(arrayBuffer.slice(0));
}

export async function analyzeAudioBlob(
  blob: Blob,
  wordCount = 0
): Promise<{ acoustics: AcousticProfile; waveformPeaks: number[]; audioBuffer: AudioBuffer }> {
  const audioBuffer = await decodeAudioBlob(blob);
  const channelData = audioBuffer.getChannelData(0);
  const acoustics = analyzePcmSamples(channelData, {
    sampleRate: audioBuffer.sampleRate,
    channels: audioBuffer.numberOfChannels,
    wordCount,
  });
  const waveformPeaks = computeWaveformPeaks(channelData, 180);
  return { acoustics, waveformPeaks, audioBuffer };
}

export interface MasteringOptions {
  targetPeakDbfs?: number;
  warmth?: number; // 0-100
  enabled?: boolean;
}

/**
 * Applies a gentle broadcast narration chain (80Hz high-pass, subtle warmth shelf,
 * presence lift at 3.2kHz, smooth compressor, and peak normalization to match the
 * reference clip's -1.1 dBFS ceiling / broadcast RMS density).
 */
export async function renderMasteredWavBlob(
  sourceBlob: Blob,
  options: MasteringOptions = {}
): Promise<Blob> {
  const { targetPeakDbfs = -1.1, warmth = 55, enabled = true } = options;
  if (!enabled) {
    return sourceBlob;
  }

  const decoded = await decodeAudioBlob(sourceBlob);
  const sampleRate = 24000;
  const offlineLength = Math.max(1, Math.ceil(decoded.duration * sampleRate));
  const offline = new OfflineAudioContext(1, offlineLength, sampleRate);

  const source = offline.createBufferSource();
  source.buffer = decoded;

  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 78;
  highpass.Q.value = 0.7;

  const warmthEq = offline.createBiquadFilter();
  warmthEq.type = 'peaking';
  warmthEq.frequency.value = 185;
  warmthEq.Q.value = 0.9;
  warmthEq.gain.value = ((warmth - 40) / 60) * 2.2;

  const presenceEq = offline.createBiquadFilter();
  presenceEq.type = 'peaking';
  presenceEq.frequency.value = 3200;
  presenceEq.Q.value = 1.2;
  presenceEq.gain.value = 1.4;

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.knee.value = 12;
  compressor.ratio.value = 3.2;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.14;

  source.connect(highpass);
  highpass.connect(warmthEq);
  warmthEq.connect(presenceEq);
  presenceEq.connect(compressor);
  compressor.connect(offline.destination);
  source.start(0);

  const rendered = await offline.startRendering();
  const rawSamples = rendered.getChannelData(0);
  const normalized = normalizePeakFloat32(rawSamples, targetPeakDbfs);
  const wavBytes = encodeWavFromFloat32(normalized, sampleRate);
  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  return new Blob([copy], { type: 'audio/wav' });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read audio blob'));
        return;
      }
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio file'));
    reader.readAsDataURL(blob);
  });
}
