
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useServerOptional } from '@/contexts/ServerContext';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { WaveformTimeline } from '@/components/editor/WaveformTimeline';
import { getWaveLevels, saveWaveLevels } from '@/hooks/useAudioRecorder';
import { applyGainWav, normalizeWav, reverseWav, fadeInOutWav, changeSpeedWav, analyzeWavSpectrum, ensureWavUri } from '@/services/audio-tools';
import { enhanceWavUri } from '@/services/audio-enhance';
import { diagLog } from '@/services/diagnostics';
import { AICleanPanel } from '@/components/editor/AICleanPanel';
import { EffectsShutter } from '@/components/editor/EffectsShutter';
import { RegionEffectsPanel, REGION_EFFECTS_LIST } from '@/components/editor/RegionEffectsPanel';
import { QRSyncModal } from '@/components/editor/QRSyncModal';
import { EqualizerModal } from '@/components/editor/EqualizerModal';
import { LevelsMenu, LEVELS_TOOLS } from '@/components/editor/LevelsMenu';
import { useAudioEditor } from '@/hooks/useAudioEditor';
import { useAudioPlayer } from '@/hooks/useAudioPlayer';
import { useTabState } from '@/hooks/useTabState';
import { useAutosave } from '@/hooks/useAutosave';
import { useTimeline, MOCK_MARKERS, ImportMode, DuplicateOffset, DuplicateChainMode, SelectionPreset } from '@/hooks/useTimeline';
import { useChainTemplates } from '@/hooks/useChainTemplates';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAlert } from '@/template';
import { useLanguage } from '@/hooks/useLanguage';

interface OpenFile {
  id: string;
  title: string;
  duration: number;
  isDirty: boolean;
}

type CutRange = { startMs: number; endMs: number };
const insideCutMs = (cuts: CutRange[], tMs: number) => cuts.some((c) => tMs >= c.startMs && tMs < c.endMs);
const jumpOutMs = (cuts: CutRange[], tMs: number) => {
  let r = tMs;
  for (const c of cuts) {
    if (r >= c.startMs && r < c.endMs) r = c.endMs + 20;
  }
  return r;
};
const rawToVirtualMs = (cuts: CutRange[], tMs: number) => {
  let v = tMs;
  for (const c of cuts) {
    if (tMs >= c.endMs) v -= c.endMs - c.startMs;
    else if (tMs > c.startMs) v -= tMs - c.startMs;
  }
  return v;
};
const virtualToRawMs = (cuts: CutRange[], vMs: number) => {
  let r = vMs;
  for (const c of cuts) {
    if (r >= c.startMs) r += c.endMs - c.startMs;
  }
  return r;
};
const totalCutMs = (cuts: CutRange[]) => cuts.reduce((s, c) => s + (c.endMs - c.startMs), 0);

export default function EditorScreen() {
  // Жест «назад» от края экрана на редакторе не нужен: он конфликтует с тачами по волне и ползункам.
  <Stack.Screen options={{ gestureEnabled: false }} />
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showAlert } = useAlert();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{
    id?: string;
    title?: string;
    duration?: string;
    detections?: string;
    preset?: string;
  }>();
  const sessionTitle = params.title || 'Session_2026-05-28_01';
  const [sessionDuration, setSessionDuration] = useState<number>(params.duration ? parseInt(params.duration, 10) : 120);

  // ===== Виртуальный монтаж (вырезание как в WavePad) =====
  const [cutRanges, setCutRanges] = useState<CutRange[]>([]);
  const cutUndoRef = useRef<{ cuts: CutRange[]; regions: unknown[]; chains: unknown; activeRegionId: string | null }[]>([]);
  const cutRedoRef = useRef<{ cuts: CutRange[]; regions: unknown[]; chains: unknown; activeRegionId: string | null }[]>([]);
  const virtualDuration = Math.max(0.1, sessionDuration - totalCutMs(cutRanges) / 1000);

  const {
    aiState,
    isProcessing,
    processProgress,
    processWav,
    rateSatisfaction,
    updatePreference,
    toggleAutoMode,
  } = useAudioEditor();

  const timeline = useTimeline(virtualDuration);
  const chainTemplates = useChainTemplates();

  const [openFiles, setOpenFiles] = useState<OpenFile[]>([
    { id: params.id || 'file_1', title: sessionTitle, duration: sessionDuration, isDirty: false },
  ]);
  const [activeFileId, setActiveFileId] = useState<string>(openFiles[0].id);

  // Real audio player via expo-av (falls back gracefully if no URI)
  const audioSourceUri = (params as any).audioUri as string | undefined;
  // WAV после «Очистить звук»: новый uri + пересчитанная волна подхватываются сразу.
  const [enhancedUri, setEnhancedUri] = useState<string | null>(null);
  const activeAudioUri = enhancedUri ?? audioSourceUri;

  // Реальные уровни записи (из движка) для волны таймлайна вместо демо-данных.
  const [realWaveData, setRealWaveData] = useState<number[] | null>(null);
  const [spectrumData, setSpectrumData] = useState<number[][] | null>(null);
  const [shutterSide, setShutterSide] = useState<'right' | 'left'>('right');
  useEffect(() => {
    let cancelled = false;
    if (!activeAudioUri) {
      setRealWaveData(null);
      return;
    }
    getWaveLevels(activeAudioUri).then((levels) => {
      if (!cancelled && levels && levels.length >= 10) {
        setRealWaveData(levels);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAudioUri]);
  // Честная спектрограмма из PCM: WAV напрямую, m4a/AAC — через нативный декодер.
  useEffect(() => {
    let cancelled = false;
    if (!activeAudioUri) {
      setSpectrumData(null);
      return;
    }
    const run = async () => {
      try {
        const wavUri = await ensureWavUri(activeAudioUri);
        const res = await analyzeWavSpectrum(wavUri, 72);
        if (!cancelled) setSpectrumData(res.data);
        if (!cancelled) {
          let mx = 0;
          for (const col of res.data) for (const v of col) if (v > mx) mx = v;
          diagLog('fx', `spec:done cols:${res.data.length} max:${mx.toFixed(2)}`);
        }
      } catch (e) {
        if (!cancelled) setSpectrumData(null);
        diagLog('fx', `spectrumFail:${e instanceof Error ? e.message.slice(0, 60) : 'unknown'}`);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [activeAudioUri]);
  const audioPlayer = useAudioPlayer(activeAudioUri || null);
  // Сторона шторки эффектов (правша — справа, левша — слева), читаем при каждом входе.
  useEffect(() => {
    AsyncStorage.getItem('@spectrai_shutter_side')
      .then((v) => {
        if (v === 'left' || v === 'right') setShutterSide(v);
      })
      .catch(() => {});
  }, []);

  // Волна с уже вырезанными фрагментами: строится из уровней записи.
  const virtualWaveData = useMemo(() => {
    if (!realWaveData || realWaveData.length < 10) return realWaveData;
    if (cutRanges.length === 0) return realWaveData;
    const n = realWaveData.length;
    const durMs = sessionDuration * 1000;
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const tMs = ((i + 0.5) / n) * durMs;
      let inside = false;
      for (const c of cutRanges) {
        if (tMs >= c.startMs && tMs < c.endMs) { inside = true; break; }
      }
      if (!inside) out.push(realWaveData[i]);
    }
    return out.length >= 10 ? out : realWaveData;
  }, [realWaveData, cutRanges, sessionDuration]);

  // AI-детекции пересчитываются в смонтированное время.
  const markerTimes = useMemo(
    () => MOCK_MARKERS.map((m) => rawToVirtualMs(cutRanges, m.timeSeconds * 1000) / 1000),
    [cutRanges]
  );

  // Per-tab state persistence
  const tabState = useTabState(activeFileId);

  const [selectedMarker, setSelectedMarker] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeTab, setActiveTabState] = useState<'ai' | 'effects'>('ai');
  // Автосохранение вкладки: последняя активная вкладка редактора восстанавливается при запуске
  const switchTab = useCallback((tab: 'ai' | 'effects') => {
    setActiveTabState(tab);
    AsyncStorage.setItem('@spectrai_editor_tab', tab).catch(() => {});
  }, []);
  useEffect(() => {
    AsyncStorage.getItem('@spectrai_editor_tab')
      .then((v) => { if (v === 'ai' || v === 'effects') setActiveTabState(v); })
      .catch(() => {});
  }, []);
  const [qrVisible, setQrVisible] = useState(false);
  const [playheadTime, setPlayheadTime] = useState<number | null>(null);
  const [eqVisible, setEqVisible] = useState(false);
  const [levelsVisible, setLevelsVisible] = useState(false);
  const [importedTitle, setImportedTitle] = useState<string | null>(null);
  const [stateRestoredVisible, setStateRestoredVisible] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const server = useServerOptional();

  const performAutosave = useCallback(() => {
    setOpenFiles((prev) => prev.map((f) => ({ ...f, isDirty: false })));
    // Persist current tab timeline state
    if (activeFileId) {
      tabState.persist({
        regions: timeline.regions,
        zoomLevel: timeline.zoomLevel,
        scrollOffset: timeline.scrollOffset,
        playheadTime,
        regionEffectChains: timeline.regionEffectChains,
        activeRegionId: timeline.activeRegionId,
        cutRanges,
      });
    }
  }, [activeFileId, tabState, timeline, playheadTime, cutRanges]);
  const autosave = useAutosave(performAutosave, true);

  const {
    regions,
    activeRegion,
    isLooping,
    regionEffectChains,
    presets,
    chainPresets,
    freqZoomRange,
    setFreqZoomRange,
    noiseSample,
    grabNoiseSample,
    seekToTime,
    addEffectToChain,
    removeEffectFromChain,
    reorderChainEffect,
    updateChainEffectIntensity,
    setChainBypass,
    reorderRegions,
    splitRegion,
    duplicateRegion,
    saveAsPreset,
    loadPreset,
    deletePreset,
    importSinglePreset,
    exportPresetsJSON,
    importPresetsJSON,
    saveChainAsPreset,
    applyChainPreset,
    applyBuiltinTemplate,
    applyTemplateEffects,
    deleteChainPreset,
    goToNextRegion,
    goToPrevRegion,
  } = timeline;

  // Sync real audio player position → playhead (виртуальное время) + перескок вырезанных кусков
  const jumpRef = useRef(0);
  useEffect(() => {
    if (audioPlayer.isLoaded && audioPlayer.isPlaying) {
      const rawMs = audioPlayer.positionMs;
      const hit = cutRanges.find((c) => rawMs >= c.startMs && rawMs < c.endMs - 15);
      if (hit) {
        const now = Date.now();
        if (now - jumpRef.current > 250) {
          jumpRef.current = now;
          audioPlayer.seek(hit.endMs + 20);
        }
        return;
      }
      setPlayheadTime(Math.max(0, Math.min(virtualDuration, rawToVirtualMs(cutRanges, rawMs) / 1000)));
      if (!isPlaying) setIsPlaying(true);
    } else if (audioPlayer.isLoaded && !audioPlayer.isPlaying && isPlaying) {
      setIsPlaying(false);
    }
  }, [audioPlayer.isLoaded, audioPlayer.isPlaying, audioPlayer.positionMs, cutRanges, virtualDuration, isPlaying]);

  // Fallback playback timer for simulation mode (no real audio)
  useEffect(() => {
    if (audioPlayer.isLoaded) return; // real audio driving playhead
    if (!isPlaying || isLooping) return;
    const interval = setInterval(() => {
      setPlayheadTime((prev) => {
        const next = (prev ?? 0) + 0.1;
        if (next >= sessionDuration) {
          setIsPlaying(false);
          return sessionDuration;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, isLooping, sessionDuration, audioPlayer.isLoaded]);

  // Restore per-tab state when switching tabs
  useEffect(() => {
    if (!tabState.isRestored || !tabState.state) return;
    const s = tabState.state;
    if (s.savedAt > 0) {
      timeline.restoreState({
        regions: s.regions,
        regionEffectChains: s.regionEffectChains,
        zoomLevel: s.zoomLevel,
        scrollOffset: s.scrollOffset,
        playheadTime: s.playheadTime,
        activeRegionId: s.activeRegionId,
        cutRanges: (s as { cutRanges?: CutRange[] }).cutRanges,
      });
      if (Array.isArray((s as { cutRanges?: CutRange[] }).cutRanges)) {
        setCutRanges((s as { cutRanges?: CutRange[] }).cutRanges as CutRange[]);
      }
      if (s.playheadTime !== null && s.playheadTime !== undefined) {
        setPlayheadTime(s.playheadTime);
      }
      setStateRestoredVisible(true);
      const timer = setTimeout(() => setStateRestoredVisible(false), 2500);
      return () => clearTimeout(timer);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabState.isRestored, activeFileId]);

  const activeRegionIndex = activeRegion ? regions.findIndex((r) => r.id === activeRegion.id) : -1;

  const doCut = (region: { startTime: number; endTime: number }) => {
    const startMs = Math.round(region.startTime * 1000);
    const endMs = Math.round(region.endTime * 1000);
    if (endMs - startMs < 150) {
      showAlert(t('editor.cutTooShortTitle'), t('editor.cutTooShortMsg'));
      return;
    }
    cutUndoRef.current.push({
      cuts: JSON.parse(JSON.stringify(cutRanges)),
      regions: JSON.parse(JSON.stringify(regions)),
      chains: JSON.parse(JSON.stringify(regionEffectChains)),
      activeRegionId: timeline.activeRegionId,
    });
    const sorted: CutRange[] = [...cutRanges, { startMs, endMs }].sort((a, b) => a.startMs - b.startMs);
    const merged: CutRange[] = [];
    for (const c of sorted) {
      const last = merged[merged.length - 1];
      if (last && c.startMs <= last.endMs + 20) last.endMs = Math.max(last.endMs, c.endMs);
      else merged.push({ startMs: c.startMs, endMs: c.endMs });
    }
    const durRawMs = sessionDuration * 1000;
    const newTotalMs = durRawMs - totalCutMs(merged);
    const remapped: unknown[] = [];
    let newActiveId: string | null = null;
    const prevRegions = regions as Array<{ id: string; startPercent: number; endPercent: number }>;
    for (const r of prevRegions) {
      const rsMs = r.startPercent * durRawMs;
      const reMs = r.endPercent * durRawMs;
      if (rsMs >= startMs - 20 && reMs <= endMs + 20) continue; // целиком вырезан — убираем
      const nvS = Math.max(0, Math.min(newTotalMs, rawToVirtualMs(merged, rsMs)));
      const nvE = Math.max(0, Math.min(newTotalMs, rawToVirtualMs(merged, reMs)));
      const clampedS = nvS;
      const clampedE = Math.max(nvE, clampedS + 50);
      if (clampedE - clampedS < 50) continue;
      const region: Record<string, unknown> = {
        ...(r as Record<string, unknown>),
        startPercent: clampedS / newTotalMs,
        endPercent: clampedE / newTotalMs,
        startTime: clampedS / 1000,
        endTime: clampedE / 1000,
        duration: (clampedE - clampedS) / 1000,
      };
      remapped.push(region);
      if (r.id === timeline.activeRegionId) newActiveId = r.id;
    }
    if (!newActiveId) newActiveId = (remapped[0] as { id?: string } | undefined)?.id ?? null;
    setCutRanges(merged);
    timeline.restoreState({
      regions: remapped as never,
      activeRegionId: newActiveId,
    });
    setUndoStack((prev) => [...prev, 'cut']);
    setRedoStack([]);
    const rawPos = audioPlayer.positionMs;
    const rawOut = insideCutMs(merged, rawPos) ? jumpOutMs(merged, rawPos) : rawPos;
    if (rawOut !== rawPos && audioPlayer.isLoaded) audioPlayer.seek(rawOut);
    setPlayheadTime(Math.max(0, Math.min(newTotalMs / 1000, rawToVirtualMs(merged, rawOut) / 1000)));
    showAlert(
      t('editor.cutAppliedTitle'),
      t('editor.cutAppliedMsg', { dur: ((endMs - startMs) / 1000).toFixed(1) })
    );
  };

  const handleApplyEffect = (effectId: string, effectParams?: Record<string, number>) => {
    if (effectId === 'cut') {
      if (!activeRegion) {
        showAlert(t('editor.cutNoSelTitle'), t('editor.cutNoSelMsg'));
        return;
      }
      doCut(activeRegion);
      return;
    }
    // Реальные DSP-эффекты для WAV: каждый клик — новый проход по последнему результату.
    if (effectId === 'amplify' || effectId === 'normalize' || effectId === 'reverse' || effectId === 'fade' || effectId === 'speed') {
      const src = activeAudioUri;
      if (!src) {
        showAlert(t('editor.fxNoFileTitle'), t('editor.fxNoFileMsg'));
        return;
      }
      void (async () => {
        try {
          const srcWav = await ensureWavUri(src);
          let res;
          switch (effectId) {
            case 'amplify': res = await applyGainWav(srcWav, effectParams?.gain ?? 6); break;
            case 'normalize': res = await normalizeWav(srcWav, effectParams?.target ?? -1); break;
            case 'reverse': res = await reverseWav(srcWav); break;
            case 'fade': res = await fadeInOutWav(srcWav, effectParams?.duration ?? 500, effectParams?.type ?? 2); break;
            case 'speed': res = await changeSpeedWav(srcWav, effectParams?.rate ?? 1); break;
            default: return;
          }
          setEnhancedUri(res.uri);
          await saveWaveLevels(res.uri, res.levels);
          if (effectId === 'speed') {
            const rate = Math.max(0.1, Math.min(8, effectParams?.rate ?? 1));
            const oldDurMs = sessionDuration * 1000;
            const mappedCuts: CutRange[] = cutRanges.map((c) => ({ startMs: c.startMs * rate, endMs: c.endMs * rate }));
            const newTotalMs = Math.max(150, oldDurMs * rate - totalCutMs(mappedCuts));
            const remapped = regions.map((r: { id?: string; startPercent: number; endPercent: number }) => ({
              ...(r as Record<string, unknown>),
              startTime: (r.startPercent * newTotalMs) / 1000,
              endTime: (r.endPercent * newTotalMs) / 1000,
              duration: ((r.endPercent - r.startPercent) * newTotalMs) / 1000,
            }));
            setCutRanges(mappedCuts);
            timeline.restoreState({ regions: remapped as never, activeRegionId: timeline.activeRegionId });
            setSessionDuration(Math.max(0.2, (oldDurMs * rate) / 1000));
            setPlayheadTime(Math.max(0, Math.min(newTotalMs / 1000, (playheadTime ?? 0) * rate)));
            diagLog('fx', `applied:speed rate:${rate.toFixed(2)} dur:${(oldDurMs / 1000).toFixed(1)}->${(newTotalMs / 1000).toFixed(1)}s`);
            showAlert(t('editor.fxSpeedTitle'), t('editor.fxSpeedMsg', { rate: rate.toFixed(2), dur: (newTotalMs / 1000).toFixed(1) }));
            return;
          }
          diagLog('fx', `applied:${effectId} peak:${res.peakBefore.toFixed(2)}->${res.peakAfter.toFixed(2)} clip:${res.clippedPct.toFixed(1)}%`);
          showAlert(
            t('editor.fxDoneTitle'),
            t('editor.fxDoneMsg', { db: res.gainDb.toFixed(1), peak: res.peakAfter.toFixed(2), clip: res.clippedPct.toFixed(1) })
          );
        } catch (e) {
          const reason = e instanceof Error ? e.message.slice(0, 100) : 'unknown';
          diagLog('fx', `failed:${effectId}:${reason}`, 'error');
          showAlert(t('editor.fxFailTitle'), t('editor.fxFailMsg', { reason }));
        }
      })();
      return;
    }
    setUndoStack((prev) => [...prev, effectId]);
    setRedoStack([]);
    if (regions.length > 1) {
      const total = regions.reduce((s, r) => s + r.duration, 0);
      showAlert(
        t('editor.appliedAllTitle'),
        t('editor.appliedAllMsg', { effect: t(`effects.${effectId}`), count: regions.length, total: total.toFixed(1) })
      );
    } else if (activeRegion) {
      showAlert(
        t('editor.appliedSelTitle'),
        t('editor.appliedSelMsg', {
          effect: t(`effects.${effectId}`),
          start: activeRegion.startTime.toFixed(1),
          end: activeRegion.endTime.toFixed(1),
          dur: activeRegion.duration.toFixed(1),
        })
      );
    } else {
      showAlert(t('editor.appliedAllAudioTitle'), t('editor.appliedAllAudioMsg', { effect: t(`effects.${effectId}`) }));
    }
  };

  const handleApplyAllChains = () => {
    const totalEffects = Object.values(regionEffectChains).reduce(
      (sum, c) => sum + (c.bypass ? 0 : c.effects.length),
      0
    );
    const activeRegions = Object.keys(regionEffectChains).filter(
      (k) => regionEffectChains[k].effects.length > 0 && !regionEffectChains[k].bypass
    ).length;
    if (totalEffects === 0) {
      showAlert(t('editor.noEffectsAssignedTitle'), t('editor.noEffectsAssignedMsg'));
      return;
    }
    setUndoStack((prev) => [...prev, 'apply_all_chains']);
    setRedoStack([]);
    showAlert(
      t('editor.appliedChainTitle'),
      t('editor.appliedChainMsg', { effects: totalEffects, regions: activeRegions })
    );
  };

  const handleSavePreset = (name: string) => {
    const saved = saveAsPreset(name);
    if (saved) {
      showAlert(
        t('editor.presetSavedTitle'),
        t('editor.presetSavedMsg', { name: saved.name, count: saved.regions.length })
      );
    }
  };

  const handleLoadPreset = (id: string) => {
    const p = loadPreset(id);
    if (p) {
      showAlert(t('editor.presetLoadedTitle'), t('editor.presetLoadedMsg', { count: p.regions.length }));
    }
  };

  const handleDeletePreset = (id: string) => {
    const p = presets.find((x) => x.id === id);
    showAlert(
      t('editor.deletePresetTitle'),
      t('editor.deletePresetMsg', { name: p?.name ?? '' }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => deletePreset(id) },
      ]
    );
  };

  const handleExportPresets = async () => {
    const result = await exportPresetsJSON();
    if (result.ok) {
      showAlert(t('editor.exportPresetsTitle'), t('editor.exportPresetsMsg', { count: result.count ?? 0 }));
    } else if (result.reason === 'empty') {
      showAlert(t('editor.exportNoPresetsTitle'), t('editor.exportNoPresetsMsg'));
    } else if (result.reason === 'sharing') {
      showAlert(t('editor.exportShareUnavailableTitle'), t('editor.exportShareUnavailableMsg'));
    } else {
      showAlert(t('editor.exportErrorTitle'), t('editor.exportErrorMsg'));
    }
  };

  const runImport = async (mode: ImportMode) => {
    const result = await importPresetsJSON(mode);
    if (result.ok) {
      showAlert(
        t('editor.importSuccessTitle'),
        t('editor.importSuccessMsg', { imported: result.imported, total: result.total, stored: result.stored })
      );
    } else if (result.reason === 'schema') {
      showAlert(t('editor.importErrorTitle'), t('editor.importSchemaErrorMsg'));
    } else if (result.reason === 'empty') {
      showAlert(t('editor.importErrorTitle'), t('editor.importEmptyMsg'));
    } else if (result.reason === 'cancelled') {
      // silent
    } else {
      showAlert(t('editor.importErrorTitle'), t('editor.importReadErrorMsg'));
    }
  };

  const handleImportPresets = () => {
    showAlert(t('editor.importOptionsTitle'), t('editor.importOptionsMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('editor.importMerge'), onPress: () => runImport('merge') },
      { text: t('editor.importReplace'), style: 'destructive', onPress: () => runImport('replace') },
    ]);
  };

  const handleQRImport = (preset: SelectionPreset) => {
    const imported = importSinglePreset(preset);
    showAlert(t('editor.qrImportedTitle'), t('editor.qrImportedMsg', { name: imported.name }));
  };

  const handleQRInvalid = () => {
    showAlert(t('editor.qrInvalidTitle'), t('editor.qrInvalidMsg'));
  };

  const performDuplicate = (regionId: string, mode: DuplicateOffset, chainMode: DuplicateChainMode) => {
    const idx = regions.findIndex((r) => r.id === regionId);
    const num = idx >= 0 ? idx + 1 : 1;
    const created = duplicateRegion(regionId, mode, chainMode);
    if (created) {
      const modeLabel =
        mode === 'plus1s' ? t('editor.dupOffsetPlus1') :
        mode === 'mirror' ? t('editor.dupOffsetMirror') :
        t('editor.dupOffsetEnd');
      const chainLabel = chainMode === 'copy' ? t('editor.dupChainCopy') : t('editor.dupChainEmpty');
      showAlert(
        t('editor.duplicatedTitle'),
        t('editor.duplicatedExMsg', { num, mode: modeLabel, chain: chainLabel })
      );
    }
  };

  const handleDuplicateRegion = (regionId: string) => {
    const idx = regions.findIndex((r) => r.id === regionId);
    const num = idx >= 0 ? idx + 1 : 1;
    const hasChain = (regionEffectChains[regionId]?.effects.length ?? 0) > 0;

    const askChain = (offset: DuplicateOffset) => {
      if (!hasChain) {
        performDuplicate(regionId, offset, 'empty');
        return;
      }
      showAlert(t('editor.duplicateChainModeTitle'), t('editor.duplicateChainModeMsg'), [
        { text: t('editor.dupChainEmpty'), onPress: () => performDuplicate(regionId, offset, 'empty') },
        { text: t('editor.dupChainCopy'), onPress: () => performDuplicate(regionId, offset, 'copy') },
      ]);
    };

    showAlert(t('editor.duplicateOptionsTitle', { num }), t('editor.duplicateOptionsMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('editor.dupOffsetPlus1'), onPress: () => askChain('plus1s') },
      { text: t('editor.dupOffsetMirror'), onPress: () => askChain('mirror') },
      { text: t('editor.dupOffsetEnd'), onPress: () => askChain('end') },
    ]);
  };

  const handleSplitRegion = (regionId: string) => {
    const region = regions.find((r) => r.id === regionId);
    if (!region) return;
    const idx = regions.findIndex((r) => r.id === regionId);
    const num = idx >= 0 ? idx + 1 : 1;
    const usePlayhead =
      isLooping &&
      isPlaying &&
      playheadTime !== null &&
      playheadTime > region.startTime + 0.1 &&
      playheadTime < region.endTime - 0.1;
    const splitP = usePlayhead ? playheadTime! / sessionDuration : undefined;
    const result = splitRegion(regionId, splitP);
    if (result) {
      if (usePlayhead) {
        showAlert(
          t('editor.splitAtPlayheadTitle'),
          t('editor.splitAtPlayheadMsg', { num, time: playheadTime!.toFixed(2) })
        );
      } else {
        showAlert(t('editor.splitTitle'), t('editor.splitMsg', { num }));
      }
    } else {
      showAlert(t('editor.cannotSplitTitle'), t('editor.cannotSplitMsg'));
    }
  };

  const markActiveDirty = () => {
    setOpenFiles((prev) =>
      prev.map((f) => (f.id === activeFileId ? { ...f, isDirty: true } : f))
    );
  };

  const handleApplyBuiltinTemplate = (templateId: string, regionId: string) => {
    let tpl = applyBuiltinTemplate(templateId, regionId);
    let displayName = '';
    if (tpl) {
      displayName = t(tpl.nameKey);
    } else {
      const userTpl = chainTemplates.userTemplates.find((x) => x.id === templateId);
      if (userTpl) {
        applyTemplateEffects(userTpl.effects, regionId);
        tpl = userTpl;
        displayName = userTpl.nameKey;
      }
    }
    if (tpl) {
      markActiveDirty();
      showAlert(
        t('editor.tplAppliedTitle'),
        t('editor.tplAppliedMsg', { name: displayName, count: tpl.effects.length })
      );
    }
  };

  const handleAddNewFile = () => {
    if (openFiles.length >= 5) {
      showAlert(t('editor.tabsLimitTitle'), t('editor.tabsLimitMsg'));
      return;
    }
    const num = openFiles.length + 1;
    const newFile: OpenFile = {
      id: `new_${Date.now()}`,
      title: t('editor.newTabDefault', { num }),
      duration: 60,
      isDirty: false,
    };
    setOpenFiles([...openFiles, newFile]);
    setActiveFileId(newFile.id);
    showAlert(t('editor.newTabAdded'), t('editor.newTabAddedMsg', { name: newFile.title }));
  };

  const handleCloseFile = (fileId: string) => {
    const file = openFiles.find((f) => f.id === fileId);
    if (!file) return;
    const doClose = () => {
      const remaining = openFiles.filter((f) => f.id !== fileId);
      if (remaining.length === 0) {
        router.back();
        return;
      }
      setOpenFiles(remaining);
      if (activeFileId === fileId) {
        setActiveFileId(remaining[0].id);
      }
    };
    if (file.isDirty) {
      showAlert(t('editor.closeTabTitle'), t('editor.closeTabMsg', { name: file.title }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('editor.closeTabDiscardBtn'), style: 'destructive', onPress: doClose },
      ]);
    } else {
      doClose();
    }
  };

  const handleSwitchFile = (fileId: string) => {
    if (fileId === activeFileId) return;
    setActiveFileId(fileId);
    const file = openFiles.find((f) => f.id === fileId);
    if (file) {
      showAlert(t('editor.tabSwitchedTitle'), t('editor.tabSwitchedMsg', { name: file.title }));
    }
  };

  const openFftScreen = () => {
    router.push('/frequency-analysis');
  };

  const openTemplateEditor = () => {
    router.push('/chain-template-editor');
  };

  const handleImportAudio = async () => {
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (pick.canceled || !pick.assets || pick.assets.length === 0) return;
      const file = pick.assets[0];
      const displayName = file.name || 'imported_audio';
      setImportedTitle(displayName);
      // Update active tab title
      setOpenFiles((prev) =>
        prev.map((f) => (f.id === activeFileId ? { ...f, title: displayName, isDirty: true } : f))
      );
      // Load audio via player
      if (audioPlayer.load) {
        audioPlayer.load(file.uri);
      }
      showAlert(t('editor.importAudioTitle'), t('editor.importAudioMsg', { name: displayName }));
    } catch {
      showAlert(t('editor.importAudioErrorTitle'), t('editor.importAudioErrorMsg'));
    }
  };

  const handleSaveChainPreset = (regionId: string, name: string) => {
    const saved = saveChainAsPreset(regionId, name);
    if (saved) {
      showAlert(
        t('editor.chainPresetSavedTitle'),
        t('editor.chainPresetSavedMsg', { name: saved.name, count: saved.effects.length })
      );
    }
  };

  const handleApplyChainPreset = (presetId: string, regionId: string) => {
    const preset = applyChainPreset(presetId, regionId);
    if (preset) {
      showAlert(
        t('editor.applyChainPresetTitle'),
        t('editor.applyChainPresetMsg', { name: preset.name, count: preset.effects.length })
      );
    }
  };

  const handleDeleteChainPreset = (id: string) => {
    const p = chainPresets.find((x) => x.id === id);
    showAlert(
      t('editor.deleteChainPresetTitle'),
      t('editor.deleteChainPresetMsg', { name: p?.name ?? '' }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => deleteChainPreset(id) },
      ]
    );
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
    if (last === 'cut' && cutUndoRef.current.length > 0) {
      const snap = cutUndoRef.current.pop()!;
      cutRedoRef.current.push({
        cuts: JSON.parse(JSON.stringify(cutRanges)),
        regions: JSON.parse(JSON.stringify(regions)),
        chains: JSON.parse(JSON.stringify(regionEffectChains)),
        activeRegionId: timeline.activeRegionId,
      });
      setCutRanges(snap.cuts);
      timeline.restoreState({
        regions: snap.regions as never,
        regionEffectChains: snap.chains as never,
        activeRegionId: snap.activeRegionId,
      });
      setPlayheadTime(null);
      showAlert(t('editor.cutUndoneTitle'), t('editor.cutUndoneMsg'));
    }
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const last = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, last]);
    if (last === 'cut' && cutRedoRef.current.length > 0) {
      const snap = cutRedoRef.current.pop()!;
      cutUndoRef.current.push({
        cuts: JSON.parse(JSON.stringify(cutRanges)),
        regions: JSON.parse(JSON.stringify(regions)),
        chains: JSON.parse(JSON.stringify(regionEffectChains)),
        activeRegionId: timeline.activeRegionId,
      });
      setCutRanges(snap.cuts);
      timeline.restoreState({
        regions: snap.regions as never,
        regionEffectChains: snap.chains as never,
        activeRegionId: snap.activeRegionId,
      });
      setPlayheadTime(null);
    }
  };

  const handleTapSeek = (time: number) => {
    const rawMs = Math.max(0, virtualToRawMs(cutRanges, time * 1000));
    setPlayheadTime(time);
    seekToTime(time);
    // Seek real audio if loaded
    if (audioPlayer.isLoaded) {
      audioPlayer.seek(rawMs);
    }
  };

  const handleNudge = (sec: number) => {
    const base = playheadTime ?? 0;
    const v = Math.max(0, Math.min(virtualDuration, base + sec));
    handleTapSeek(v);
  };

  const handleJumpStart = () => {
    handleTapSeek(0);
  };

  const handleTogglePlay = () => {
    const next = !isPlaying;
    setIsPlaying(next);
    if (audioPlayer.isLoaded) {
      if (next) audioPlayer.play();
      else audioPlayer.pause();
    } else if (audioSourceUri) {
      // Если первая загрузка не удалась — пробуем ещё раз и запускаем звук
      audioPlayer.load(audioSourceUri).then(() => {
        if (next && audioPlayer.isLoaded) audioPlayer.play();
      });
    }
  };

  const handleGrabNoise = () => {
    const sample = grabNoiseSample();
    if (sample) {
      showAlert(
        t('levels.noiseSampleGrabbed'),
        t('levels.noiseSampleGrabbedMsg', { dur: sample.duration.toFixed(1) })
      );
    } else {
      showAlert(t('levels.noiseSampleNone'), t('levels.noiseSampleNoneMsg'));
    }
  };

  const handleApplyLevelsTool = (toolId: string) => {
    const tool = LEVELS_TOOLS.find((tl) => tl.id === toolId);
    if (!tool) return;
    setUndoStack((prev) => [...prev, `levels_${toolId}`]);
    setRedoStack([]);
    if (activeRegion) {
      showAlert(
        t('levels.toolApplied', { tool: t(tool.labelKey) }),
        t('levels.toolAppliedRegion', { dur: activeRegion.duration.toFixed(1) })
      );
    } else {
      showAlert(
        t('levels.toolApplied', { tool: t(tool.labelKey) }),
        t('levels.toolAppliedMsg')
      );
    }
  };

  const handleApplyEQ = (bands: any[]) => {
    setUndoStack((prev) => [...prev, 'eq_apply']);
    setRedoStack([]);
    showAlert(
      t('eq.appliedTitle'),
      t('eq.appliedMsg', { bands: bands.length })
    );
  };

  const handleExport = () => {
    router.push({
      pathname: '/export',
      params: {
        id: params.id || 'new',
        title: sessionTitle,
        duration: sessionDuration.toString(),
        detections: params.detections || '0',
        preset: params.preset || 'Custom',
      },
    });
  };

  const handleAIProcess = async (profileId?: string) => {
    const src = enhancedUri ?? audioSourceUri;
    if (isProcessing) return;
    if (!src) return;
    setUndoStack((prev) => [...prev, 'ai_clean']);
    setRedoStack([]);
    const res = await processWav(src);
    if (res) {
      setEnhancedUri(res.uri);
      await saveWaveLevels(res.uri, res.levels);
      showAlert(t('ai.doneTitle'), t('ai.doneMsg', { db: res.removedDb.toFixed(1) }));
    } else {
      showAlert(t('ai.wavOnlyTitle'), t('ai.failedMsg'));
    }
  };

  const handleSelectAllDetections = () => {
    timeline.selectAllDetections(2);
    showAlert(t('editor.allDetectedTitle'), t('editor.allDetectedMsg', { count: MOCK_MARKERS.length }));
  };

  const handleToggleLoop = () => {
    if (!activeRegion) {
      showAlert(t('editor.noSelTitle'), t('editor.noSelMsg'));
      return;
    }
    timeline.toggleLoop();
  };

  const activeChain = activeRegion ? regionEffectChains[activeRegion.id] : undefined;
  const activeChainCount = activeChain && !activeChain.bypass ? activeChain.effects.length : 0;
  const firstChainEffect = activeChain?.effects[0];
  const firstChainMeta = firstChainEffect
    ? REGION_EFFECTS_LIST.find((e) => e.id === firstChainEffect.effectId)
    : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>{t('editor.title')}</Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {sessionTitle}
          </Text>
        </View>
        <View style={styles.autosaveIndicator}>
          <MaterialIcons
            name={autosave.lastSavedAt ? 'cloud-done' : 'cloud-off'}
            size={11}
            color={autosave.lastSavedAt ? colors.signalActive : colors.textMuted}
          />
          <Text style={styles.autosaveText} numberOfLines={1}>{autosave.getRelativeLabel(t)}</Text>
        </View>
        {server && server.config ? (
          <View style={[styles.latencyBadge, { borderColor: server.isConnected ? colors.signalActive : colors.aiHighConfidence }]}>
            <MaterialIcons
              name={server.isConnected ? 'wifi' : 'wifi-off'}
              size={10}
              color={server.isConnected ? colors.signalActive : colors.aiHighConfidence}
            />
            <Text style={[styles.latencyText, { color: server.isConnected ? colors.signalActive : colors.aiHighConfidence }]}>
              {server.isConnected && server.latency !== null
                ? t('editor.latencyLabel', { ms: server.latency })
                : t('editor.latencyOffline')}
            </Text>
          </View>
        ) : null}
        {stateRestoredVisible ? (
          <View style={styles.restoredBadge}>
            <MaterialIcons name="restore" size={10} color={colors.accentPrimary} />
            <Text style={styles.restoredText}>{t('editor.stateRestoredBadge')}</Text>
          </View>
        ) : null}
        {isPlaying ? (
          <View style={styles.playingBadge}>
            <View style={styles.playingDot} />
            <Text style={styles.playingText}>{t('editor.playingBadge')}</Text>
          </View>
        ) : null}
        <Pressable onPress={handleExport} style={styles.exportHeaderBtn}>
          <MaterialIcons name="ios-share" size={16} color={colors.accentPrimary} />
          <Text style={styles.exportHeaderText}>{t('editor.export')}</Text>
        </Pressable>
      </View>

      {/* WavePad-style secondary tab bar */}
      <View style={styles.wpTabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.wpTabsScroll}>
          {[
            { key: 'home', label: t('editor.wpHome'), icon: 'home' as const, active: true },
            { key: 'edit', label: t('editor.wpEdit'), icon: 'edit' as const, onPress: () => switchTab('effects') },
            { key: 'levels', label: t('editor.wpLevels'), icon: 'tune' as const, onPress: () => setLevelsVisible(true) },
            { key: 'effects', label: t('editor.wpEffects'), icon: 'auto-awesome' as const, onPress: () => switchTab('effects') },
            { key: 'tools', label: t('editor.wpTools'), icon: 'build' as const, onPress: () => switchTab('ai') },
          ].map((tab) => (
            <Pressable
              key={tab.key}
              style={[styles.wpTab, tab.active && styles.wpTabActive]}
              onPress={tab.onPress}
            >
              <MaterialIcons name={tab.icon} size={12} color={tab.active ? colors.textPrimary : colors.textSecondary} />
              <Text style={[styles.wpTabText, tab.active && styles.wpTabTextActive]}>{tab.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* File tab strip (WavePad style) - functional */}
      <View style={styles.fileTabStrip}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fileTabsScroll}>
          {openFiles.map((file) => {
            const isActive = file.id === activeFileId;
            return (
              <Pressable
                key={file.id}
                style={[isActive ? styles.fileTabActiveFull : styles.fileTabInactive]}
                onPress={() => handleSwitchFile(file.id)}
              >
                {file.isDirty ? (
                  <View style={[styles.dirtyDot, { backgroundColor: isActive ? colors.background : colors.aiHighConfidence }]} />
                ) : null}
                <Text
                  style={isActive ? styles.fileTabActiveText : styles.fileTabInactiveText}
                  numberOfLines={1}
                >
                  {file.isDirty ? '*' : ''}{file.title}
                </Text>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    handleCloseFile(file.id);
                  }}
                  hitSlop={6}
                  style={styles.fileTabCloseBtn}
                >
                  <MaterialIcons name="close" size={11} color={isActive ? colors.background : colors.textSecondary} />
                </Pressable>
              </Pressable>
            );
          })}
          <Pressable style={styles.fileTabAdd} hitSlop={4} onPress={handleAddNewFile}>
            <MaterialIcons name="add" size={14} color={colors.textSecondary} />
          </Pressable>
        </ScrollView>
      </View>

      {/* Tools bar: FFT, Templates, Levels, EQ, Save */}
      <View style={styles.toolsBar}>
        <Text style={styles.toolsBarLabel}>{t('editor.toolsBarLabel')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolsBarScroll}>
          <Pressable onPress={openFftScreen} style={styles.toolIconBtn}>
            <MaterialIcons name="graphic-eq" size={13} color="#F0D030" />
            <Text style={[styles.toolIconText, { color: '#F0D030' }]}>{t('editor.fftTitleShort')}</Text>
          </Pressable>
          <Pressable onPress={openTemplateEditor} style={styles.toolIconBtn}>
            <MaterialIcons name="folder-special" size={13} color="#A371F7" />
            <Text style={[styles.toolIconText, { color: '#A371F7' }]}>{t('editor.tplTitleShort')}</Text>
          </Pressable>
          <Pressable onPress={() => setLevelsVisible(true)} style={styles.toolIconBtn}>
            <MaterialIcons name="tune" size={13} color={colors.aiDetection} />
            <Text style={[styles.toolIconText, { color: colors.aiDetection }]}>{t('editor.levelsTitleShort')}</Text>
          </Pressable>
          <Pressable onPress={() => setEqVisible(true)} style={styles.toolIconBtn}>
            <MaterialIcons name="equalizer" size={13} color={colors.signalActive} />
            <Text style={[styles.toolIconText, { color: colors.signalActive }]}>{t('editor.eqTitleShort')}</Text>
          </Pressable>
          <Pressable onPress={autosave.triggerSave} style={styles.toolIconBtn}>
            <MaterialIcons name="save" size={13} color={colors.textPrimary} />
            <Text style={styles.toolIconText}>{t('editor.manualSaveBtn')}</Text>
          </Pressable>
          <Pressable onPress={handleImportAudio} style={styles.toolIconBtn}>
            <MaterialIcons name="file-upload" size={13} color={colors.accentPrimary} />
            <Text style={[styles.toolIconText, { color: colors.accentPrimary }]}>{t('editor.importAudioBtn')}</Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* Top action bar - AI/Effects/Prev/Next */}
      <View style={styles.topActionsBar}>
        <Pressable
          style={[styles.topActionBtn, activeTab === 'ai' && styles.topActionBtnActive]}
          onPress={() => switchTab('ai')}
        >
          <MaterialIcons name="psychology" size={14} color={activeTab === 'ai' ? colors.background : colors.accentPrimary} />
          <Text style={[styles.topActionText, activeTab === 'ai' && { color: colors.background }]}>
            {t('editor.aiCleanShort')}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.topActionBtn, activeTab === 'effects' && styles.topActionBtnActive]}
          onPress={() => switchTab('effects')}
        >
          <MaterialIcons name="tune" size={14} color={activeTab === 'effects' ? colors.background : colors.accentPrimary} />
          <Text style={[styles.topActionText, activeTab === 'effects' && { color: colors.background }]}>
            {t('editor.effectsShort')}
          </Text>
        </Pressable>
        <View style={styles.topActionDivider} />
        <Pressable
          style={[styles.topNavBtn, regions.length < 2 && styles.topNavBtnDisabled]}
          onPress={goToPrevRegion}
          disabled={regions.length < 2}
        >
          <MaterialIcons
            name="skip-previous"
            size={18}
            color={regions.length > 1 ? colors.textPrimary : colors.textMuted}
          />
        </Pressable>
        <View style={styles.topRegionCounter}>
          <Text style={styles.topRegionCounterText}>
            {activeRegionIndex >= 0 ? activeRegionIndex + 1 : 0}/{regions.length}
          </Text>
        </View>
        <Pressable
          style={[styles.topNavBtn, regions.length < 2 && styles.topNavBtnDisabled]}
          onPress={goToNextRegion}
          disabled={regions.length < 2}
        >
          <MaterialIcons
            name="skip-next"
            size={18}
            color={regions.length > 1 ? colors.textPrimary : colors.textMuted}
          />
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!audioSourceUri || audioPlayer.error ? (
          <View style={styles.audioHintBanner}>
            <MaterialIcons name="info-outline" size={12} color={colors.accentPrimary} />
            <Text style={styles.audioHintText}>
              {audioPlayer.error ? t('editor.audioLoadErrorHint') : t('editor.audioMissingHint')}
            </Text>
            {audioPlayer.error && audioSourceUri ? (
              <Pressable onPress={() => audioPlayer.load(audioSourceUri)} hitSlop={6}>
                <Text style={styles.audioHintRetry}>{t('common.retry')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <WaveformTimeline
          selectedMarker={selectedMarker}
          onSelectMarker={setSelectedMarker}
          totalDuration={virtualDuration}
          waveData={virtualWaveData ?? undefined}
          markerTimes={markerTimes}
          regions={regions}
          activeRegionId={timeline.activeRegionId}
          onSetActiveRegion={timeline.setActiveRegionId}
          onDragCreate={timeline.setRegionFromDrag}
          onUpdateHandle={timeline.updateRegionHandle}
          isLooping={isLooping}
          isPlayheadActive={isLooping && isPlaying}
          zoomLevel={timeline.zoomLevel}
          scrollOffset={timeline.scrollOffset}
          onZoom={timeline.updateZoom}
          onScrollOffset={timeline.setScrollOffset}
          onScrollToPercent={timeline.scrollToPercent}
          onZoomIn={timeline.zoomIn}
          onZoomOut={timeline.zoomOut}
          onResetZoom={timeline.resetZoom}
          onPlayheadTimeUpdate={setPlayheadTime}
          onTapSeek={handleTapSeek}
          manualPlayheadTime={playheadTime}
          freqZoomRange={freqZoomRange}
          onFreqZoomChange={setFreqZoomRange}
          spectrumData={spectrumData ?? undefined}
        />

        <View style={styles.paddedGroup}>
          <View style={styles.smartBar}>
            <Pressable style={styles.smartBtn} onPress={handleSelectAllDetections}>
              <MaterialIcons name="filter-tilt-shift" size={14} color={colors.aiDetection} />
              <Text style={styles.smartBtnText}>{t('editor.selectAll')}</Text>
              <View style={styles.smartBadge}>
                <Text style={styles.smartBadgeText}>{MOCK_MARKERS.length}</Text>
              </View>
            </Pressable>
            {regions.length > 0 ? (
              <Pressable style={styles.smartBtnSecondary} onPress={timeline.clearRegions}>
                <MaterialIcons name="clear-all" size={14} color={colors.textSecondary} />
                <Text style={styles.smartBtnSecondaryText}>{t('editor.clear')}</Text>
              </Pressable>
            ) : null}
          </View>

          {activeRegion ? (
            <View style={styles.selectionActions}>
              <View style={styles.selectionInfoRow}>
                <View style={styles.selectionInfo}>
                  <MaterialIcons name="crop" size={14} color={colors.accentPrimary} />
                  <Text style={styles.selectionInfoText}>
                    {regions.length > 1
                      ? t('editor.regionsTotal', {
                          count: regions.length,
                          total: regions.reduce((s, r) => s + r.duration, 0).toFixed(1),
                        })
                      : t('editor.selected', { duration: activeRegion.duration.toFixed(1) })}
                  </Text>
                </View>
                {regions.length > 1 ? (
                  <View style={styles.navButtons}>
                    <Pressable style={styles.navBtn} onPress={goToPrevRegion} hitSlop={6}>
                      <MaterialIcons name="chevron-left" size={20} color={colors.textPrimary} />
                    </Pressable>
                    <View style={styles.navIndicator}>
                      <Text style={styles.navIndicatorText}>
                        {activeRegionIndex >= 0 ? activeRegionIndex + 1 : 1}/{regions.length}
                      </Text>
                    </View>
                    <Pressable style={styles.navBtn} onPress={goToNextRegion} hitSlop={6}>
                      <MaterialIcons name="chevron-right" size={20} color={colors.textPrimary} />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {activeChainCount > 0 && firstChainMeta ? (
                <View style={styles.activeEffectInfo}>
                  <MaterialIcons name="link" size={12} color={colors.accentPrimary} />
                  <Text style={styles.activeEffectText}>
                    {t(firstChainMeta.labelKey)}
                    {activeChainCount > 1 ? ` +${activeChainCount - 1}` : ''}
                  </Text>
                </View>
              ) : null}

              <View style={styles.selectionButtons}>
                <Pressable
                  style={[styles.selectionBtn, isLooping && styles.selectionBtnLoop]}
                  onPress={handleToggleLoop}
                >
                  <MaterialIcons name="loop" size={14} color={isLooping ? colors.background : colors.textPrimary} />
                  <Text style={[styles.selectionBtnText, isLooping && { color: colors.background }]}>
                    {isLooping ? t('editor.looping') : t('editor.loop')}
                  </Text>
                </Pressable>
                <Pressable style={styles.selectionBtn} onPress={() => handleDuplicateRegion(activeRegion.id)}>
                  <MaterialIcons name="content-copy" size={14} color={colors.textPrimary} />
                  <Text style={styles.selectionBtnText}>{t('editor.duplicateShort')}</Text>
                </Pressable>
                <Pressable style={styles.selectionBtn} onPress={() => handleSplitRegion(activeRegion.id)}>
                  <MaterialIcons name="call-split" size={14} color={colors.aiDetection} />
                  <Text style={styles.selectionBtnText}>{t('editor.splitShort')}</Text>
                </Pressable>
                <Pressable
                  style={[styles.selectionBtn, styles.selectionBtnPrimary]}
                  onPress={() => handleApplyEffect('isolate_selection')}
                >
                  <MaterialIcons name="crop-free" size={14} color={colors.background} />
                  <Text style={[styles.selectionBtnText, { color: colors.background }]}>{t('editor.isolate')}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {regions.length > 0 ? (
            <RegionEffectsPanel
              regions={regions}
              activeRegionId={timeline.activeRegionId}
              regionEffectChains={regionEffectChains}
              chainPresets={chainPresets}
              onSetActive={timeline.setActiveRegionId}
              onReorderRegions={reorderRegions}
              onDuplicateRegion={handleDuplicateRegion}
              onSplitRegion={handleSplitRegion}
              onAddEffect={addEffectToChain}
              onRemoveEffect={removeEffectFromChain}
              onReorderEffect={reorderChainEffect}
              onUpdateIntensity={updateChainEffectIntensity}
              onSetBypass={setChainBypass}
              onSaveChainPreset={handleSaveChainPreset}
              onApplyChainPreset={handleApplyChainPreset}
              onApplyBuiltinTemplate={handleApplyBuiltinTemplate}
              onDeleteChainPreset={handleDeleteChainPreset}
              onWarnEmptyChain={() =>
                showAlert(t('editor.noChainToSaveTitle'), t('editor.noChainToSaveMsg'))
              }
              onApplyAll={handleApplyAllChains}
            />
          ) : null}

          <View style={styles.playbackSection}>
            <View style={styles.transportGroup}>
              <Pressable style={styles.transportBtn} onPress={handleJumpStart} hitSlop={8} accessibilityLabel={t('editor.jumpStart')}>
                <MaterialIcons name="skip-previous" size={24} color={colors.textPrimary} />
              </Pressable>
              <Pressable
                style={[
                  styles.mainPlayBtn,
                  isPlaying && styles.mainPlayBtnActive,
                  isLooping && isPlaying && styles.mainPlayBtnLoop,
                ]}
                onPress={handleTogglePlay}
                hitSlop={6}
              >
                <MaterialIcons
                  name={isPlaying ? 'pause' : isLooping ? 'loop' : 'play-arrow'}
                  size={26}
                  color={colors.background}
                />
              </Pressable>
              <Pressable style={styles.stopBtnWp} onPress={() => { setIsPlaying(false); setPlayheadTime(null); if (audioPlayer.isLoaded) { audioPlayer.pause(); } }} hitSlop={8}>
                <View style={styles.stopSquare} />
              </Pressable>
              <Pressable style={styles.transportBtn} onPress={() => handleNudge(-5)} hitSlop={8} accessibilityLabel={t('editor.rew5')}>
                <MaterialIcons name="fast-rewind" size={22} color={colors.textPrimary} />
              </Pressable>
              <Pressable style={styles.transportBtn} onPress={() => handleNudge(5)} hitSlop={8} accessibilityLabel={t('editor.ff5')}>
                <MaterialIcons name="fast-forward" size={22} color={colors.textPrimary} />
              </Pressable>
            </View>
            <View style={styles.timeDisplay}>
              <Text style={styles.timeDisplayText}>{formatTransportTime(playheadTime ?? 0)}</Text>
            </View>
          </View>
          <View style={styles.transportSubRow}>
            <Pressable style={styles.subBtn} onPress={handleUndo} disabled={undoStack.length === 0}>
              <MaterialIcons name="undo" size={16} color={undoStack.length > 0 ? colors.textPrimary : colors.textMuted} />
              <Text style={[styles.subBtnText, undoStack.length === 0 && { color: colors.textMuted }]}>{t('editor.undoBtn')}</Text>
            </Pressable>
            <Pressable style={styles.subBtn} onPress={handleRedo} disabled={redoStack.length === 0}>
              <MaterialIcons name="redo" size={16} color={redoStack.length > 0 ? colors.textPrimary : colors.textMuted} />
              <Text style={[styles.subBtnText, redoStack.length === 0 && { color: colors.textMuted }]}>{t('editor.redoBtn')}</Text>
            </Pressable>
          </View>

          {activeTab === 'ai' ? (
            <View style={styles.panelHeader}>
              <MaterialIcons name="psychology" size={14} color={colors.accentPrimary} />
              <Text style={styles.panelHeaderText}>{t('editor.aiCleanTab')}</Text>
            </View>
          ) : null}

          {activeTab === 'ai' ? (
            <AICleanPanel
              aiState={aiState}
              isProcessing={isProcessing}
              processProgress={processProgress}
              onProcess={handleAIProcess}
              onRateSatisfaction={rateSatisfaction}
              onUpdatePreference={updatePreference}
              onToggleAuto={toggleAutoMode}
            />
          ) : null}
              onApplyEffect={handleApplyEffect}
              presets={presets}
              hasRegions={regions.length > 0}
              hasSelection={!!activeRegion}
              onSavePreset={handleSavePreset}
              onLoadPreset={handleLoadPreset}
              onDeletePreset={handleDeletePreset}
              onExportJson={handleExportPresets}
              onImportJson={handleImportPresets}
              onQRSync={() => setQrVisible(true)}
              onWarnNoRegions={() => showAlert(t('editor.noRegionsTitle'), t('editor.noRegionsMsg'))}
              onPreview={(effectId, _params, scope) => {
                if (previewingId === effectId) {
                  // Stop
                  setPreviewingId(null);
                  setIsPlaying(false);
                  if (audioPlayer.isLoaded) audioPlayer.pause();
                  showAlert(t('editor.previewStoppedTitle'), t('editor.previewStoppedMsg'));
                } else {
                  // Start
                  setPreviewingId(effectId);
                  const scopeLabel = scope === 'selection' ? t('editor.previewScopeSelection') : t('editor.previewScopeFull');
                  // Seek to selection start if scope=selection
                  if (scope === 'selection' && activeRegion) {
                    setPlayheadTime(activeRegion.startTime);
                    if (audioPlayer.isLoaded) audioPlayer.seek(Math.max(0, virtualToRawMs(cutRanges, activeRegion.startTime * 1000)));
                  } else {
                    setPlayheadTime(0);
                    if (audioPlayer.isLoaded) audioPlayer.seek(0);
                  }
                  setIsPlaying(true);
                  if (audioPlayer.isLoaded) audioPlayer.play();
                  showAlert(
                    t('editor.previewPlayingTitle'),
                    t('editor.previewPlayingMsg', { scope: scopeLabel, name: effectId })
                  );
                }
              }}
        </View>
      </ScrollView>

      <EffectsShutter
        onApplyEffect={handleApplyEffect}
        presets={presets}
        hasRegions={regions.length > 0}
        hasSelection={!!activeRegion}
        onSavePreset={handleSavePreset}
        onLoadPreset={handleLoadPreset}
        onDeletePreset={handleDeletePreset}
        onExportJson={handleExportPresets}
        onImportJson={handleImportPresets}
        onQRSync={() => setQrVisible(true)}
        onWarnNoRegions={() => showAlert(t('editor.noRegionsTitle'), t('editor.noRegionsMsg'))}
        onPreview={(effectId, _params, scope) => {
          if (previewingId === effectId) {
            setPreviewingId(null);
            setIsPlaying(false);
            if (audioPlayer.isLoaded) audioPlayer.pause();
            showAlert(t('editor.previewStoppedTitle'), t('editor.previewStoppedMsg'));
          } else {
            setPreviewingId(effectId);
            const scopeLabel = scope === 'selection' ? t('editor.previewScopeSelection') : t('editor.previewScopeFull');
            if (scope === 'selection' && activeRegion) {
              setPlayheadTime(activeRegion.startTime);
              if (audioPlayer.isLoaded) audioPlayer.seek(Math.max(0, virtualToRawMs(cutRanges, activeRegion.startTime * 1000)));
            } else {
              setPlayheadTime(0);
              if (audioPlayer.isLoaded) audioPlayer.seek(0);
            }
            setIsPlaying(true);
            if (audioPlayer.isLoaded) audioPlayer.play();
            showAlert(
              t('editor.previewPlayingTitle'),
              t('editor.previewPlayingMsg', { scope: scopeLabel, name: effectId })
            );
          }
        }}
        isPreviewingId={previewingId}
        side={shutterSide}
      />

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.bottomLeft}>
          <View style={styles.historyBadge}>
            <MaterialIcons name="history" size={14} color={colors.textSecondary} />
            <Text style={styles.historyText}>{t('editor.edits', { count: undoStack.length })}</Text>
          </View>
        </View>
        <Pressable style={({ pressed }) => [styles.bottomExportBtn, pressed && { opacity: 0.8 }]} onPress={handleExport}>
          <MaterialIcons name="file-download" size={18} color={colors.background} />
          <Text style={styles.bottomExportText}>{t('editor.export')}</Text>
        </Pressable>
      </View>

      <QRSyncModal
        visible={qrVisible}
        onClose={() => setQrVisible(false)}
        presets={presets}
        onImport={handleQRImport}
        onInvalid={handleQRInvalid}
      />

      <EqualizerModal
        visible={eqVisible}
        onClose={() => setEqVisible(false)}
        onApply={handleApplyEQ}
      />

      <LevelsMenu
        visible={levelsVisible}
        onClose={() => setLevelsVisible(false)}
        hasSelection={!!activeRegion}
        hasNoiseSample={!!noiseSample}
        noiseSampleDuration={noiseSample?.duration}
        onApplyTool={handleApplyLevelsTool}
        onGrabNoiseSample={handleGrabNoise}
      />
    </View>
  );
}

const formatTransportTime = (seconds: number) => {
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = s.toFixed(2).padStart(5, '0');
  return `${h}:${m.toString().padStart(2, '0')}:${sStr}`;
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    gap: spacing.sm,
  },
  backButton: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11, fontFamily: 'monospace', marginTop: 1 },
  exportHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  exportHeaderText: { color: colors.accentPrimary, fontSize: 12, fontWeight: '600' },
  levelsHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(210,153,34,0.5)',
    backgroundColor: 'rgba(210,153,34,0.08)',
  },
  levelsHeaderText: { color: colors.aiDetection, fontSize: 11, fontWeight: '700' },
  eqHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(63,185,80,0.5)',
    backgroundColor: 'rgba(63,185,80,0.08)',
  },
  eqHeaderText: { color: colors.signalActive, fontSize: 11, fontWeight: '700' },
  fftHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(240,208,48,0.5)',
    backgroundColor: 'rgba(240,208,48,0.08)',
  },
  fftHeaderText: { color: '#F0D030', fontSize: 10, fontWeight: '700' },
  tplHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(163,113,247,0.5)',
    backgroundColor: 'rgba(163,113,247,0.08)',
  },
  tplHeaderText: { color: '#A371F7', fontSize: 10, fontWeight: '700' },
  fileTabsScroll: { gap: 3, alignItems: 'center', paddingHorizontal: 2 },
  fileTabActiveFull: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.signalActive,
    borderRadius: 3,
    maxWidth: 180,
  },
  fileTabInactive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 3,
    maxWidth: 180,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  fileTabInactiveText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
    fontFamily: 'monospace',
    flexShrink: 1,
  },
  fileTabCloseBtn: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
  },
  dirtyDot: { width: 6, height: 6, borderRadius: 3 },
  topActionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    backgroundColor: '#151b23',
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  topActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.4)',
  },
  topActionBtnActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  topActionText: { color: colors.accentPrimary, fontSize: 11, fontWeight: '700' },
  topActionDivider: { width: 1, height: 22, backgroundColor: colors.surfaceBorder, marginHorizontal: 4 },
  topNavBtn: {
    width: 32,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  topNavBtnDisabled: { opacity: 0.4 },
  topRegionCounter: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.surfaceElevated,
    minWidth: 42,
    alignItems: 'center',
  },
  topRegionCounterText: {
    color: colors.accentPrimary,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 6,
  },
  panelHeaderText: { color: colors.textPrimary, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  wpTabBar: {
    backgroundColor: '#1a1f26',
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  wpTabsScroll: { gap: 2, paddingHorizontal: 4, paddingVertical: 4 },
  wpTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 3,
    backgroundColor: '#0f1319',
  },
  wpTabActive: { backgroundColor: colors.surfaceElevated },
  wpTabText: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  wpTabTextActive: { color: colors.textPrimary },
  audioHintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  audioHintText: {
    flex: 1,
    fontSize: 10,
    color: colors.textSecondary,
  },
  audioHintRetry: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.accentPrimary,
  },
  fileTabStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    paddingHorizontal: 4,
    paddingVertical: 3,
    gap: 2,
  },
  fileTabActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.signalActive,
    borderRadius: 3,
    maxWidth: 180,
  },
  fileTabActiveText: {
    color: colors.background,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    flexShrink: 1,
  },
  fileTabAdd: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 3,
    backgroundColor: colors.surfaceElevated,
  },
  scroll: { flex: 1 },
  scrollContent: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, gap: spacing.sm + 2, paddingBottom: spacing.xl },
  paddedGroup: { gap: spacing.sm + 2, paddingHorizontal: 2 },
  smartBar: { flexDirection: 'row', gap: spacing.sm },
  smartBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(210,153,34,0.4)',
  },
  smartBtnText: { color: colors.aiDetection, fontSize: 12, fontWeight: '700' },
  smartBadge: {
    backgroundColor: colors.aiDetection,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    minWidth: 18,
    alignItems: 'center',
  },
  smartBadgeText: { color: colors.background, fontSize: 10, fontWeight: '800', fontFamily: 'monospace' },
  smartBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  smartBtnSecondaryText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  playbackSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  transportGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  transportSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  subBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  subBtnText: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  stopBtnWp: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  stopSquare: {
    width: 14,
    height: 14,
    backgroundColor: colors.accentPrimary,
    borderRadius: 2,
  },
  timeDisplay: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.background,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  timeDisplayText: {
    color: colors.signalActive,
    fontSize: 14,
    fontFamily: 'monospace',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  transportBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportBtnEnabled: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  mainPlayBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accentPrimary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  mainPlayBtnActive: { backgroundColor: colors.signalActive, shadowColor: colors.signalActive },
  mainPlayBtnLoop: { backgroundColor: colors.signalActive, shadowColor: colors.signalActive, shadowOpacity: 0.6 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
  },
  tabActive: { backgroundColor: colors.surfaceElevated },
  tabText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: colors.accentPrimary },
  selectionActions: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.sm + 4,
    borderWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.25)',
    gap: spacing.sm,
  },
  selectionInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  selectionInfo: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  selectionInfoText: {
    color: colors.accentPrimary,
    fontSize: 12,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  navButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 8,
    padding: 2,
  },
  navBtn: { width: 30, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  navIndicator: { paddingHorizontal: 6, minWidth: 36, alignItems: 'center' },
  navIndicatorText: {
    color: colors.accentPrimary,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  activeEffectInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: 'rgba(88,166,255,0.08)',
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  activeEffectText: {
    color: colors.accentPrimary,
    fontSize: 10,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  selectionButtons: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  selectionBtn: {
    flex: 1,
    minWidth: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  selectionBtnPrimary: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  selectionBtnLoop: { backgroundColor: colors.signalActive, borderColor: colors.signalActive },
  selectionBtnText: { color: colors.textPrimary, fontSize: 10, fontWeight: '700' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 4,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
    backgroundColor: colors.surface,
  },
  bottomLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  historyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: colors.surfaceElevated,
  },
  historyText: { color: colors.textSecondary, fontSize: 11, fontFamily: 'monospace' },
  bottomExportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    backgroundColor: colors.accentPrimary,
  },
  bottomExportText: { color: colors.background, fontSize: 13, fontWeight: '700' },
  autosaveIndicator: {
    minWidth: 84,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  autosaveText: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  latencyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 3,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  latencyText: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  restoredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 3,
    backgroundColor: 'rgba(88,166,255,0.18)',
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  restoredText: {
    color: colors.accentPrimary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  playingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(63,185,80,0.15)',
    borderWidth: 1,
    borderColor: colors.signalActive,
  },
  playingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.signalActive,
  },
  playingText: {
    color: colors.signalActive,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  toolsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    backgroundColor: '#0F1319',
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    gap: 4,
  },
  toolsBarScroll: {
    gap: 4,
    alignItems: 'center',
    paddingRight: 8,
  },
  toolsBarLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    marginRight: 6,
  },
  toolIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  toolIconText: {
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
  },
});


