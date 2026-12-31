import { useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PHOTO_AI_KEY = '@spectrai_photo_ai_v1';

export type ArtifactType = 'face' | 'digit' | 'letter' | 'none';

export interface FrameData {
  id: string;
  index: number;
  uri: string;
  artifact: ArtifactType;
  confidence: number;
  timestamp: number;
}

export interface PhotoAIState {
  datasetCount: number;
  processedFrames: number;
  artifactsFound: number;
  modelVersion: string;
  lastTrained: number | null;
}

const INITIAL: PhotoAIState = {
  datasetCount: 0,
  processedFrames: 0,
  artifactsFound: 0,
  modelVersion: 'Демо-детекция v1.0',
  lastTrained: null,
};

const PLACEHOLDER_IMAGES = [
  'https://images.unsplash.com/photo-1503023345310-bd7c1de61c7d?w=400',
  'https://images.unsplash.com/photo-1502685104226-ee32379fefbe?w=400',
  'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?w=400',
  'https://images.unsplash.com/photo-1499996860823-5214fcc65f8f?w=400',
  'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=400',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400',
  'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?w=400',
  'https://images.unsplash.com/photo-1517849845537-4d257902454a?w=400',
  'https://images.unsplash.com/photo-1547721064-da6cfb341d50?w=400',
  'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400',
  'https://images.unsplash.com/photo-1502224562085-639556652f33?w=400',
];

export function generateMockFrames(count: number = 12): FrameData[] {
  const frames: FrameData[] = [];
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const rand = Math.random();
    let artifact: ArtifactType = 'none';
    if (rand < 0.35) artifact = 'face';
    else if (rand < 0.5) artifact = 'digit';
    else if (rand < 0.65) artifact = 'letter';
    frames.push({
      id: `frame_${now}_${i}`,
      index: i + 1,
      uri: PLACEHOLDER_IMAGES[i % PLACEHOLDER_IMAGES.length],
      artifact,
      confidence: artifact === 'none' ? 0 : 0.55 + Math.random() * 0.45,
      timestamp: now + i * 100,
    });
  }
  return frames;
}

let currentState: PhotoAIState = { ...INITIAL };
let hasInit = false;
const listeners = new Set<(s: PhotoAIState) => void>();

const notify = () => {
  listeners.forEach((fn) => fn({ ...currentState }));
};

const persist = () => {
  AsyncStorage.setItem(PHOTO_AI_KEY, JSON.stringify(currentState)).catch(() => {});
};

const initOnce = () => {
  if (hasInit) return;
  hasInit = true;
  AsyncStorage.getItem(PHOTO_AI_KEY)
    .then((data) => {
      if (!data) return;
      try {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object') {
          currentState = { ...INITIAL, ...parsed, modelVersion: INITIAL.modelVersion };
          notify();
        }
      } catch {}
    })
    .catch(() => {});
};

initOnce();

export function usePhotoAI() {
  const [state, setState] = useState<PhotoAIState>(currentState);

  useEffect(() => {
    const l = (s: PhotoAIState) => setState(s);
    listeners.add(l);
    initOnce();
    return () => {
      listeners.delete(l);
    };
  }, []);

  const addDataset = useCallback((count: number) => {
    currentState = { ...currentState, datasetCount: currentState.datasetCount + count };
    persist();
    notify();
  }, []);

  const recordFrameProcessing = useCallback((frames: FrameData[]) => {
    const artifacts = frames.filter((f) => f.artifact !== 'none').length;
    currentState = {
      ...currentState,
      processedFrames: currentState.processedFrames + frames.length,
      artifactsFound: currentState.artifactsFound + artifacts,
    };
    persist();
    notify();
  }, []);

  const markTrained = useCallback(() => {
    currentState = { ...currentState, lastTrained: Date.now() };
    persist();
    notify();
  }, []);

  const reset = useCallback(() => {
    currentState = { ...INITIAL };
    persist();
    notify();
  }, []);

  return { state, addDataset, recordFrameProcessing, markTrained, reset };
}
