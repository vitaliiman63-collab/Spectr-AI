
import React, { useEffect, useState, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, PanResponder, LayoutChangeEvent } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import { patchFeed } from '@/hooks/useAudioRecorder';

const NOISE_TYPE_IDS = ['white', 'pink', 'sweep', 'tone'] as const;

const NOISE_ICONS: Record<typeof NOISE_TYPE_IDS[number], keyof typeof MaterialIcons.glyphMap> = {
  white: 'blur-on',
  pink: 'waves',
  sweep: 'wifi-tethering',
  tone: 'music-note',
};

interface DragSliderProps {
  value: number;
  onChange: (v: number) => void;
  color: string;
  disabled?: boolean;
}

function DragSlider({ value, onChange, color, disabled }: DragSliderProps) {
  const widthRef = useRef(200);
  const viewXRef = useRef(0);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const viewRef = useRef<any>(null);

  const updateFromPageX = (pageX: number) => {
    const w = widthRef.current > 0 ? widthRef.current : 1;
    const pct = Math.max(0, Math.min(100, ((pageX - viewXRef.current) / w) * 100));
    onChange(Math.round(pct));
  };

  // Истинная левая граница слайдера в координатах экрана. На Android locationX
  // в grant-событии бывает неверным (ноль или координата чужого вида) — ползунок
  // тогда прыгал в случайную позицию и весь жест «дёргался». Поэтому: быстрый
  // отклик по валидному locationX, а точную калибровку даёт measureInWindow.
  const calibrate = () => {
    viewRef.current?.measureInWindow?.((x: number, _y: number, w: number) => {
      if (typeof x === 'number' && Number.isFinite(x)) viewXRef.current = x;
      if (typeof w === 'number' && w > 0) widthRef.current = w;
    });
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderGrant: (e) => {
        const pageX = e.nativeEvent.pageX;
        const loc = e.nativeEvent.locationX as number | undefined;
        if (typeof loc === 'number' && Number.isFinite(loc) && loc > 1 && loc <= widthRef.current + 8) {
          viewXRef.current = pageX - loc;
        }
        calibrate();
        updateFromPageX(pageX);
      },
      onPanResponderMove: (e) => {
        updateFromPageX(e.nativeEvent.pageX);
      },
    })
  ).current;

  const onLayout = (ev: LayoutChangeEvent) => {
    widthRef.current = ev.nativeEvent.layout.width;
    calibrate();
  };

  return (
    <View ref={viewRef} style={styles.sliderHitArea} {...responder.panHandlers} onLayout={onLayout}>
      <View style={styles.sliderTrack}>
        <View style={[styles.sliderFill, { width: `${value}%`, backgroundColor: color }]} />
        <View style={[styles.sliderThumb, { left: `${value}%`, backgroundColor: color, shadowColor: color }]} />
      </View>
    </View>
  );
}

export function SignalGenerator() {
  const { t } = useLanguage();
  const rec = useRecordingSessions();
  const [activeType, setActiveType] = useState<typeof NOISE_TYPE_IDS[number]>('white');
  const [isPlaying, setIsPlaying] = useState(false);
  const [amplitude, setAmplitude] = useState(65);
  const [outputLevel, setOutputLevel] = useState(75);

  // Пока генератор «играет», питаем монитор реального времени через движок
  // (patchFeed). Параметры читаем из refs — интервал не зависит от ре-рендеров.
  const feedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const paramsRef = useRef({ activeType, amplitude, outputLevel });
  paramsRef.current = { activeType, amplitude, outputLevel };

  const stopFeed = () => {
    if (feedTimerRef.current) {
      clearInterval(feedTimerRef.current);
      feedTimerRef.current = null;
    }
    patchFeed(null);
  };

  const startFeed = () => {
    if (feedTimerRef.current) return;
    const t0 = Date.now();
    feedTimerRef.current = setInterval(() => {
      const { activeType, amplitude, outputLevel } = paramsRef.current;
      const base = (amplitude * outputLevel) / 100;
      if (base <= 0) return; // выход замучен — монитору тихо
      const ts = (Date.now() - t0) / 1000;
      let v = base;
      if (activeType === 'white') v = base * (0.7 + Math.random() * 0.3);
      else if (activeType === 'tone') v = base * (0.6 + 0.4 * Math.abs(Math.sin(ts * 2)));
      else if (activeType === 'sweep') v = base * (0.25 + 0.75 * Math.abs(Math.sin(ts * 0.9)));
      else v = base * (0.78 + 0.14 * Math.sin(ts * 3.7) + Math.random() * 0.08);
      patchFeed(Math.max(0, Math.min(1, v)));
    }, 90);
  };

  useEffect(() => {
    return () => stopFeed();
  }, []);

  const handleTogglePlay = () => {
    const nextPlaying = !isPlaying;
    setIsPlaying(nextPlaying);
    if (nextPlaying) {
      startFeed();
      const noiseLabel = getNoiseLabel(activeType);
      if (!rec.isRecording) {
        rec.startRecording(`signal_gen:${activeType}`, noiseLabel, colors.signalActive);
      }
    } else {
      stopFeed();
      if (rec.isRecording && rec.source?.startsWith('signal_gen:')) {
        rec.stopRecording();
      }
    }
  };

  const getNoiseLabel = (id: typeof NOISE_TYPE_IDS[number]) => {
    switch (id) {
      case 'white': return t('studio.noiseWhite');
      case 'pink': return t('studio.noisePink');
      case 'sweep': return t('studio.noiseSweep');
      case 'tone': return t('studio.noiseTone');
    }
  };

  const effectiveOutput = isPlaying ? (amplitude * outputLevel) / 100 : 0;
  const outputDb = outputLevel === 0 ? '-∞' : `-${(100 - outputLevel).toFixed(0)} dB`;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="tune" size={16} color={colors.accentPrimary} />
        <Text style={styles.title}>{t('studio.signalGenerator')}</Text>
      </View>

      <View style={styles.typeSelector}>
        {NOISE_TYPE_IDS.map((id) => (
          <Pressable
            key={id}
            style={[
              styles.typeButton,
              activeType === id && styles.typeButtonActive,
            ]}
            onPress={() => setActiveType(id)}
          >
            <MaterialIcons
              name={NOISE_ICONS[id]}
              size={18}
              color={activeType === id ? colors.accentPrimary : colors.textSecondary}
            />
            <Text
              style={[
                styles.typeLabel,
                activeType === id && styles.typeLabelActive,
              ]}
            >
              {getNoiseLabel(id)}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.amplitudeSection}>
        <View style={styles.amplitudeHeader}>
          <Text style={styles.paramLabel}>{t('studio.amplitude')}</Text>
          <Text style={styles.paramValue}>{amplitude}%</Text>
        </View>
        <DragSlider value={amplitude} onChange={setAmplitude} color={colors.accentPrimary} />
      </View>

      <View style={styles.amplitudeSection}>
        <View style={styles.amplitudeHeader}>
          <Text style={styles.paramLabel}>{t('studio.outputLevel')}</Text>
          <Text style={[styles.paramValue, { color: outputLevel > 85 ? colors.aiHighConfidence : colors.signalActive }]}>
            {outputDb}
          </Text>
        </View>
        <DragSlider value={outputLevel} onChange={setOutputLevel} color={colors.signalActive} />
        <Text style={styles.hint}>{t('studio.outputLevelHint')}</Text>
      </View>

      <View style={styles.meterSection}>
        <Text style={styles.meterLabel}>
          {outputLevel === 0 ? t('studio.outputMute') : outputLevel > 85 ? t('studio.outputBoost') : t('studio.outputLevel')}
        </Text>
        <View style={styles.meterTrack}>
          <View
            style={[
              styles.meterFill,
              {
                width: `${effectiveOutput}%`,
                backgroundColor: outputLevel > 85 ? colors.aiHighConfidence : colors.signalActive,
              },
            ]}
          />
        </View>
      </View>

      <Pressable
        style={[styles.startButton, isPlaying && styles.startButtonActive]}
        onPress={handleTogglePlay}
      >
        <MaterialIcons
          name={isPlaying ? 'stop' : 'play-arrow'}
          size={22}
          color={isPlaying ? colors.background : colors.textPrimary}
        />
        <Text style={[styles.startButtonText, isPlaying && styles.startButtonTextActive]}>
          {isPlaying ? t('studio.stop') : t('studio.start')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  title: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  typeSelector: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  typeButton: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.sm + 2,
    borderRadius: borderRadius.sm, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: 'transparent', gap: 4,
  },
  typeButtonActive: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88, 166, 255, 0.08)' },
  typeLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '500' },
  typeLabelActive: { color: colors.accentPrimary },
  amplitudeSection: { marginBottom: spacing.md },
  amplitudeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  paramLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '500' },
  paramValue: { color: colors.textPrimary, fontSize: 13, fontFamily: 'monospace', fontWeight: '600' },
  hint: { color: colors.textMuted, fontSize: 10, marginTop: 4, fontStyle: 'italic' },
  sliderHitArea: { paddingVertical: 10, justifyContent: 'center' },
  sliderTrack: { height: 6, backgroundColor: colors.surfaceElevated, borderRadius: 3, position: 'relative', justifyContent: 'center' },
  sliderFill: { height: 6, borderRadius: 3 },
  sliderThumb: {
    position: 'absolute', width: 18, height: 18, borderRadius: 9,
    marginLeft: -9, top: -6,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6, shadowRadius: 5, elevation: 6,
    borderWidth: 2, borderColor: '#FFF',
  },
  meterSection: { marginBottom: spacing.lg },
  meterLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '500', marginBottom: spacing.xs },
  meterTrack: { height: 4, backgroundColor: colors.surfaceElevated, borderRadius: 2, overflow: 'hidden' },
  meterFill: { height: 4, borderRadius: 2 },
  startButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, paddingVertical: 12, borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  startButtonActive: { backgroundColor: colors.signalActive, borderColor: colors.signalActive },
  startButtonText: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', letterSpacing: 1 },
  startButtonTextActive: { color: colors.background },
});

