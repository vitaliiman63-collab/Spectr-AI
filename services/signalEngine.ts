// Движок генератора Быстрого старта: один общий плеер поверх WAV из services/genWav.
// Живёт вне React — сессия запускается из Быстрого старта, а останавливается,
// когда запись останавливают на любом экране (Студия, монитор главного).
import { Platform } from 'react-native';
import { createAudioPlayer } from 'expo-audio';
import { diagLog } from './diagnostics';
import { ensureGenWav, ensureRadioCansWav, GEN_SAMPLE_RATE } from './genWav';

export type EngineSignal = 'white' | 'pink' | 'sweep' | 'tone' | 'radio_cans' | 'radio_net';

// Живые интернет-станции: открытые mp3-потоки (Icecast) и HLS-потоки.
// Проверены на доступность; список вшит — адреса потоков не «сканирование по IP».
// speech=true — станции с постоянным разговорным эфиром; их микс и есть «речь».
export interface NetStation {
  url: string;
  speech: boolean;
}
export const NET_SOURCES: NetStation[] = [
  { url: 'https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3', speech: true },    // Deutschlandfunk (DE)
  { url: 'https://st02.sslstream.dlf.de/dlf/02/128/mp3/stream.mp3', speech: true },    // DLF Kultur (DE)
  { url: 'https://st03.sslstream.dlf.de/dlf/03/128/mp3/stream.mp3', speech: true },    // DLF Nova (DE)
  { url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service', speech: true },    // BBC World Service (EN)
  { url: 'https://icecast.omroep.nl/radio1-bb-mp3', speech: true },                    // NPO Radio 1 (NL)
  { url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/CADENASER.mp3', speech: true }, // Cadena SER (ES)
  { url: 'https://ngcdn001.cnr.cn/live/zgzs/index.m3u8', speech: true },               // CNR (CN, HLS)
  { url: 'https://rthkaudio1-lh.akamaihd.net/i/radio1_1@355864/master.m3u8', speech: true }, // RTHK (HK, HLS)
  { url: 'https://tsfjazz.ice.infomaniak.ch/tsfjazz-high.mp3', speech: false },        // TSF Jazz (FR)
  { url: 'https://stream.srg-ssr.ch/m/rsj/mp3_128', speech: false },                   // Radio Swiss Jazz (DE)
  { url: 'https://stream.srg-ssr.ch/m/rsc_de/mp3_128', speech: false },                // Radio Swiss Classic (DE)
  { url: 'https://wdr-1live-live.icecastssl.wdr.de/wdr/1live/live/mp3/128/stream.mp3', speech: false }, // 1LIVE (DE)
  { url: 'https://wdr-wdr2-rheinland.icecastssl.wdr.de/wdr/wdr2/rheinland/mp3/128/stream.mp3', speech: false }, // WDR 2 (DE)
  { url: 'https://an.cdn.eurozet.pl/ant-web.mp3', speech: false },                     // Antyradio (PL)
  { url: 'https://radiorecord.hostingradio.ru/rr_main96.aacp', speech: false },        // Радио Рекорд (RU)
  { url: 'https://streams.kqed.org/kqedradio.mp3', speech: true },                     // KQED News (US)
  { url: 'https://stream.wbez.org/wbez128.mp3', speech: true },                        // WBEZ Chicago (US)
  { url: 'https://fm939.wnyc.org/wnycfm', speech: true },                              // WNYC (US)
  { url: 'https://media-ssl.musicradio.com/LBCLondonMP3', speech: true },              // LBC London (UK)
  { url: 'https://stream.srg-ssr.ch/m/rsp/mp3_128', speech: false },                   // Radio Swiss Pop (CH)
  { url: 'https://stream.radioparadise.com/mp3-128', speech: false },                  // Radio Paradise (US)
  { url: 'https://usa9.fastcast4u.com/proxy/jamz?mp=/1', speech: false },              // Smooth Jazz (US)
];

export interface EngineOptions {
  stations?: number;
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
let netSlotsRef: Array<{ p: any; url: string }> = [];

// Быстрая проверка живости канала до запуска плеера: GET с Range, 2,5 с на ответ.
// Прямой «детектор тишины» внутри потока на устройстве недоступен — вместо него
// микс и постоянный перескок: канал без звука быстро сменяется соседним.
async function netProbe(url: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-1' }, signal: ctrl.signal } as any);
    clearTimeout(timer);
    const ct = res.headers.get('content-type') ?? '';
    return res.ok && (ct.includes('audio') || ct.includes('mpegurl'));
  } catch {
    return false;
  }
}

async function pickNetStation(used: Set<string>): Promise<NetStation | null> {
  const all = NET_SOURCES.filter((s) => !used.has(s.url));
  if (!all.length) return null;
  const speech = all.filter((s) => s.speech);
  const pool = speech.length ? speech : all;
  for (let attempt = 0; attempt < 3; attempt++) {
    const src = pool[Math.floor(Math.random() * pool.length)];
    if (await netProbe(src.url)) return src;
    const idx = pool.indexOf(src);
    if (idx >= 0) pool.splice(idx, 1);
    if (!pool.length) break;
  }
  return null;
}

function spawnNetPlayer(src: NetStation): any | null {
  try {
    const p: any = createAudioPlayer({ uri: src.url } as any);
    p.volume = netVolumeRef;
    p.play();
    return p;
  } catch {
    return null;
  }
}

// Перескок: один случайный слот сменяется новой станцией (с проверкой канала)
function replaceOneSlot() {
  const list = netSlotsRef;
  if (!list.length) return;
  const slot = Math.floor(Math.random() * list.length);
  void (async () => {
    const used = new Set(netSlotsRef.map((x) => x.url));
    const cand = await pickNetStation(used);
    if (!cand) return;
    const p = spawnNetPlayer(cand);
    if (!p) return;
    const old = netSlotsRef[slot];
    netSlotsRef = netSlotsRef.slice();
    netSlotsRef[slot] = { p, url: cand.url };
    if (old?.p) {
      try { old.p.pause?.(); } catch {}
      try { old.p.remove?.(); } catch {}
    }
  })();
}

function startNetTimer(dwellMs: number) {
  if (netTimerRef) clearInterval(netTimerRef);
  netTimerRef = setInterval(replaceOneSlot, dwellMs);
}

let startInFlight: Promise<boolean> | null = null;

// Параллельные нажатия не создают параллельные запуски: все вызовы ждут
// первый запуск. Повторы от частых нажатий больше не вешают запись сессии.
export async function engineStart(type: EngineSignal, opts: EngineOptions = {}): Promise<boolean> {
  if (startInFlight) {
    diagLog('engine', `busy:${type} (waiting current start)`);
    return startInFlight;
  }
  startInFlight = doEngineStart(type, opts);
  try {
    return await startInFlight;
  } finally {
    startInFlight = null;
  }
}

async function doEngineStart(type: EngineSignal, opts: EngineOptions = {}): Promise<boolean> {
  engineStop();
  diagLog('engine', `start:${type} dwell:${opts.dwellMs ?? '-'} slots:${opts.stations ?? '-'}`);
  if (Platform.OS === 'web') return false; // в веб-превью синтеза нет — честный отказ
  if (type === 'radio_net') {
    const dwell = Math.round(opts.dwellMs ?? 200);
    netVolumeRef = clamp01(opts.volume ?? 0.49);
    const slots = Math.max(1, Math.min(3, Math.round(opts.stations ?? 2)));
    netSlotsRef = [];
    for (let i = 0; i < slots; i++) {
      const used = new Set(netSlotsRef.map((x) => x.url));
      const cand = await pickNetStation(used);
      if (!cand) continue;
      const p = spawnNetPlayer(cand);
      if (p) netSlotsRef.push({ p, url: cand.url });
    }
    if (!netSlotsRef.length) {
      diagLog('engine', 'fail:net-no-live-channel', 'error');
      return false; // ни один канал не поднялся — честный отказ
    }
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
  if (!uri) {
    diagLog('engine', `fail:${type} no-uri`, 'error');
    return false;
  }
  try {
    const player: any = createAudioPlayer({ uri } as any);
    player.loop = true; // банка и шум — непрерывные сессии
    player.volume = clamp01(opts.volume ?? 0.49);
    playerRef = player;
    activeKeyRef = key;
    player.play();
    diagLog('engine', `ok:${key}`);
    return true;
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 80) : 'unknown';
    diagLog('engine', `fail:${type} ${reason}`, 'error');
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
  if (playerRef || netSlotsRef.length || netTimerRef) diagLog('engine', 'stop');
  if (netTimerRef) {
    clearInterval(netTimerRef);
    netTimerRef = null;
  }
  const slots = netSlotsRef;
  netSlotsRef = [];
  for (const s of slots) {
    if (s?.p) {
      try { s.p.pause?.(); } catch {}
      try { s.p.remove?.(); } catch {}
    }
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
