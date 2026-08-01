import { useEffect, useRef, useState, useCallback } from 'react';
import { Platform } from 'react-native';

type AVModule = typeof import('expo-av') | null;

let cachedAv: AVModule = null;
const tryLoadAv = async (): Promise<AVModule> => {
  if (cachedAv) return cachedAv;
  try {
    const mod = await import('expo-av');
    cachedAv = mod;
    return mod;
  } catch {
    return null;
  }
};

export type RecordFormat = 'wav' | 'mp3' | 'm4a';

export interface RecordingResult {
  uri: string;
  durationSec: number;
  format: RecordFormat;
  createdAt: number;
}

export function useAudioRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'unknown'>('unknown');
  const [error, setError] = useState<string | null>(null);
  const recordingRef = useRef<any>(null);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const requestPermission = useCallback(async () => {
    const av = await tryLoadAv();
    if (!av) {
      setPermission('denied');
      return false;
    }
    try {
      const res = await av.Audio.requestPermissionsAsync();
      const ok = !!res.granted;
      setPermission(ok ? 'granted' : 'denied');
      return ok;
    } catch {
      setPermission('denied');
      return false;
    }
  }, []);

  const start = useCallback(async (format: RecordFormat = 'm4a'): Promise<boolean> => {
    setError(null);
    const av = await tryLoadAv();
    if (!av) {
      setError('unsupported');
      return false;
    }
    if (permission !== 'granted') {
      const granted = await requestPermission();
      if (!granted) {
        setError('permission');
        return false;
      }
    }
    try {
      await av.Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const preset =
        format === 'wav'
          ? av.Audio.RecordingOptionsPresets.HIGH_QUALITY
          : av.Audio.RecordingOptionsPresets.HIGH_QUALITY;
      const rec = new av.Audio.Recording();
      await rec.prepareToRecordAsync(preset);
      await rec.startAsync();
      recordingRef.current = rec;
      startedAtRef.current = Date.now();
      setIsRecording(true);
      setElapsedMs(0);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        if (!mountedRef.current) return;
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 100);
      return true;
    } catch {
      setError('start-failed');
      return false;
    }
  }, [permission, requestPermission]);

  const stop = useCallback(async (): Promise<RecordingResult | null> => {
    if (!recordingRef.current) return null;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      await recordingRef.current.stopAndUnloadAsync();
      const uri = recordingRef.current.getURI();
      const durationSec = (Date.now() - startedAtRef.current) / 1000;
      recordingRef.current = null;
      setIsRecording(false);
      if (!uri) return null;
      return {
        uri,
        durationSec,
        format: Platform.OS === 'ios' ? 'm4a' : 'm4a',
        createdAt: Date.now(),
      };
    } catch {
      setError('stop-failed');
      setIsRecording(false);
      return null;
    }
  }, []);

  return {
    isRecording,
    elapsedMs,
    permission,
    error,
    start,
    stop,
    requestPermission,
    platformSupported: Platform.OS !== 'web',
  };
}
