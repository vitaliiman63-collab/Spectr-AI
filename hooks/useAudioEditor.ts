import { useState, useEffect, useCallback } from 'react';
import { loadAIState, saveAIState, calculateLearningProgress, suggestSettings, AILearningState, NoiseProfile } from '@/services/aiProcessor';
import { enhanceWavUri, EnhanceResult } from '@/services/audio-enhance';
import { ensureWavUri } from '@/services/audio-tools';
import { diagLog } from '@/services/diagnostics';

export function useAudioEditor() {
  const [aiState, setAiState] = useState<AILearningState | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processProgress, setProcessProgress] = useState(0);

  useEffect(() => {
    loadAIState().then(setAiState);
  }, []);

  const updateAIState = useCallback(async (updater: (prev: AILearningState) => AILearningState) => {
    setAiState((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      next.learningProgress = calculateLearningProgress(next);
      next.lastUpdated = new Date().toISOString();
      saveAIState(next);
      return next;
    });
  }, []);

  // Реальная очистка звука: WAV → спектральное вычитание шума → новый WAV.
  const processWav = useCallback(async (uri: string): Promise<EnhanceResult | null> => {
    setIsProcessing(true);
    setProcessProgress(0);
    try {
      const res = await enhanceWavUri(await ensureWavUri(uri), aiState?.preferredStrength ?? 0.5, (p01) => setProcessProgress(p01 * 100));
      await updateAIState((prev) => ({
        ...prev,
        totalProcessed: prev.totalProcessed + 1,
      }));
      setProcessProgress(100);
      return res;
    } catch (e) {
      diagLog('enh', `failed:${e instanceof Error ? e.message.slice(0, 80) : 'unknown'}`, 'error');
      return null;
    } finally {
      setTimeout(() => {
        setIsProcessing(false);
        setProcessProgress(0);
      }, 300);
    }
  }, [aiState?.preferredStrength, updateAIState]);

  const rateSatisfaction = useCallback(async (profileId: string, rating: number) => {
    await updateAIState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === profileId
          ? { ...p, avgSatisfaction: (p.avgSatisfaction * p.usageCount + rating) / (p.usageCount + 1), usageCount: p.usageCount + 1 }
          : p
      ),
    }));
  }, [updateAIState]);

  const updatePreference = useCallback(async (key: 'preferredStrength' | 'preferredVoicePreserve', value: number) => {
    await updateAIState((prev) => ({ ...prev, [key]: value }));
  }, [updateAIState]);

  const toggleAutoMode = useCallback(async () => {
    await updateAIState((prev) => ({ ...prev, autoMode: !prev.autoMode }));
  }, [updateAIState]);

  const createProfile = useCallback(async (name: string, settings: NoiseProfile['settings']) => {
    const profile: NoiseProfile = {
      id: `profile_${Date.now()}`,
      name,
      createdAt: new Date().toISOString().split('T')[0],
      settings,
      usageCount: 0,
      avgSatisfaction: 0,
    };
    await updateAIState((prev) => ({
      ...prev,
      profilesCreated: prev.profilesCreated + 1,
      profiles: [...prev.profiles, profile],
    }));
    return profile;
  }, [updateAIState]);

  const getSuggestedSettings = useCallback(() => {
    if (!aiState) return null;
    return suggestSettings(aiState);
  }, [aiState]);

  return {
    aiState,
    isProcessing,
    processProgress,
    processWav,
    rateSatisfaction,
    updatePreference,
    toggleAutoMode,
    createProfile,
    getSuggestedSettings,
  };
}
