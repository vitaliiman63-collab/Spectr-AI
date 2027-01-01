import { useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FaceBox } from '@/services/photoDetect';

const PHOTO_AI_KEY = '@spectrai_photo_ai_v1';

export type ArtifactType = 'face' | 'digit' | 'letter' | 'none';

export interface FrameData {
  id: string;
  index: number;
  uri: string;
  artifact: ArtifactType;
  confidence: number;
  timestamp: number;
  faces?: FaceBox[];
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
  modelVersion: 'UltraFace RFB-320 v1.0',
  lastTrained: null,
};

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
