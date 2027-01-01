// Движок генератора Быстрого старта: один общий плеер поверх WAV из services/genWav.
// Живёт вне React — сессия запускается из Быстрого старта, а останавливается,
// когда запись останавливают на любом экране (Студия, монитор главного).
import { Platform } from 'react-native';
import { createAudioPlayer } from 'expo-audio';
import { ensureGenWav, ensureFmScanWav, GEN_SAMPLE_RATE } from './genWav';

export type EngineSignal = 'white' | 'pink' | 'sweep' | 'tone' | 'fm_scan';

export interface EngineOptions {
  toneFreq?: number;
  dwellMs?: number;
  volume?: number; // 0..1
}

let playerRef: any = null;
let activeKeyRef: string | null = null;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function engineIsPlaying(): boolean {
  return playerRef !== null;
}

export async function engineStart(type: EngineSignal, opts: EngineOptions = {}): Promise<boolean> {
  engineStop();
  if (Platform.OS === 'web') return false; // в веб-превью синтеза нет — честный отказ
  let uri: string | null = null;
  let key = type;
  if (type === 'tone') {
    const f = Math.round(opts.toneFreq ?? 440);
    key = `tone:${f}`;
    uri = await ensureGenWav('tone', f);
  } else if (type === 'fm_scan') {
    const dwell = Math.round(opts.dwellMs ?? 200);
    key = `fm_scan:${dwell}`;
    uri = await ensureFmScanWav(dwell);
  } else {
    uri = await ensureGenWav(type);
  }
  if (!uri) return false;
  try {
    const player: any = createAudioPlayer({ uri } as any);
    player.loop = true; // fm_scan и шум — непрерывные сессии
    player.volume = clamp01(opts.volume ?? 0.49);
    playerRef = player;
    activeKeyRef = key;
    player.play();
    return true;
  } catch {
    playerRef = null;
    activeKeyRef = null;
    return false;
  }
}

export function engineSetVolume(volume: number): void {
  if (playerRef) {
    try { playerRef.volume = clamp01(volume); } catch {}
  }
}

export function engineStop(): void {
  const p = playerRef;
  if (p) {
    try { p.pause?.(); } catch {}
    try { p.remove?.(); } catch {}
  }
  playerRef = null;
  activeKeyRef = null;
}

export const ENGINE_SAMPLE_RATE = GEN_SAMPLE_RATE;
