import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSilencePcm16,
  encodeWavFromFloat32,
  encodeWavFromPcm16,
  extractPcm16FromWav,
  normalizePeakFloat32,
  parseWavInfo,
  stitchPcmSegments,
} from './wavUtils';

test('encodeWavFromPcm16 and parseWavInfo round-trip metadata', () => {
  const pcm = createSilencePcm16(0.5, 24000);
  const wav = encodeWavFromPcm16(pcm, 24000, 1);
  const info = parseWavInfo(wav);
  assert.equal(info.sampleRate, 24000);
  assert.equal(info.channels, 1);
  assert.equal(info.bitsPerSample, 16);
  assert.equal(info.dataLength, 24000);
  assert.equal(Number(info.durationSec.toFixed(2)), 0.5);
});

test('stitchPcmSegments combines audio and exact silence gaps', () => {
  const tone = new Uint8Array(4800).fill(1);
  const stitched = stitchPcmSegments([{ pcm: tone }, { silenceSec: 0.25 }, { pcm: tone }], 24000);
  // 4800 + (0.25 * 24000 * 2) + 4800 = 21600 bytes
  assert.equal(stitched.byteLength, 21600);
  assert.equal(stitched[4800], 0);
  assert.equal(stitched[16799], 0);
  assert.equal(stitched[16800], 1);
});

test('normalizePeakFloat32 hits target ceiling', () => {
  const input = new Float32Array([0.1, -0.25, 0.2]);
  const out = normalizePeakFloat32(input, -1.1);
  const maxAbs = Math.max(...Array.from(out).map(Math.abs));
  const expected = Math.pow(10, -1.1 / 20);
  assert.ok(Math.abs(maxAbs - expected) < 0.002);
});

test('encodeWavFromFloat32 + extractPcm16FromWav preserves length', () => {
  const samples = new Float32Array(2400).fill(0.25);
  const wav = encodeWavFromFloat32(samples, 24000);
  const extracted = extractPcm16FromWav(wav);
  assert.equal(extracted.sampleRate, 24000);
  assert.equal(extracted.pcm.byteLength, 4800);
});
