import * as FileSystem from 'expo-file-system';
import { diagLog } from '@/services/diagnostics';

export interface EnhanceResult {
  uri: string;
  levels: number[];
  durationSec: number;
  removedDb: number;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_TABLE = new Uint8Array(128);
for (let i = 0; i < B64_CHARS.length; i++) B64_TABLE[B64_CHARS.charCodeAt(i)] = i;

function b64decode(b64: string): Uint8Array {
  let len = b64.length;
  while (len > 0 && b64.charCodeAt(len - 1) === 61) len--;
  const out = new Uint8Array((len * 3) >> 2);
  let o = 0, bits = 0, acc = 0;
  for (let i = 0; i < len; i++) {
    const c = B64_TABLE[b64.charCodeAt(i) & 0x7F];
    if (c === undefined) continue;
    acc = (acc << 6) | c;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xFF;
    }
  }
  return out.subarray(0, o);
}

function b64encode(bytes: Uint8Array): string {
  const parts: string[] = [];
  const n3 = bytes.length - (bytes.length % 3);
  for (let i = 0; i < n3; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    parts.push(B64_CHARS[(n >> 18) & 63] + B64_CHARS[(n >> 12) & 63] + B64_CHARS[(n >> 6) & 63] + B64_CHARS[n & 63]);
  }
  const rem = bytes.length % 3;
  if (rem === 1) {
    const n = bytes[bytes.length - 1] << 16;
    parts.push(B64_CHARS[(n >> 18) & 63] + B64_CHARS[(n >> 12) & 63] + '==');
  } else if (rem === 2) {
    const n = (bytes[bytes.length - 2] << 16) | (bytes[bytes.length - 1] << 8);
    parts.push(B64_CHARS[(n >> 18) & 63] + B64_CHARS[(n >> 12) & 63] + B64_CHARS[(n >> 6) & 63] + '=');
  }
  return parts.join('');
}

interface ParsedWav { samples: Float32Array; sampleRate: number; }

function parseWav(bytes: Uint8Array): ParsedWav {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not-wav');
  let pos = 12;
  let sampleRate = 0;
  let dataOff = -1;
  let dataLen = 0;
  while (pos + 8 <= bytes.length) {
    const id = tag(pos);
    const size = dv.getUint32(pos + 4, true);
    if (id === 'fmt ') {
      sampleRate = dv.getUint32(pos + 12, true);
      const channels = dv.getUint16(pos + 10, true);
      const bits = dv.getUint16(pos + 22, true);
      const fmtCode = dv.getUint16(pos + 8, true);
      if (fmtCode !== 1 || bits !== 16 || channels !== 1) throw new Error('wav-layout');
    } else if (id === 'data') {
      dataOff = pos + 8;
      dataLen = Math.min(size, bytes.length - dataOff);
    }
    pos += 8 + size + (size & 1);
  }
  if (dataOff < 0) throw new Error('wav-no-data');
  const n = dataLen >> 1;
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = dv.getInt16(dataOff + i * 2, true) / 32768;
  return { samples, sampleRate };
}

function buildWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const totalBytes = samples.length * 2;
  const buf = new Uint8Array(44 + totalBytes);
  const dv = new DataView(buf.buffer);
  const s = (o: number, str: string) => { for (let i = 0; i < str.length; i++) buf[o + i] = str.charCodeAt(i); };
  s(0, 'RIFF'); dv.setUint32(4, 36 + totalBytes, true); s(8, 'WAVE');
  s(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  s(36, 'data'); dv.setUint32(40, totalBytes, true);
  for (let i = 0; i < samples.length; i++) {
    let v = Math.max(-1, Math.min(1, samples[i]));
    dv.setInt16(44 + i * 2, v < 0 ? v * 32768 : v * 32767, true);
  }
  return buf;
}

class Fft {
  readonly n: number;
  private cos: Float32Array;
  private sin: Float32Array;
  private rev: Uint32Array;
  constructor(n: number) {
    this.n = n;
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      const a = (-2 * Math.PI * i) / n;
      this.cos[i] = Math.cos(a);
      this.sin[i] = Math.sin(a);
    }
    this.rev = new Uint32Array(n);
    let bits = 0;
    while ((1 << bits) < n) bits++;
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.rev[i] = r;
    }
  }
  transform(re: Float32Array, im: Float32Array) {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const tr = cos[k] * re[j + half] - sin[k] * im[j + half];
          const ti = sin[k] * re[j + half] + cos[k] * im[j + half];
          re[j + half] = re[j] - tr;
          im[j + half] = im[j] - ti;
          re[j] += tr;
          im[j] += ti;
        }
      }
    }
  }
  inverse(re: Float32Array, im: Float32Array) {
    const n = this.n;
    for (let i = 0; i < n; i++) im[i] = -im[i];
    this.transform(re, im);
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] = -im[i] / n; }
  }
}

export interface EnhanceOptions {
  voicePreserve?: number;  // 0..1: ослабление вычитания в голосовой полосе 300–3400 Гц
  lowCut?: number;         // Гц: за пределами полосы вычитание усиливается
  highCut?: number;        // Гц
  spectralGating?: number; // 0..1: чем выше, тем жёстче floor (ниже минимума вычитания)
}

export async function enhanceWavUri(
  uri: string,
  strength: number,
  onProgress?: (p01: number) => void,
  opts: EnhanceOptions = {}
): Promise<EnhanceResult> {
  const t0 = Date.now();
  diagLog('enh', `start src:${uri.slice(-40)} strength:${strength.toFixed(2)}`);
  const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const bytes = b64decode(b64);
  const { samples, sampleRate } = parseWav(bytes);
  const len = samples.length;
  if (len < 8192) throw new Error('too-short');

  const N = 4096, hop = 1024;
  const fft = new Fft(N);
  const half = N / 2 + 1;
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  let winPowSum = 0;
  for (let i = 0; i < N; i++) winPowSum += win[i] * win[i];

  const nFrames = Math.max(1, Math.floor((len - N) / hop) + 1);
  const powers = new Float32Array(nFrames * half);
  const frameRms = new Float32Array(nFrames);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < nFrames; f++) {
    const off = f * hop;
    for (let i = 0; i < N; i++) { re[i] = (off + i < len ? samples[off + i] : 0) * win[i]; im[i] = 0; }
    fft.transform(re, im);
    let pw = 0;
    for (let i = 0; i < N / 2; i++) {
      const p = re[i] * re[i] + im[i] * im[i];
      powers[f * half + i] = p;
      pw += p;
    }
    pw *= 2; pw += powers[f * half];
    frameRms[f] = Math.sqrt(pw / winPowSum);
    if ((f & 31) === 0) {
      onProgress?.(0.05 + (f / nFrames) * 0.35);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  diagLog('enh', `pass1 ${nFrames}fr ${Date.now() - t0}ms`);

  const sortedRms = Array.from(frameRms).sort((a, b) => a - b);
  const q30 = sortedRms[Math.floor(nFrames * 0.3)];
  const quietThreshold = q30 * 1.2;
  const quietIdx: number[] = [];
  for (let f = 0; f < nFrames; f++) if (frameRms[f] < quietThreshold) quietIdx.push(f);

  const noise = new Float32Array(half);
  if (quietIdx.length >= Math.max(5, Math.floor(nFrames * 0.05))) {
    for (let b = 0; b < half; b++) {
      let s = 0;
      for (const f of quietIdx) s += powers[f * half + b];
      noise[b] = s / quietIdx.length;
    }
  } else {
    const scratch = new Float32Array(nFrames);
    for (let b = 0; b < half; b++) {
      for (let f = 0; f < nFrames; f++) scratch[f] = powers[f * half + b];
      const arr = Array.from(scratch).sort((a, c) => a - c);
      noise[b] = arr[Math.floor(nFrames * 0.05)];
    }
  }

  const clamped = Math.max(0.05, Math.min(0.95, strength));
  const alpha = 1.8 + clamped * 1.7;
  const beta = 0.01 + (1 - Math.max(0, Math.min(1, opts.spectralGating ?? 0.5))) * 0.09;
  const voicePreserve = Math.max(0, Math.min(1, opts.voicePreserve ?? 0.8));
  const lowCutHz = Math.max(0, opts.lowCut ?? 0);
  const highCutHz = Math.max(0, opts.highCut ?? 0);
  // голосовая полоса 300–3400 Гц с плавными краями 200 Гц; бины за срезами профиля вычитаются сильнее
  const voiceWeight = new Float32Array(half);
  const bandEdge = 200;
  for (let i = 0; i < half; i++) {
    const freq = (i * sampleRate) / N;
    let w = 0;
    if (freq >= 300 && freq <= 3400) w = 1;
    else if (freq > 300 - bandEdge && freq < 300) w = (freq - (300 - bandEdge)) / bandEdge;
    else if (freq > 3400 && freq < 3400 + bandEdge) w = (3400 + bandEdge - freq) / bandEdge;
    voiceWeight[i] = w;
  }
  const cutBoost = new Float32Array(half);
  for (let i = 0; i < half; i++) {
    const freq = (i * sampleRate) / N;
    cutBoost[i] = (lowCutHz > 0 && freq < lowCutHz) || (highCutHz > 0 && freq > highCutHz) ? 1.6 : 1.0;
  }
  const out = new Float32Array(len);
  const norm = new Float32Array(len);
  for (let f = 0; f < nFrames; f++) {
    const off = f * hop;
    for (let i = 0; i < N; i++) { re[i] = (off + i < len ? samples[off + i] : 0) * win[i]; im[i] = 0; }
    fft.transform(re, im);
    for (let i = 0; i < half; i++) {
      const pr = re[i] * re[i] + im[i] * im[i];
      const ns = noise[i] * alpha * cutBoost[i] * (1 - voicePreserve * voiceWeight[i]);
      let pOut = pr - ns;
      if (pOut < beta * pr) pOut = beta * pr;
      const scale = pr > 0 ? Math.sqrt(pOut / pr) : 1;
      re[i] *= scale; im[i] *= scale;
      if (i > 0 && i < N / 2) { re[N - i] = re[i]; im[N - i] = -im[i]; }
    }
    fft.inverse(re, im);
    for (let i = 0; i < N; i++) {
      const o = off + i;
      if (o < len) { out[o] += re[i] * win[i]; norm[o] += win[i] * win[i]; }
    }
    if ((f & 31) === 0) {
      onProgress?.(0.4 + (f / nFrames) * 0.5);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  diagLog('enh', `pass2 ${Date.now() - t0}ms`);
  for (let i = 0; i < len; i++) if (norm[i] > 1e-8) out[i] /= norm[i];

  let peak = 0;
  for (let i = 0; i < len; i++) { const a = Math.abs(out[i]); if (a > peak) peak = a; }
  if (peak > 0.97) { const g = 0.97 / peak; for (let i = 0; i < len; i++) out[i] *= g; }

  let removedDb = 0;
  if (quietIdx.length > 0) {
    let bp = 0, ap = 0, cnt = 0;
    for (const f of quietIdx) {
      const a = f * hop, b2 = Math.min(len, f * hop + N);
      for (let i = a; i < b2; i += 4) { bp += samples[i] * samples[i]; ap += out[i] * out[i]; cnt++; }
    }
    if (cnt > 0 && bp > 0) removedDb = Math.max(0, 10 * Math.log10(bp / ap));
  }

  const levels: number[] = [];
  const step = Math.max(1, Math.floor(sampleRate / 10));
  let acc = 0, cnt2 = 0;
  for (let i = 0; i < len; i++) {
    acc += out[i] * out[i]; cnt2++;
    if (cnt2 >= step) {
      const r = Math.sqrt(acc / cnt2);
      levels.push(Math.max(0, Math.min(1, r / 0.35)));
      acc = 0; cnt2 = 0;
    }
  }

  const outBytes = buildWav(out, sampleRate);
  const outB64 = b64encode(outBytes);
  const dir = FileSystem.cacheDirectory || 'file://';
  const outUri = `${dir}spectrai_enh_${Date.now()}.wav`;
  await FileSystem.writeAsStringAsync(outUri, outB64, { encoding: FileSystem.EncodingType.Base64 });
  onProgress?.(1);
  diagLog('enh', `done ${((Date.now() - t0) / 1000).toFixed(1)}s quiet:-${removedDb.toFixed(1)}dB uri:${outUri.slice(-40)}`);
  return { uri: outUri, levels, durationSec: len / sampleRate, removedDb };
}

export { b64decode, b64encode, parseWav, buildWav, Fft };
