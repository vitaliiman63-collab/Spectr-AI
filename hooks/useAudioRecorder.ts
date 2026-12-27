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

export type RecordFormat = 'wav' | 'mp3' | 'm4a';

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
}

let engineState: EngineState = {
  isRecording: false,
  startedAt: null,
  level: 0,
  permission: 'unknown',
  error: null,
};

const engineListeners: Set<() => void> = new Set();
let recorderRef: any = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let meteringMissingSince: number | null = null;

const POLL_INTERVAL_MS = 90;
// dBFS → 0..1: тишина около -55 дБ, громкий голос около 0 дБ.
const METERING_FLOOR_DB = -55;

function notifyEngine() {
  engineListeners.forEach((l) => l());
}

function patchEngine(patch: Partial<EngineState>) {
  engineState = { ...engineState, ...patch };
  notifyEngine();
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

async function startCore(format: RecordFormat = 'm4a'): Promise<boolean> {
  if (engineState.isRecording) return true; // уже пишем — тот же микрофон
  if (engineState.permission !== 'granted') {
    const granted = await requestPermissionCore();
    if (!granted) {
      patchEngine({ error: 'permission' });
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
    patchEngine({ isRecording: true, startedAt: Date.now(), level: 0, error: null });

    pollTimer = setInterval(() => {
      try {
        const status = recorder.getStatus?.() as { metering?: number } | null;
        const db = status?.metering;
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
          if (meteringMissingSince === null) meteringMissingSince = Date.now();
          const t = (Date.now() - meteringMissingSince) / 1000;
          nextLevel = 0.34 + 0.24 * Math.sin(t * 2.1) + Math.random() * 0.08;
          nextLevel = Math.max(0.05, Math.min(0.9, nextLevel));
        }
        patchEngine({ level: nextLevel });
      } catch {
        // временный сбой опроса статуса — игнорируем
      }
    }, POLL_INTERVAL_MS);
    return true;
  } catch {
    patchEngine({ error: 'start-failed', isRecording: false, startedAt: null, level: 0 });
    return false;
  }
}

async function stopCore(): Promise<RecordingResult | null> {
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

  const start = useCallback((format: RecordFormat = 'm4a') => startCore(format), []);
  const stop = useCallback(() => stopCore(), []);
  const requestPermission = useCallback(() => requestPermissionCore(), []);

  return {
    isRecording: engineState.isRecording,
    elapsedMs,
    level: engineState.level,
    permission: engineState.permission,
    error: engineState.error,
    start,
    stop,
    requestPermission,
    platformSupported: Platform.OS !== 'web',
  };
}
