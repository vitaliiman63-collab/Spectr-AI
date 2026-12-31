import AsyncStorage from '@react-native-async-storage/async-storage';

const AI_PROFILE_KEY = '@spectrai_ai_profile';

export interface NoiseProfile {
  id: string;
  name: string;
  createdAt: string;
  settings: {
    denoiseStrength: number;
    spectralGating: number;
    voicePreserve: number;
    lowCut: number;
    highCut: number;
    adaptiveThreshold: number;
  };
  usageCount: number;
  avgSatisfaction: number;
}

export interface AILearningState {
  totalProcessed: number;
  profilesCreated: number;
  preferredStrength: number;
  preferredVoicePreserve: number;
  autoMode: boolean;
  autoNormalize: boolean;
  engine: 'classic' | 'neural';
  learningProgress: number;
  lastUpdated: string;
  profiles: NoiseProfile[];
}

const DEFAULT_STATE: AILearningState = {
  totalProcessed: 0,
  profilesCreated: 0,
  preferredStrength: 0.65,
  preferredVoicePreserve: 0.8,
  autoMode: false,
  autoNormalize: true,
  engine: 'classic',
  learningProgress: 0,
  lastUpdated: new Date().toISOString(),
  profiles: [
    {
      id: 'default_voice',
      name: 'Voice Clean',
      createdAt: '2026-05-01',
      settings: {
        denoiseStrength: 0.7,
        spectralGating: 0.5,
        voicePreserve: 0.85,
        lowCut: 80,
        highCut: 8000,
        adaptiveThreshold: 0.6,
      },
      usageCount: 0,
      avgSatisfaction: 0,
    },
    {
      id: 'aggressive',
      name: 'Heavy Denoise',
      createdAt: '2026-05-15',
      settings: {
        denoiseStrength: 0.9,
        spectralGating: 0.75,
        voicePreserve: 0.6,
        lowCut: 120,
        highCut: 6000,
        adaptiveThreshold: 0.4,
      },
      usageCount: 0,
      avgSatisfaction: 0,
    },
    {
      id: 'subtle',
      name: 'Gentle Touch',
      createdAt: '2026-05-20',
      settings: {
        denoiseStrength: 0.35,
        spectralGating: 0.25,
        voicePreserve: 0.95,
        lowCut: 40,
        highCut: 16000,
        adaptiveThreshold: 0.8,
      },
      usageCount: 0,
      avgSatisfaction: 0,
    },
  ],
};

export async function loadAIState(): Promise<AILearningState> {
  try {
    const stored = await AsyncStorage.getItem(AI_PROFILE_KEY);
    if (stored) {
      return { ...DEFAULT_STATE, ...JSON.parse(stored) };
    }
  } catch {}
  return DEFAULT_STATE;
}

export async function saveAIState(state: AILearningState): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_PROFILE_KEY, JSON.stringify(state));
  } catch {}
}

export function calculateLearningProgress(state: AILearningState): number {
  const processed = Math.min(state.totalProcessed / 50, 1) * 40;
  const profiles = Math.min(state.profilesCreated / 5, 1) * 30;
  const satisfaction = state.profiles.length > 0
    ? (state.profiles.reduce((s, p) => s + p.avgSatisfaction, 0) / state.profiles.length / 5) * 30
    : 0;
  return Math.min(100, Math.round(processed + profiles + satisfaction));
}

export function suggestSettings(state: AILearningState): NoiseProfile['settings'] {
  if (state.profiles.length === 0) {
    return DEFAULT_STATE.profiles[0].settings;
  }
  
  const sorted = [...state.profiles].sort((a, b) => 
    (b.avgSatisfaction * b.usageCount) - (a.avgSatisfaction * a.usageCount)
  );
  
  const best = sorted[0];
  return {
    ...best.settings,
    denoiseStrength: state.preferredStrength,
    voicePreserve: state.preferredVoicePreserve,
  };
}
