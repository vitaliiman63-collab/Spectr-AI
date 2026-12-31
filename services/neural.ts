import * as FileSystem from 'expo-file-system';
import { Asset } from 'expo-asset';
import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import { diagLog } from '@/services/diagnostics';
import { ensureWavUri } from '@/services/audio-tools';
import { b64decode, b64encode, parseWav, buildWav, Fft, EnhanceResult } from '@/services/audio-enhance';

// GTCRN: настоящая нейросеть шумоподавления (48K параметров, 523 КБ, MIT).
// Вход/выход: комплексный спектр кадра [1, 257, 1, 2] (real+imag), FFT 512, хоп 256, 16 кГц.
// Потоковая модель: три кэша состояния прокидываются от кадра к кадру.

const FFT_SIZE = 512;
const HOP = 256;
const HALF = FFT_SIZE / 2 + 1; // 257
const TARGET_SR = 16000;
const CONV_CACHE_SIZE = 2 * 1 * 16 * 16 * 33;   // [2,1,16,16,33]
const TRA_CACHE_SIZE = 2 * 3 * 16;     // [2,3,1,1,16]
const INTER_CACHE_SIZE = 2 * 33 * 16;  // [2,1,33,16]

let sessionPromise: Promise<InferenceSession | null> | null = null;
let modelPathCache: string | null = null;

async function resolveModelPath(): Promise<string> {
  if (modelPathCache) return modelPathCache;
  const asset = Asset.fromModule(require('../assets/models/gtcrn_simple.onnx'));
  await asset.downloadAsync();
  const srcUri = (asset.localUri || asset.uri) as string;
  const dir = FileSystem.cacheDirectory || 'file://';
  const dst = dir + 'spectrai_gtcrn_simple.onnx';
  // ONNX Runtime на Android требует реальный файл на диске: копируем ассет в кеш приложения
  const content = await FileSystem.readAsStringAsync(srcUri, { encoding: FileSystem.EncodingType.Base64 });
  await FileSystem.writeAsStringAsync(dst, content, { encoding: FileSystem.EncodingType.Base64 });
  modelPathCache = dst;
  return dst;
}

async function getSession(): Promise<InferenceSession | null> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      try {
        const path = await resolveModelPath();
        const session = await InferenceSession.create(path);
        diagLog('ai', 'gtcrn session ready inputs:' + session.inputNames.join('+'));
        return session;
      } catch (e) {
        diagLog('ai', 'gtcrn init fail:' + (e instanceof Error ? e.message.slice(0, 100) : 'unknown'), 'error');
        return null;
      }
    })();
  }
  return sessionPromise;
}

function resampleLinear(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples;
  const n = Math.max(1, Math.round((samples.length * to) / from));
  const out = new Float32Array(n);
  const ratio = from / to;
  for (let i = 0; i < n; i++) {
    const pos = i * ratio;
    const j = Math.floor(pos);
    const frac = pos - j;
    const a = samples[Math.min(j, samples.length - 1)];
    const b = samples[Math.min(j + 1, samples.length - 1)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export async function neuralEnhanceWavUri(
  uri: string,
  strength: number,
  onProgress?: (p01: number) => void
): Promise<EnhanceResult> {
  const t0 = Date.now();
  const session = await getSession();
  if (!session) throw new Error('neural-init-failed');
  diagLog('ai', 'neural start src:' + uri.slice(-40) + ' strength:' + strength.toFixed(2));
  const wavUri = await ensureWavUri(uri);
  const b64 = await FileSystem.readAsStringAsync(wavUri, { encoding: FileSystem.EncodingType.Base64 });
  const { samples, sampleRate } = parseWav(b64decode(b64));
  if (samples.length < FFT_SIZE * 2) throw new Error('too-short');

  const x16 = resampleLinear(samples, sampleRate, TARGET_SR);
  const len16 = x16.length;
  const win = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE));
  const fft = new Fft(FFT_SIZE);

  const convCache = new Float32Array(CONV_CACHE_SIZE);
  const traCache = new Float32Array(TRA_CACHE_SIZE);
  const interCache = new Float32Array(INTER_CACHE_SIZE);

  const blend = Math.max(0.05, Math.min(0.95, strength));
  const out16 = new Float32Array(len16);
  const norm = new Float32Array(len16);
  const paddedLen = len16 + HOP;
  const totalFrames = Math.max(1, Math.floor((paddedLen - FFT_SIZE) / HOP) + 1);

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const mixData = new Float32Array(HALF * 2);

  for (let f = 0; f < totalFrames; f++) {
    const off = f * HOP;
    for (let i = 0; i < FFT_SIZE; i++) {
      const v = off + i < len16 ? x16[off + i] : 0;
      re[i] = v * win[i];
      im[i] = 0;
    }
    fft.transform(re, im);
    for (let k = 0; k < HALF; k++) {
      mixData[2 * k] = re[k];
      mixData[2 * k + 1] = im[k];
    }
    const feeds: Record<string, Tensor> = {
      mix: new Tensor('float32', new Float32Array(mixData), [1, HALF, 1, 2]),
      conv_cache: new Tensor('float32', convCache.slice(), [2, 1, 16, 16, 33]),
      tra_cache: new Tensor('float32', traCache.slice(), [2, 3, 1, 1, 16]),
      inter_cache: new Tensor('float32', interCache.slice(), [2, 1, 33, 16]),
    };
    const res = await session.run(feeds);
    const enhData = res.enh.data as Float32Array;
    for (let k = 0; k < HALF; k++) {
      re[k] = enhData[2 * k];
      im[k] = enhData[2 * k + 1];
    }
    for (let k = 1; k < FFT_SIZE / 2; k++) {
      re[FFT_SIZE - k] = re[k];
      im[FFT_SIZE - k] = -im[k];
    }
    fft.inverse(re, im);
    for (let i = 0; i < FFT_SIZE; i++) {
      const o = off + i;
      if (o < len16) {
        const w = win[i];
        out16[o] += re[i] * w * blend + x16[o] * w * (1 - blend);
        norm[o] += w * w;
      }
    }
    convCache.set(res.conv_cache_out.data as Float32Array);
    traCache.set(res.tra_cache_out.data as Float32Array);
    interCache.set(res.inter_cache_out.data as Float32Array);
    if ((f & 7) === 0) {
      onProgress?.(f / totalFrames);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  for (let i = 0; i < len16; i++) if (norm[i] > 1e-8) out16[i] /= norm[i];

  // честная метрика: энергия тихих кадров до и после очистки
  const frameN = Math.max(1, Math.floor(len16 / FFT_SIZE));
  const rms = new Float32Array(frameN);
  for (let f = 0; f < frameN; f++) {
    let s = 0;
    const a = f * FFT_SIZE;
    for (let i = a; i < a + FFT_SIZE && i < len16; i++) s += x16[i] * x16[i];
    rms[f] = Math.sqrt(s / FFT_SIZE);
  }
  const sortedRms = Array.from(rms).sort((a, b) => a - b);
  const quietThreshold = (sortedRms[Math.floor(sortedRms.length * 0.3)] || 0) * 1.2;
  let bp = 0, ap = 0, cnt = 0;
  for (let f = 0; f < frameN; f++) {
    if (rms[f] < quietThreshold) {
      const a = f * FFT_SIZE;
      for (let i = a; i < a + FFT_SIZE && i < len16; i++) {
        bp += x16[i] * x16[i];
        ap += out16[i] * out16[i];
        cnt++;
      }
    }
  }
  const removedDb = cnt > 0 && bp > 0 ? Math.max(0, 10 * Math.log10(bp / ap)) : 0;

  const out = resampleLinear(out16, TARGET_SR, sampleRate);
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.97) {
    const g = 0.97 / peak;
    for (let i = 0; i < out.length; i++) out[i] *= g;
  }

  const levels: number[] = [];
  const step = Math.max(1, Math.floor(sampleRate / 10));
  let acc = 0, cnt2 = 0;
  for (let i = 0; i < out.length; i++) {
    acc += out[i] * out[i];
    cnt2++;
    if (cnt2 >= step) {
      levels.push(Math.max(0, Math.min(1, Math.sqrt(acc / cnt2) / 0.35)));
      acc = 0;
      cnt2 = 0;
    }
  }

  const outBytes = buildWav(out, sampleRate);
  const dir2 = FileSystem.cacheDirectory || 'file://';
  const outUri = dir2 + 'spectrai_neural_' + Date.now() + '.wav';
  await FileSystem.writeAsStringAsync(outUri, b64encode(outBytes), { encoding: FileSystem.EncodingType.Base64 });
  onProgress?.(1);
  diagLog('ai', 'neural done ' + totalFrames + 'fr ' + (Date.now() - t0) + 'ms removed:-' + removedDb.toFixed(1) + 'dB');
  return { uri: outUri, levels, durationSec: out.length / sampleRate, removedDb };
}
