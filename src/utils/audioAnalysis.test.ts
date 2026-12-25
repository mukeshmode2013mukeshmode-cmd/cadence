import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePcmSamples,
  compareAcousticProfiles,
  computeWaveformPeaks,
  countWords,
  formatTimecode,
} from './audioAnalysis';

function makeSine(freqHz: number, durationSec: number, sampleRate = 24000, amplitude = 0.5): Float32Array {
  const len = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amplitude;
  }
  return out;
}

test('countWords strips pause cues and breath tags', () => {
  assert.equal(countWords('Hello [pause 0.4s] world <breath> today.'), 3);
  assert.equal(countWords('   '), 0);
});

test('computeWaveformPeaks normalizes peaks and respects bin count', () => {
  const samples = new Float32Array([0, 0.25, -0.5, 0.25, 0, -0.1, 0.1, 0]);
  const peaks = computeWaveformPeaks(samples, 4);
  assert.equal(peaks.length, 4);
  assert.equal(peaks[1], 1);
  assert.ok(peaks[2] > 0 && peaks[2] < 1);
});

test('analyzePcmSamples measures pitch, segments, and pauses accurately', () => {
  const sr = 24000;
  const part1 = makeSine(130, 0.6, sr, 0.4);
  const silence = new Float32Array(Math.floor(0.4 * sr));
  const part2 = makeSine(130, 0.6, sr, 0.4);
  const combined = new Float32Array(part1.length + silence.length + part2.length);
  combined.set(part1, 0);
  combined.set(silence, part1.length);
  combined.set(part2, part1.length + silence.length);

  const result = analyzePcmSamples(combined, { sampleRate: sr, wordCount: 8 });
  assert.equal(result.durationSec, 1.6);
  assert.equal(result.segmentCount, 2);
  assert.equal(result.pausesSec.length, 1);
  assert.ok(result.avgPauseSec >= 0.36 && result.avgPauseSec <= 0.44);
  assert.ok(result.f0Median >= 124 && result.f0Median <= 136);
  assert.ok(result.wpmTotal === 300);
});

test('compareAcousticProfiles flags matched vs drifted pace and loudness', () => {
  const ref = {
    durationSec: 30,
    sampleRate: 24000,
    channels: 1,
    peakDbfs: -1.1,
    avgRmsDbfs: -16.4,
    activeRmsDbfs: -15.1,
    segmentCount: 14,
    segments: [],
    pausesSec: [],
    avgPauseSec: 0.39,
    activeSpeechRatio: 0.83,
    f0MinP10: 90,
    f0Median: 126,
    f0MaxP90: 211,
    rangeSemitones: 14.7,
    wordCount: 106,
    wpmTotal: 208,
    wpmActive: 250,
  };
  const take = { ...ref, wpmTotal: 212, f0Median: 185, activeRmsDbfs: -19.5 };
  const deltas = compareAcousticProfiles(ref, take);
  const pace = deltas.find((d) => d.key === 'wpm');
  const f0 = deltas.find((d) => d.key === 'f0');
  const rms = deltas.find((d) => d.key === 'rms');
  assert.equal(pace?.status, 'matched');
  assert.equal(f0?.status, 'drift');
  assert.equal(rms?.status, 'close');
});

test('formatTimecode pads minutes, seconds, and tenths', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(30.52), '00:30.5');
  assert.equal(formatTimecode(125.9), '02:05.9');
});
