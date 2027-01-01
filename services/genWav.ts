// Синтез сигналов генератора: общий сервис для Студии и Быстрого старта.
// Собираем WAV-файлы и играем их через динамик (expo-audio). Файл генерируется
// один раз и кэшируется, чтобы повторные запуски не пересчитывали сэмплы.
import * as FileSystem from 'expo-file-system';

export const GEN_SAMPLE_RATE = 44100;
const wavFiles = new Map<string, string>();

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const len = bytes.length;
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunks.push(B64[(n >> 18) & 63], B64[(n >> 12) & 63], B64[(n >> 6) & 63], B64[n & 63]);
  }
  if (len - i === 1) {
    const n = bytes[i] << 16;
    chunks.push(B64[(n >> 18) & 63], B64[(n >> 12) & 63], '==');
  } else if (len - i === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    chunks.push(B64[(n >> 18) & 63], B64[(n >> 12) & 63], B64[(n >> 6) & 63], '=');
  }
  return chunks.join('');
}

function encodeWav(samples: Int16Array, sampleRate: number): string {
  const dataLen = samples.length * 2;
  const buf = new Uint8Array(44 + dataLen);
  const w = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  const u32 = (off: number, v: number) => {
    buf[off] = v & 0xff; buf[off + 1] = (v >>> 8) & 0xff; buf[off + 2] = (v >>> 16) & 0xff; buf[off + 3] = (v >>> 24) & 0xff;
  };
  const u16 = (off: number, v: number) => {
    buf[off] = v & 0xff; buf[off + 1] = (v >>> 8) & 0xff;
  };
  w(0, 'RIFF'); u32(4, buf.length - 8); w(8, 'WAVE');
  w(12, 'fmt '); u32(16, 16); u16(20, 1); u16(22, 1);
  u32(24, sampleRate); u32(28, sampleRate * 2); u16(32, 2); u16(34, 16);
  w(36, 'data'); u32(40, dataLen);
  for (let i = 0; i < samples.length; i++) {
    buf[44 + 2 * i] = samples[i] & 0xff;
    buf[45 + 2 * i] = (samples[i] >> 8) & 0xff;
  }
  return bytesToBase64(buf);
}

async function ensureGenWav(type: string, toneFreq: number): Promise<string | null> {
  const key = type === 'tone' ? `tone_${toneFreq}` : type;
  const cached = wavFiles.get(key);
  if (cached) return cached;
  try {
    const dir = FileSystem.cacheDirectory;
    if (!dir) return null;
    const fileUri = `${dir}spectrai_gen_${key}.wav`;
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) {
      const sr = GEN_SAMPLE_RATE;
      let n: number;
      if (type === 'tone') {
        const cycles = Math.max(1, Math.round(toneFreq * 2)); // ~2 с, фаза непрерывна на стыке лупа
        n = Math.round((cycles / toneFreq) * sr);
      } else {
        n = Math.round((type === 'sweep' ? 8 : 6) * sr);
      }
      const samples = new Int16Array(n);
      if (type === 'white') {
        for (let i = 0; i < n; i++) samples[i] = Math.round((Math.random() * 2 - 1) * 32000);
      } else if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < n; i++) {
          const wv = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + wv * 0.0555179;
          b1 = 0.99332 * b1 + wv * 0.0750759;
          b2 = 0.969 * b2 + wv * 0.153852;
          b3 = 0.8665 * b3 + wv * 0.3104856;
          b4 = 0.55 * b4 + wv * 0.5329522;
          b5 = -0.7616 * b5 - wv * 0.016898;
          const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + wv * 0.5362;
          b6 = wv * 0.115926;
          samples[i] = Math.round(Math.max(-1, Math.min(1, out * 0.11)) * 32000);
        }
      } else if (type === 'tone') {
        for (let i = 0; i < n; i++) {
          samples[i] = Math.round(Math.sin((2 * Math.PI * toneFreq * i) / sr) * 30000);
        }
      } else if (type !== 'fm_scan') {
        // Лог-свип 20 Гц → 20 кГц за 8 секунд
        const T = 8; const k = Math.log(20000 / 20);
        let phase = 0;
        for (let i = 0; i < n; i++) {
          const t = i / sr;
          const f = 20 * Math.exp((t / T) * k);
          phase += (2 * Math.PI * f) / sr;
          samples[i] = Math.round(Math.sin(phase) * 30000);
        }
      }
      await FileSystem.writeAsStringAsync(fileUri, encodeWav(samples, sr), { encoding: FileSystem.EncodingType.Base64 });
    }
    wavFiles.set(key, fileUri);
    return fileUri;
  } catch {
    return null;
  }
}

// «Консервная банка»: 5 синтетических станций-псевдоголосов. Это синтетика,
// не настоящий язык: у каждой станции своя высота «голоса» и темп слогов,
// звучит как бормотание на непонятном языке. Куски по dwell-интервалу
// перемешиваются в случайном порядке (например 1-3-2-5-4).
const STATION_F0 = [88, 118, 150, 196, 245];
const STATION_RATE = [1.0, 0.8, 1.25, 0.9, 1.15];

function buildCansSamples(dwellMs: number): Int16Array {
  const sr = GEN_SAMPLE_RATE;
  const loopSec = 8;
  const n = Math.round(loopSec * sr);
  const samples = new Int16Array(n);
  let idx = 0;
  while (idx < n) {
    const st = Math.floor(Math.random() * STATION_F0.length);
    const chunkLen = Math.round((dwellMs / 1000) * sr);
    const rate = STATION_RATE[st];
    const base = STATION_F0[st];
    let pos = 0;
    let syllLeft = 0, syllTotal = 0;
    let noiseLeft = 0;
    let f0 = base;
    while (pos < chunkLen && idx < n) {
      if (syllLeft <= 0 && noiseLeft <= 0) {
        const roll = Math.random();
        if (roll < 0.18) {
          // согласный-шум
          noiseLeft = Math.max(1, Math.round(sr * (0.015 + Math.random() * 0.03)));
        } else if (roll < 0.3) {
          // пауза между слогами
          const pause = Math.max(1, Math.round(sr * (0.03 + Math.random() * 0.05) / rate));
          for (let i = 0; i < pause && idx < n; i++, idx++, pos++) samples[idx] = 0;
          continue;
        } else {
          syllTotal = Math.max(1, Math.round(sr * (0.09 + Math.random() * 0.2) / rate));
          syllLeft = syllTotal;
          f0 = base * (0.85 + Math.random() * 0.35);
        }
      }
      let v = 0;
      if (syllLeft > 0) {
        const env = Math.sin((Math.PI * (syllTotal - syllLeft)) / syllTotal);
        let s = 0;
        for (let k = 1; k <= 7; k++) {
          s += Math.sin((2 * Math.PI * f0 * k * pos) / sr) / Math.pow(k, 1.6);
        }
        v = s * env * 0.4;
        syllLeft--;
      } else if (noiseLeft > 0) {
        v = (Math.random() * 2 - 1) * 0.5;
        noiseLeft--;
      }
      samples[idx] = Math.round(Math.max(-1, Math.min(1, v)) * 26000);
      idx++;
      pos++;
    }
  }
  return samples;
}

export async function ensureRadioCansWav(dwellMs: number): Promise<string | null> {
  const key = `radio_cans_${Math.round(dwellMs)}`;
  const cached = wavFiles.get(key);
  if (cached) return cached;
  try {
    const dir = FileSystem.cacheDirectory;
    if (!dir) return null;
    const fileUri = `${dir}spectrai_gen_${key}.wav`;
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) {
      const samples = buildCansSamples(dwellMs);
      await FileSystem.writeAsStringAsync(fileUri, encodeWav(samples, GEN_SAMPLE_RATE), { encoding: FileSystem.EncodingType.Base64 });
    }
    wavFiles.set(key, fileUri);
    return fileUri;
  } catch {
    return null;
  }
}
