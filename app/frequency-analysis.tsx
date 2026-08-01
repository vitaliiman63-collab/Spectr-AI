import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Switch, PanResponder } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';

interface FftPeak {
  freq: number;
  db: number;
  bin: number;
}

const RESOLUTIONS = [512, 1024, 2048] as const;
const WINDOWS: Array<'hann' | 'hamming' | 'blackman'> = ['hann', 'hamming', 'blackman'];
type FftResolution = (typeof RESOLUTIONS)[number];

const SAMPLE_RATE = 44100;
const MIN_FREQ = 20;
const MAX_FREQ = 20000;

function generateSimulatedFft(size: number): number[] {
  const bins: number[] = [];
  for (let i = 0; i < size / 2; i++) {
    const freq = (i / (size / 2)) * (SAMPLE_RATE / 2);
    if (freq < MIN_FREQ) {
      bins.push(-80);
      continue;
    }
    // Simulate speech-like spectrum with peaks
    let db = -60;
    // Base spectrum shape (pink noise-like)
    db += 10 - Math.log10(Math.max(50, freq) / 100) * 12;
    // Add peaks at typical voice fundamentals + harmonics
    const peakFreqs = [180, 350, 720, 1250, 2400, 3800, 5500];
    peakFreqs.forEach((pf, idx) => {
      const dist = Math.abs(freq - pf);
      if (dist < 80) {
        db += (25 - idx * 3) * (1 - dist / 80);
      }
    });
    // Add noise
    db += (Math.random() - 0.5) * 6;
    // Roll off high frequencies
    if (freq > 8000) db -= (freq - 8000) / 500;
    bins.push(Math.max(-80, Math.min(0, db)));
  }
  return bins;
}

function detectPeaks(bins: number[], size: number): FftPeak[] {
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
      const freq = (i / bins.length) * (SAMPLE_RATE / 2);
      peaks.push({ freq, db: bins[i], bin: i });
    }
  }
  return peaks.sort((a, b) => b.db - a.db).slice(0, 8);
}

const formatFreq = (f: number, t: (key: string) => string) => {
  if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 0 : 2)} ${t('fft.khzUnit')}`;
  return `${Math.round(f)} ${t('fft.hzUnit')}`;
};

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

  const fftData = useMemo(() => generateSimulatedFft(resolution), [resolution, refreshTick]);
  const peaks = useMemo(() => detectPeaks(fftData, resolution), [fftData, resolution]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastRefreshRef.current;
      lastRefreshRef.current = now;
      setFps(Math.round(1000 / Math.max(1, delta)));
      setRefreshTick((v) => v + 1);
    }, 100);
    return () => clearInterval(interval);
  }, [autoRefresh]);

  const handleSendToEq = () => {
    if (peaks.length === 0) {
      showAlert(t('fft.noPeaks'), t('fft.subtitle'));
      return;
    }
    showAlert(
      t('fft.sentToEqTitle'),
      t('fft.sentToEqMsg', { count: peaks.length })
    );
    setTimeout(() => router.back(), 800);
  };

  const handleAutoApply = (mode: 'boost' | 'cut') => {
    if (peaks.length === 0) {
      showAlert(t('fft.noPeaks'), t('fft.subtitle'));
      return;
    }
    const msg = mode === 'boost'
      ? t('fft.autoAppliedBoostMsg', { count: peaks.length })
      : t('fft.autoAppliedCutMsg', { count: peaks.length });
    showAlert(t('fft.autoAppliedTitle'), msg);
    setTimeout(() => router.back(), 900);
  };

  const displayBins = fftData.slice(0, Math.min(fftData.length, 200));
  const maxDb = 0;
  const minDb = -80;

  const freqGridPositions = [50, 100, 500, 1000, 5000, 10000, 20000];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('fft.title')}</Text>
          <Text style={styles.headerSubtitle}>{t('fft.subtitle')}</Text>
        </View>
        <Pressable onPress={() => handleAutoApply('boost')} style={[styles.autoActionBtn, styles.boostBtn]} disabled={peaks.length === 0}>
          <MaterialIcons name="trending-up" size={12} color={peaks.length > 0 ? colors.background : colors.textMuted} />
          <Text style={[styles.autoActionText, peaks.length === 0 && { color: colors.textMuted }]}>
            {t('fft.autoBoostBtn')}
          </Text>
        </Pressable>
        <Pressable onPress={() => handleAutoApply('cut')} style={[styles.autoActionBtn, styles.cutBtn]} disabled={peaks.length === 0}>
          <MaterialIcons name="trending-down" size={12} color={peaks.length > 0 ? colors.background : colors.textMuted} />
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
                  <Text style={[styles.chipText, window === w && styles.chipTextActive]}>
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
            value={autoRefresh}
            onValueChange={setAutoRefresh}
            trackColor={{ false: colors.surfaceBorder, true: colors.signalActive }}
            thumbColor={autoRefresh ? colors.background : colors.textMuted}
          />
          <View style={{ flex: 1 }} />
          <View style={styles.fpsBadge}>
            <Text style={styles.fpsBadgeText}>{t('fft.fpsLabel', { fps: autoRefresh ? fps : 0 })}</Text>
          </View>
          <Pressable style={styles.refreshBtn} onPress={() => setRefreshTick((v) => v + 1)}>
            <MaterialIcons name="refresh" size={14} color={colors.accentPrimary} />
            <Text style={styles.refreshBtnText}>{t('fft.refreshBtn')}</Text>
          </Pressable>
        </View>

        {/* Spectrum visualization */}
        <View style={styles.spectrumHeader}>
          <Text style={styles.sectionLabel}>{t('fft.spectrumTitle')}</Text>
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
          {/* dB grid */}
          {[-60, -40, -20, 0].map((db) => {
            const y = ((maxDb - db) / (maxDb - minDb)) * 100;
            return (
              <View key={`db-${db}`} style={[styles.dbGridLine, { top: `${y}%` }]}>
                <Text style={styles.dbGridLabel}>{db}</Text>
              </View>
            );
          })}
          {/* Spectrum bars */}
          <View style={styles.spectrumBars}>
            {displayBins.map((db, idx) => {
              const heightPct = ((db - minDb) / (maxDb - minDb)) * 100;
              const isNearPeak = peaks.some((p) => Math.abs(p.bin - idx) < 3);
              return (
                <View
                  key={`bar-${idx}`}
                  style={{
                    flex: 1,
                    height: `${Math.max(1, heightPct)}%`,
                    backgroundColor: isNearPeak ? '#F0D030' : '#40E0D0',
                    marginHorizontal: 0.5,
                    borderRadius: 1,
                  }}
                />
              );
            })}
          </View>
          {/* EQ curve overlay */}
          {showEqOverlay ? (
            <>
              {eqCurve.map((pt, i) => {
                if (i === 0) return null;
                const prev = eqCurve[i - 1];
                const logMin = Math.log10(20);
                const logMax = Math.log10(20000);
                const x1 = ((Math.log10(prev.freq) - logMin) / (logMax - logMin)) * 100;
                const x2 = ((Math.log10(pt.freq) - logMin) / (logMax - logMin)) * 100;
                const y1 = 50 - (prev.gain / 20) * 40;
                const y2 = 50 - (pt.gain / 20) * 40;
                const dx = x2 - x1;
                const dy = y2 - y1;
                return (
                  <View
                    key={`eq-line-${i}`}
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: `${x1}%`,
                      top: `${y1}%`,
                      width: `${Math.abs(dx)}%`,
                      height: 2,
                      backgroundColor: '#F0D030',
                      transform: [
                        { translateY: -1 },
                        { rotate: `${Math.atan2(dy, dx) * (180 / Math.PI)}deg` },
                      ],
                      transformOrigin: '0 50%',
                      opacity: 0.85,
                    }}
                  />
                );
              })}
              {eqCurve.map((pt, i) => {
                const logMin = Math.log10(20);
                const logMax = Math.log10(20000);
                const xPct = ((Math.log10(pt.freq) - logMin) / (logMax - logMin)) * 100;
                const yPct = 50 - (pt.gain / 20) * 40;
                return (
                  <EqCurvePoint
                    key={`eq-pt-${i}`}
                    xPct={xPct}
                    yPct={yPct}
                    layout={spectrumLayout}
                    onDrag={(dyPx) => {
                      const gainDelta = -(dyPx / spectrumLayout.height) * 40;
                      setEqCurve((prev) =>
                        prev.map((p, idx) =>
                          idx === i
                            ? { ...p, gain: Math.max(-18, Math.min(18, p.gain + gainDelta)) }
                            : p
                        )
                      );
                    }}
                  />
                );
              })}
            </>
          ) : null}
          {/* Peak markers */}
          {peaks.map((peak, idx) => {
            const relBin = Math.min(peak.bin, displayBins.length - 1);
            const xPct = (relBin / displayBins.length) * 100;
            const yPct = ((maxDb - peak.db) / (maxDb - minDb)) * 100;
            return (
              <View
                key={`peak-${idx}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: `${xPct}%`,
                  top: `${yPct}%`,
                  marginLeft: -6,
                  marginTop: -12,
                }}
              >
                <View style={styles.peakMarker}>
                  <Text style={styles.peakMarkerText}>{idx + 1}</Text>
                </View>
              </View>
            );
          })}
        </View>
        <View style={styles.freqLabelsRow}>
          {freqGridPositions.map((f, i) => {
            const xPct = (i / (freqGridPositions.length - 1)) * 100;
            return (
              <Text key={f} style={[styles.freqGridLabel, { left: `${xPct}%` }]}>
                {f >= 1000 ? `${f / 1000}k` : f}
              </Text>
            );
          })}
        </View>

        {/* Peaks list */}
        <View style={styles.peaksSection}>
          <Text style={styles.sectionLabel}>{t('fft.peaksTitle')}</Text>
          {peaks.length === 0 ? (
            <View style={styles.emptyPeaks}>
              <MaterialIcons name="graphic-eq" size={32} color={colors.textMuted} />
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
  xPct,
  yPct,
  layout,
  onDrag,
}: {
  xPct: number;
  yPct: number;
  layout: { width: number; height: number };
  onDrag: (dyPx: number) => void;
}) {
  const lastY = useRef(0);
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
        onDrag(delta);
      },
    })
  ).current;
  return (
    <View
      {...responder.panHandlers}
      style={{
        position: 'absolute',
        left: `${xPct}%`,
        top: `${yPct}%`,
        width: 18,
        height: 18,
        marginLeft: -9,
        marginTop: -9,
        borderRadius: 3,
        backgroundColor: '#F0D030',
        borderWidth: 2,
        borderColor: '#000',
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
  headerSubtitle: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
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
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
  },
  chipActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  chipText: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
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
    height: 220,
    backgroundColor: '#0A1420',
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    overflow: 'hidden',
    position: 'relative',
    padding: 8,
  },
  dbGridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  dbGridLabel: {
    position: 'absolute',
    left: 4,
    top: -8,
    color: 'rgba(255,255,255,0.4)',
    fontSize: 8,
    fontFamily: 'monospace',
  },
  spectrumBars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: '100%',
  },
  peakMarker: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#F0D030',
    borderWidth: 1.5,
    borderColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakMarkerText: { color: '#000', fontSize: 8, fontWeight: '800', fontFamily: 'monospace' },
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
    padding: spacing.md,
    gap: 6,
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
