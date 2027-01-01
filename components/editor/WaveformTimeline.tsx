
import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, PanResponder, LayoutChangeEvent, Animated } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Svg, { Path, Rect, Line } from 'react-native-svg';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { SelectionRegion, MOCK_MARKERS, MIN_ZOOM, MAX_ZOOM, AIMarkerData } from '@/hooks/useTimeline';
import { useLanguage } from '@/hooks/useLanguage';

interface Props {
  selectedMarker: string | null;
  onSelectMarker: (id: string | null) => void;
  totalDuration?: number;
  regions: SelectionRegion[];
  activeRegionId: string | null;
  onSetActiveRegion: (id: string) => void;
  onDragCreate: (start: number, end: number) => void;
  onUpdateHandle: (id: string, start: number, end: number) => void;
  isLooping: boolean;
  isPlayheadActive: boolean;
  zoomLevel: number;
  scrollOffset: number;
  onZoom: (newZoom: number, anchor?: number) => void;
  onScrollOffset: (offset: number) => void;
  onScrollToPercent: (centerPercent: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onPlayheadTimeUpdate?: (time: number | null) => void;
  onTapSeek?: (time: number) => void;
  manualPlayheadTime?: number | null;
  freqZoomRange?: 'full' | 'low' | 'mid' | 'high';
  onFreqZoomChange?: (range: 'full' | 'low' | 'mid' | 'high') => void;
  waveData?: number[];
  peaksData?: { peaks: number[]; pps: number } | null;
  markerTimes?: number[];
  spectrumData?: number[][];
}

export type { SelectionRegion } from '@/hooks/useTimeline';

const OVERVIEW_HEIGHT = 48;
const DETAIL_HEIGHT = 150;
const FREQ_HEIGHT = 40;
const FREQ_BANDS = 5;

const formatTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const formatPrecise = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = (s % 60).toFixed(1);
  return `${m}:${sec.padStart(4, '0')}`;
};

type WavePoint = { x: number; amp: number };

// Цветовая шкала интенсивности спектра: тёмно-синий → синий → бирюза → жёлтый → красный.
function specColor(v: number): string {
  const x = Math.max(0, Math.min(1, v));
  const stops: [number, [number, number, number]][] = [
    [0.0, [24, 34, 66]],
    [0.35, [32, 96, 190]],
    [0.6, [46, 190, 205]],
    [0.8, [244, 208, 72]],
    [1.0, [236, 88, 56]],
  ];
  for (let s = 1; s < stops.length; s++) {
    if (x <= stops[s][0]) {
      const c0 = stops[s - 1][1];
      const c1 = stops[s][1];
      const k = (x - stops[s - 1][0]) / (stops[s][0] - stops[s - 1][0]);
      const r = Math.round(c0[0] + (c1[0] - c0[0]) * k);
      const g = Math.round(c0[1] + (c1[1] - c0[1]) * k);
      const b = Math.round(c0[2] + (c1[2] - c0[2]) * k);
      return `rgb(${r},${g},${b})`;
    }
  }
  return 'rgb(236,88,56)';
}

// Честная волна: непрерывная огибающая - верхняя и нижняя границы одной заливкой,
// без зазоров и "шляпок". Тишина видна тонкой линией.
function buildWavePath(points: WavePoint[], height: number, inset = 3): string {
  if (points.length === 0) return '';
  const mid = height / 2;
  const half = Math.max(1, (height - inset * 2) / 2);
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const h = Math.max(0.4, Math.min(1, Math.abs(points[i].amp)) * half);
    d += `${i === 0 ? 'M' : 'L'} ${points[i].x.toFixed(2)} ${(mid - h).toFixed(2)} `;
  }
  for (let i = n - 1; i >= 0; i--) {
    const h = Math.max(0.4, Math.min(1, Math.abs(points[i].amp)) * half);
    d += `L ${points[i].x.toFixed(2)} ${(mid + h).toFixed(2)} `;
  }
  return d + 'Z';
}

export function WaveformTimeline({
  selectedMarker,
  onSelectMarker,
  totalDuration = 120,
  regions,
  activeRegionId,
  onSetActiveRegion,
  onDragCreate,
  onUpdateHandle,
  isLooping,
  isPlayheadActive,
  zoomLevel,
  scrollOffset,
  onZoom,
  onScrollOffset,
  onScrollToPercent,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onPlayheadTimeUpdate,
  onTapSeek,
  manualPlayheadTime,
  freqZoomRange = 'full',
  onFreqZoomChange,
  waveData,
  peaksData,
  markerTimes,
  spectrumData,
}: Props) {
  const { t } = useLanguage();
  const [detailWidth, setDetailWidth] = useState(300);
  const [freqOpen, setFreqOpen] = useState(false);
  const [overviewWidth, setOverviewWidth] = useState(300);
  const [isDragging, setIsDragging] = useState<'start' | 'end' | null>(null);
  const initialSel = useRef<{ start: number; end: number } | null>(null);
  const dragStart = useRef(0);
  const pinchInfo = useRef<{ d: number; z: number; c: number } | null>(null);
  const scrollDragRef = useRef(0);
  const loopAnim = useRef(new Animated.Value(0)).current;
  const playheadAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const overviewDragMode = useRef<'move' | 'jump'>('jump');
  const overviewDragStart = useRef(0);
  const overviewDragOffset = useRef(0);
  const scrollOffsetRef = useRef(scrollOffset);

  const [visualOffset, setVisualOffset] = useState(scrollOffset);
  const visualOffsetRef = useRef(scrollOffset);
  const animFrameRef = useRef<number | null>(null);
  const detailViewRef = useRef<View | null>(null);
  const detailPageXRef = useRef(0);
  const detailPageWRef = useRef(0);
  const overviewViewRef = useRef<View | null>(null);
  const overviewPageXRef = useRef(0);
  const overviewPageWRef = useRef(0);
  const handleGrabXRef = useRef(-1);

  useEffect(() => {
    scrollOffsetRef.current = scrollOffset;
  }, [scrollOffset]);

  useEffect(() => {
    visualOffsetRef.current = visualOffset;
  }, [visualOffset]);

  useEffect(() => {
    if (animFrameRef.current != null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    const startVal = visualOffsetRef.current;
    const endVal = scrollOffset;
    const delta = endVal - startVal;
    if (Math.abs(delta) < 0.0001) return;
    if (Math.abs(delta) < 0.04) {
      setVisualOffset(endVal);
      return;
    }
    const startTime = Date.now();
    const duration = 320;
    const tick = () => {
      const elapsed = Date.now() - startTime;
      const t1 = Math.min(1, elapsed / duration);
      const ease = 1 - Math.pow(1 - t1, 3);
      setVisualOffset(startVal + delta * ease);
      if (t1 < 1) {
        animFrameRef.current = requestAnimationFrame(tick);
      } else {
        animFrameRef.current = null;
      }
    };
    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      if (animFrameRef.current != null) cancelAnimationFrame(animFrameRef.current);
    };
  }, [scrollOffset]);

  const lastActiveIdRef = useRef(activeRegionId);
  useEffect(() => {
    if (lastActiveIdRef.current !== activeRegionId && activeRegionId !== null) {
      fadeAnim.setValue(0.25);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 380,
        useNativeDriver: false,
      }).start();
    }
    lastActiveIdRef.current = activeRegionId;
  }, [activeRegionId, fadeAnim]);

  const visibleRange = 1 / zoomLevel;
  const viewStart = visualOffset;
  const viewEnd = visualOffset + visibleRange;
  const activeRegion = regions.find((r) => r.id === activeRegionId) ?? regions[0] ?? null;

  useEffect(() => {
    let anim: Animated.CompositeAnimation | null = null;
    if (isLooping) {
      anim = Animated.loop(
        Animated.sequence([
          Animated.timing(loopAnim, { toValue: 1, duration: 900, useNativeDriver: false }),
          Animated.timing(loopAnim, { toValue: 0, duration: 900, useNativeDriver: false }),
        ])
      );
      anim.start();
    } else {
      loopAnim.setValue(0);
    }
    return () => {
      anim?.stop();
    };
  }, [isLooping, loopAnim]);

  useEffect(() => {
    if (!isPlayheadActive || !activeRegion) {
      playheadAnim.setValue(0);
      return;
    }
    const durMs = Math.max(500, activeRegion.duration * 1000);
    playheadAnim.setValue(0);
    const anim = Animated.loop(
      Animated.timing(playheadAnim, {
        toValue: 1,
        duration: durMs,
        useNativeDriver: false,
      })
    );
    anim.start();
    return () => {
      anim.stop();
    };
  }, [isPlayheadActive, activeRegion?.id, activeRegion?.duration, playheadAnim]);

  useEffect(() => {
    if (!isPlayheadActive || !activeRegion) {
      if (onPlayheadTimeUpdate) onPlayheadTimeUpdate(null);
      return;
    }
    let lastReport = 0;
    const listener = playheadAnim.addListener(({ value }) => {
      const now = Date.now();
      if (now - lastReport < 80) return;
      lastReport = now;
      const time = activeRegion.startTime + value * activeRegion.duration;
      if (onPlayheadTimeUpdate) onPlayheadTimeUpdate(time);
    });
    return () => {
      playheadAnim.removeListener(listener);
    };
  }, [isPlayheadActive, activeRegion?.id, activeRegion?.startTime, activeRegion?.duration, playheadAnim, onPlayheadTimeUpdate]);

  const markersData = useMemo(
    () => MOCK_MARKERS.map((m, i) => ({
      ...m,
      timeSeconds: markerTimes && markerTimes[i] != null ? markerTimes[i] : m.timeSeconds,
    })),
    [markerTimes]
  );

  const applyZoom = useCallback((p: number) => (p - viewStart) / visibleRange, [viewStart, visibleRange]);
  const isInView = useCallback((p: number) => p >= viewStart && p <= viewEnd, [viewStart, viewEnd]);

  const detailLocalX = (evt: any) => {
    const px = evt.nativeEvent?.pageX;
    const x0 = detailPageXRef.current;
    const w = detailPageWRef.current;
    if (typeof px === 'number' && isFinite(px) && isFinite(x0) && w > 1) {
      const x = px - x0;
      if (x >= -40 && x <= w + 40) return x;
    }
    return evt.nativeEvent?.locationX ?? 0;
  };
  const overviewLocalX = (evt: any) => {
    const px = evt.nativeEvent?.pageX;
    const x0 = overviewPageXRef.current;
    const w = overviewPageWRef.current;
    if (typeof px === 'number' && isFinite(px) && isFinite(x0) && w > 1) {
      const x = px - x0;
      if (x >= -40 && x <= w + 40) return x;
    }
    return evt.nativeEvent?.locationX ?? 0;
  };

  const mockWaveData = useMemo(() => {
    const data: number[] = [];
    for (let i = 0; i < 280; i++) {
      const base = Math.sin(i * 0.15) * 0.3;
      const noise = (Math.random() - 0.5) * 0.4;
      const burst = MOCK_MARKERS.some((m) => Math.abs(i - (m.timeSeconds / totalDuration) * 280) < 3)
        ? Math.random() * 0.3 + 0.2
        : 0;
      data.push(Math.max(-1, Math.min(1, base + noise + burst)));
    }
    return data;
  }, [totalDuration]);
  // Реальная огибающая записи (уровни из движка), если доступна; иначе демо-волна.
  const waveformData = useMemo(
    () => (waveData && waveData.length >= 10 ? waveData : mockWaveData),
    [waveData, mockWaveData]
  );

  // Реальный спектр из PCM (если передан) вместо демо-кривой; без данных — пустая сетка.
  const frequencyData = useMemo<number[][] | null>(
    () => (spectrumData && spectrumData.length >= 4 ? spectrumData : null),
    [spectrumData]
  );
  const emptyFreqData = useMemo(() => {
    const data: number[][] = [];
    for (let i = 0; i < 64; i++) data.push([0, 0, 0, 0, 0]);
    return data;
  }, []);

  const overviewBars = useMemo(() => {
    const src = peaksData && peaksData.peaks.length >= 20 ? peaksData.peaks : waveformData;
    if (!src || src.length < 10) return [] as number[];
    const target = 100;
    const groupSize = Math.max(1, Math.floor(src.length / target));
    const out: number[] = [];
    for (let i = 0; i < target; i++) {
      let peak = 0;
      const s = i * groupSize;
      const e = Math.min(src.length, s + groupSize);
      for (let j = s; j < e; j++) {
        const v = Math.abs(src[j] || 0);
        if (v > peak) peak = v;
      }
      out.push(peak);
    }
    return out;
  }, [waveformData, peaksData]);

  const visibleBars = useMemo(() => {
    if (zoomLevel === 1) {
      return waveformData.map((amp, idx) => ({ amp, percent: idx / waveformData.length, freqIdx: idx }));
    }
    const startIdx = Math.floor(viewStart * waveformData.length);
    const endIdx = Math.ceil(viewEnd * waveformData.length);
    return waveformData.slice(startIdx, endIdx).map((amp, idx) => ({
      amp,
      percent: (startIdx + idx) / waveformData.length,
      freqIdx: startIdx + idx,
    }));
  }, [waveformData, viewStart, viewEnd, zoomLevel]);

  const overviewWavePts = useMemo(() => {
    const w = Math.max(1, Math.round(overviewWidth));
    const n = Math.max(1, overviewBars.length - 1);
    return overviewBars.map((amp, i) => ({ x: (i / n) * w, amp }));
  }, [overviewBars, overviewWidth]);
  const overviewPath = useMemo(() => buildWavePath(overviewWavePts, OVERVIEW_HEIGHT, 4), [overviewWavePts]);
  const overviewPathInView = useMemo(() => {
    const w = Math.max(1, Math.round(overviewWidth));
    const n = Math.max(1, overviewBars.length - 1);
    const s = Math.max(0, Math.floor(viewStart * overviewBars.length));
    const e = Math.min(overviewBars.length - 1, Math.ceil(viewEnd * overviewBars.length));
    if (e - s < 2) return '';
    const pts: WavePoint[] = overviewBars.slice(s, e + 1).map((amp, k) => ({
      x: ((s + k) / n) * w,
      amp,
    }));
    return buildWavePath(pts, OVERVIEW_HEIGHT, 4);
  }, [overviewBars, overviewWidth, viewStart, viewEnd]);

  const detailWavePts = useMemo(() => {
    const w = Math.max(1, Math.round(detailWidth));
    const src = peaksData && peaksData.peaks.length >= 20 ? peaksData.peaks : null;
    if (src) {
      const cols = src.length;
      const s = Math.max(0, Math.floor(viewStart * cols));
      const e = Math.min(cols - 1, Math.ceil(viewEnd * cols));
      const count = Math.max(1, e - s + 1);
      const out: WavePoint[] = [];
      if (count <= w) {
        for (let k = 0; k < count; k++) {
          out.push({ x: count > 1 ? (k / (count - 1)) * w : w / 2, amp: Math.abs(src[s + k] || 0) });
        }
      } else {
        const per = count / w;
        for (let px = 0; px < w; px++) {
          const a = Math.floor(px * per) + s;
          const b = Math.min(e, Math.floor((px + 1) * per) + s);
          let peak = 0;
          for (let j = a; j <= b; j++) {
            const v = Math.abs(src[j] || 0);
            if (v > peak) peak = v;
          }
          out.push({ x: px + 0.5, amp: peak });
        }
      }
      return out;
    }
    const n = Math.max(1, visibleBars.length - 1);
    return visibleBars.map((bar, i) => ({ x: (i / n) * w, amp: bar.amp }));
  }, [peaksData, viewStart, viewEnd, detailWidth, visibleBars]);
  const detailWavePath = useMemo(() => buildWavePath(detailWavePts, DETAIL_HEIGHT, 3), [detailWavePts]);

  const regionWavePaths = useMemo(() => {
    if (detailWidth < 4) return [] as { id: string; d: string; active: boolean }[];
    const w = Math.max(1, Math.round(detailWidth));
    const out: { id: string; d: string; active: boolean }[] = [];
    const psrc = peaksData && peaksData.peaks.length >= 20 ? peaksData.peaks : null;
    for (const r of regions) {
      if (psrc) {
        const cols = psrc.length;
        const s0 = Math.max(0, Math.floor(r.startPercent * cols));
        const e0 = Math.min(cols - 1, Math.ceil(r.endPercent * cols));
        if (e0 - s0 < 1) continue;
        const a = Math.min(1, Math.max(0, applyZoom(s0 / cols)));
        const b = Math.min(1, Math.max(0, applyZoom(e0 / cols)));
        const span = Math.max(0.0001, b - a);
        const spanW = Math.max(2, Math.round(span * w));
        const count = Math.max(2, e0 - s0 + 1);
        const per = count / spanW;
        const pts: WavePoint[] = [];
        for (let px = 0; px < spanW; px++) {
          const ja = Math.floor(s0 + px * per);
          const jb = Math.min(e0, Math.floor(s0 + (px + 1) * per));
          let peak = 0;
          for (let j = ja; j <= jb; j++) {
            const v = Math.abs(psrc[j] || 0);
            if (v > peak) peak = v;
          }
          pts.push({ x: a * w + ((px + 0.5) / spanW) * span * w, amp: peak });
        }
        out.push({ id: r.id, d: buildWavePath(pts, DETAIL_HEIGHT, 3), active: r.id === activeRegionId });
        continue;
      }
      const n = waveformData.length;
      const s = Math.max(0, Math.floor(r.startPercent * n));
      const e = Math.min(n - 1, Math.ceil(r.endPercent * n));
      if (e - s < 2) continue;
      const a = Math.min(1, Math.max(0, applyZoom(s / n)));
      const b = Math.min(1, Math.max(0, applyZoom(e / n)));
      const span = Math.max(0.0001, b - a);
      const pts: WavePoint[] = [];
      for (let k = s; k <= e; k++) {
        const x = a * w + ((k - s) / Math.max(1, e - s)) * span * w;
        pts.push({ x, amp: waveformData[k] || 0 });
      }
      out.push({ id: r.id, d: buildWavePath(pts, DETAIL_HEIGHT, 3), active: r.id === activeRegionId });
    }
    return out;
  }, [regions, waveformData, peaksData, detailWidth, viewStart, visibleRange, activeRegionId, applyZoom]);

  const freqVisible = useMemo(() => {
    const src = frequencyData ?? emptyFreqData;
    if (zoomLevel === 1) return src;
    const startIdx = Math.floor(viewStart * src.length);
    const endIdx = Math.ceil(viewEnd * src.length);
    return src.slice(startIdx, endIdx);
  }, [frequencyData, emptyFreqData, viewStart, viewEnd, zoomLevel]);
  const freqBandFilter = useCallback((b: number) => {
    if (freqZoomRange === 'low') return b <= 1;
    if (freqZoomRange === 'mid') return b >= 1 && b <= 3;
    if (freqZoomRange === 'high') return b >= 3;
    return true;
  }, [freqZoomRange]);

  const calibrateDetail = () => {
    detailViewRef.current?.measureInWindow((x, _y, w) => {
      if (typeof x === 'number' && isFinite(x) && w > 1) {
        detailPageXRef.current = x;
        detailPageWRef.current = w;
      }
    });
  };
  const calibrateOverview = () => {
    overviewViewRef.current?.measureInWindow((x, _y, w) => {
      if (typeof x === 'number' && isFinite(x) && w > 1) {
        overviewPageXRef.current = x;
        overviewPageWRef.current = w;
      }
    });
  };
  const handleDetailLayout = (e: LayoutChangeEvent) => {
    setDetailWidth(e.nativeEvent.layout.width);
    calibrateDetail();
  };
  const handleOverviewLayout = (e: LayoutChangeEvent) => {
    setOverviewWidth(e.nativeEvent.layout.width);
    calibrateOverview();
  };
  const [freqWidth, setFreqWidth] = useState(300);
  const handleFreqLayout = (e: LayoutChangeEvent) => setFreqWidth(e.nativeEvent.layout.width);

  const startHandleResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        if (!activeRegion) return;
        setIsDragging('start');
        initialSel.current = { start: activeRegion.startPercent, end: activeRegion.endPercent };
        const px = evt.nativeEvent?.pageX;
        handleGrabXRef.current = typeof px === 'number' && isFinite(px) ? px : -1;
        calibrateDetail();
      },
      onPanResponderMove: (evt) => {
        if (!initialSel.current || !activeRegion) return;
        const w = Math.max(1, detailPageWRef.current || detailWidth);
        let dPx = 0;
        const px = evt.nativeEvent?.pageX;
        if (typeof px === 'number' && isFinite(px) && handleGrabXRef.current >= 0) dPx = px - handleGrabXRef.current;
        const realDelta = (dPx / w) * visibleRange;
        const nextStart = Math.max(0, Math.min(initialSel.current.end - 0.002, initialSel.current.start + realDelta));
        onUpdateHandle(activeRegion.id, nextStart, initialSel.current.end);
      },
      onPanResponderRelease: () => setIsDragging(null),
    })
  ).current;

  const endHandleResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        if (!activeRegion) return;
        setIsDragging('end');
        initialSel.current = { start: activeRegion.startPercent, end: activeRegion.endPercent };
        const px = evt.nativeEvent?.pageX;
        handleGrabXRef.current = typeof px === 'number' && isFinite(px) ? px : -1;
        calibrateDetail();
      },
      onPanResponderMove: (evt) => {
        if (!initialSel.current || !activeRegion) return;
        const w = Math.max(1, detailPageWRef.current || detailWidth);
        let dPx = 0;
        const px = evt.nativeEvent?.pageX;
        if (typeof px === 'number' && isFinite(px) && handleGrabXRef.current >= 0) dPx = px - handleGrabXRef.current;
        const realDelta = (dPx / w) * visibleRange;
        const nextEnd = Math.min(1, Math.max(initialSel.current.start + 0.002, initialSel.current.end + realDelta));
        onUpdateHandle(activeRegion.id, initialSel.current.start, nextEnd);
      },
      onPanResponderRelease: () => setIsDragging(null),
    })
  ).current;

  const detailResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 4,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          const t1 = touches[0];
          const t2 = touches[1];
          pinchInfo.current = {
            d: Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY),
            z: zoomLevel,
            c: viewStart + visibleRange / 2,
          };
        } else {
          const lx = detailLocalX(evt);
          dragStart.current = viewStart + (lx / Math.max(1, detailPageWRef.current || detailWidth)) * visibleRange;
        }
      },
      onPanResponderMove: (evt, gs) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          const t1 = touches[0];
          const t2 = touches[1];
          const distance = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
          if (!pinchInfo.current) {
            pinchInfo.current = { d: distance, z: zoomLevel, c: viewStart + visibleRange / 2 };
            return;
          }
          const scale = distance / pinchInfo.current.d;
          onZoom(pinchInfo.current.z * scale, pinchInfo.current.c);
        } else {
          if (regions.length > 1) return;
          const visualPct = detailLocalX(evt) / Math.max(1, detailPageWRef.current || detailWidth);
          const realPct = viewStart + visualPct * visibleRange;
          onDragCreate(dragStart.current, realPct);
        }
      },
      onPanResponderRelease: (evt, gs) => {
        pinchInfo.current = null;
        // Tap-to-seek: if minimal movement, treat as tap and set playhead
        if (Math.abs(gs.dx) < 5 && Math.abs(gs.dy) < 5 && onTapSeek) {
          const visualPct = detailLocalX(evt) / Math.max(1, detailPageWRef.current || detailWidth);
          const realPct = viewStart + visualPct * visibleRange;
          const time = Math.max(0, Math.min(totalDuration, realPct * totalDuration));
          onTapSeek(time);
        }
      },
    })
  ).current;

  const scrollBarResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        scrollDragRef.current = scrollOffset;
      },
      onPanResponderMove: (_, gs) => {
        const delta = gs.dx / detailWidth;
        const maxOff = Math.max(0, 1 - visibleRange);
        onScrollOffset(Math.max(0, Math.min(maxOff, scrollDragRef.current + delta)));
      },
    })
  ).current;

  const overviewResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const x = overviewLocalX(evt);
        const pct = Math.max(0, Math.min(1, x / Math.max(1, overviewPageWRef.current || overviewWidth)));
        const currRange = 1 / zoomLevel;
        const currStart = scrollOffsetRef.current;
        const currEnd = currStart + currRange;
        const inViewport = pct >= currStart && pct <= currEnd;
        overviewDragStart.current = pct;
        overviewDragOffset.current = currStart;
        overviewDragMode.current = inViewport && zoomLevel > 1 ? 'move' : 'jump';
        if (overviewDragMode.current === 'jump') {
          onScrollToPercent(pct);
        }
      },
      onPanResponderMove: (evt) => {
        const x = overviewLocalX(evt);
        const pct = Math.max(0, Math.min(1, x / Math.max(1, overviewPageWRef.current || overviewWidth)));
        const currRange = 1 / zoomLevel;
        if (overviewDragMode.current === 'move') {
          const delta = pct - overviewDragStart.current;
          const newStart = overviewDragOffset.current + delta;
          onScrollOffset(Math.max(0, Math.min(1 - currRange, newStart)));
        } else {
          onScrollToPercent(pct);
        }
      },
    })
  ).current;

  const labelTimes = Array.from({ length: 5 }, (_, i) => (viewStart + (i / 4) * visibleRange) * totalDuration);
  const visibleSeconds = visibleRange * totalDuration;
  const formatLabel = (s: number) => {
    if (visibleSeconds < 5) return s.toFixed(2) + 's';
    if (visibleSeconds < 30) return s.toFixed(1) + 's';
    return formatTime(s);
  };

  const loopBorder = loopAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.accentPrimary, colors.signalActive],
  });
  const loopBg = loopAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(88,166,255,0.08)', 'rgba(63,185,80,0.18)'],
  });

  const playheadLeft = activeRegion
    ? playheadAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [
          `${applyZoom(activeRegion.startPercent) * 100}%`,
          `${applyZoom(activeRegion.endPercent) * 100}%`,
        ],
      })
    : null;

  const overviewPlayheadLeft = activeRegion
    ? playheadAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [
          `${activeRegion.startPercent * 100}%`,
          `${activeRegion.endPercent * 100}%`,
        ],
      })
    : null;

  const freqBandLabels = [
    t('editor.freqLow'),
    t('editor.freqMidLow'),
    t('editor.freqMid'),
    t('editor.freqMidHigh'),
    t('editor.freqHigh'),
  ];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="timeline" size={14} color={colors.accentPrimary} />
        <Text style={styles.title}>{t('editor.timeline')}</Text>
        <View style={styles.zoomControls}>
          <Pressable
            style={[styles.zoomBtn, zoomLevel <= MIN_ZOOM && styles.zoomBtnDisabled]}
            onPress={onZoomOut}
            disabled={zoomLevel <= MIN_ZOOM}
            hitSlop={6}
          >
            <MaterialIcons name="zoom-out" size={14} color={zoomLevel <= MIN_ZOOM ? colors.textMuted : colors.textPrimary} />
          </Pressable>
          <Pressable style={styles.zoomLabel} onPress={onResetZoom} hitSlop={6}>
            <Text style={styles.zoomLabelText}>{zoomLevel.toFixed(1)}x</Text>
          </Pressable>
          <Pressable
            style={[styles.zoomBtn, zoomLevel >= MAX_ZOOM && styles.zoomBtnDisabled]}
            onPress={onZoomIn}
            disabled={zoomLevel >= MAX_ZOOM}
            hitSlop={6}
          >
            <MaterialIcons name="zoom-in" size={14} color={zoomLevel >= MAX_ZOOM ? colors.textMuted : colors.textPrimary} />
          </Pressable>
        </View>
        <Text style={styles.duration}>{formatTime(totalDuration)}</Text>
      </View>

      {/* SELECTION INFO */}
      {activeRegion ? (
        <Animated.View style={[styles.selectionBadge, isLooping && styles.selectionBadgeLoop, { opacity: fadeAnim }]}>
          {isLooping ? (
            <MaterialIcons name="loop" size={14} color={colors.signalActive} />
          ) : (
            <MaterialIcons name="crop" size={14} color={colors.accentPrimary} />
          )}
          <Text style={[styles.selectionLabel, isLooping && { color: colors.signalActive }]}>
            {regions.length > 1 ? t('editor.regions', { count: regions.length }) : t('editor.selection')}
          </Text>
          {regions.length === 1 ? (
            <>
              <Text style={[styles.selectionTime, isLooping && { color: colors.signalActive }]}>
                {formatPrecise(activeRegion.startTime)}
              </Text>
              <MaterialIcons name="arrow-right-alt" size={14} color={colors.textMuted} />
              <Text style={[styles.selectionTime, isLooping && { color: colors.signalActive }]}>
                {formatPrecise(activeRegion.endTime)}
              </Text>
            </>
          ) : (
            <Text style={styles.selectionTime}>
              {t('editor.activeRegion', { num: regions.findIndex((r) => r.id === activeRegion.id) + 1 })}
            </Text>
          )}
          <View style={[styles.durBadge, isLooping && { backgroundColor: colors.signalActive }]}>
            <Text style={styles.durBadgeText}>
              {activeRegion.duration < 60 ? `${activeRegion.duration.toFixed(1)}s` : formatPrecise(activeRegion.duration)}
            </Text>
          </View>
        </Animated.View>
      ) : (
        <View style={styles.hint}>
          <MaterialIcons name="touch-app" size={13} color={colors.textMuted} />
          <Text style={styles.hintText}>{t('editor.pinchHint')}</Text>
        </View>
      )}

      <View style={styles.timeLabels}>
        {labelTimes.map((time, i) => (
          <Text key={i} style={styles.timeLabel}>
            {formatLabel(time)}
          </Text>
        ))}
      </View>

      <View style={styles.rulerRow} pointerEvents="none">
        {detailWidth > 4 ? (() => {
          const w = Math.max(1, Math.round(detailWidth));
          const major = [0, 1, 2, 3, 4].map((i) => (i / 4) * w);
          const minors: number[] = [];
          if (visibleSeconds <= 12) {
            const startSec = viewStart * totalDuration;
            const endSec = viewEnd * totalDuration;
            const step = visibleSeconds <= 3 ? 0.5 : 1;
            for (let s = Math.ceil(startSec / step) * step; s <= endSec + 1e-9; s += step) {
              const p = (s / totalDuration - viewStart) / visibleRange;
              if (p >= 0 && p <= 1) minors.push(p * w);
            }
          }
          return (
            <Svg width="100%" height="100%" viewBox={`0 0 ${w} 12`} preserveAspectRatio="none">
              <Line x1={0} y1={11} x2={w} y2={11} stroke={colors.textMuted} strokeWidth={1} opacity={0.5} />
              {major.map((x, i) => (
                <Line key={`mt-${i}`} x1={x} y1={0} x2={x} y2={9} stroke={colors.textMuted} strokeWidth={1} />
              ))}
              {minors.slice(0, 60).map((x, i) => (
                <Line key={`nt-${i}`} x1={x} y1={5} x2={x} y2={10} stroke={colors.textMuted} strokeWidth={0.5} opacity={0.55} />
              ))}
            </Svg>
          );
        })() : null}
      </View>

      <View ref={detailViewRef} style={styles.waveformContainer} onLayout={handleDetailLayout} {...detailResponder.panHandlers}>
        <View style={styles.waveformCenter} />

        <View style={styles.waveform} pointerEvents="none">
          {detailWidth > 4 ? (
            <Svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${Math.max(1, Math.round(detailWidth))} ${DETAIL_HEIGHT}`}
              preserveAspectRatio="none"
            >
              <Path d={detailWavePath} fill="#1E8F86" />
              {regionWavePaths.map((rp) => (
                <Path
                  key={`rw-${rp.id}`}
                  d={rp.d}
                  fill={rp.active ? '#42E8D8' : '#2FA8A0'}
                  opacity={rp.active ? 0.95 : 0.8}
                />
              ))}
            </Svg>
          ) : null}
        </View>
        {regions.map((region) => {
          if (region.endPercent < viewStart || region.startPercent > viewEnd) return null;
          const vS = Math.max(0, applyZoom(region.startPercent));
          const vE = Math.min(1, applyZoom(region.endPercent));
          const isActive = activeRegion?.id === region.id;
          const looping = isActive && isLooping;
          return (
            <Pressable
              key={region.id}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${vS * 100}%`,
                width: `${(vE - vS) * 100}%`,
                zIndex: isActive ? 4 : 3,
              }}
              onPress={() => onSetActiveRegion(region.id)}
            >
              {looping ? (
                <Animated.View style={[styles.regionBox, styles.regionOverlay, { borderColor: loopBorder, backgroundColor: loopBg }]} />
              ) : isActive ? (
                <Animated.View
                  style={[
                    styles.regionBox,
                    styles.regionOverlay,
                    {
                      borderColor: 'rgba(255,255,255,0.55)',
                      backgroundColor: 'rgba(180,180,180,0.22)',
                      opacity: fadeAnim,
                    },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.regionBox,
                    {
                      borderColor: 'rgba(255,255,255,0.35)',
                      backgroundColor: 'rgba(180,180,180,0.1)',
                      borderStyle: 'dashed',
                    },
                  ]}
                />
              )}
              {region.fromMarker ? (
                <View style={styles.markerBadge}>
                  <Text style={styles.markerBadgeText}>#{region.fromMarker}</Text>
                </View>
              ) : null}
              {looping ? (
                <View style={styles.loopBadge}>
                  <MaterialIcons name="loop" size={9} color={colors.background} />
                  <Text style={styles.loopBadgeText}>LOOP</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}

        {isPlayheadActive && activeRegion && playheadLeft ? (
          <Animated.View pointerEvents="none" style={[styles.playhead, { left: playheadLeft }]}>
            <View style={styles.playheadHead} />
            <View style={styles.playheadLine} />
            <View style={styles.playheadTriangle} />
          </Animated.View>
        ) : manualPlayheadTime !== null && manualPlayheadTime !== undefined ? (() => {
          const p = manualPlayheadTime / totalDuration;
          if (!isInView(p)) return null;
          const leftPct = applyZoom(p) * 100;
          return (
            <View pointerEvents="none" style={[styles.playhead, { left: `${leftPct}%` }]}>
              <View style={styles.playheadHead} />
              <View style={styles.playheadLine} />
              <View style={styles.playheadTriangle} />
            </View>
          );
        })() : null}

        {activeRegion && isInView(activeRegion.startPercent) ? (
          <View
            style={[styles.handleC, { left: `${applyZoom(activeRegion.startPercent) * 100}%` }]}
            {...startHandleResponder.panHandlers}
          >
            <View style={[styles.handleLine, isDragging === 'start' && styles.handleLineActive]} />
            <View style={[styles.handleGrip, isDragging === 'start' && styles.handleGripActive]}>
              <View style={styles.gripBar} />
              <View style={styles.gripBar} />
            </View>
          </View>
        ) : null}

        {activeRegion && isInView(activeRegion.endPercent) ? (
          <View
            style={[styles.handleC, { left: `${applyZoom(activeRegion.endPercent) * 100}%` }]}
            {...endHandleResponder.panHandlers}
          >
            <View style={[styles.handleLine, isDragging === 'end' && styles.handleLineActive]} />
            <View style={[styles.handleGrip, isDragging === 'end' && styles.handleGripActive]}>
              <View style={styles.gripBar} />
              <View style={styles.gripBar} />
            </View>
          </View>
        ) : null}

        {markersData.map((marker) => {
          const realPercent = marker.timeSeconds / totalDuration;
          if (!isInView(realPercent)) return null;
          const visualPercent = applyZoom(realPercent);
          const isSelected = selectedMarker === marker.id;
          return (
            <Pressable
              key={marker.id}
              style={[styles.markerHit, { left: `${visualPercent * 100}%` }]}
              onPress={() => onSelectMarker(isSelected ? null : marker.id)}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            >
              <View
                style={[
                  styles.markerDot,
                  {
                    backgroundColor: isSelected ? colors.aiHighConfidence : colors.aiDetection,
                    width: isSelected ? 10 : 8,
                    height: isSelected ? 10 : 8,
                    opacity: isSelected ? 1 : 0.85,
                  },
                ]}
              />
              {isSelected ? <View style={styles.markerLine} /> : null}
            </Pressable>
          );
        })}
      </View>

      {/* FREQUENCY / SPECTROGRAM — сворачиваемая панель */}
      <View style={styles.freqToggleRow}>
        <Pressable style={styles.freqToggle} onPress={() => setFreqOpen((v) => !v)} hitSlop={6}>
          <MaterialIcons name="graphic-eq" size={12} color={colors.textSecondary} />
          <Text style={styles.freqToggleText}>{t('editor.freqPanelTitle')}</Text>
          <MaterialIcons name={freqOpen ? 'expand-less' : 'expand-more'} size={16} color={colors.textMuted} />
        </Pressable>
        {freqOpen && onFreqZoomChange ? (
          <View style={styles.freqZoomChips}>
            {(['full', 'low', 'mid', 'high'] as const).map((range) => {
              const isActive = freqZoomRange === range;
              return (
                <Pressable
                  key={range}
                  style={[styles.freqZoomChip, isActive && styles.freqZoomChipActive]}
                  onPress={() => onFreqZoomChange(range)}
                  hitSlop={4}
                >
                  <Text style={[styles.freqZoomChipText, isActive && styles.freqZoomChipTextActive]}>
                    {t(`editor.freqZoom${range.charAt(0).toUpperCase() + range.slice(1)}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
      {freqOpen ? (
      <View style={styles.freqRow}>
        <View style={styles.freqLabels} pointerEvents="none">
          {(() => {
            let labels = freqBandLabels;
            if (freqZoomRange === 'low') labels = [t('editor.freqLow'), '250Hz', '500Hz', '750Hz', '1kHz'];
            else if (freqZoomRange === 'mid') labels = ['500Hz', '1kHz', '2kHz', '3kHz', '4kHz'];
            else if (freqZoomRange === 'high') labels = ['4kHz', '6kHz', '10kHz', '14kHz', '20kHz'];
            return labels.map((label, i) => (
              <Text key={i} style={styles.freqLabel}>{label}</Text>
            ));
          })()}
        </View>
        <View style={styles.freqContainer} onLayout={handleFreqLayout}>
          <View style={styles.freqGrid} pointerEvents="none">
            {freqWidth > 4 ? (() => {
              const w = Math.max(1, Math.round(freqWidth));
              const h = FREQ_HEIGHT;
              const cols = Math.max(1, freqVisible.length);
              const colW = w / cols;
              const bandH = h / FREQ_BANDS;
              // Сглаживание по соседним колонкам: сплошное поле вместо отдельных полос.
              const smoothed: number[][] = freqVisible.map((col, i) =>
                col.map((v, b) => {
                  const a = freqVisible[i - 1]?.[b] ?? v;
                  const c = freqVisible[i + 1]?.[b] ?? v;
                  return (a + v + c) / 3;
                })
              );
              // Контраст: если спектр в целом тихий — растягиваем максимум к заметной яркости.
              let maxI = 0.0001;
              for (const col of smoothed) for (const v of col) if (v > maxI) maxI = v;
              const gain = maxI < 0.45 ? Math.min(3.5, 0.85 / maxI) : 1;
              const rects: React.ReactElement[] = [];
              smoothed.forEach((col, colIdx) => {
                col.forEach((intensity, bIdx) => {
                  if (!freqBandFilter(bIdx)) return;
                  const boosted = Math.max(0, Math.min(1, (freqZoomRange !== 'full' ? intensity * 1.4 : intensity) * gain));
                  rects.push(
                    <Rect
                      key={`fq-${colIdx}-${bIdx}`}
                      x={colIdx * colW}
                      y={h - (bIdx + 1) * bandH}
                      width={colW + 0.5}
                      height={bandH}
                      fill={specColor(boosted)}
                      fillOpacity={1}
                    />
                  );
                });
              });
              return (
                <Svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
                  {rects}
                </Svg>
              );
            })() : null}
          </View>
        </View>
      </View>
      ) : null}

      {zoomLevel > 1 ? (
        <View style={styles.scrollBar} {...scrollBarResponder.panHandlers}>
          <View style={styles.scrollBarTrack} />
          <View
            style={[
              styles.scrollBarThumb,
              { left: `${viewStart * 100}%`, width: `${visibleRange * 100}%` },
            ]}
          />
        </View>
      ) : null}

      {selectedMarker ? (
        <MarkerDetail
          marker={MOCK_MARKERS.find((m) => m.id === selectedMarker) || null}
          classLabel={t('editor.detClassLabel')}
        />
      ) : null}
    </View>
  );
}

function MarkerDetail({ marker, classLabel }: { marker: AIMarkerData | null; classLabel: string }) {
  if (!marker) return null;
  const isHigh = marker.confidence >= 0.8;
  return (
    <View style={[styles.detailCard, { borderColor: isHigh ? colors.aiHighConfidence : colors.aiDetection }]}>
      <View style={styles.detailRow}>
        <MaterialIcons name="auto-awesome" size={14} color={isHigh ? colors.aiHighConfidence : colors.aiDetection} />
        <Text style={styles.detailTime}>{formatPrecise(marker.timeSeconds)}</Text>
        <View
          style={[
            styles.confBadge,
            { backgroundColor: isHigh ? 'rgba(248,81,73,0.15)' : 'rgba(210,153,34,0.15)' },
          ]}
        >
          <Text style={[styles.confText, { color: isHigh ? colors.aiHighConfidence : colors.aiDetection }]}>
            {(marker.confidence * 100).toFixed(0)}%
          </Text>
        </View>
      </View>
      <Text style={styles.detailLabel}>
        {classLabel} <Text style={styles.detailValue}>{marker.label}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  title: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, flex: 1 },
  zoomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 8,
    padding: 2,
  },
  zoomBtn: { width: 28, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  zoomBtnDisabled: { opacity: 0.4 },
  zoomLabel: { paddingHorizontal: 8, height: 24, alignItems: 'center', justifyContent: 'center', minWidth: 36 },
  zoomLabelText: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  duration: { color: colors.textPrimary, fontSize: 11, fontFamily: 'monospace', fontWeight: '600' },
  panelLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 2,
    marginBottom: 4,
  },
  panelLabelText: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  panelLabelHint: {
    color: colors.textMuted,
    fontSize: 9,
    fontStyle: 'italic',
    flex: 1,
  },
  overviewContainer: {
    height: OVERVIEW_HEIGHT,
    backgroundColor: colors.background,
    borderRadius: borderRadius.sm,
    overflow: 'hidden',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    position: 'relative',
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  overviewCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(88,166,255,0.15)',
  },
  overviewWave: {
    flexDirection: 'row',
    alignItems: 'center',
    height: '100%',
    paddingHorizontal: 1,
    gap: 1,
  },
  overviewBar: { flex: 1, borderRadius: 1, minWidth: 1 },
  viewportBox: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: colors.signalActive,
    backgroundColor: 'rgba(63,185,80,0.12)',
    borderRadius: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  viewportEdge: {
    width: 4,
    height: '100%',
    backgroundColor: colors.signalActive,
  },
  viewportEdgeRight: {
    width: 4,
    height: '100%',
    backgroundColor: colors.signalActive,
  },
  viewportCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.7,
  },
  selectionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(88,166,255,0.08)',
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: spacing.sm,
  },
  selectionBadgeLoop: { backgroundColor: 'rgba(63,185,80,0.1)', borderColor: 'rgba(63,185,80,0.3)' },
  selectionLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  selectionTime: { color: colors.accentPrimary, fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  durBadge: {
    marginLeft: 'auto',
    backgroundColor: colors.accentPrimary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  durBadgeText: { color: colors.background, fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, marginBottom: spacing.xs },
  hintText: { color: colors.textMuted, fontSize: 11 },
  timeLabels: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, paddingHorizontal: 2 },
  timeLabel: { color: colors.textMuted, fontSize: 9, fontFamily: 'monospace' },
  waveformContainer: {
    height: DETAIL_HEIGHT,
    backgroundColor: colors.background,
    borderRadius: borderRadius.sm,
    overflow: 'hidden',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  waveformCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1,
    backgroundColor: colors.surfaceBorder,
  },
  waveform: { flexDirection: 'row', alignItems: 'center', height: '100%', paddingHorizontal: 2, gap: 1 },
  waveBar: { flex: 1, borderRadius: 1, minWidth: 1 },
  regionBox: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 2,
    borderBottomWidth: 2,
  },
  regionOverlay: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderStyle: 'dashed',
  },
  markerBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: colors.aiDetection,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    zIndex: 6,
  },
  markerBadgeText: { color: colors.background, fontSize: 8, fontWeight: '800', fontFamily: 'monospace' },
  loopBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: colors.signalActive,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
    zIndex: 6,
  },
  loopBadgeText: { color: colors.background, fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    alignItems: 'center',
    zIndex: 9,
  },
  playheadLine: {
    width: 2,
    flex: 1,
    backgroundColor: 'colors.accentPrimary',
    shadowColor: 'colors.accentPrimary',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
  },
  playheadHead: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'colors.accentPrimary',
    borderWidth: 2,
    borderColor: colors.background,
    marginBottom: -2,
    shadowColor: 'colors.accentPrimary',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 6,
  },
  playheadTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: 'colors.accentPrimary',
    marginTop: -2,
    marginLeft: -6,
  },
  playheadFoot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'colors.accentPrimary',
    marginTop: -2,
    opacity: 0.8,
  },
  handleC: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 28,
    marginLeft: -14,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  handleLine: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.accentPrimary },
  handleLineActive: {
    width: 3,
    backgroundColor: '#7CC4FF',
    shadowColor: colors.accentPrimary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  handleGrip: {
    width: 16,
    height: 36,
    backgroundColor: colors.accentPrimary,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
  },
  handleGripActive: { backgroundColor: '#7CC4FF', transform: [{ scaleY: 1.1 }] },
  gripBar: { width: 7, height: 2, borderRadius: 1, backgroundColor: 'rgba(13,17,23,0.6)' },
  markerHit: { position: 'absolute', top: 0, alignItems: 'center', width: 20, marginLeft: -10, zIndex: 5 },
  markerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.aiDetection,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.4,
    shadowRadius: 2,
    elevation: 2,
  },
  markerLine: { width: 1, height: 82, backgroundColor: 'rgba(255,255,255,0.3)' },
  freqZoomChips: {
    flexDirection: 'row',
    gap: 3,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 8,
    padding: 2,
  },
  freqZoomChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  freqZoomChipActive: { backgroundColor: colors.accentPrimary },
  freqZoomChipText: { color: colors.textSecondary, fontSize: 9, fontWeight: '700' },
  freqZoomChipTextActive: { color: colors.background },
  freqRow: {
    flexDirection: 'row',
    height: FREQ_HEIGHT,
    marginTop: 2,
    marginBottom: 4,
    gap: 4,
  },
  freqLabels: {
    width: 40,
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    paddingVertical: 2,
  },
  freqLabel: {
    color: colors.textMuted,
    fontSize: 8,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
  freqContainer: {
    flex: 1,
    height: FREQ_HEIGHT,
    backgroundColor: colors.background,
    borderRadius: borderRadius.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  freqGrid: {
    flex: 1,
    flexDirection: 'row',
    gap: 0.5,
  },
  freqColumn: {
    flex: 1,
    flexDirection: 'column-reverse',
    height: '100%',
  },
  scrollBar: { height: 16, marginTop: 6, justifyContent: 'center', position: 'relative' },
  scrollBarTrack: { height: 4, backgroundColor: colors.surfaceElevated, borderRadius: 2 },
  scrollBarThumb: {
    position: 'absolute',
    height: 8,
    backgroundColor: colors.accentPrimary,
    borderRadius: 4,
    top: 4,
    minWidth: 20,
  },
  detailCard: {
    marginTop: spacing.sm,
    padding: spacing.sm + 2,
    backgroundColor: 'rgba(22,27,34,0.8)',
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    gap: 6,
  },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detailTime: { color: colors.textPrimary, fontSize: 13, fontFamily: 'monospace', fontWeight: '600', flex: 1 },
  confBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  confText: { fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  detailLabel: { color: colors.textSecondary, fontSize: 11 },
  detailValue: { color: colors.textPrimary, fontWeight: '600' },
  rulerRow: { height: 12, marginHorizontal: 2, marginBottom: 4 },
  rulerSvg: { flex: 1 },
  freqToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 2,
  },
  freqToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingRight: 8,
  },
  freqToggleText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
});


