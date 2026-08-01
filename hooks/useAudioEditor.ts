import { useState, useEffect, useCallback } from 'react';
import { loadAIState, saveAIState, calculateLearningProgress, suggestSettings, AILearningState, NoiseProfile } from '@/services/aiProcessor';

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

  const processAudio = useCallback(async (profileId?: string) => {
    setIsProcessing(true);
    setProcessProgress(0);

    const interval = setInterval(() => {
      setProcessProgress((p) => {
        if (p >= 100) {
          clearInterval(interval);
          return 100;
        }
        return p + Math.random() * 15 + 5;
      });
    }, 200);

    await new Promise((resolve) => setTimeout(resolve, 2500));
    clearInterval(interval);
    setProcessProgress(100);

    await updateAIState((prev) => ({
      ...prev,
      totalProcessed: prev.totalProcessed + 1,
    }));

    setTimeout(() => {
      setIsProcessing(false);
      setProcessProgress(0);
    }, 500);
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
    processAudio,
    rateSatisfaction,
    updatePreference,
    toggleAutoMode,
    createProfile,
    getSuggestedSettings,
  };
}
