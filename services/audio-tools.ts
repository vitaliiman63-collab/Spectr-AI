import * as FileSystem from 'expo-file-system';
import { diagLog } from '@/services/diagnostics';
import SpectraiPcm from '../modules/spectrai-pcm';
import { b64decode, b64encode, parseWav, buildWav, Fft } from './audio-enhance';

export interface AudioToolResult {
  uri: string;
  levels: number[];
  gainDb: number;
  clippedPct: number;
  peakBefore: number;
  peakAfter: number;
  durationSec: number;
}

export interface SpectrumResult {
  cols: number;
  bands: number;
  data: number[][];
}

// Гарантируем WAV для честных DSP-функций: не-WAV (m4a/AAC и др.) декодируем нативно.
export async function ensureWavUri(uri: string): Promise<string> {
  if (isWavUri(uri)) return uri;
  try {
    const dec = await SpectraiPcm.decodeToWav(uri, 120);
    if (dec && dec.uri) {
      diagLog('fx', `decoded ok sr:${dec.sampleRate} dur:${dec.durationSec.toFixed(1)}`);
      return dec.uri;
    }
    diagLog('fx', 'decode:no-uri');
  } catch (e) {
    diagLog('fx', `decodeFail:${e instanceof Error ? e.message.slice(0, 60) : 'unknown'}`, 'error');
  }
  throw new Error('decode-failed');
}

export function isWavUri(uri: string): boolean {
  return /\.wav$/i.test(uri || '');
}

function computeLevels(samples: Float32Array, sampleRate: number): number[] {
  const levels: number[] = [];
  const step = Math.max(1, Math.floor(sampleRate / 10));
  let acc = 0, cnt = 0;
  const push = () => {
    const r = Math.sqrt(acc / cnt);
    levels.push(Math.max(0, Math.min(1, r / 0.35)));
    acc = 0; cnt = 0;
  };
  for (let i = 0; i < samples.length; i++) {
    acc += samples[i] * samples[i]; cnt++;
    if (cnt >= step) push();
  }
  if (cnt > 0) push();
  return levels;
}

async function readSamples(uri: string): Promise<{ samples: Float32Array; sampleRate: number }> {
  const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  return parseWav(b64decode(b64));
}

async function writeSamples(samples: Float32Array, sampleRate: number, tag: string): Promise<string> {
  const dir = FileSystem.cacheDirectory || 'file://';
  const outUri = `${dir}spectrai_${tag}_${Date.now()}.wav`;
  await FileSystem.writeAsStringAsync(outUri, b64encode(buildWav(samples, sampleRate)), { encoding: FileSystem.EncodingType.Base64 });
  return outUri;
}

export async function applyGainWav(uri: string, gainDb: number): Promise<AudioToolResult> {
  const { samples, sampleRate } = await readSamples(uri);
  const g = Math.pow(10, gainDb / 20);
  let peakBefore = 0, peakAfter = 0, clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]); if (a > peakBefore) peakBefore = a;
    let v = samples[i] * g;
    if (v > 1 || v < -1) { clipped++; v = Math.max(-1, Math.min(1, v)); }
    samples[i] = v;
    const b = Math.abs(v); if (b > peakAfter) peakAfter = b;
  }
  const levels = computeLevels(samples, sampleRate);
  const outUri = await writeSamples(samples, sampleRate, 'gain');
  const clippedPct = (clipped / Math.max(1, samples.length)) * 100;
  diagLog('fx', `gain ${gainDb.toFixed(1)}dB clip:${clippedPct.toFixed(2)}% peak:${peakBefore.toFixed(2)}->${peakAfter.toFixed(2)} ${outUri.slice(-36)}`);
  return { uri: outUri, levels, gainDb, clippedPct, peakBefore, peakAfter, durationSec: samples.length / sampleRate };
}

export async function normalizeWav(uri: string, targetDb: number): Promise<AudioToolResult> {
  const { samples, sampleRate } = await readSamples(uri);
  let peakBefore = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peakBefore) peakBefore = a; }
  const curDb = peakBefore > 0 ? 20 * Math.log10(peakBefore) : -120;
  const gainDb = Math.max(-24, Math.min(24, targetDb - curDb));
  return applyGainWav(uri, gainDb);
}

// Авто-усиление FFT: поднимает громкость записи ровно до -1 дБFS одним тапом.
// Возвращает null, если усиление не требуется (пики уже не ниже -1 дБFS).
export async function autoBoostWav(uri: string): Promise<AudioToolResult | null> {
  const { samples, sampleRate } = await readSamples(uri);
  let peakBefore = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peakBefore) peakBefore = a; }
  const curDb = peakBefore > 0 ? 20 * Math.log10(peakBefore) : -120;
  if (curDb >= -1) return null;
  const res = await normalizeWav(uri, -1);
  diagLog('fx', `auto boost ${curDb.toFixed(1)}dB -> -1dB (+${res.gainDb.toFixed(1)}dB) ${res.uri.slice(-36)}`);
  return res;
}

// Авто-срез FFT: мягкий лимитер. Звук ниже порога (-1 дБ) не трогаем,
// пики выше порога плавно прижимаются tanh-сжатием — без щелчков.
// Возвращает null, если пики уже не выше порога.
export async function limitPeaksWav(uri: string, thresholdDb: number): Promise<AudioToolResult | null> {
  const { samples, sampleRate } = await readSamples(uri);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  const peakDb = peak > 0 ? 20 * Math.log10(peak) : -120;
  if (peakDb <= thresholdDb) return null;
  const t = Math.pow(10, thresholdDb / 20);
  // Многопроходное сжатие: каждый проход плавно прижимает пики ближе к порогу,
  // пока самые громкие не окажутся в пределах ~2% от -1 дБ. Ниже порога звук не трогается.
  for (let pass = 0; pass < 8 && peak > t * 1.02; pass++) {
    const delta = peak - t;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      const a = Math.abs(x);
      if (a > t) {
        const u = (a - t) / delta;
        samples[i] = Math.sign(x) * (t + delta * Math.tanh(u));
      }
    }
    peak = 0;
    for (let i = 0; i < samples.length; i++) { const c = Math.abs(samples[i]); if (c > peak) peak = c; }
  }
  const levels = computeLevels(samples, sampleRate);
  const outUri = await writeSamples(samples, sampleRate, 'lim');
  let peakAfter = 0;
  for (let i = 0; i < samples.length; i++) { const b = Math.abs(samples[i]); if (b > peakAfter) peakAfter = b; }
  const afterDb = peakAfter > 0 ? 20 * Math.log10(peakAfter) : -120;
  diagLog('fx', `limiter ${peakDb.toFixed(1)}dB -> ${afterDb.toFixed(1)}dB ${outUri.slice(-36)}`);
  return { uri: outUri, levels, gainDb: 0, clippedPct: 0, peakBefore: peak, peakAfter, durationSec: samples.length / sampleRate };
}

export async function reverseWav(uri: string): Promise<AudioToolResult> {
  const { samples, sampleRate } = await readSamples(uri);
  samples.reverse();
  let peak = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  const levels = computeLevels(samples, sampleRate);
  const outUri = await writeSamples(samples, sampleRate, 'rev');
  diagLog('fx', `reverse len:${(samples.length / sampleRate).toFixed(1)}s ${outUri.slice(-36)}`);
  return { uri: outUri, levels, gainDb: 0, clippedPct: 0, peakBefore: peak, peakAfter: peak, durationSec: samples.length / sampleRate };
}

export async function fadeInOutWav(uri: string, durationMs: number, type: number): Promise<AudioToolResult> {
  const { samples, sampleRate } = await readSamples(uri);
  const len = samples.length;
  const n = Math.max(1, Math.min(len, Math.floor((sampleRate * Math.max(0, durationMs)) / 1000)));
  for (let i = 0; i < n && i < len; i++) {
    const k = i / n;
    if (type === 0 || type === 2) samples[i] *= k;
    const j = len - 1 - i;
    if ((type === 1 || type === 2) && j >= 0) samples[j] *= k;
  }
  let peak = 0;
  for (let i = 0; i < len; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  const levels = computeLevels(samples, sampleRate);
  const outUri = await writeSamples(samples, sampleRate, 'fade');
  diagLog('fx', `fade type:${type} ${durationMs}ms ${outUri.slice(-36)}`);
  return { uri: outUri, levels, gainDb: 0, clippedPct: 0, peakBefore: peak, peakAfter: peak, durationSec: len / sampleRate };
}

export async function changeSpeedWav(uri: string, rate: number): Promise<AudioToolResult> {
  const { samples, sampleRate } = await readSamples(uri);
  const r = Math.max(0.1, Math.min(8, rate));
  const outLen = Math.max(1, Math.floor(samples.length / r));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * r;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const a = samples[Math.min(i0, samples.length - 1)];
    const b = samples[Math.min(i0 + 1, samples.length - 1)];
    out[i] = a + (b - a) * frac;
  }
  let peak = 0;
  for (let i = 0; i < outLen; i++) { const a = Math.abs(out[i]); if (a > peak) peak = a; }
  const levels = computeLevels(out, sampleRate);
  const outUri = await writeSamples(out, sampleRate, 'spd');
  diagLog('fx', `speed ${r.toFixed(2)}x len:${(samples.length / sampleRate).toFixed(1)}->${(outLen / sampleRate).toFixed(1)}s ${outUri.slice(-36)}`);
  return { uri: outUri, levels, gainDb: 0, clippedPct: 0, peakBefore: peak, peakAfter: peak, durationSec: outLen / sampleRate };
}

const BAND_EDGES = [0, 250, 1000, 4000, 12000, 26000];

export interface PowerSpectrumResult {
  bins: number[];
  sampleRate: number;
  windowsUsed: number;
}

// Усреднённый спектр мощности по записи: несколько окон с реальным окном анализа,
// FFT fft.js, средняя мощность по бинам, результат в дБ (кламп -100..0).
export async function computePowerSpectrum(
  uri: string,
  fftSize = 1024,
  window: 'hann' | 'hamming' | 'blackman' = 'hann'
): Promise<PowerSpectrumResult> {
  const wav = await ensureWavUri(uri);
  const { samples, sampleRate } = await readSamples(wav);
  const N = fftSize;
  const half = N / 2 + 1;
  const win = new Float32Array(N);
  let winSum2 = 0;
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    let w: number;
    if (window === 'hamming') w = 0.54 - 0.46 * Math.cos(2 * Math.PI * x);
    else if (window === 'blackman') w = 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x);
    else w = 0.5 - 0.5 * Math.cos(2 * Math.PI * x);
    win[i] = w;
    winSum2 += w * w;
  }
  const total = samples.length;
  const acc = new Float64Array(half);
  let used = 0;
  if (total >= N) {
    const maxWindows = 24;
    const step = Math.max(Math.floor(N / 2), Math.floor((total - N) / Math.max(1, maxWindows - 1)));
    const re = new Float32Array(N), im = new Float32Array(N);
    const fft = new Fft(N);
    let off = 0;
    while (off + N <= total && used < maxWindows) {
      for (let i = 0; i < N; i++) { re[i] = samples[off + i] * win[i]; im[i] = 0; }
      fft.transform(re, im);
      for (let k = 1; k < half; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
      used++;
      off += step;
    }
  }
  const bins: number[] = new Array(half);
  bins[0] = -100;
  for (let k = 1; k < half; k++) {
    const p = used > 0 ? acc[k] / used / winSum2 : 0;
    bins[k] = Math.max(-100, Math.min(0, 10 * Math.log10(Math.max(1e-12, p))));
  }
  diagLog('fx', `power N:${N} win:${window} sr:${sampleRate} used:${used}`);
  return { bins, sampleRate, windowsUsed: used };
}

export async function analyzeWavSpectrum(uri: string, cols = 72): Promise<SpectrumResult> {
  const { samples, sampleRate } = await readSamples(uri);
  const N = 2048;
  const fft = new Fft(N);
  const half = N / 2 + 1;
  const win = new Float32Array(N);
  let winSum2 = 0;
  for (let i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)); winSum2 += win[i] * win[i]; }
  const binHz = sampleRate / N;
  const bandBins: number[][] = [];
  for (let b = 0; b < BAND_EDGES.length - 1; b++) {
    const lo = Math.min(half - 1, Math.max(1, Math.floor(BAND_EDGES[b] / binHz)));
    const hi = Math.min(half - 1, Math.max(lo + 1, Math.floor(BAND_EDGES[b + 1] / binHz)));
    const arr: number[] = [];
    for (let k = lo; k <= hi; k++) arr.push(k);
    bandBins.push(arr);
  }
  const total = samples.length;
  const data: number[][] = [];
  if (total < N) {
    for (let c = 0; c < cols; c++) data.push([0, 0, 0, 0, 0]);
    return { cols, bands: 5, data };
  }
  const step = Math.max(1, Math.floor((total - N) / Math.max(1, cols - 1)));
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let c = 0; c < cols; c++) {
    const off = Math.min(total - N, c * step);
    for (let i = 0; i < N; i++) { re[i] = samples[off + i] * win[i]; im[i] = 0; }
    fft.transform(re, im);
    const col: number[] = [];
    for (let b = 0; b < 5; b++) {
      let acc = 0;
      for (const k of bandBins[b]) acc += re[k] * re[k] + im[k] * im[k];
      const p = acc / winSum2;
      const db = 10 * Math.log10(Math.max(1e-12, p));
      col.push(Math.max(0, Math.min(1, (db + 63) / 63)));
    }
    data.push(col);
  }
  diagLog('fx', `spectrum ${cols}x5 sr:${sampleRate} ${uri.slice(-36)}`);
  return { cols, bands: 5, data };
}

export interface PeaksResult {
  peaks: number[];
  pps: number;
  sampleRate: number;
}

// Честная волна: пик амплитуды на свою колонку. Колонка = интервал звука,
// а не усреднение. pointsPerSec - плотность (по умолчанию 200 колонок в секунду).
export async function analyzeWavPeaks(uri: string, pointsPerSec = 200): Promise<PeaksResult> {
  const { samples, sampleRate } = await readSamples(uri);
  const pps = Math.max(50, Math.min(1000, Math.round(pointsPerSec)));
  const samplesPerCol = Math.max(1, Math.floor(sampleRate / pps));
  const totalCols = Math.min(60000, Math.max(1, Math.ceil(samples.length / samplesPerCol)));
  const peaks: number[] = [];
  for (let c = 0; c < totalCols; c++) {
    const s = c * samplesPerCol;
    const e = Math.min(samples.length, s + samplesPerCol);
    let mx = 0;
    for (let i = s; i < e; i++) {
      const v = Math.abs(samples[i]);
      if (v > mx) mx = v;
    }
    peaks.push(mx);
  }
  diagLog('fx', `peaks:done cols:${totalCols} sr:${sampleRate}`);
  return { peaks, pps: sampleRate / samplesPerCol, sampleRate };
}
