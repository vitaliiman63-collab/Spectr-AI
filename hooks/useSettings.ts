import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@spectrai_settings';

export interface AppSettings {
  localProcessing: boolean;
  cloudAnalysis: boolean;
  sampleRate: 22050 | 44100 | 48000;
  aiSensitivity: number;
  exportFormat: 'mp3' | 'wav';
  bitDepth: '16-bit' | '24-bit';
  monitorVolume: number;
}

const DEFAULT_SETTINGS: AppSettings = {
  localProcessing: true,
  cloudAnalysis: false,
  sampleRate: 48000,
  aiSensitivity: 0.65,
  exportFormat: 'wav',
  bitDepth: '16-bit',
  monitorVolume: 0.8,
};

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        setSettings({ ...DEFAULT_SETTINGS, ...parsed });
      }
    } catch (e) {
      // fallback to defaults
    } finally {
      setLoaded(true);
    }
  };

  const updateSetting = useCallback(async <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const resetSettings = useCallback(async () => {
    setSettings(DEFAULT_SETTINGS);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
  }, []);

  return { settings, loaded, updateSetting, resetSettings };
}
