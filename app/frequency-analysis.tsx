import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Switch, PanResponder, DeviceEventEmitter } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Svg, Path, Line, Circle, Text as SvgText } from 'react-native-svg';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { computePowerSpectrum, autoBoostWav, limitPeaksWav } from '@/services/audio-tools';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';

// ---- Экран «Анализ» (этап 3 редизайна) ----
// Вместо 200 View-кубиков — сплошная кривая спектра (SVG Path с заливкой),
// честная логарифмическая ось частот 20 Гц…20 кГц и EQ-кривая поверх,
// тоже нарисованная в SVG. Данные — демо-генератор, как и раньше (реальный FFT
// по файлу появится позже); чтобы кривая не «мигала», соседние кадры сглаживаются.

interface FftPeak {
  freq: number;
  db: number;
  bin: number;
}

const RESOLUTIONS = [512, 1024, 2048] as const;
const WINDOWS: Array<'hann' | 'hamming' | 'blackman'> = ['hann', 'hamming', 'blackman'];
type FftResolution = (typeof RESOLUTIONS)[number];

const SAMPLE_RATE = 44100;

function pluralSuffix(n: number): 'one' | 'few' | 'many' {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'one';
  if (m10 >= 2 && m10 <= 4 && !(m100 >= 12 && m100 <= 14)) return 'few';
  return 'many';
}
const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const DB_MIN = -80;
const DB_MAX = 0;
const COLS = 120; // столбцов кривой по оси X

const PAD_L = 30;
const PAD_R = 10;
const PAD_T = 8;
const PAD_B = 14;

function generateSimulatedFft(size: number): number[] {
  const bins: number[] = [];
  for (let i = 0; i < size / 2; i++) {
    const freq = (i / (size / 2)) * (SAMPLE_RATE / 2);
    if (freq < MIN_FREQ) {
      bins.push(-80);
      continue;
    }
    let db = -60;
    db += 10 - Math.log10(Math.max(50, freq) / 100) * 12;
    const peakFreqs = [180, 350, 720, 1250, 2400, 3800, 5500];
    peakFreqs.forEach((pf, idx) => {
      const dist = Math.abs(freq - pf);
      if (dist < 80) {
        db += (25 - idx * 3) * (1 - dist / 80);
      }
    });
    db += (Math.random() - 0.5) * 6;
    if (freq > 8000) db -= (freq - 8000) / 500;
    bins.push(Math.max(-80, Math.min(0, db)));
  }
  return bins;
}

function detectPeaks(bins: number[], sampleRate: number): FftPeak[] {
  const peaks: FftPeak[] = [];
  const threshold = -30;
  const neighborhood = 8;
  for (let i = neighborhood; i < bins.length - neighborhood; i++) {
    if (bins[i] < threshold) continue;
    let isPeak = true;
    for (let j = -neighborhood; j <= neighborhood; j++) {
      if (j === 0) continue;
      if (bins[i + j] > bins[i]) {
        isPeak = false;
        break;
      }
    }
    if (isPeak) {
      const freq = (i / bins.length) * (sampleRate / 2);
      peaks.push({ freq, db: bins[i], bin: i });
    }
  }
  return peaks.sort((a, b) => b.db - a.db).slice(0, 8);
}

// Логарифмическое преобразование частоты в долю ширины (0..1)
const LOG_MIN = Math.log10(MIN_FREQ);
const LOG_MAX = Math.log10(MAX_FREQ);
const freqToNorm = (f: number) => (Math.log10(Math.max(MIN_FREQ, f)) - LOG_MIN) / (LOG_MAX - LOG_MIN);

// Гладкая кривая через точки (Catmull-Rom → Безье)
function smoothPath(pts: Array<[number, number]>, tension = 0.35): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  if (pts.length === 2) return `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} L ${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)}`;
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) * tension * 0.5;
    const c1y = p1[1] + (p2[1] - p0[1]) * tension * 0.5;
    const c2x = p2[0] - (p3[0] - p1[0]) * tension * 0.5;
    const c2y = p2[1] - (p3[1] - p1[1]) * tension * 0.5;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

const dbToY = (db: number, plotH: number) => ((DB_MAX - db) / (DB_MAX - DB_MIN)) * plotH;
const gainToY = (gain: number, plotH: number) => plotH * 0.5 - (gain / 18) * plotH * 0.36;

const formatFreq = (f: number, t: (key: string) => string) => {
  if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 0 : 2)} ${t('fft.khzUnit')}`;
  return `${Math.round(f)} ${t('fft.hzUnit')}`;
};

const FREQ_TICKS: Array<[number, string]> = [
  [50, '50'], [100, '100'], [200, '200'], [500, '500'],
  [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k'], [20000, '20k'],
];

export default function FrequencyAnalysis() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();

  const [resolution, setResolution] = useState<FftResolution>(1024);
  const [window, setWindow] = useState<'hann' | 'hamming' | 'blackman'>('hann');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [fps, setFps] = useState(0);
  const lastRefreshRef = useRef(Date.now());
  const [showEqOverlay, setShowEqOverlay] = useState(true);
  const [eqCurve, setEqCurve] = useState<Array<{ freq: number; gain: number }>>(() => [
    { freq: 60, gain: 0 },
    { freq: 250, gain: 0 },
    { freq: 800, gain: 0 },
    { freq: 2500, gain: 0 },
    { freq: 6000, gain: 0 },
    { freq: 12000, gain: 0 },
  ]);
  const [spectrumLayout, setSpectrumLayout] = useState({ width: 320, height: 220 });

  const params = useLocalSearchParams<{ uri?: string }>();
  const audioUri = typeof params.uri === 'string' && params.uri.length > 0 ? params.uri : undefined;
  const [realSpectrum, setRealSpectrum] = useState<{ bins: number[]; sampleRate: number; windowsUsed: number } | null>(null);
  const [spectrumBusy, setSpectrumBusy] = useState(false);

  // Сглаженные бины: чтобы кривая дышала плавно, а не перегенерировалась случайно
  const smoothBinsRef = useRef<number[]>([]);
  const binsVersionRef = useRef(0);

  const refreshBins = () => {
    const target = generateSimulatedFft(resolution);
    const prev = smoothBinsRef.current;
    if (prev.length !== target.length) {
      smoothBinsRef.current = target;
    } else {
      for (let i = 0; i < target.length; i++) {
        prev[i] = prev[i] * 0.62 + target[i] * 0.38;
      }
    }
    binsVersionRef.current += 1;
  };

  const loadSpectrum = React.useCallback(async () => {
    if (!audioUri) {
      setRealSpectrum(null);
      return;
    }
    setSpectrumBusy(true);
    try {
      const res = await computePowerSpectrum(audioUri, resolution, window);
      setRealSpectrum(res);
    } catch {
      setRealSpectrum(null);
    } finally {
      setSpectrumBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUri, resolution, window]);

  useEffect(() => {
    loadSpectrum();
  }, [loadSpectrum]);

  useEffect(() => {
    refreshBins();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolution]);

  useEffect(() => {
    if (!autoRefresh || audioUri) return;
    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastRefreshRef.current;
      lastRefreshRef.current = now;
      setFps(Math.round(1000 / Math.max(1, delta)));
      refreshBins();
      setRefreshTick((v) => v + 1);
    }, 100);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh, resolution, audioUri]);

  const bins = realSpectrum ? realSpectrum.bins : smoothBinsRef.current;
  const sr = realSpectrum ? realSpectrum.sampleRate : SAMPLE_RATE;
  const isRealSpectrum = !!audioUri;
  const peaks = useMemo(() => (bins.length ? detectPeaks(bins, sr) : []), [bins, refreshTick, resolution, sr, realSpectrum]);

  const handleSendToEq = () => {
    if (peaks.length === 0) {
      showAlert(t('fft.noPeaks'), t('fft.subtitle'));
      return;
    }
    showAlert(
      t('fft.sentToEqTitle'),
      t(`fft.sentToEqMsg_${pluralSuffix(peaks.length)}`, { count: peaks.length })
    );
    setTimeout(() => router.back(), 800);
  };

  const handleAutoApply = async (mode: 'boost' | 'cut') => {
    if (!audioUri) {
      showAlert(t('fft.autoNeedAudioTitle'), t('fft.autoNeedAudioMsg'));
      return;
    }
    if (spectrumBusy) return;
    setSpectrumBusy(true);
    try {
      const res = mode === 'boost'
        ? await autoBoostWav(audioUri)
        : await limitPeaksWav(audioUri, -1);
      if (!res) {
        showAlert(
          mode === 'boost' ? t('fft.autoBoostTitle') : t('fft.autoCutTitle'),
          mode === 'boost' ? t('fft.alreadyMaxMsg') : t('fft.noCutNeededMsg')
        );
        return;
      }
      DeviceEventEmitter.emit('spectrai:fft-applied', { uri: res.uri, levels: res.levels, kind: mode });
      const msg = mode === 'boost'
        ? t('fft.boostDoneMsg', { db: res.gainDb.toFixed(1) })
        : t('fft.cutDoneMsg', {
            from: (20 * Math.log10(Math.max(1e-6, res.peakBefore))).toFixed(1),
            to: (20 * Math.log10(Math.max(1e-6, res.peakAfter))).toFixed(1)
          });
      showAlert(mode === 'boost' ? t('fft.autoBoostTitle') : t('fft.autoCutTitle'), msg);
      router.back();
    } catch {
      showAlert(t('fft.autoFailedTitle'), t('fft.autoFailedMsg'));
    } finally {
      setSpectrumBusy(false);
    }
  };

  const plotW = Math.max(60, spectrumLayout.width - PAD_L - PAD_R);
  const plotH = Math.max(60, spectrumLayout.height - PAD_T - PAD_B);
  const plotX = (norm: number) => PAD_L + norm * plotW;
  const colW = plotW / COLS;

  // Сплошная кривая: максимальный дБ в каждом лог-столбце
  const curvePts = useMemo(() => {
    const srRef = sr;
    if (!bins.length || plotW <= 0) return [] as Array<[number, number]>;
    const colMax = new Array<number>(COLS).fill(DB_MIN);
    const nb = bins.length;
    for (let i = 0; i < nb; i++) {
      const freq = (i / nb) * (srRef / 2);
      if (freq < MIN_FREQ || freq > MAX_FREQ) continue;
      const col = Math.min(COLS - 1, Math.max(0, Math.floor(freqToNorm(freq) * COLS)));
      if (bins[i] > colMax[col]) colMax[col] = bins[i];
    }
    const pts: Array<[number, number]> = [];
    for (let c = 0; c < COLS; c++) {
      if (colMax[c] <= DB_MIN + 0.5) continue;
      const x = plotX((c + 0.5) / COLS);
      const y = PAD_T + dbToY(colMax[c], plotH);
      pts.push([x, Math.max(PAD_T, y)]);
    }
    return pts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bins, plotW, plotH, refreshTick, resolution, sr, realSpectrum]);

  const spectrumD = useMemo(() => smoothPath(curvePts), [curvePts]);
  const areaD = useMemo(() => {
    if (curvePts.length < 2) return '';
    const bottom = PAD_T + plotH;
    const first = curvePts[0];
    const last = curvePts[curvePts.length - 1];
    return `${smoothPath(curvePts)} L ${last[0].toFixed(1)} ${bottom.toFixed(1)} L ${first[0].toFixed(1)} ${bottom.toFixed(1)} Z`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curvePts, plotH]);

  const eqPts = eqCurve.map((pt, i) => [
    plotX(freqToNorm(pt.freq)),
    PAD_T + gainToY(pt.gain, plotH),
    i,
  ] as [number, number, number]);
  const eqPathD = smoothPath(eqPts.map((p) => [p[0], p[1]] as [number, number]));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('fft.title')}</Text>
        </View>
        <Pressable onPress={() => handleAutoApply('boost')} style={[styles.autoActionBtn, styles.boostBtn]} disabled={!audioUri || spectrumBusy}>
          <MaterialIcons name="trending-up" size={12} color={audioUri && !spectrumBusy ? colors.background : colors.textMuted} />
          <Text style={[styles.autoActionText, peaks.length === 0 && { color: colors.textMuted }]}>
            {t('fft.autoBoostBtn')}
          </Text>
        </Pressable>
        <Pressable onPress={() => handleAutoApply('cut')} style={[styles.autoActionBtn, styles.cutBtn]} disabled={!audioUri || spectrumBusy}>
          <MaterialIcons name="trending-down" size={12} color={audioUri && !spectrumBusy ? colors.background : colors.textMuted} />
          <Text style={[styles.autoActionText, peaks.length === 0 && { color: colors.textMuted }]}>
            {t('fft.autoCutBtn')}
          </Text>
        </Pressable>
        <Pressable onPress={handleSendToEq} style={styles.sendBtn} disabled={peaks.length === 0}>
          <MaterialIcons name="equalizer" size={14} color={peaks.length > 0 ? colors.background : colors.textMuted} />
          <Text style={[styles.sendBtnText, peaks.length === 0 && { color: colors.textMuted }]}>
            EQ
          </Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* Controls */}
        <View style={styles.controlsRow}>
          <View style={styles.controlBlock}>
            <Text style={styles.controlLabel}>{t('fft.resolutionLabel')}</Text>
            <View style={styles.chipRow}>
              {RESOLUTIONS.map((r) => (
                <Pressable
                  key={r}
                  style={[styles.chip, resolution === r && styles.chipActive]}
                  onPress={() => setResolution(r)}
                >
                  <Text style={[styles.chipText, resolution === r && styles.chipTextActive]}>
                    {r}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.controlBlock}>
            <Text style={styles.controlLabel}>{t('fft.windowLabel')}</Text>
            <View style={styles.chipRow}>
              {WINDOWS.map((w) => (
                <Pressable
                  key={w}
                  style={[styles.chip, window === w && styles.chipActive]}
                  onPress={() => setWindow(w)}
                >
                  <Text style={[styles.chipText, window === w && styles.chipTextActive]} numberOfLines={1}>
                    {t(`fft.window${w.charAt(0).toUpperCase() + w.slice(1)}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.autoRow}>
          <View style={styles.autoInfo}>
            <MaterialIcons name={autoRefresh ? 'sync' : 'sync-disabled'} size={14} color={autoRefresh ? colors.signalActive : colors.textMuted} />
            <Text style={styles.autoLabel}>{t('fft.autoLabel')}</Text>
          </View>
          <Switch
            value={autoRefresh && !isRealSpectrum}
            disabled={isRealSpectrum}
            onValueChange={setAutoRefresh}
            trackColor={{ false: colors.surfaceBorder, true: colors.signalActive }}
            thumbColor={autoRefresh ? colors.background : colors.textMuted}
          />
          {isRealSpectrum ? (
            <Text style={[styles.autoHint, { flex: 1 }]}>{t('fft.autoRealHint')}</Text>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          <View style={styles.fpsBadge}>
            <Text style={styles.fpsBadgeText}>{isRealSpectrum ? '—' : t('fft.fpsLabel', { fps: autoRefresh ? fps : 0 })}</Text>
          </View>
          <Pressable
            style={styles.refreshBtn}
            onPress={() => {
              const target = generateSimulatedFft(resolution);
              smoothBinsRef.current = target;
              binsVersionRef.current += 1;
              setRefreshTick((v) => v + 1);
            }}
          >
            <MaterialIcons name="refresh" size={14} color={colors.accentPrimary} />
            <Text style={styles.refreshBtnText}>{t('fft.refreshBtn')}</Text>
          </Pressable>
        </View>

        {/* Spectrum visualization */}
        <View style={styles.spectrumHeader}>
          <Text style={styles.sectionLabel}>{t('fft.spectrumTitle')}</Text>
          <Text style={[styles.srcBadge, isRealSpectrum && styles.srcBadgeReal]}>
            {isRealSpectrum ? t('fft.spectrumSourceRecord') : t('fft.spectrumSourceDemo')}
          </Text>
          <Pressable style={styles.overlayToggle} onPress={() => setShowEqOverlay(!showEqOverlay)}>
            <MaterialIcons
              name={showEqOverlay ? 'visibility' : 'visibility-off'}
              size={12}
              color={showEqOverlay ? '#F0D030' : colors.textMuted}
            />
            <Text style={[styles.overlayToggleText, { color: showEqOverlay ? '#F0D030' : colors.textMuted }]}>
              {showEqOverlay ? t('fft.eqOverlayHide') : t('fft.eqOverlayShow')}
            </Text>
          </Pressable>
          <Text style={styles.spectrumSubLabel}>{t('fft.peaksDetected', { count: peaks.length })}</Text>
        </View>
        {showEqOverlay ? (
          <View style={styles.eqHintRow}>
            <MaterialIcons name="info-outline" size={10} color="#F0D030" />
            <Text style={styles.eqHintText}>{t('eqCurve.dragHint')}</Text>
            <Pressable
              style={styles.eqResetBtn}
              onPress={() => setEqCurve((prev) => prev.map((p) => ({ ...p, gain: 0 })))}
            >
              <MaterialIcons name="restart-alt" size={11} color={colors.textSecondary} />
              <Text style={styles.eqResetText}>{t('eqCurve.resetCurve')}</Text>
            </Pressable>
          </View>
        ) : null}
        <View
          style={styles.spectrumContainer}
          onLayout={(e) =>
            setSpectrumLayout({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })
          }
        >
          <Svg width={spectrumLayout.width} height={spectrumLayout.height}>
            {/* dB grid */}
            {[0, -20, -40, -60].map((db) => {
              const y = PAD_T + dbToY(db, plotH);
              return (
                <React.Fragment key={`db-${db}`}>
                  <Line x1={PAD_L} y1={y} x2={spectrumLayout.width - PAD_R} y2={y}
                    stroke="#FFFFFF" strokeWidth={1} opacity={0.08} />
                  <SvgText x={3} y={Math.min(spectrumLayout.height - 2, y + 3)} fill="rgba(255,255,255,0.45)" fontSize={8} fontFamily="monospace">{String(db)}</SvgText>
                </React.Fragment>
              );
            })}
            {/* Частотная сетка */}
            {FREQ_TICKS.map(([f]) => {
              if (f === 50 || f === 20000) return null;
              const x = plotX(freqToNorm(f));
              return (
                <Line key={`f-${f}`} x1={x} y1={PAD_T} x2={x} y2={PAD_T + plotH}
                  stroke="#FFFFFF" strokeWidth={1} opacity={0.05} />
              );
            })}
            {/* Сплошной спектр: заливка + кривая */}
            {areaD ? <Path d={areaD} fill="rgba(64,224,208,0.10)" stroke="none" /> : null}
            {spectrumD ? <Path d={spectrumD} stroke="#40E0D0" strokeWidth={2} fill="none" /> : null}
            {/* EQ-кривая поверх */}
            {showEqOverlay && eqPts.length > 1 ? (
              <Path d={eqPathD} stroke="#F0D030" strokeWidth={2} fill="none" opacity={0.9} />
            ) : null}
            {/* Точки EQ-кривой (визуально; перетаскивание — во View-ручках) */}
            {showEqOverlay
              ? eqPts.map((p, i) => (
                  <Circle key={`eqc-${i}`} cx={p[0]} cy={p[1]} r={5} fill="#F0D030" stroke="#000000" strokeWidth={2} />
                ))
              : null}
            {/* Пиковые маркеры */}
            {peaks.map((peak, idx) => {
              const x = plotX(freqToNorm(Math.min(MAX_FREQ, Math.max(MIN_FREQ, peak.freq))));
              const y = PAD_T + dbToY(peak.db, plotH);
              return (
                <Circle key={`pk-${idx}`} cx={x} cy={Math.max(PAD_T, y - 10)} r={4.5} fill="#F0D030" stroke="#000000" strokeWidth={1.5} />
              );
            })}
          </Svg>
          {/* Перетаскиваемые ручки EQ-кривой */}
          {showEqOverlay
            ? eqPts.map((p, i) => (
                <EqCurvePoint
                  key={`eq-pt-${i}`}
                  x={p[0]}
                  y={p[1]}
                  plotH={plotH}
                  onDrag={(dyPx) => {
                    const gainDelta = -(dyPx / plotH) * 40;
                    setEqCurve((prev) =>
                      prev.map((pt, idx) =>
                        idx === i
                          ? { ...pt, gain: Math.max(-18, Math.min(18, pt.gain + gainDelta)) }
                          : pt
                      )
                    );
                  }}
                />
              ))
            : null}
        </View>
        <View style={styles.freqLabelsRow}>
          {FREQ_TICKS.map(([f, label]) => (
            <Text
              key={f}
              style={[styles.freqGridLabel, { left: `${(plotX(freqToNorm(f)) / Math.max(1, spectrumLayout.width)) * 100}%` }]}
            >
              {label}
            </Text>
          ))}
        </View>

        {/* Peaks list */}
        <View style={styles.peaksSection}>
          <Text style={styles.sectionLabel}>{t('fft.peaksTitle')}</Text>
          {peaks.length === 0 ? (
            <View style={styles.emptyPeaks}>
              <Text style={styles.emptyPeaksText}>{t('fft.noPeaks')}</Text>
            </View>
          ) : (
            <View style={styles.peaksList}>
              {peaks.map((peak, idx) => (
                <View key={idx} style={styles.peakRow}>
                  <View style={styles.peakNumBadge}>
                    <Text style={styles.peakNumText}>{idx + 1}</Text>
                  </View>
                  <View style={styles.peakInfo}>
                    <Text style={styles.peakFreq}>{formatFreq(peak.freq, t)}</Text>
                    <View style={styles.peakBar}>
                      <View style={[styles.peakBarFill, { width: `${((peak.db + 80) / 80) * 100}%` }]} />
                    </View>
                  </View>
                  <Text style={styles.peakDb}>{peak.db.toFixed(1)} {t('fft.dbUnit')}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function EqCurvePoint({
  x,
  y,
  plotH,
  onDrag,
}: {
  x: number;
  y: number;
  plotH: number;
  onDrag: (dyPx: number) => void;
}) {
  const lastY = useRef(0);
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
      style={{
        position: 'absolute',
        left: x - 12,
        top: y - 12,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: 'transparent',
      }}
    />
  );
}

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
  backBtn: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.signalActive,
  },
  sendBtnText: { color: colors.background, fontSize: 11, fontWeight: '700' },
  autoActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
  },
  boostBtn: { backgroundColor: '#F0D030' },
  cutBtn: { backgroundColor: colors.aiDetection },
  autoActionText: { color: colors.background, fontSize: 10, fontWeight: '800' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: 40 },
  controlsRow: { flexDirection: 'row', gap: 8 },
  controlBlock: { flex: 1, gap: 4 },
  controlLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  chipRow: { flexDirection: 'row', gap: 4 },
  chip: {
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
  },
  chipActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  chipText: { color: colors.textSecondary, fontSize: 9, fontWeight: '700', fontFamily: 'monospace' },
  chipTextActive: { color: colors.background },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  autoInfo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  autoLabel: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  autoHint: {
    fontSize: 10, color: colors.textMuted, marginRight: 8,
  },
  srcBadge: {
    fontSize: 10, fontWeight: '700', color: colors.textMuted,
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 6, borderWidth: 1, borderColor: colors.surfaceBorder, overflow: 'hidden',
  },
  srcBadgeReal: { color: colors.signalActive, borderColor: colors.signalActive },
  fpsBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.surfaceElevated,
  },
  fpsBadgeText: { color: colors.signalActive, fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.4)',
  },
  refreshBtnText: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700' },
  spectrumHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  spectrumSubLabel: { color: colors.accentPrimary, fontSize: 10, fontFamily: 'monospace', fontWeight: '600' },
  spectrumContainer: {
    height: 240,
    backgroundColor: '#0A1420',
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    overflow: 'hidden',
    position: 'relative',
  },
  freqLabelsRow: { height: 14, position: 'relative' },
  freqGridLabel: {
    position: 'absolute',
    top: 0,
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'monospace',
    transform: [{ translateX: -12 }],
  },
  peaksSection: { gap: 6 },
  emptyPeaks: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderStyle: 'dashed',
  },
  emptyPeaksText: { color: colors.textMuted, fontSize: 11 },
  peaksList: { gap: 4 },
  peakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  peakNumBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F0D030',
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakNumText: { color: '#000', fontSize: 10, fontWeight: '800', fontFamily: 'monospace' },
  peakInfo: { flex: 1, gap: 3 },
  peakFreq: { color: colors.textPrimary, fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  peakBar: {
    height: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 2,
    overflow: 'hidden',
  },
  peakBarFill: { height: '100%', backgroundColor: '#40E0D0', borderRadius: 2 },
  peakDb: {
    color: colors.signalActive,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    minWidth: 60,
    textAlign: 'right',
  },
  overlayToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: 'rgba(240,208,48,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(240,208,48,0.4)',
  },
  overlayToggleText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  eqHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: 'rgba(240,208,48,0.06)',
    borderRadius: 4,
  },
  eqHintText: {
    color: '#F0D030',
    fontSize: 9,
    flex: 1,
    fontStyle: 'italic',
  },
  eqResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: colors.surfaceElevated,
  },
  eqResetText: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
  },
});
