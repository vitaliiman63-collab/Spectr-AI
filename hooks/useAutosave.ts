import { useEffect, useState, useCallback, useRef } from 'react';

const AUTOSAVE_INTERVAL = 30000; // 30 seconds
const RELATIVE_TICK_INTERVAL = 5000; // Update "X seconds ago" display

type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

export function useAutosave(onSave: () => void, enabled: boolean = true) {
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const triggerSave = useCallback(() => {
    try {
      onSaveRef.current();
      setLastSavedAt(Date.now());
    } catch {}
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const interval = setInterval(triggerSave, AUTOSAVE_INTERVAL);
    return () => clearInterval(interval);
  }, [enabled, triggerSave]);

  useEffect(() => {
    const timer = setInterval(() => setTick((v) => v + 1), RELATIVE_TICK_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  const getRelativeLabel = useCallback(
    (t: TranslateFn): string => {
      if (lastSavedAt === null) return t('editor.autosaveNever');
      const secondsAgo = Math.floor((Date.now() - lastSavedAt) / 1000);
      if (secondsAgo < 10) return t('editor.autosaveJustNow');
      if (secondsAgo < 60) return t('editor.autosaveSecondsAgo', { sec: secondsAgo });
      const minutes = Math.floor(secondsAgo / 60);
      return t('editor.autosaveMinutesAgo', { min: minutes });
    },
    [lastSavedAt]
  );

  return { lastSavedAt, triggerSave, getRelativeLabel, enabled };
}
