import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';

export interface SelectionRegion {
  id: string;
  startPercent: number;
  endPercent: number;
  startTime: number;
  endTime: number;
  duration: number;
  fromMarker?: string;
}

export interface AIMarkerData {
  id: string;
  timeSeconds: number;
  confidence: number;
  label: string;
}

export interface ChainedEffect {
  id: string;
  effectId: string;
  intensity: number;
}

export interface RegionEffectChain {
  bypass: boolean;
  effects: ChainedEffect[];
}

export type PresetCategory = 'voice' | 'noise' | 'tones' | 'custom';
export type ChainCategory = 'clean' | 'creative' | 'mix';
export type DuplicateOffset = 'plus1s' | 'mirror' | 'end';
export type DuplicateChainMode = 'copy' | 'empty';

export interface SelectionPreset {
  id: string;
  name: string;
  category: PresetCategory;
  regions: SelectionRegion[];
  regionEffectChains: Record<string, RegionEffectChain>;
  zoomLevel: number;
  createdAt: number;
}

export interface ChainPreset {
  id: string;
  name: string;
  category: ChainCategory;
  effects: ChainedEffect[];
  createdAt: number;
}

export type ImportMode = 'replace' | 'merge';

export type ImportResult =
  | { ok: true; imported: number; total: number; stored: number }
  | { ok: false; reason: 'cancelled' | 'schema' | 'empty' | 'error' };

export const MOCK_MARKERS: AIMarkerData[] = [
  { id: '1', timeSeconds: 12.4, confidence: 0.91, label: 'voice_like' },
  { id: '2', timeSeconds: 34.7, confidence: 0.72, label: 'tonal_artifact' },
  { id: '3', timeSeconds: 58.2, confidence: 0.84, label: 'voice_like' },
  { id: '4', timeSeconds: 78.5, confidence: 0.63, label: 'broadband_anomaly' },
  { id: '5', timeSeconds: 102.1, confidence: 0.88, label: 'voice_like' },
];

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
export const ZOOM_STEP = 1.5;
export const MAX_CHAIN_LENGTH = 6;

export interface BuiltinChainTemplate {
  id: string;
  nameKey: string;
  descKey: string;
  category: ChainCategory;
  icon: string;
  effects: Array<{ effectId: string; intensity: number }>;
}

export const BUILTIN_CHAIN_TEMPLATES: BuiltinChainTemplate[] = [
  {
    id: 'tpl_broadcast_voice',
    nameKey: 'editor.tplBroadcastVoice',
    descKey: 'editor.tplDescBroadcast',
    category: 'mix',
    icon: 'radio',
    effects: [
      { effectId: 'gate', intensity: 0.5 },
      { effectId: 'eq', intensity: 0.6 },
      { effectId: 'compressor', intensity: 0.7 },
      { effectId: 'normalize', intensity: 0.8 },
    ],
  },
  {
    id: 'tpl_podcast_master',
    nameKey: 'editor.tplPodcastMaster',
    descKey: 'editor.tplDescPodcast',
    category: 'mix',
    icon: 'mic',
    effects: [
      { effectId: 'denoise', intensity: 0.6 },
      { effectId: 'eq', intensity: 0.5 },
      { effectId: 'compressor', intensity: 0.65 },
      { effectId: 'normalize', intensity: 0.85 },
    ],
  },
  {
    id: 'tpl_ghost_hunt_clean',
    nameKey: 'editor.tplGhostHuntClean',
    descKey: 'editor.tplDescGhost',
    category: 'clean',
    icon: 'auto-fix-high',
    effects: [
      { effectId: 'denoise', intensity: 0.75 },
      { effectId: 'gate', intensity: 0.4 },
      { effectId: 'eq', intensity: 0.55 },
      { effectId: 'amplify', intensity: 0.7 },
    ],
  },
  {
    id: 'tpl_music_enhance',
    nameKey: 'editor.tplMusicEnhance',
    descKey: 'editor.tplDescMusic',
    category: 'creative',
    icon: 'music-note',
    effects: [
      { effectId: 'eq', intensity: 0.6 },
      { effectId: 'compressor', intensity: 0.5 },
      { effectId: 'reverb', intensity: 0.3 },
      { effectId: 'normalize', intensity: 0.75 },
    ],
  },
];

const PRESETS_STORAGE_KEY = '@spectrai_selection_presets';
const CHAIN_PRESETS_STORAGE_KEY = '@spectrai_chain_presets';

const EFFECT_CATEGORY_MAP: Record<string, ChainCategory> = {
  denoise: 'clean',
  gate: 'clean',
  normalize: 'clean',
  trim: 'clean',
  reverb: 'creative',
  pitch: 'creative',
  fade: 'creative',
  reverse: 'creative',
  speed: 'creative',
  eq: 'mix',
  compressor: 'mix',
  amplify: 'mix',
  cut: 'mix',
};

export function classifyChainCategory(effects: ChainedEffect[]): ChainCategory {
  if (effects.length === 0) return 'mix';
  const counts = { clean: 0, creative: 0, mix: 0 };
  effects.forEach((e) => {
    const cat = EFFECT_CATEGORY_MAP[e.effectId];
    if (cat) counts[cat]++;
  });
  const max = Math.max(counts.clean, counts.creative, counts.mix);
  if (max === 0) return 'mix';
  if (counts.clean === max) return 'clean';
  if (counts.creative === max) return 'creative';
  return 'mix';
}

export function classifyPresetCategory(regions: SelectionRegion[]): PresetCategory {
  if (regions.length === 0) return 'custom';
  const counts = { voice: 0, noise: 0, tones: 0 };
  let matched = 0;
  regions.forEach((r) => {
    const m = MOCK_MARKERS.find((x) => x.id === r.fromMarker);
    if (!m) return;
    matched++;
    if (m.label === 'voice_like') counts.voice++;
    else if (m.label === 'tonal_artifact') counts.tones++;
    else if (m.label === 'broadband_anomaly') counts.noise++;
  });
  if (matched === 0) return 'custom';
  const max = Math.max(counts.voice, counts.noise, counts.tones);
  if (max === 0) return 'custom';
  if (counts.voice === max) return 'voice';
  if (counts.tones === max) return 'tones';
  return 'noise';
}

function migrateLegacy(legacy: any): Record<string, RegionEffectChain> {
  if (!legacy || typeof legacy !== 'object') return {};
  const result: Record<string, RegionEffectChain> = {};
  for (const id in legacy) {
    const e = legacy[id];
    if (e && typeof e === 'object' && e.effectId) {
      result[id] = {
        bypass: false,
        effects: [{ id: `m_${id}_${Date.now()}`, effectId: e.effectId, intensity: e.intensity ?? 0.6 }],
      };
    }
  }
  return result;
}

function cloneEffects(effects: ChainedEffect[]): ChainedEffect[] {
  return effects.map((e) => ({
    id: `${e.effectId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    effectId: e.effectId,
    intensity: e.intensity,
  }));
}

export function useTimeline(totalDuration: number) {
  const [regions, setRegions] = useState<SelectionRegion[]>([]);
  const [activeRegionIdState, setActiveRegionIdState] = useState<string | null>(null);
  const [isLooping, setIsLooping] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [freqZoomRange, setFreqZoomRange] = useState<'full' | 'low' | 'mid' | 'high'>('full');
  const [playheadTime, setPlayheadTimeState] = useState<number | null>(null);
  const [noiseSample, setNoiseSample] = useState<{ startTime: number; endTime: number; duration: number } | null>(null);
  const [regionEffectChains, setRegionEffectChains] = useState<Record<string, RegionEffectChain>>({});
  const [presets, setPresetsState] = useState<SelectionPreset[]>([]);
  const [chainPresets, setChainPresetsState] = useState<ChainPreset[]>([]);
  const [presetsLoaded, setPresetsLoaded] = useState(false);

  const scrollOffsetRef = useRef(scrollOffset);
  useEffect(() => {
    scrollOffsetRef.current = scrollOffset;
  }, [scrollOffset]);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(PRESETS_STORAGE_KEY),
      AsyncStorage.getItem(CHAIN_PRESETS_STORAGE_KEY),
    ])
      .then(([selData, chainData]) => {
        if (selData) {
          try {
            const parsed = JSON.parse(selData);
            if (Array.isArray(parsed)) {
              const migrated: SelectionPreset[] = parsed.map((p: any) => ({
                id: p.id,
                name: p.name,
                category: p.category || classifyPresetCategory(p.regions || []),
                regions: p.regions || [],
                regionEffectChains: p.regionEffectChains || migrateLegacy(p.regionEffects),
                zoomLevel: p.zoomLevel || 1,
                createdAt: p.createdAt || Date.now(),
              }));
              setPresetsState(migrated);
            }
          } catch {}
        }
        if (chainData) {
          try {
            const parsed = JSON.parse(chainData);
            if (Array.isArray(parsed)) {
              const valid: ChainPreset[] = parsed
                .filter((p: any) => p && p.id && p.name && Array.isArray(p.effects))
                .map((p: any) => ({
                  id: p.id,
                  name: p.name,
                  category: p.category || classifyChainCategory(p.effects),
                  effects: p.effects,
                  createdAt: p.createdAt || Date.now(),
                }));
              setChainPresetsState(valid);
            }
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setPresetsLoaded(true));
  }, []);

  const persistPresets = useCallback((next: SelectionPreset[]) => {
    setPresetsState(next);
    AsyncStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const persistChainPresets = useCallback((next: ChainPreset[]) => {
    setChainPresetsState(next);
    AsyncStorage.setItem(CHAIN_PRESETS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const activeRegion = useMemo(
    () => regions.find((r) => r.id === activeRegionIdState) ?? regions[0] ?? null,
    [regions, activeRegionIdState]
  );

  const visibleRange = 1 / zoomLevel;
  const maxOffset = Math.max(0, 1 - visibleRange);
  const clampedOffset = Math.max(0, Math.min(maxOffset, scrollOffset));

  const updateZoom = useCallback(
    (newZoom: number, anchorPercent?: number) => {
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
      const range = 1 / z;
      const center = anchorPercent ?? clampedOffset + visibleRange / 2;
      setZoomLevel(z);
      setScrollOffset(Math.max(0, Math.min(1 - range, center - range / 2)));
    },
    [clampedOffset, visibleRange]
  );

  const zoomIn = useCallback(() => updateZoom(zoomLevel * ZOOM_STEP), [zoomLevel, updateZoom]);
  const zoomOut = useCallback(() => updateZoom(zoomLevel / ZOOM_STEP), [zoomLevel, updateZoom]);
  const resetZoom = useCallback(() => {
    setZoomLevel(1);
    setScrollOffset(0);
  }, []);

  const scrollToRegion = useCallback(
    (region: SelectionRegion) => {
      const range = 1 / zoomLevel;
      const vs = scrollOffsetRef.current;
      const ve = vs + range;
      if (region.startPercent >= vs && region.endPercent <= ve) return;
      const center = (region.startPercent + region.endPercent) / 2;
      setScrollOffset(Math.max(0, Math.min(1 - range, center - range / 2)));
    },
    [zoomLevel]
  );

  const scrollToPercent = useCallback(
    (centerPercent: number) => {
      const range = 1 / zoomLevel;
      setScrollOffset(Math.max(0, Math.min(1 - range, centerPercent - range / 2)));
    },
    [zoomLevel]
  );

  const setActiveRegionId = useCallback(
    (id: string) => {
      setActiveRegionIdState(id);
      const r = regions.find((x) => x.id === id);
      if (r) scrollToRegion(r);
    },
    [regions, scrollToRegion]
  );

  const goToNextRegion = useCallback(() => {
    if (regions.length < 2) return;
    const idx = regions.findIndex((r) => r.id === activeRegionIdState);
    const nextIdx = ((idx >= 0 ? idx : -1) + 1) % regions.length;
    setActiveRegionIdState(regions[nextIdx].id);
    scrollToRegion(regions[nextIdx]);
  }, [regions, activeRegionIdState, scrollToRegion]);

  const goToPrevRegion = useCallback(() => {
    if (regions.length < 2) return;
    const idx = regions.findIndex((r) => r.id === activeRegionIdState);
    const prevIdx = ((idx >= 0 ? idx : 0) - 1 + regions.length) % regions.length;
    setActiveRegionIdState(regions[prevIdx].id);
    scrollToRegion(regions[prevIdx]);
  }, [regions, activeRegionIdState, scrollToRegion]);

  const setRegionFromDrag = useCallback(
    (start: number, end: number) => {
      const minP = Math.max(0, Math.min(start, end));
      const maxP = Math.min(1, Math.max(start, end));
      if (maxP - minP < 0.005) return;
      setRegions((prev) => {
        if (prev.length <= 1) {
          const id = prev[0]?.id ?? `manual_${Date.now()}`;
          const region: SelectionRegion = {
            id,
            startPercent: minP,
            endPercent: maxP,
            startTime: minP * totalDuration,
            endTime: maxP * totalDuration,
            duration: (maxP - minP) * totalDuration,
          };
          setActiveRegionIdState(id);
          return [region];
        }
        return prev;
      });
    },
    [totalDuration]
  );

  const updateRegionHandle = useCallback(
    (id: string, start: number, end: number) => {
      const minP = Math.max(0, Math.min(start, end));
      const maxP = Math.min(1, Math.max(start, end));
      if (maxP - minP < 0.005) return;
      setRegions((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                startPercent: minP,
                endPercent: maxP,
                startTime: minP * totalDuration,
                endTime: maxP * totalDuration,
                duration: (maxP - minP) * totalDuration,
              }
            : r
        )
      );
    },
    [totalDuration]
  );

  const selectAllDetections = useCallback(
    (windowSec: number = 2) => {
      const next: SelectionRegion[] = MOCK_MARKERS.map((m) => {
        const startTime = Math.max(0, m.timeSeconds - windowSec);
        const endTime = Math.min(totalDuration, m.timeSeconds + windowSec);
        return {
          id: `marker_${m.id}`,
          fromMarker: m.id,
          startPercent: startTime / totalDuration,
          endPercent: endTime / totalDuration,
          startTime,
          endTime,
          duration: endTime - startTime,
        };
      });
      const valid = new Set(next.map((r) => r.id));
      setRegionEffectChains((prev) => {
        const out: Record<string, RegionEffectChain> = {};
        for (const k in prev) if (valid.has(k)) out[k] = prev[k];
        return out;
      });
      setRegions(next);
      setActiveRegionIdState(next[0]?.id ?? null);
    },
    [totalDuration]
  );

  const clearRegions = useCallback(() => {
    setRegions([]);
    setActiveRegionIdState(null);
    setIsLooping(false);
    setRegionEffectChains({});
  }, []);

  const toggleLoop = useCallback(() => setIsLooping((v) => !v), []);

  const reorderRegions = useCallback((fromIdx: number, toIdx: number) => {
    setRegions((prev) => {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return prev;
      if (fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const splitRegion = useCallback(
    (regionId: string, splitPercent?: number) => {
      const source = regions.find((r) => r.id === regionId);
      if (!source) return null;
      const splitP = splitPercent ?? (source.startPercent + source.endPercent) / 2;
      const minGap = 0.003;
      if (splitP <= source.startPercent + minGap || splitP >= source.endPercent - minGap) return null;

      const leftRegion: SelectionRegion = {
        ...source,
        endPercent: splitP,
        endTime: splitP * totalDuration,
        duration: (splitP - source.startPercent) * totalDuration,
      };
      const rightId = `split_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const rightRegion: SelectionRegion = {
        id: rightId,
        startPercent: splitP,
        endPercent: source.endPercent,
        startTime: splitP * totalDuration,
        endTime: source.endTime,
        duration: (source.endPercent - splitP) * totalDuration,
      };

      setRegions((prev) => {
        const idx = prev.findIndex((r) => r.id === regionId);
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = leftRegion;
        next.splice(idx + 1, 0, rightRegion);
        return next;
      });

      const sourceChain = regionEffectChains[regionId];
      if (sourceChain && sourceChain.effects.length > 0) {
        setRegionEffectChains((prev) => ({
          ...prev,
          [rightId]: { bypass: sourceChain.bypass, effects: cloneEffects(sourceChain.effects) },
        }));
      }
      return { left: leftRegion, right: rightRegion };
    },
    [regions, regionEffectChains, totalDuration]
  );

  const duplicateRegion = useCallback(
    (regionId: string, offset: DuplicateOffset = 'plus1s', chainMode: DuplicateChainMode = 'copy'): SelectionRegion | null => {
      const source = regions.find((r) => r.id === regionId);
      if (!source) return null;
      const dur = source.endPercent - source.startPercent;
      let newStart = 0;
      let newEnd = 0;

      if (offset === 'plus1s') {
        const offsetP = 1 / totalDuration;
        newStart = source.startPercent + offsetP;
        newEnd = source.endPercent + offsetP;
        if (newEnd > 1) {
          newEnd = 1;
          newStart = Math.max(0, 1 - dur);
        }
      } else if (offset === 'mirror') {
        const center = 0.5;
        const mid = (source.startPercent + source.endPercent) / 2;
        const mirroredMid = 2 * center - mid;
        newStart = Math.max(0, mirroredMid - dur / 2);
        newEnd = Math.min(1, newStart + dur);
        if (newEnd > 1) {
          newEnd = 1;
          newStart = Math.max(0, 1 - dur);
        }
      } else {
        newEnd = 1;
        newStart = Math.max(0, 1 - dur);
      }

      if (newStart >= newEnd - 0.005) {
        newStart = Math.max(0, source.startPercent - 1 / totalDuration);
        newEnd = newStart + dur;
      }

      const newId = `dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newRegion: SelectionRegion = {
        id: newId,
        startPercent: newStart,
        endPercent: newEnd,
        startTime: newStart * totalDuration,
        endTime: newEnd * totalDuration,
        duration: (newEnd - newStart) * totalDuration,
      };

      setRegions((prev) => {
        const sourceIdx = prev.findIndex((r) => r.id === regionId);
        const next = [...prev];
        next.splice(sourceIdx + 1, 0, newRegion);
        return next;
      });

      if (chainMode === 'copy') {
        const sourceChain = regionEffectChains[regionId];
        if (sourceChain && sourceChain.effects.length > 0) {
          setRegionEffectChains((prev) => ({
            ...prev,
            [newId]: { bypass: sourceChain.bypass, effects: cloneEffects(sourceChain.effects) },
          }));
        }
      }
      setActiveRegionIdState(newId);
      return newRegion;
    },
    [regions, regionEffectChains, totalDuration]
  );

  const ensure = (chains: Record<string, RegionEffectChain>, id: string): RegionEffectChain =>
    chains[id] || { bypass: false, effects: [] };

  const addEffectToChain = useCallback(
    (regionId: string, effectId: string, intensity: number = 0.6) => {
      setRegionEffectChains((prev) => {
        const c = ensure(prev, regionId);
        if (c.effects.length >= MAX_CHAIN_LENGTH) return prev;
        return {
          ...prev,
          [regionId]: {
            ...c,
            effects: [
              ...c.effects,
              { id: `${effectId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, effectId, intensity },
            ],
          },
        };
      });
    },
    []
  );

  const removeEffectFromChain = useCallback((regionId: string, chainEffectId: string) => {
    setRegionEffectChains((prev) => {
      const c = prev[regionId];
      if (!c) return prev;
      const filtered = c.effects.filter((e) => e.id !== chainEffectId);
      if (filtered.length === 0) {
        const { [regionId]: _omit, ...rest } = prev;
        return rest;
      }
      return { ...prev, [regionId]: { ...c, effects: filtered } };
    });
  }, []);

  const reorderChainEffect = useCallback((regionId: string, fromIdx: number, toIdx: number) => {
    setRegionEffectChains((prev) => {
      const c = prev[regionId];
      if (!c) return prev;
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return prev;
      if (fromIdx >= c.effects.length || toIdx >= c.effects.length) return prev;
      const next = [...c.effects];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, [regionId]: { ...c, effects: next } };
    });
  }, []);

  const updateChainEffectIntensity = useCallback(
    (regionId: string, chainEffectId: string, intensity: number) => {
      setRegionEffectChains((prev) => {
        const c = prev[regionId];
        if (!c) return prev;
        return {
          ...prev,
          [regionId]: {
            ...c,
            effects: c.effects.map((e) => (e.id === chainEffectId ? { ...e, intensity } : e)),
          },
        };
      });
    },
    []
  );

  const setChainBypass = useCallback((regionId: string, bypass: boolean) => {
    setRegionEffectChains((prev) => {
      const c = ensure(prev, regionId);
      if (c.effects.length === 0 && !bypass) return prev;
      return { ...prev, [regionId]: { ...c, bypass } };
    });
  }, []);

  const clearChain = useCallback((regionId: string) => {
    setRegionEffectChains((prev) => {
      const { [regionId]: _omit, ...rest } = prev;
      return rest;
    });
  }, []);

  const saveChainAsPreset = useCallback(
    (regionId: string, name: string): ChainPreset | null => {
      const chain = regionEffectChains[regionId];
      if (!chain || chain.effects.length === 0) return null;
      const trimmed = name.trim() || `Chain ${new Date().toLocaleTimeString()}`;
      const preset: ChainPreset = {
        id: `chain_${Date.now()}`,
        name: trimmed,
        category: classifyChainCategory(chain.effects),
        effects: JSON.parse(JSON.stringify(chain.effects)) as ChainedEffect[],
        createdAt: Date.now(),
      };
      persistChainPresets([preset, ...chainPresets]);
      return preset;
    },
    [regionEffectChains, chainPresets, persistChainPresets]
  );

  const applyChainPreset = useCallback(
    (presetId: string, regionId: string): ChainPreset | null => {
      const preset = chainPresets.find((p) => p.id === presetId);
      if (!preset) return null;
      setRegionEffectChains((prev) => ({
        ...prev,
        [regionId]: { bypass: false, effects: cloneEffects(preset.effects) },
      }));
      return preset;
    },
    [chainPresets]
  );

  const applyBuiltinTemplate = useCallback(
    (templateId: string, regionId: string): BuiltinChainTemplate | null => {
      const tpl = BUILTIN_CHAIN_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return null;
      const effects: ChainedEffect[] = tpl.effects.map((e, idx) => ({
        id: `tpl_${e.effectId}_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        effectId: e.effectId,
        intensity: e.intensity,
      }));
      setRegionEffectChains((prev) => ({
        ...prev,
        [regionId]: { bypass: false, effects },
      }));
      return tpl;
    },
    []
  );

  const applyTemplateEffects = useCallback(
    (templateEffects: Array<{ effectId: string; intensity: number }>, regionId: string) => {
      const effects: ChainedEffect[] = templateEffects.map((e, idx) => ({
        id: `tpl_${e.effectId}_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        effectId: e.effectId,
        intensity: e.intensity,
      }));
      setRegionEffectChains((prev) => ({
        ...prev,
        [regionId]: { bypass: false, effects },
      }));
    },
    []
  );

  const deleteChainPreset = useCallback(
    (id: string) => persistChainPresets(chainPresets.filter((p) => p.id !== id)),
    [chainPresets, persistChainPresets]
  );

  const saveAsPreset = useCallback(
    (name: string) => {
      if (regions.length === 0) return null;
      const trimmed = name.trim() || `Preset ${new Date().toLocaleTimeString()}`;
      const newPreset: SelectionPreset = {
        id: `preset_${Date.now()}`,
        name: trimmed,
        category: classifyPresetCategory(regions),
        regions: JSON.parse(JSON.stringify(regions)) as SelectionRegion[],
        regionEffectChains: JSON.parse(JSON.stringify(regionEffectChains)),
        zoomLevel,
        createdAt: Date.now(),
      };
      persistPresets([newPreset, ...presets]);
      return newPreset;
    },
    [regions, regionEffectChains, zoomLevel, presets, persistPresets]
  );

  const loadPreset = useCallback(
    (id: string) => {
      const p = presets.find((x) => x.id === id);
      if (!p) return null;
      setRegions(p.regions);
      setRegionEffectChains(p.regionEffectChains || {});
      setActiveRegionIdState(p.regions[0]?.id ?? null);
      setZoomLevel(p.zoomLevel || 1);
      setScrollOffset(0);
      setIsLooping(false);
      return p;
    },
    [presets]
  );

  const deletePreset = useCallback(
    (id: string) => persistPresets(presets.filter((p) => p.id !== id)),
    [presets, persistPresets]
  );

  const importSinglePreset = useCallback(
    (preset: SelectionPreset): SelectionPreset => {
      const existing = presets.find((p) => p.id === preset.id);
      const finalPreset: SelectionPreset = existing
        ? { ...preset, id: `${preset.id}_qr_${Date.now()}` }
        : preset;
      persistPresets([finalPreset, ...presets]);
      return finalPreset;
    },
    [presets, persistPresets]
  );

  const exportPresetsJSON = useCallback(async (): Promise<{
    ok: boolean;
    reason?: 'empty' | 'sharing' | 'error';
    count?: number;
  }> => {
    if (presets.length === 0) return { ok: false, reason: 'empty' };
    try {
      const payload = {
        version: 1,
        app: 'SpectrAI',
        exportedAt: new Date().toISOString(),
        count: presets.length,
        presets,
      };
      const json = JSON.stringify(payload, null, 2);
      const fileUri = `${FileSystem.documentDirectory}spectrai_presets_${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(fileUri, json, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) return { ok: false, reason: 'sharing' };
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/json',
        dialogTitle: 'SpectrAI Presets',
        UTI: 'public.json',
      });
      return { ok: true, count: presets.length };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }, [presets]);

  const importPresetsJSON = useCallback(
    async (mode: ImportMode): Promise<ImportResult> => {
      try {
        const pickResult = await DocumentPicker.getDocumentAsync({
          type: 'application/json',
          copyToCacheDirectory: true,
        });
        if (pickResult.canceled || !pickResult.assets || pickResult.assets.length === 0) {
          return { ok: false, reason: 'cancelled' };
        }
        const file = pickResult.assets[0];
        const content = await FileSystem.readAsStringAsync(file.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        let parsed: any;
        try {
          parsed = JSON.parse(content);
        } catch {
          return { ok: false, reason: 'schema' };
        }
        if (!parsed || !Array.isArray(parsed.presets)) {
          return { ok: false, reason: 'schema' };
        }
        const validated: SelectionPreset[] = [];
        for (const p of parsed.presets) {
          if (!p || typeof p !== 'object') continue;
          if (!p.id || !p.name || !Array.isArray(p.regions)) continue;
          const regionsValid = p.regions.every(
            (r: any) => r && r.id && typeof r.startPercent === 'number' && typeof r.endPercent === 'number'
          );
          if (!regionsValid) continue;
          validated.push({
            id: String(p.id),
            name: String(p.name),
            category: (p.category as PresetCategory) || classifyPresetCategory(p.regions),
            regions: p.regions,
            regionEffectChains: p.regionEffectChains || {},
            zoomLevel: typeof p.zoomLevel === 'number' ? p.zoomLevel : 1,
            createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
          });
        }
        if (validated.length === 0) return { ok: false, reason: 'empty' };

        let next: SelectionPreset[];
        let importedCount: number;
        if (mode === 'replace') {
          next = validated;
          importedCount = validated.length;
        } else {
          const existingIds = new Set(presets.map((p) => p.id));
          const newOnes = validated.filter((p) => !existingIds.has(p.id));
          importedCount = newOnes.length;
          next = [...newOnes, ...presets];
        }
        persistPresets(next);
        return { ok: true, imported: importedCount, total: validated.length, stored: next.length };
      } catch {
        return { ok: false, reason: 'error' };
      }
    },
    [presets, persistPresets]
  );

  const setPlayheadTime = useCallback((time: number | null) => {
    setPlayheadTimeState(time);
  }, []);

  const seekToTime = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, time));
      setPlayheadTimeState(clamped);
      return clamped;
    },
    [totalDuration]
  );

  const restoreState = useCallback(
    (state: {
      regions?: SelectionRegion[];
      regionEffectChains?: Record<string, RegionEffectChain>;
      zoomLevel?: number;
      scrollOffset?: number;
      playheadTime?: number | null;
      activeRegionId?: string | null;
    }) => {
      if (state.regions && Array.isArray(state.regions)) setRegions(state.regions);
      if (state.regionEffectChains && typeof state.regionEffectChains === 'object') {
        setRegionEffectChains(state.regionEffectChains);
      }
      if (typeof state.zoomLevel === 'number') setZoomLevel(state.zoomLevel);
      if (typeof state.scrollOffset === 'number') setScrollOffset(state.scrollOffset);
      if (state.playheadTime !== undefined) setPlayheadTimeState(state.playheadTime);
      if (state.activeRegionId !== undefined) setActiveRegionIdState(state.activeRegionId);
    },
    []
  );

  const grabNoiseSample = useCallback((): { startTime: number; endTime: number; duration: number } | null => {
    if (!activeRegion) return null;
    const sample = {
      startTime: activeRegion.startTime,
      endTime: activeRegion.endTime,
      duration: activeRegion.duration,
    };
    setNoiseSample(sample);
    return sample;
  }, [activeRegion]);

  return {
    regions,
    activeRegion,
    activeRegionId: activeRegionIdState,
    setActiveRegionId,
    isLooping,
    toggleLoop,
    zoomLevel,
    scrollOffset: clampedOffset,
    visibleRange,
    setScrollOffset,
    scrollToPercent,
    zoomIn,
    zoomOut,
    resetZoom,
    updateZoom,
    freqZoomRange,
    setFreqZoomRange,
    playheadTime,
    setPlayheadTime,
    seekToTime,
    noiseSample,
    grabNoiseSample,
    clearNoiseSample: () => setNoiseSample(null),
    setRegionFromDrag,
    updateRegionHandle,
    selectAllDetections,
    clearRegions,
    goToNextRegion,
    goToPrevRegion,
    reorderRegions,
    splitRegion,
    duplicateRegion,
    regionEffectChains,
    addEffectToChain,
    removeEffectFromChain,
    reorderChainEffect,
    updateChainEffectIntensity,
    setChainBypass,
    clearChain,
    chainPresets,
    saveChainAsPreset,
    applyChainPreset,
    applyBuiltinTemplate,
    applyTemplateEffects,
    deleteChainPreset,
    presets,
    presetsLoaded,
    saveAsPreset,
    loadPreset,
    deletePreset,
    importSinglePreset,
    exportPresetsJSON,
    importPresetsJSON,
    restoreState,
  };
}
