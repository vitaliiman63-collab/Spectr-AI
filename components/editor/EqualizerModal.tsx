import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { Platform as _Platform } from 'react-native';
import { View, Text, Pressable, StyleSheet, Modal, ScrollView, PanResponder, LayoutChangeEvent, TextInput } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import Svg, { Path } from 'react-native-svg';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

type EQTab = 'visual' | 'graphic';
type FreqScale = 'linear' | 'log';
type BandCount = number;

const MIN_BANDS = 4;
const MAX_BANDS = 15;

function generateBands(count: number): Band[] {
  const clamped = Math.max(MIN_BANDS, Math.min(MAX_BANDS, count));
  const minFreq = 30;
  const maxFreq = 16000;
  const logMin = Math.log10(minFreq);
  const logMax = Math.log10(maxFreq);
  const bands: Band[] = [];
  for (let i = 0; i < clamped; i++) {
    const ratio = clamped === 1 ? 0.5 : i / (clamped - 1);
    const freq = Math.round(Math.pow(10, logMin + ratio * (logMax - logMin)));
    bands.push({ freq, gain: 0, q: 1 });
  }
  return bands;
}

interface Band {
  freq: number;
  gain: number;
  q: number;
}

const DEFAULT_BANDS_8: Band[] = [
  { freq: 33, gain: 0, q: 1 },
  { freq: 80, gain: 0, q: 1 },
  { freq: 191, gain: 0, q: 1 },
  { freq: 454, gain: 0, q: 1 },
  { freq: 1100, gain: 0, q: 1 },
  { freq: 2600, gain: 0, q: 1 },
  { freq: 6100, gain: 0, q: 1 },
  { freq: 14500, gain: 0, q: 1 },
];

const DEFAULT_BANDS_10: Band[] = [
  { freq: 31, gain: 0, q: 1 },
  { freq: 62, gain: 0, q: 1 },
  { freq: 125, gain: 0, q: 1 },
  { freq: 250, gain: 0, q: 1 },
  { freq: 500, gain: 0, q: 1 },
  { freq: 1000, gain: 0, q: 1 },
  { freq: 2000, gain: 0, q: 1 },
  { freq: 4000, gain: 0, q: 1 },
  { freq: 8000, gain: 0, q: 1 },
  { freq: 16000, gain: 0, q: 1 },
];

const EQ_PRESETS_8: Record<string, number[]> = {
  presetFlat: [0, 0, 0, 0, 0, 0, 0, 0],
  presetBassBoost: [8, 6, 4, 2, 0, 0, 0, -1],
  presetVocalBoost: [-3, -1, 0, 3, 6, 5, 2, 0],
  presetBrightness: [-2, -1, 0, 0, 1, 3, 5, 6],
  presetTelephone: [-15, -10, -3, 4, 6, 3, -5, -12],
  presetPodcast: [0, -2, 0, 2, 4, 3, 2, 1],
};

const EQ_PRESETS_10: Record<string, number[]> = {
  presetFlat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  presetBassBoost: [10, 8, 6, 4, 2, 0, 0, 0, -1, -2],
  presetVocalBoost: [-3, -2, -1, 0, 3, 5, 6, 4, 2, 0],
  presetBrightness: [-2, -2, -1, 0, 0, 1, 2, 4, 5, 6],
  presetTelephone: [-15, -12, -8, -3, 4, 6, 3, -5, -10, -14],
  presetPodcast: [0, -2, -1, 0, 2, 4, 3, 2, 1, 0],
};

interface UserEQPreset {
  name: string;
  bandCount: BandCount;
  gains: number[];
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onApply: (bands: Band[]) => void;
  initialBands?: Band[];
}

const GRAPH_HEIGHT = 220;
const GRAPH_PADDING = 12;

// Графический таб: высота дорожки ползунка и отображение gain -> Y (диапазон -40..+20 дБ).
const V_TRACK_H = 170;
const vGainToY = (gain: number) => ((20 - gain) / 60) * V_TRACK_H;

const formatFreq = (f: number) => {
  if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)}kHz`;
  return `${Math.round(f)}Hz`;
};

const formatFreqShort = (f: number) => {
  if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)}k`;
  return `${Math.round(f)}`;
};

// Гладкая кривая через точки полос: Catmull-Rom, переведённый в кубические Безье.
function smoothPath(points: { x: number; y: number }[], minY = GRAPH_PADDING, maxY = GRAPH_HEIGHT - GRAPH_PADDING): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const clampY = (v: number) => Math.max(minY, Math.min(maxY, v));
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function EqualizerModal({ visible, onClose, onApply, initialBands }: Props) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<EQTab>('graphic');
  const [freqScale, setFreqScale] = useState<FreqScale>('log');
  const [bandCount, setBandCount] = useState<BandCount>(8);
  const [bands, setBands] = useState<Band[]>(initialBands || generateBands(8));
  const [selectedPreset, setSelectedPreset] = useState<string>('presetFlat');
  const [presetOpen, setPresetOpen] = useState(false);
  const [graphWidth, setGraphWidth] = useState(320);
  const [abMode, setAbMode] = useState<'A' | 'B'>('B');
  const [userPresets, setUserPresets] = useState<UserEQPreset[]>([]);
  const [importOptionsOpen, setImportOptionsOpen] = useState(false);
  const [notice, setNotice] = useState<{ title: string; msg: string } | null>(null);
  const [savingUserPreset, setSavingUserPreset] = useState(false);
  const [userPresetName, setUserPresetName] = useState('');

  useEffect(() => {
    if (visible) {
      setAbMode('B');
    }
  }, [visible]);

  const applyBandCount = (count: number) => {
    const clamped = Math.max(MIN_BANDS, Math.min(MAX_BANDS, count));
    setBandCount(clamped);
    setBands(generateBands(clamped));
    setSelectedPreset('presetFlat');
  };

  const applyPreset = (name: string) => {
    const src = bandCount <= 8 ? EQ_PRESETS_8 : EQ_PRESETS_10;
    const gains = src[name];
    if (!gains) return;
    setBands((prev) => prev.map((b, i) => {
      if (prev.length === gains.length) return { ...b, gain: gains[i] ?? 0 };
      const srcIdx = Math.round((i / Math.max(1, prev.length - 1)) * (gains.length - 1));
      return { ...b, gain: gains[Math.max(0, Math.min(gains.length - 1, srcIdx))] ?? 0 };
    }));
    setSelectedPreset(name);
    setPresetOpen(false);
  };

  const applyUserPreset = (preset: UserEQPreset) => {
    if (preset.bandCount !== bandCount) {
      applyBandCount(preset.bandCount);
    }
    setBands((prev) => {
      const target = preset.bandCount === 8 ? [...DEFAULT_BANDS_8] : [...DEFAULT_BANDS_10];
      return target.map((b, i) => ({ ...b, gain: preset.gains[i] ?? 0 }));
    });
    setSelectedPreset(preset.name);
    setPresetOpen(false);
  };

  const setFlat = () => {
    setBands((prev) => prev.map((b) => ({ ...b, gain: 0 })));
    setSelectedPreset('presetFlat');
  };

  const updateBandGain = (idx: number, gain: number) => {
    const clamped = Math.max(-40, Math.min(20, gain));
    setBands((prev) => prev.map((b, i) => (i === idx ? { ...b, gain: clamped } : b)));
  };

  const handleApply = () => {
    // If in A (original) mode, apply flat
    if (abMode === 'A') {
      onApply(bands.map((b) => ({ ...b, gain: 0 })));
    } else {
      onApply(bands);
    }
    onClose();
  };

  const handleGraphLayout = (e: LayoutChangeEvent) => {
    setGraphWidth(e.nativeEvent.layout.width);
  };

  const gainToY = (gain: number) => {
    const range = 60;
    const normalized = (20 - gain) / range;
    return GRAPH_PADDING + normalized * (GRAPH_HEIGHT - GRAPH_PADDING * 2);
  };

  const freqToX = (freq: number) => {
    if (freqScale === 'log') {
      const logMin = Math.log10(20);
      const logMax = Math.log10(20000);
      const logF = Math.log10(Math.max(20, freq));
      return GRAPH_PADDING + ((logF - logMin) / (logMax - logMin)) * (graphWidth - GRAPH_PADDING * 2);
    }
    return GRAPH_PADDING + (freq / 20000) * (graphWidth - GRAPH_PADDING * 2);
  };

  const gridLines = [-40, -20, 0, 20];
  const freqGridLog = [50, 100, 500, 1000, 5000, 10000, 20000];

  const bandPoints = bands.map((b) => ({ x: freqToX(b.freq), y: gainToY(b.gain) }));
  const curvePath = useMemo(
    () => smoothPath(bandPoints),
    [bands, graphWidth, freqScale]
  );
  const areaPath = useMemo(() => {
    if (bandPoints.length < 2) return '';
    const last = bandPoints[bandPoints.length - 1];
    const first = bandPoints[0];
    return `${curvePath} L ${last.x.toFixed(1)} ${GRAPH_HEIGHT - GRAPH_PADDING} L ${first.x.toFixed(1)} ${GRAPH_HEIGHT - GRAPH_PADDING} Z`;
  }, [curvePath, bands, graphWidth, freqScale]);

  // Графический таб: огибающая поверх вертикальных ползунков.
  const envZeroY = vGainToY(0);
  const envPoints = bands.map((b, i) => ({
    x: bandCount > 10 ? i * 42 + 20 : (i + 0.5) * (graphWidth / bandCount),
    y: vGainToY(abMode === 'A' ? 0 : b.gain),
  }));
  const envPath = useMemo(
    () => smoothPath(envPoints, 0, V_TRACK_H),
    [bands, graphWidth, bandCount, abMode]
  );

  const handleExport = async () => {
    const totalPresets = Object.keys(bandCount === 8 ? EQ_PRESETS_8 : EQ_PRESETS_10).length + userPresets.length;
    if (totalPresets === 0) {
      setNotice({ title: t('eqExt.exportEmptyTitle'), msg: t('eqExt.exportEmptyMsg') });
      return;
    }
    try {
      const payload = {
        version: 1,
        app: 'SpectrAI',
        type: 'eq_presets',
        exportedAt: new Date().toISOString(),
        bandCount,
        presets: [
          ...userPresets,
          ...Object.entries(bandCount === 8 ? EQ_PRESETS_8 : EQ_PRESETS_10).map(([name, gains]) => ({
            name: `builtin_${name}`,
            bandCount,
            gains,
          })),
        ],
      };
      const json = JSON.stringify(payload, null, 2);
      const fileUri = `${FileSystem.documentDirectory}spectrai_eq_${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(fileUri, json, { encoding: FileSystem.EncodingType.UTF8 });
      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) {
        setNotice({ title: t('eqExt.exportEmptyTitle'), msg: t('eqExt.exportEmptyMsg') });
        return;
      }
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/json',
        dialogTitle: 'SpectrAI EQ Presets',
      });
      setNotice({ title: t('eqExt.exportOkTitle'), msg: t('eqExt.exportOkMsg', { count: payload.presets.length }) });
    } catch {
      setNotice({ title: t('eqExt.importFailTitle'), msg: t('eqExt.importFailMsg') });
    }
  };

  const runImport = async (mode: 'merge' | 'replace') => {
    setImportOptionsOpen(false);
    try {
      const pickResult = await DocumentPicker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true,
      });
      if (pickResult.canceled || !pickResult.assets || pickResult.assets.length === 0) return;
      const file = pickResult.assets[0];
      const content = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      let parsed: any;
      try {
        parsed = JSON.parse(content);
      } catch {
        setNotice({ title: t('eqExt.importFailTitle'), msg: t('eqExt.importFailMsg') });
        return;
      }
      if (!parsed || !Array.isArray(parsed.presets)) {
        setNotice({ title: t('eqExt.importFailTitle'), msg: t('eqExt.importFailMsg') });
        return;
      }
      const validated: UserEQPreset[] = [];
      for (const p of parsed.presets) {
        if (!p || !p.name || !Array.isArray(p.gains)) continue;
        const bc = p.bandCount === 10 ? 10 : 8;
        if (p.gains.length !== bc) continue;
        if (!p.gains.every((g: any) => typeof g === 'number')) continue;
        validated.push({ name: String(p.name), bandCount: bc as BandCount, gains: p.gains });
      }
      if (validated.length === 0) {
        setNotice({ title: t('eqExt.importFailTitle'), msg: t('eqExt.importFailMsg') });
        return;
      }
      let next: UserEQPreset[];
      let added: number;
      if (mode === 'replace') {
        next = validated;
        added = validated.length;
      } else {
        const existingNames = new Set(userPresets.map((p) => p.name));
        const newOnes = validated.filter((p) => !existingNames.has(p.name));
        added = newOnes.length;
        next = [...newOnes, ...userPresets];
      }
      setUserPresets(next);
      setNotice({
        title: t('eqExt.importOkTitle'),
        msg: t('eqExt.importOkMsg', { added, total: validated.length }),
      });
    } catch {
      setNotice({ title: t('eqExt.importFailTitle'), msg: t('eqExt.importFailMsg') });
    }
  };

  const saveUserPreset = () => {
    const trimmed = userPresetName.trim();
    if (!trimmed) return;
    const preset: UserEQPreset = {
      name: trimmed,
      bandCount,
      gains: bands.map((b) => b.gain),
    };
    setUserPresets([preset, ...userPresets.filter((p) => p.name !== trimmed)]);
    setSavingUserPreset(false);
    setUserPresetName('');
  };

  // Web Audio API BiquadFilter A/B preview
  const audioCtxRef = useRef<any>(null);
  const previewSourceRef = useRef<any>(null);
  const previewFiltersRef = useRef<any[]>([]);

  const buildFilterChain = useCallback((activeBands: Band[]) => {
    if (typeof window === 'undefined') return null;
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      try { audioCtxRef.current = new AudioCtx(); } catch { return null; }
    }
    const ctx = audioCtxRef.current;
    // Cleanup previous filters
    previewFiltersRef.current.forEach((f) => { try { f.disconnect(); } catch {} });
    previewFiltersRef.current = [];
    // Build new filter chain
    const filters = activeBands.map((band, i) => {
      const filter = ctx.createBiquadFilter();
      if (i === 0) filter.type = 'lowshelf';
      else if (i === activeBands.length - 1) filter.type = 'highshelf';
      else filter.type = 'peaking';
      filter.frequency.value = band.freq;
      filter.Q.value = band.q;
      filter.gain.value = band.gain;
      return filter;
    });
    previewFiltersRef.current = filters;
    return filters;
  }, []);

  useEffect(() => {
    return () => {
      previewFiltersRef.current.forEach((f) => { try { f.disconnect(); } catch {} });
      if (audioCtxRef.current) { try { audioCtxRef.current.close(); } catch {} }
    };
  }, []);

  const toggleAB = () => {
    const nextMode = abMode === 'A' ? 'B' : 'A';
    setAbMode(nextMode);
    // In B mode, build real Web Audio filter chain for preview
    if (nextMode === 'B') {
      buildFilterChain(bands);
    } else {
      // A mode: flatten all filters (0 dB)
      buildFilterChain(bands.map((b) => ({ ...b, gain: 0 })));
    }
  };

  const currentPresetsMap = bandCount === 8 ? EQ_PRESETS_8 : EQ_PRESETS_10;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={8} style={styles.backBtn}>
              <MaterialIcons name="chevron-left" size={22} color={colors.accentPrimary} />
              <Text style={styles.backText}>{t('eq.back')}</Text>
            </Pressable>
            <Text style={styles.title}>{t('eq.title')}</Text>
            <Pressable onPress={handleApply} hitSlop={8} style={styles.applyBtn}>
              <Text style={styles.applyText}>{t('eq.apply')}</Text>
            </Pressable>
          </View>
          <View style={styles.headerDivider} />

          {/* A/B + Import/Export + Bands toolbar */}
          <View style={styles.subToolbar}>
            <Pressable
              style={[styles.abBtn, abMode === 'A' ? styles.abBtnA : styles.abBtnB]}
              onPress={toggleAB}
            >
              <MaterialIcons name={abMode === 'A' ? 'volume-off' : 'volume-up'} size={14} color="#FFF" />
              <Text style={styles.abBtnText}>
                {abMode === 'A' ? t('eqExt.abOriginal') : t('eqExt.abProcessed')}
              </Text>
            </Pressable>
            <View style={styles.bandsSwitchBtn}>
              <MaterialIcons name="tune" size={14} color="#FFF" />
              <Text style={styles.bandsSwitchText}>{t('eqExt.bandsRangeLabel', { count: bandCount })}</Text>
            </View>
            <View style={{ flex: 1 }} />
            <Pressable style={styles.miniBtn} onPress={handleExport}>
              <MaterialIcons name="upload" size={13} color="#FFF" />
              <Text style={styles.miniBtnText}>{t('eqExt.exportBtn')}</Text>
            </Pressable>
            <Pressable style={styles.miniBtn} onPress={() => setImportOptionsOpen(true)}>
              <MaterialIcons name="download" size={13} color="#FFF" />
              <Text style={styles.miniBtnText}>{t('eqExt.importBtn')}</Text>
            </Pressable>
          </View>

          <View style={styles.tabs}>
            {(['visual', 'graphic'] as EQTab[]).map((tk) => (
              <Pressable key={tk} style={[styles.tab, tab === tk && styles.tabActive]} onPress={() => setTab(tk)}>
                <Text style={[styles.tabText, tab === tk && styles.tabTextActive]}>
                  {t(`eq.tab${tk.charAt(0).toUpperCase() + tk.slice(1)}`)}
                </Text>
              </Pressable>
            ))}
          </View>

          <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: spacing.md }} showsVerticalScrollIndicator={false}>
            {tab === 'visual' ? (
              <>
                <View style={styles.scaleRow}>
                  <Text style={styles.scaleLabel}>{t('eq.freqScale')}</Text>
                  <Pressable style={styles.radioRow} onPress={() => setFreqScale('linear')}>
                    <View style={[styles.radio, freqScale === 'linear' && styles.radioActive]}>
                      {freqScale === 'linear' ? <View style={styles.radioDot} /> : null}
                    </View>
                    <Text style={styles.radioLabel}>{t('eq.scaleLinear')}</Text>
                  </Pressable>
                  <Pressable style={styles.radioRow} onPress={() => setFreqScale('log')}>
                    <View style={[styles.radio, freqScale === 'log' && styles.radioActive]}>
                      {freqScale === 'log' ? <View style={styles.radioDot} /> : null}
                    </View>
                    <Text style={styles.radioLabel}>{t('eq.scaleLog')}</Text>
                  </Pressable>
                </View>

                <View style={styles.graphWrap} onLayout={handleGraphLayout}>
                  {gridLines.map((gain) => (
                    <View key={`h-${gain}`} style={[styles.gridLine, { top: gainToY(gain), left: GRAPH_PADDING, right: GRAPH_PADDING }]} />
                  ))}
                  {gridLines.map((gain) => (
                    <Text key={`lbl-${gain}`} style={[styles.dbLabel, { top: gainToY(gain) - 8 }]}>
                      {gain > 0 ? `+${gain}` : gain}{gain === 0 ? 'dB' : ''}
                    </Text>
                  ))}
                  {freqGridLog.map((f) => (
                    <View key={`v-${f}`} style={[styles.vGridLine, { left: freqToX(f), top: GRAPH_PADDING, bottom: GRAPH_PADDING + 20 }]} />
                  ))}
                  <Svg
                    width={graphWidth}
                    height={GRAPH_HEIGHT}
                    style={styles.eqSvg}
                  >
                    <Path
                      d={`M ${GRAPH_PADDING} ${gainToY(0)} L ${graphWidth - GRAPH_PADDING} ${gainToY(0)}`}
                      stroke="rgba(255,255,255,0.35)"
                      strokeWidth={1}
                      fill="none"
                    />
                    <Path
                      d={areaPath}
                      fill={abMode === 'A' ? 'rgba(136,136,136,0.10)' : 'rgba(240,208,48,0.12)'}
                    />
                    <Path
                      d={curvePath}
                      stroke={abMode === 'A' ? '#888888' : '#F0D030'}
                      strokeWidth={2.5}
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                  {bands.map((band, i) => (
                    <BandPoint
                      key={`pt-${i}`}
                      x={freqToX(band.freq)}
                      y={gainToY(band.gain)}
                      color={abMode === 'A' ? '#9BA4AD' : '#F0D030'}
                      onDrag={(dy) => {
                        const dbDelta = -(dy / (GRAPH_HEIGHT - GRAPH_PADDING * 2)) * 60;
                        updateBandGain(i, band.gain + dbDelta);
                      }}
                    />
                  ))}
                  {freqGridLog.map((f) => (
                    <Text key={`fl-${f}`} style={[styles.freqLabelX, { left: freqToX(f) - 20 }]}>
                      {formatFreqShort(f)}
                    </Text>
                  ))}
                  <Text style={styles.hzUnit}>{freqScale === 'log' ? 'Hz (log)' : 'Hz'}</Text>
                </View>
              </>
            ) : (
              <>
                <View style={styles.bandsRow}>
                  <Text style={styles.bandsLabel}>{t('eq.numBands')}</Text>
                  <Pressable style={styles.bandsBtn} onPress={() => applyBandCount(bandCount - 1)}>
                    <Text style={styles.bandsBtnText}>−</Text>
                  </Pressable>
                  <View style={styles.bandsCountBox}>
                    <Text style={styles.bandsCountText}>{bandCount}</Text>
                  </View>
                  <Pressable style={styles.bandsBtn} onPress={() => applyBandCount(bandCount + 1)}>
                    <Text style={styles.bandsBtnText}>+</Text>
                  </Pressable>
                  <Text style={styles.bandsRangeHint}>({MIN_BANDS}-{MAX_BANDS})</Text>
                </View>

                {bandCount > 10 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.graphicScrollWrap}
                    contentContainerStyle={{ paddingHorizontal: spacing.md }}
                  >
                    <View style={{ flexDirection: 'row', gap: 2, paddingVertical: 12, position: 'relative' }}>
                      <Svg
                        width={bandCount * 42 - 2}
                        height={V_TRACK_H}
                        style={[styles.graphicSvg, { top: 12 }]}
                      >
                        <Path
                          d={`M 0 ${envZeroY.toFixed(1)} L ${(bandCount * 42 - 2).toFixed(1)} ${envZeroY.toFixed(1)}`}
                          stroke="rgba(255,255,255,0.3)"
                          strokeWidth={1}
                          fill="none"
                        />
                        <Path
                          d={envPath}
                          stroke={abMode === 'A' ? '#8A949E' : '#F0D030'}
                          strokeWidth={2}
                          fill="none"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                      {bands.map((band, i) => (
                        <VerticalBandSlider
                          key={`slider-${i}-${bandCount}`}
                          gain={abMode === 'A' ? 0 : band.gain}
                          freq={band.freq}
                          fixedWidth={40}
                          onChange={(g) => updateBandGain(i, g)}
                          disabled={abMode === 'A'}
                        />
                      ))}
                    </View>
                  </ScrollView>
                ) : (
                  <View style={styles.graphicWrap} onLayout={handleGraphLayout}>
                    <Svg width={graphWidth} height={V_TRACK_H} style={styles.graphicSvg}>
                      <Path
                        d={`M 0 ${envZeroY.toFixed(1)} L ${graphWidth.toFixed(1)} ${envZeroY.toFixed(1)}`}
                        stroke="rgba(255,255,255,0.3)"
                        strokeWidth={1}
                        fill="none"
                      />
                      <Path
                        d={envPath}
                        stroke={abMode === 'A' ? '#8A949E' : '#F0D030'}
                        strokeWidth={2}
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                    <View style={styles.graphicRow}>
                      {bands.map((band, i) => (
                        <VerticalBandSlider
                          key={`slider-${i}-${bandCount}`}
                          gain={abMode === 'A' ? 0 : band.gain}
                          freq={band.freq}
                          onChange={(g) => updateBandGain(i, g)}
                          disabled={abMode === 'A'}
                        />
                      ))}
                    </View>
                  </View>
                )}
              </>
            )}

            {/* Preset section */}
            <View style={styles.presetSection}>
              <View style={styles.presetHeaderRow}>
                <Text style={styles.presetLabel}>{t('eq.presetLabel')}</Text>
                {!savingUserPreset ? (
                  <Pressable style={styles.saveUserBtn} onPress={() => setSavingUserPreset(true)}>
                    <MaterialIcons name="bookmark-add" size={11} color="#FFF" />
                    <Text style={styles.saveUserBtnText}>{t('editor.savePreset')}</Text>
                  </Pressable>
                ) : null}
              </View>

              {savingUserPreset ? (
                <View style={styles.saveUserRow}>
                  <TextInput
                    style={styles.saveUserInput}
                    value={userPresetName}
                    onChangeText={setUserPresetName}
                    placeholder={t('editor.presetNamePlaceholder')}
                    placeholderTextColor="rgba(255,255,255,0.4)"
                    autoFocus
                    onSubmitEditing={saveUserPreset}
                    returnKeyType="done"
                  />
                  <Pressable style={styles.saveUserBtn} onPress={saveUserPreset}>
                    <MaterialIcons name="check" size={13} color="#FFF" />
                  </Pressable>
                  <Pressable style={styles.saveUserBtn} onPress={() => { setSavingUserPreset(false); setUserPresetName(''); }}>
                    <MaterialIcons name="close" size={13} color="#FFF" />
                  </Pressable>
                </View>
              ) : null}

              <Pressable style={styles.presetDropdown} onPress={() => setPresetOpen(!presetOpen)}>
                <Text style={styles.presetDropdownText}>
                  {selectedPreset ? (currentPresetsMap[selectedPreset] ? t(`eq.${selectedPreset}`) : selectedPreset) : t('eq.selectPreset')}
                </Text>
                <MaterialIcons name={presetOpen ? 'arrow-drop-up' : 'arrow-drop-down'} size={20} color={colors.textSecondary} />
              </Pressable>
              {presetOpen ? (
                <View style={styles.presetList}>
                  {Object.keys(currentPresetsMap).map((key) => (
                    <Pressable
                      key={key}
                      style={[styles.presetItem, selectedPreset === key && styles.presetItemActive]}
                      onPress={() => applyPreset(key)}
                    >
                      <Text style={[styles.presetItemText, selectedPreset === key && styles.presetItemTextActive]}>
                        {t(`eq.${key}`)}
                      </Text>
                    </Pressable>
                  ))}
                  {userPresets.length > 0 ? (
                    <>
                      <View style={styles.presetDivider} />
                      {userPresets.map((up) => (
                        <Pressable
                          key={up.name}
                          style={[styles.presetItem, selectedPreset === up.name && styles.presetItemActive]}
                          onPress={() => applyUserPreset(up)}
                        >
                          <MaterialIcons name="person" size={12} color={selectedPreset === up.name ? colors.background : '#FFF'} />
                          <Text style={[styles.presetItemText, selectedPreset === up.name && styles.presetItemTextActive, { marginLeft: 6 }]}>
                            {up.name} · {up.bandCount}b
                          </Text>
                        </Pressable>
                      ))}
                    </>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View style={styles.bottomActions}>
              <Pressable style={styles.bottomBtn}>
                <Text style={styles.bottomBtnText}>{t('eq.settings')}</Text>
              </Pressable>
              <Pressable style={styles.bottomBtn} onPress={setFlat}>
                <Text style={styles.bottomBtnText}>{t('eq.setFlat')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>

      {/* Import options modal */}
      <Modal visible={importOptionsOpen} transparent animationType="fade" onRequestClose={() => setImportOptionsOpen(false)}>
        <Pressable style={styles.dialogOverlay} onPress={() => setImportOptionsOpen(false)}>
          <Pressable style={styles.dialogCard} onPress={() => {}}>
            <Text style={styles.dialogTitle}>{t('eqExt.importOptTitle')}</Text>
            <Text style={styles.dialogMsg}>{t('eqExt.importOptMsg')}</Text>
            <View style={styles.dialogActions}>
              <Pressable style={styles.dialogBtn} onPress={() => setImportOptionsOpen(false)}>
                <Text style={styles.dialogBtnText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable style={[styles.dialogBtn, styles.dialogBtnPrimary]} onPress={() => runImport('merge')}>
                <Text style={[styles.dialogBtnText, { color: colors.background }]}>{t('eqExt.importMergeBtn')}</Text>
              </Pressable>
              <Pressable style={[styles.dialogBtn, styles.dialogBtnDanger]} onPress={() => runImport('replace')}>
                <Text style={[styles.dialogBtnText, { color: colors.background }]}>{t('eqExt.importReplaceBtn')}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Notice modal */}
      {notice ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setNotice(null)}>
          <Pressable style={styles.dialogOverlay} onPress={() => setNotice(null)}>
            <Pressable style={styles.dialogCard} onPress={() => {}}>
              <Text style={styles.dialogTitle}>{notice.title}</Text>
              <Text style={styles.dialogMsg}>{notice.msg}</Text>
              <View style={styles.dialogActions}>
                <Pressable style={[styles.dialogBtn, styles.dialogBtnPrimary]} onPress={() => setNotice(null)}>
                  <Text style={[styles.dialogBtnText, { color: colors.background }]}>{t('common.ok')}</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </Modal>
  );
}

function BandPoint({ x, y, color, onDrag }: { x: number; y: number; color?: string; onDrag: (dy: number) => void }) {
  const lastY = useRef(0);
  // PanResponder создаётся один раз, поэтому колбэк держим в ref — иначе он запоминает
  // стартовое gain=0 и ручка «дёргается», возвращаясь к нулю.
  const onDragRef = useRef(onDrag);
  onDragRef.current = onDrag;
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        lastY.current = 0;
      },
      onPanResponderMove: (_, gs) => {
        const delta = gs.dy - lastY.current;
        lastY.current = gs.dy;
        onDragRef.current(delta);
      },
    })
  ).current;

  return (
    <View
      {...responder.panHandlers}
      hitSlop={10}
      style={[styles.bandPoint, { left: x - 7, top: y - 7, backgroundColor: color || '#F0D030' }]}
    />
  );
}

function VerticalBandSlider({
  gain,
  freq,
  onChange,
  disabled,
  fixedWidth,
}: {
  gain: number;
  freq: number;
  onChange: (g: number) => void;
  disabled?: boolean;
  fixedWidth?: number;
}) {
  const lastY = useRef(0);
  // PanResponder создаётся один раз: актуальные gain/onChange/disabled держим в ref,
  // иначе замыкание запоминает стартовый gain=0 и ползунок «дёргается» у нулевой точки.
  const gainRef = useRef(gain);
  gainRef.current = gain;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const disabledRef = useRef(disabled);
  disabledRef.current = !!disabled;

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderGrant: () => {
        lastY.current = 0;
      },
      onPanResponderMove: (_, gs) => {
        if (disabledRef.current) return;
        const delta = gs.dy - lastY.current;
        lastY.current = gs.dy;
        const dbDelta = -(delta / V_TRACK_H) * 60;
        onChangeRef.current(Math.max(-40, Math.min(20, gainRef.current + dbDelta)));
      },
    })
  ).current;

  const thumbY = vGainToY(gain);
  const zeroY = vGainToY(0);
  const barTop = Math.min(zeroY, thumbY);
  const barHeight = Math.max(Math.abs(thumbY - zeroY), 2);
  const accent = gain >= 0 ? '#F0D030' : '#58A6FF';

  return (
    <View style={[styles.vSliderCol, fixedWidth ? { width: fixedWidth } : null, disabled && { opacity: 0.5 }]}>
      <View style={styles.vSliderTrackWrap} {...responder.panHandlers}>
        <View style={styles.vSliderTrack} />
        <View
          style={[
            styles.vSliderBar,
            { top: barTop, height: barHeight, backgroundColor: accent },
          ]}
        />
        <View
          style={[
            styles.vSliderThumb,
            { top: thumbY - 9, backgroundColor: accent },
          ]}
        >
          <View style={styles.vThumbGrip} />
        </View>
      </View>
      <Text style={styles.vSliderFreq} numberOfLines={1}>
        {formatFreqShort(freq)}
      </Text>
      <Text style={styles.vSliderDb}>
        {gain > 0 ? '+' : ''}{Math.round(gain)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  container: {
    backgroundColor: '#0F1620',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    maxHeight: '94%',
    minHeight: '80%',
    borderTopWidth: 1,
    borderTopColor: colors.accentPrimary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    justifyContent: 'space-between',
  },
  backBtn: { flexDirection: 'row', alignItems: 'center' },
  backText: { color: colors.accentPrimary, fontSize: 15, fontWeight: '500' },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: '700' },
  applyBtn: { paddingHorizontal: 8 },
  applyText: { color: colors.accentPrimary, fontSize: 15, fontWeight: '600' },
  headerDivider: { height: 2, backgroundColor: colors.accentPrimary },
  subToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    gap: 6,
    backgroundColor: '#131C24',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  abBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  abBtnA: { backgroundColor: '#888', borderWidth: 1, borderColor: '#AAA' },
  abBtnB: { backgroundColor: colors.signalActive },
  abBtnText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  bandsSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    backgroundColor: colors.accentPrimary,
  },
  bandsSwitchText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: '#3A4954',
  },
  miniBtnText: { color: '#FFF', fontSize: 10, fontWeight: '700' },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 2,
    backgroundColor: '#0F1620',
  },
  tab: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#4A5964', borderRadius: 4 },
  tabActive: { backgroundColor: '#F5F5F5' },
  tabText: { color: '#D0D0D0', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#0D1117' },
  body: { flex: 1 },
  scaleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    gap: 16,
  },
  scaleLabel: { color: colors.textPrimary, fontSize: 14 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#B0B0B0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: colors.accentPrimary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accentPrimary },
  radioLabel: { color: colors.textPrimary, fontSize: 14 },
  graphWrap: {
    marginHorizontal: spacing.md,
    height: GRAPH_HEIGHT,
    backgroundColor: '#1B2836',
    borderRadius: 4,
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.2)',
  },
  gridLine: { position: 'absolute', height: 1, backgroundColor: 'rgba(255,255,255,0.25)' },
  vGridLine: { position: 'absolute', width: 1, backgroundColor: 'rgba(255,255,255,0.15)' },
  dbLabel: { position: 'absolute', left: 4, color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  bandPoint: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#F0D030',
    borderWidth: 2,
    borderColor: '#101820',
    shadowColor: '#F0D030',
    shadowOpacity: 0.55,
    shadowRadius: 5,
    elevation: 4,
  },
  eqSvg: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  freqLabelX: {
    position: 'absolute',
    bottom: 4,
    color: '#FFFFFF',
    fontSize: 10,
    textAlign: 'center',
    width: 40,
    fontWeight: '500',
  },
  hzUnit: { position: 'absolute', bottom: 4, right: 4, color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  bandsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 12,
  },
  bandsLabel: { color: colors.textPrimary, fontSize: 14 },
  bandsBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#4A5964',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bandsBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  bandsCountBox: {
    minWidth: 50,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#FFF',
    alignItems: 'center',
  },
  bandsCountText: { color: '#FFF', fontSize: 16, fontWeight: '600' },
  slidersRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    backgroundColor: '#131C24',
    marginHorizontal: spacing.md,
    borderRadius: 4,
    paddingVertical: 12,
  },
  slidersRowScroll: {
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  slidersRowScrollWrap: {
    backgroundColor: '#131C24',
    marginHorizontal: spacing.md,
    borderRadius: 4,
  },
  bandsRangeHint: {
    color: '#8B9AA5',
    fontSize: 10,
    fontFamily: 'monospace',
    marginLeft: 6,
  },
  vSliderCol: { alignItems: 'center', gap: 3, flex: 1 },
  vSliderTrackWrap: { width: 34, height: V_TRACK_H, alignItems: 'center', justifyContent: 'flex-start', position: 'relative' },
  vSliderTrack: { position: 'absolute', width: 2, height: '100%', backgroundColor: 'rgba(255,255,255,0.10)', left: '50%', marginLeft: -1 },
  vSliderBar: { position: 'absolute', width: 6, left: '50%', marginLeft: -3, borderRadius: 3 },
  vSliderThumb: {
    position: 'absolute',
    width: 30,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#F0D030',
    borderWidth: 2,
    borderColor: '#101820',
    shadowColor: '#F0D030',
    shadowOpacity: 0.55,
    shadowRadius: 5,
    elevation: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vThumbGrip: { width: 12, height: 2, borderRadius: 1, backgroundColor: 'rgba(16,24,32,0.85)' },
  vSliderFreq: { color: '#9BA4AD', fontSize: 9, fontWeight: '700' },
  vSliderDb: { color: '#FFFFFF', fontSize: 9, fontWeight: '600', fontFamily: 'monospace' },
  graphicWrap: {
    backgroundColor: '#131C24',
    borderRadius: 4,
    marginHorizontal: spacing.md,
    position: 'relative',
    overflow: 'hidden',
  },
  graphicRow: {
    flexDirection: 'row',
    paddingVertical: 12,
    alignItems: 'flex-start',
  },
  graphicSvg: { position: 'absolute', left: 0, top: 12 },
  graphicScrollWrap: {
    backgroundColor: '#131C24',
    marginHorizontal: spacing.md,
    borderRadius: 4,
  },
  presetSection: { marginTop: 20, paddingHorizontal: spacing.md, gap: 6 },
  presetHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  presetLabel: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  saveUserBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: '#3A4954',
  },
  saveUserBtnText: { color: '#FFF', fontSize: 10, fontWeight: '700' },
  saveUserRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  saveUserInput: {
    flex: 1,
    backgroundColor: '#4A5964',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#FFF',
    fontSize: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.accentPrimary,
  },
  presetDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#4A5964',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.3)',
  },
  presetDropdownText: { color: '#FFF', fontSize: 14 },
  presetList: { backgroundColor: '#4A5964', borderRadius: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  presetItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  presetItemActive: { backgroundColor: colors.accentPrimary },
  presetItemText: { color: '#FFF', fontSize: 13 },
  presetItemTextActive: { color: colors.background, fontWeight: '600' },
  presetDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 2 },
  bottomActions: { flexDirection: 'row', paddingHorizontal: spacing.md, paddingTop: 14, gap: 8 },
  bottomBtn: { flex: 1, paddingVertical: 12, backgroundColor: '#4A5964', alignItems: 'center', borderRadius: 4 },
  bottomBtnText: { color: '#D0D0D0', fontSize: 14, fontWeight: '600' },
  paramBandRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: 8, gap: 10 },
  paramBandLabel: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accentPrimary, alignItems: 'center', justifyContent: 'center' },
  paramBandNum: { color: colors.background, fontSize: 11, fontWeight: '700' },
  paramBandInfo: { flex: 1, gap: 4 },
  paramFreqText: { color: '#FFF', fontSize: 12, fontWeight: '600', fontFamily: 'monospace' },
  paramSliderTrack: { height: 8, backgroundColor: '#4A5964', borderRadius: 4, position: 'relative', overflow: 'hidden' },
  paramSliderCenter: { position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.4)' },
  paramSliderFill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.accentPrimary },
  paramValues: { flexDirection: 'row', justifyContent: 'space-between' },
  paramValue: { color: '#D0D0D0', fontSize: 10, fontFamily: 'monospace' },
  orderHint: { color: '#D0D0D0', fontSize: 11, fontStyle: 'italic', textAlign: 'center', paddingVertical: 8, paddingHorizontal: spacing.md },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 10,
  },
  dialogTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  dialogMsg: { color: colors.textSecondary, fontSize: 12 },
  dialogActions: { flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  dialogBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    minWidth: 80,
  },
  dialogBtnPrimary: { backgroundColor: colors.accentPrimary },
  dialogBtnDanger: { backgroundColor: colors.aiHighConfidence },
  dialogBtnText: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
});
