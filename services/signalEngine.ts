// Движок генератора Быстрого старта: один общий плеер поверх WAV из services/genWav.
// Живёт вне React — сессия запускается из Быстрого старта, а останавливается,
// когда запись останавливают на любом экране (Студия, монитор главного).
import { Platform } from 'react-native';
import { createAudioPlayer } from 'expo-audio';
import { ensureGenWav, ensureRadioCansWav, GEN_SAMPLE_RATE } from './genWav';

export type EngineSignal = 'white' | 'pink' | 'sweep' | 'tone' | 'radio_cans' | 'radio_net';

// Живые интернет-станции: открытые mp3-потоки (Icecast) и один HLS-поток.
// Проверены на доступность; списком живём вшитым — адреса станций не API «по IP».
export const NET_STATIONS: string[] = [
  'https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3',   // Deutschlandfunk (DE, речь)
  'https://st03.sslstream.dlf.de/dlf/03/128/mp3/stream.mp3',   // DLF Nova (DE)
  'http://stream.live.vc.bbcmedia.co.uk/bbc_world_service',    // BBC World Service (EN, речь)
  'https://icecast.omroep.nl/radio1-bb-mp3',                   // NPO Radio 1 (NL, речь)
  'https://tsfjazz.ice.infomaniak.ch/tsfjazz-high.mp3',        // TSF Jazz (FR)
  'https://stream.srg-ssr.ch/m/rsj/mp3_128',                   // Radio Swiss Jazz (DE)
  'https://stream.srg-ssr.ch/m/rsc_de/mp3_128',                // Radio Swiss Classic (DE)
  'https://an.cdn.eurozet.pl/ant-web.mp3',                     // Antyradio (PL)
  'https://ngcdn001.cnr.cn/live/zgzs/index.m3u8',              // CNR (CN, HLS, речь)
];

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

let netTimerRef: ReturnType<typeof setInterval> | null = null;
let netVolumeRef = 0.49;

async function spawnNetPlayer(): Promise<any | null> {
  const url = NET_STATIONS[Math.floor(Math.random() * NET_STATIONS.length)];
  try {
    const p: any = createAudioPlayer({ uri: url } as any);
    p.volume = netVolumeRef;
    p.play();
    return p;
  } catch {
    return null;
  }
}

function startNetTimer(dwellMs: number) {
  if (netTimerRef) clearInterval(netTimerRef);
  netTimerRef = setInterval(() => {
    void (async () => {
      const next = await spawnNetPlayer();
      const old = playerRef;
      playerRef = next;
      if (old) {
        try { old.pause?.(); } catch {}
        try { old.remove?.(); } catch {}
      }
    })();
  }, dwellMs);
}

export async function engineStart(type: EngineSignal, opts: EngineOptions = {}): Promise<boolean> {
  engineStop();
  if (Platform.OS === 'web') return false; // в веб-превью синтеза нет — честный отказ
  if (type === 'radio_net') {
    const dwell = Math.round(opts.dwellMs ?? 200);
    netVolumeRef = clamp01(opts.volume ?? 0.49);
    const first = await spawnNetPlayer();
    if (!first) return false;
    playerRef = first;
    activeKeyRef = 'radio_net';
    startNetTimer(dwell);
    return true;
  }
  let uri: string | null = null;
  let key = type;
  if (type === 'tone') {
    const f = Math.round(opts.toneFreq ?? 440);
    key = `tone:${f}`;
    uri = await ensureGenWav('tone', f);
  } else if (type === 'radio_cans') {
    const dwell = Math.round(opts.dwellMs ?? 200);
    key = `radio_cans:${dwell}`;
    uri = await ensureRadioCansWav(dwell);
  } else {
    uri = await ensureGenWav(type);
  }
  if (!uri) return false;
  try {
    const player: any = createAudioPlayer({ uri } as any);
    player.loop = true; // банка и шум — непрерывные сессии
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
  if (netTimerRef) {
    clearInterval(netTimerRef);
    netTimerRef = null;
  }
  const p = playerRef;
  if (p) {
    try { p.pause?.(); } catch {}
    try { p.remove?.(); } catch {}
  }
  playerRef = null;
  activeKeyRef = null;
}

export const ENGINE_SAMPLE_RATE = GEN_SAMPLE_RATE;
