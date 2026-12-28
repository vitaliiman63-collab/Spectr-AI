
import { useEffect, useRef, useState, useCallback } from 'react';
import { Platform } from 'react-native';

type AVModule = typeof import('expo-av') | null;

let cachedAv: AVModule = null;
const tryLoadAv = async (): Promise<AVModule> => {
  if (cachedAv) return cachedAv;
  try {
    // Dynamic import so web builds don't crash if module missing
    const mod = await import('expo-av');
    cachedAv = mod;
    return mod;
  } catch {
    return null;
  }
};

export interface AudioPlayerState {
  isLoaded: boolean;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  error: string | null;
}

const INITIAL_STATE: AudioPlayerState = {
  isLoaded: false,
  isPlaying: false,
  positionMs: 0,
  durationMs: 0,
  error: null,
};

export function useAudioPlayer(sourceUri: string | null) {
  const [state, setState] = useState<AudioPlayerState>(INITIAL_STATE);
  const soundRef = useRef<any>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const unload = useCallback(async () => {
    clearTimer();
    if (soundRef.current) {
      try {
        await soundRef.current.unloadAsync();
      } catch {}
      soundRef.current = null;
    }
    if (mountedRef.current) setState(INITIAL_STATE);
  }, []);

  const load = useCallback(async (uri: string) => {
    await unload();
    const av = await tryLoadAv();
    if (!av) {
      setState((s) => ({ ...s, error: 'unsupported' }));
      return;
    }
    try {
      const { sound, status } = await av.Audio.Sound.createAsync(
        { uri },
        { shouldPlay: false, progressUpdateIntervalMillis: 200 }
      );
      soundRef.current = sound;
      const anyStatus: any = status;
      if (mountedRef.current) {
        setState({
          isLoaded: !!anyStatus?.isLoaded,
          isPlaying: false,
          positionMs: anyStatus?.positionMillis ?? 0,
          durationMs: anyStatus?.durationMillis ?? 0,
          error: null,
        });
      }
    } catch (e: any) {
      if (mountedRef.current) setState((s) => ({ ...s, error: 'load-error' }));
    }
  }, [unload]);

  useEffect(() => {
    mountedRef.current = true;
    if (sourceUri) {
      load(sourceUri);
    }
    return () => {
      mountedRef.current = false;
      unload();
    };
  }, [sourceUri, load, unload]);

  const play = useCallback(async () => {
    if (!soundRef.current) return;
    try {
      await soundRef.current.playAsync();
      setState((s) => ({ ...s, isPlaying: true }));
      clearTimer();
      timerRef.current = setInterval(async () => {
        try {
          const st: any = await soundRef.current.getStatusAsync();
          if (!mountedRef.current) return;
          if (st?.isLoaded) {
            const pos = st.positionMillis ?? 0;
            const dur = st.durationMillis ?? 0;
            const playing = !!st.isPlaying;
            setState((s) => {
              // Обновляем только если что-то заметно изменилось — иначе перерисовка зря нагружает UI
              if (Math.abs(pos - s.positionMs) < 25 && dur === s.durationMs && playing === s.isPlaying) return s;
              return { ...s, positionMs: pos, durationMs: dur, isPlaying: playing };
            });
            if (st.didJustFinish) {
              setState((s) => ({ ...s, isPlaying: false, positionMs: 0 }));
              clearTimer();
            }
          }
        } catch {}
      }, 120);
    } catch {}
  }, []);

  const pause = useCallback(async () => {
    if (!soundRef.current) return;
    try {
      await soundRef.current.pauseAsync();
      setState((s) => ({ ...s, isPlaying: false }));
      clearTimer();
    } catch {}
  }, []);

  const seek = useCallback(async (positionMs: number) => {
    if (!soundRef.current) return;
    try {
      await soundRef.current.setPositionAsync(Math.max(0, Math.round(positionMs)));
      setState((s) => ({ ...s, positionMs }));
    } catch {}
  }, []);

  return { ...state, play, pause, seek, unload, load, platformSupported: Platform.OS !== 'web' };
}
