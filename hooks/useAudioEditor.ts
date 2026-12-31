import { useState, useEffect, useCallback } from 'react';
import { loadAIState, saveAIState, calculateLearningProgress, suggestSettings, AILearningState, NoiseProfile } from '@/services/aiProcessor';
import { enhanceWavUri, EnhanceResult } from '@/services/audio-enhance';
import { neuralEnhanceWavUri } from '@/services/neural';
import { ensureWavUri, normalizeWav } from '@/services/audio-tools';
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
  // Профиль честен: его параметры (сила, сохранение голоса, срезы частот, gating) реально применяются.
  const processWav = useCallback(async (uri: string, profileId?: string): Promise<EnhanceResult | null> => {
    setIsProcessing(true);
    setProcessProgress(0);
    try {
      const profile = profileId ? aiState?.profiles.find((pr) => pr.id === profileId) : undefined;
      const strength = profile?.settings.denoiseStrength ?? aiState?.preferredStrength ?? 0.5;
      const opts = profile
        ? {
            voicePreserve: profile.settings.voicePreserve,
            lowCut: profile.settings.lowCut,
            highCut: profile.settings.highCut,
            spectralGating: profile.settings.spectralGating,
          }
        : { voicePreserve: aiState?.preferredVoicePreserve ?? 0.8 };
      const engine = aiState?.engine ?? 'classic';
      const res = engine === 'neural'
        ? await neuralEnhanceWavUri(await ensureWavUri(uri), strength, (p01) => setProcessProgress(p01 * 100))
        : await enhanceWavUri(await ensureWavUri(uri), strength, (p01) => setProcessProgress(p01 * 100), opts);
      // Автонормализация: после очистки выравниваем громкость до −1 дБ пика,
      // чтобы тихие записи звучали громче и ровнее (переключается в AI-панели).
      if (aiState?.autoNormalize !== false) {
        try {
          const norm = await normalizeWav(res.uri, -1);
          diagLog('enh', `auto-normalize ${norm.gainDb.toFixed(1)}dB -> peak -1dB ${norm.uri.slice(-36)}`);
          res.uri = norm.uri;
        } catch (e) {
          diagLog('enh', `auto-normalize skipped (result kept):${e instanceof Error ? e.message.slice(0, 60) : 'unknown'}`);
        }
      }
      await updateAIState((prev) => ({
        ...prev,
        totalProcessed: prev.totalProcessed + 1,
        profiles: profileId
          ? prev.profiles.map((pr) => (pr.id === profileId ? { ...pr, usageCount: pr.usageCount + 1 } : pr))
          : prev.profiles,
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
  }, [aiState, updateAIState]);

  const setEngine = useCallback(async (engine: 'classic' | 'neural') => {
    await updateAIState((prev) => ({ ...prev, engine }));
  }, [updateAIState]);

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

  const toggleAutoNormalize = useCallback(async () => {
    await updateAIState((prev) => ({ ...prev, autoNormalize: !prev.autoNormalize }));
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
    setEngine,
    rateSatisfaction,
    updatePreference,
    toggleAutoMode,
    toggleAutoNormalize,
    createProfile,
    getSuggestedSettings,
  };
}
