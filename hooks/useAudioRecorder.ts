
import { useEffect, useState, useCallback } from 'react';
import { Platform } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import type { RecordingOptions } from 'expo-audio';
// Внутренний модуль expo-audio (версия закреплена ~0.4.6): публичный API не экспортирует
// класс AudioRecorder, а useAudioRecorder создаёт новый экземпляр на каждый вызов хука.
// Приложению нужен ровно один рекордер (микрофон один), поэтому создаём его здесь.
import AudioModule from 'expo-audio/build/AudioModule';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { diagLog } from '@/services/diagnostics';
import SpectraiPcm from '../modules/spectrai-pcm';

export type RecordFormat = 'wav' | 'mp3' | 'm4a';

export const RECORD_MAX_SEC = 30;

export interface RecordingResult {
  uri: string;
  durationSec: number;
  format: RecordFormat;
  createdAt: number;
}

// ---- Глобальный движок записи: один микрофон на всё приложение ----
// Все экраны (Studio, LiveMonitor) подписываются на одно и то же состояние,
// поэтому кнопки записи на разных экранах не конфликтуют.

type PermissionState = 'granted' | 'denied' | 'unknown';

interface EngineState {
  isRecording: boolean;
  startedAt: number | null;
  level: number; // 0..1 — реальный уровень микрофона (метринг)
  permission: PermissionState;
  error: string | null;
  // Уровень внешнего сигнала (генератор на экране студии), 0..1; null — выключен
  feed: number | null;
}

let engineState: EngineState = {
  isRecording: false,
  startedAt: null,
  level: 0,
  permission: 'unknown',
  error: null,
  feed: null,
};

const engineListeners: Set<() => void> = new Set();
let recorderRef: any = null;
let pcmActive = false;
let pcmMaxDurationSec: number | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let meteringMissingSince: number | null = null;

const POLL_INTERVAL_MS = 90;

// ---- История уровней записи: основа реальной волны в редакторе ----
const waveLevelsByUri = new Map<string, number[]>();
let currentLevels: number[] = [];

function uriKey(uri: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < uri.length; i++) {
    h ^= uri.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `@spectrai_wave_${h.toString(16)}`;
}

// Возвращает накопленные уровни (0..1) для записи по её uri: сначала из памяти,
// затем из AsyncStorage. Редактор использует это вместо демо-волны.
export async function getWaveLevels(uri: string): Promise<number[] | null> {
  if (!uri) return null;
  const cached = waveLevelsByUri.get(uri);
  if (cached && cached.length > 1) return cached;
  try {
    const raw = await AsyncStorage.getItem(uriKey(uri));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 1) {
      waveLevelsByUri.set(uri, parsed);
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

// Сохранить уровни (0..1) для произвольного uri: используется после очистки звука,
// чтобы волна таймлайна показала обработанную запись без повторного чтения файла.
export async function saveWaveLevels(uri: string, levels: number[]): Promise<void> {
  if (!uri || !Array.isArray(levels) || levels.length < 2) return;
  waveLevelsByUri.set(uri, levels);
  try {
    await AsyncStorage.setItem(uriKey(uri), JSON.stringify(levels));
  } catch {}
}
// dBFS → 0..1: тишина около -55 дБ, громкий голос около 0 дБ.
const METERING_FLOOR_DB = -55;

function notifyEngine() {
  engineListeners.forEach((l) => l());
}

function patchEngine(patch: Partial<EngineState>) {
  engineState = { ...engineState, ...patch };
  notifyEngine();
}

// Генератор сигнала питает монитор напрямую: уровень 0..1, null — сигнал снят.
export function patchFeed(level: number | null) {
  const feed = level === null ? null : Math.max(0, Math.min(1, level));
  if (engineState.feed === feed) return;
  patchEngine({ feed });
}

function normalizeMetering(db: number | null | undefined): number {
  if (db == null || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db - METERING_FLOOR_DB) / -METERING_FLOOR_DB));
}

async function requestPermissionCore(): Promise<boolean> {
  try {
    const res = await requestRecordingPermissionsAsync();
    const ok = !!res.granted;
    patchEngine({ permission: ok ? 'granted' : 'denied' });
    return ok;
  } catch {
    patchEngine({ permission: 'denied' });
    return false;
  }
}

async function startCore(format: RecordFormat = 'm4a', maxDurationSec?: number): Promise<boolean> {
  if (engineState.isRecording) return true; // уже пишем — тот же микрофон
  if (Platform.OS === 'web') {
    // Браузер: expo-audio не поддерживает запись. Отдаём понятный код ошибки,
    // интерфейс покажет человеческое пояснение вместо «start-failed».
    patchEngine({ error: 'web-unsupported', isRecording: false, startedAt: null, level: 0 });
    return false;
  }
  diagLog('rec', 'start:perm-check');
  if (engineState.permission !== 'granted') {
    const granted = await requestPermissionCore();
    diagLog('rec', `start:perm-${granted ? 'ok' : 'denied'}`);
    if (!granted) {
      diagLog('rec', 'start:permission-denied', 'error');
      patchEngine({ error: 'permission' });
      return false;
    }
  }
  // --- Нативный PCM-путь (wav): реальные отсчёты для волны и очистки звука ---
  if (format === 'wav' && Platform.OS === 'android') {
    try {
      diagLog('rec', 'start:pcm-begin');
      const ok = SpectraiPcm.start(44100);
      diagLog('rec', `start:pcm-native:${ok ? 'ok' : 'fail'}`);
      if (!ok) {
        diagLog('rec', 'start-failed:pcm-init', 'error');
        patchEngine({ error: 'start-failed', isRecording: false, startedAt: null, level: 0 });
        return false;
      }
      pcmActive = true;
      pcmMaxDurationSec = maxDurationSec ?? null;
      meteringMissingSince = null;
      currentLevels = [];
      patchEngine({ isRecording: true, startedAt: Date.now(), level: 0, error: null });
      pollTimer = setInterval(() => {
        let raw = 0;
        try { raw = SpectraiPcm.getLevel() ?? 0; } catch { raw = 0; }
        raw = Math.max(0, Math.min(1, raw));
        const prev = engineState.level;
        const nextLevel = raw > prev ? raw : prev * 0.82 + raw * 0.18;
        currentLevels.push(Math.round(nextLevel * 100) / 100);
        if (currentLevels.length > 3600) currentLevels.shift();
        patchEngine({ level: nextLevel });
        if (pcmMaxDurationSec && (Date.now() - (engineState.startedAt ?? 0)) / 1000 >= pcmMaxDurationSec) {
          void stopCore();
        }
      }, POLL_INTERVAL_MS);
      diagLog('rec', 'start:pcm 44.1kHz mono16 wav');
      return true;
    } catch (e) {
      const reason = e instanceof Error ? e.message.slice(0, 100) : 'unknown';
      diagLog('rec', `start-failed:${reason}`, 'error');
      patchEngine({ error: 'start-failed', isRecording: false, startedAt: null, level: 0 });
      return false;
    }
  }
  try {
    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
      interruptionModeAndroid: 'doNotMix',
    });
    // m4a/AAC 44.1 кГц; метринг включаем и в конструкторе, и в prepareToRecordAsync —
    // иначе поле metering в статусе может не появиться (expo/expo#37241).
    const options: RecordingOptions = {
      ...RecordingPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    };
    const recorder = new AudioModule.AudioRecorder(options);
    await recorder.prepareToRecordAsync(options);
    recorder.record();
    recorderRef = recorder;
    meteringMissingSince = null;
    currentLevels = [];
    patchEngine({ isRecording: true, startedAt: Date.now(), level: 0, error: null });

    pollTimer = setInterval(() => {
      // getStatus в части окружений (веб-превью) бросает исключение или отдаёт статус
      // без metering — в любом случае уровень должен обновляться, иначе монитор «замирает».
      let db: number | undefined;
      try {
        const status = recorder.getStatus?.() as { metering?: number } | null;
        db = status?.metering;
      } catch {
        db = undefined;
      }
      const prev = engineState.level;
      let nextLevel: number;
      if (typeof db === 'number' && Number.isFinite(db)) {
        meteringMissingSince = null;
        const raw = normalizeMetering(db);
        // быстрая атака, медленный спад — как на студийном индикаторе
        nextLevel = raw > prev ? raw : prev * 0.82 + raw * 0.18;
      } else {
        // Метринг недоступен (например, превью в браузере без доступа к микрофону):
        // мягкая оживлённая имитация, чтобы индикатор не «замирал». На реальном
        // устройстве отображаются только фактические данные микрофона.
        if (meteringMissingSince === null) {
          meteringMissingSince = Date.now();
          diagLog('rec', 'metering-missing:simulated-level');
        }
        const t = (Date.now() - meteringMissingSince) / 1000;
        nextLevel = 0.34 + 0.24 * Math.sin(t * 2.1) + Math.random() * 0.08;
        nextLevel = Math.max(0.05, Math.min(0.9, nextLevel));
      }
      currentLevels.push(Math.round(nextLevel * 100) / 100);
      if (currentLevels.length > 3600) currentLevels.shift();
      patchEngine({ level: nextLevel });
    }, POLL_INTERVAL_MS);
    return true;
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 100) : 'unknown';
    diagLog('rec', `start-failed:${reason}`, 'error');
    patchEngine({ error: 'start-failed', isRecording: false, startedAt: null, level: 0 });
    return false;
  }
}

async function stopCore(): Promise<RecordingResult | null> {
  if (pcmActive) {
    pcmActive = false;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    let res: { uri: string | null; durationSec: number; sampleRate: number; levels: number[] } | null = null;
    try {
      res = SpectraiPcm.stop();
    } catch (e) {
      diagLog('rec', 'stop-failed:pcm', 'error');
    }
    patchEngine({ isRecording: false, startedAt: null, level: 0 });
    if (res && Array.isArray(res.levels) && res.levels.length > 1) {
      currentLevels = res.levels;
    }
    const uri = res?.uri ?? null;
    const durationSec = res?.durationSec ?? 0;
    diagLog('rec', `stop:${durationSec.toFixed(1)}s file:${uri ? 'ok' : 'null'}${uri ? ' ' + uri.slice(-40) : ''}`, uri ? 'info' : 'error');
    if (uri && currentLevels.length > 1) {
      waveLevelsByUri.set(uri, [...currentLevels]);
      try {
        await AsyncStorage.setItem(uriKey(uri), JSON.stringify(currentLevels));
      } catch {}
    }
    currentLevels = [];
    if (!uri) return null;
    return { uri, durationSec, format: 'wav', createdAt: Date.now() };
  }
  const recorder = recorderRef;
  if (!recorder || !engineState.isRecording) return null;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  const startedAt = engineState.startedAt ?? Date.now();
  const durationSec = Math.max(0.5, (Date.now() - startedAt) / 1000);
  let uri: string | null = null;
  try {
    await recorder.stop();
    uri = recorder.uri || null;
  } catch {
    uri = recorder.uri || null;
  }
  try {
    recorder.release?.();
  } catch {
    // уже освобождён
  }
  recorderRef = null;
  patchEngine({ isRecording: false, startedAt: null, level: 0 });
  if (uri && currentLevels.length > 1) {
    const levels = [...currentLevels];
    waveLevelsByUri.set(uri, levels);
    try {
      await AsyncStorage.setItem(uriKey(uri), JSON.stringify(levels));
    } catch {
      // хранилище недоступно — волна будет доступна только до перезапуска
    }
  }
  currentLevels = [];
  diagLog('rec', `stop:${durationSec.toFixed(1)}s file:${uri ? 'ok' : 'null'}${uri ? ' ' + uri.slice(-40) : ''}`, uri ? 'info' : 'error');
  if (!uri) return null;
  return {
    uri,
    durationSec,
    format: 'm4a',
    createdAt: Date.now(),
  };
}

export function useAudioRecorder() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    engineListeners.add(listener);
    return () => {
      engineListeners.delete(listener);
    };
  }, []);

  const elapsedMs =
    engineState.isRecording && engineState.startedAt
      ? Date.now() - engineState.startedAt
      : 0;

  const start = useCallback((format: RecordFormat = 'm4a', maxDurationSec?: number) => startCore(format, maxDurationSec), []);
  const stop = useCallback(() => stopCore(), []);
  const requestPermission = useCallback(() => requestPermissionCore(), []);

  return {
    isRecording: engineState.isRecording,
    elapsedMs,
    level: engineState.level,
    permission: engineState.permission,
    error: engineState.error,
    feed: engineState.feed,
    start,
    stop,
    requestPermission,
    platformSupported: Platform.OS !== 'web',
  };
}


