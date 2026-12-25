export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataLength: number;
  durationSec: number;
}

export function parseWavInfo(bytes: Uint8Array): WavInfo {
  if (bytes.byteLength < 44) {
    throw new Error('WAV buffer is too short');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Invalid WAV header');
  }

  let offset = 12;
  let channels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let byteRate = 48000;
  let dataOffset = 44;
  let dataLength = 0;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);

    if (chunkId === 'fmt ') {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      byteRate = view.getUint32(offset + 16, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataLength = Math.min(chunkSize, bytes.byteLength - dataOffset);
      break;
    }

    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const effectiveByteRate = byteRate || sampleRate * channels * (bitsPerSample / 8);
  const durationSec = effectiveByteRate > 0 ? dataLength / effectiveByteRate : 0;

  return {
    sampleRate,
    channels,
    bitsPerSample,
    dataOffset,
    dataLength,
    durationSec,
  };
}

export function extractPcm16FromWav(bytes: Uint8Array): { pcm: Uint8Array; sampleRate: number } {
  const info = parseWavInfo(bytes);
  return {
    pcm: bytes.slice(info.dataOffset, info.dataOffset + info.dataLength),
    sampleRate: info.sampleRate,
  };
}

export function encodeWavFromPcm16(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  channels = 1
): Uint8Array {
  const headerLength = 44;
  const output = new Uint8Array(headerLength + pcmBytes.byteLength);
  const view = new DataView(output.buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      output[offset + i] = str.charCodeAt(i);
    }
  };

  const bitsPerSample = 16;
  const blockAlign = channels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM format
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.byteLength, true);

  output.set(pcmBytes, headerLength);
  return output;
}

export function encodeWavFromFloat32(samples: Float32Array, sampleRate = 24000): Uint8Array {
  const pcmBytes = new Uint8Array(samples.length * 2);
  const view = new DataView(pcmBytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(i * 2, int16, true);
  }
  return encodeWavFromPcm16(pcmBytes, sampleRate, 1);
}

export function createSilencePcm16(durationSec: number, sampleRate = 24000): Uint8Array {
  const sampleCount = Math.max(0, Math.round(durationSec * sampleRate));
  return new Uint8Array(sampleCount * 2);
}

export function stitchPcmSegments(
  segments: Array<{ pcm?: Uint8Array; silenceSec?: number }>,
  sampleRate = 24000
): Uint8Array {
  const parts: Uint8Array[] = [];
  let totalLength = 0;

  for (const seg of segments) {
    if (seg.pcm && seg.pcm.byteLength > 0) {
      parts.push(seg.pcm);
      totalLength += seg.pcm.byteLength;
    } else if (seg.silenceSec && seg.silenceSec > 0) {
      const silence = createSilencePcm16(seg.silenceSec, sampleRate);
      parts.push(silence);
      totalLength += silence.byteLength;
    }
  }

  const combined = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of parts) {
    combined.set(part, cursor);
    cursor += part.byteLength;
  }
  return combined;
}

export function normalizePeakFloat32(samples: Float32Array, targetPeakDbfs = -1.1): Float32Array {
  if (samples.length === 0) return new Float32Array(0);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-5) {
    return new Float32Array(samples);
  }
  const targetAmplitude = Math.pow(10, targetPeakDbfs / 20);
  const gain = Math.min(4.0, targetAmplitude / peak);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
  }
  return out;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}
