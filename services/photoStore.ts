import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

// Хранилище реальных фото: наборы кадров с камеры, обработанные кадры и
// вырезанные лица. Всё переживает перезапуск приложения (AsyncStorage),
// при удалении набора удаляются и сами файлы — лишний вес не копится.
const SETS_KEY = '@spectrai_photo_sets_v1';
const PRESETS_KEY = '@spectrai_photo_presets_v1';

export interface PhotoSet {
  id: string;
  title: string;
  date: string;
  frameCount: number;
  artifactCount: number;
  category: 'faces' | 'text' | 'edited';
  thumbUri: string;
  uris: string[];
  createdAt: number;
}

export interface SavedPreset {
  id: string;
  title: string;
  adjustments: Record<string, number>;
  filter: string;
}

let photoSets: PhotoSet[] = [];
let presets: SavedPreset[] = [];
let storeLoaded = false;
const listeners = new Set<() => void>();
const notify = () => {
  listeners.forEach((l) => l());
};

async function persistSets() {
  try {
    await AsyncStorage.setItem(SETS_KEY, JSON.stringify(photoSets.slice(0, 60)));
  } catch {}
}

async function persistPresets() {
  try {
    await AsyncStorage.setItem(PRESETS_KEY, JSON.stringify(presets.slice(0, 30)));
  } catch {}
}

export function ensurePhotoStoreLoaded() {
  if (storeLoaded) return;
  storeLoaded = true;
  (async () => {
    try {
      const raw = await AsyncStorage.getItem(SETS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          photoSets = parsed.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.uris));
        }
      }
      const praw = await AsyncStorage.getItem(PRESETS_KEY);
      if (praw) {
        const parsed = JSON.parse(praw);
        if (Array.isArray(parsed)) {
          presets = parsed.filter((p) => p && typeof p.id === 'string' && p.adjustments);
        }
      }
      notify();
    } catch {}
  })();
}

export function usePhotoStore() {
  const [, setTick] = useState(0);
  useEffect(() => {
    ensurePhotoStoreLoaded();
    const listener = () => setTick((t) => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return { sets: photoSets, presets };
}

function pad(n: number) {
  return n.toString().padStart(2, '0');
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addPhotoSet(input: { title: string; uris: string[]; category: PhotoSet['category']; artifactCount?: number }): PhotoSet {
  const now = Date.now();
  const set: PhotoSet = {
    id: `pset_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: input.title,
    date: todayStr(),
    frameCount: input.uris.length,
    artifactCount: input.artifactCount ?? 0,
    category: input.category,
    thumbUri: input.uris[0] || '',
    uris: input.uris,
    createdAt: now,
  };
  photoSets = [set, ...photoSets];
  persistSets();
  notify();
  return set;
}

// Вырезанные лица и обработанные кадры копятся в постоянных наборах,
// чтобы библиотека не превращалась в кашу из наборов по одному кадру.
export function addPhotoToSet(setId: string, uri: string, title: string, category: PhotoSet['category']) {
  const existing = photoSets.find((s) => s.id === setId);
  if (existing) {
    const uris = [uri, ...existing.uris].slice(0, 200);
    photoSets = photoSets.map((s) => (s.id === setId ? { ...s, uris, frameCount: uris.length, thumbUri: uri } : s));
  } else {
    photoSets = [
      {
        id: setId,
        title,
        date: todayStr(),
        frameCount: 1,
        artifactCount: 0,
        category,
        thumbUri: uri,
        uris: [uri],
        createdAt: Date.now(),
      },
      ...photoSets,
    ];
  }
  persistSets();
  notify();
}

async function deleteFiles(uris: (string | undefined)[]) {
  for (const uri of uris) {
    if (!uri || uri.startsWith('http')) continue;
    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch {}
  }
}

export function deletePhotoSets(ids: Set<string> | string[]) {
  const set = ids instanceof Set ? ids : new Set(ids);
  const removed = photoSets.filter((s) => set.has(s.id));
  photoSets = photoSets.filter((s) => !set.has(s.id));
  persistSets();
  notify();
  void deleteFiles(removed.flatMap((s) => s.uris));
}

export function savePhotoPreset(adjustments: Record<string, number>, filter: string): SavedPreset {
  const preset: SavedPreset = {
    id: `pmod_${Date.now()}`,
    title: String(presets.length + 1),
    adjustments: { ...adjustments },
    filter,
  };
  presets = [preset, ...presets];
  persistPresets();
  notify();
  return preset;
}

export function deletePhotoPreset(id: string) {
  presets = presets.filter((p) => p.id !== id);
  persistPresets();
  notify();
}
