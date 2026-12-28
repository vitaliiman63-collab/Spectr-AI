
import React, { useEffect, useState, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, PanResponder, LayoutChangeEvent, Platform } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import { patchFeed } from '@/hooks/useAudioRecorder';
import * as FileSystem from 'expo-file-system';
import { createAudioPlayer } from 'expo-audio';

const NOISE_TYPE_IDS = ['white', 'pink', 'sweep', 'tone'] as const;

const NOISE_ICONS: Record<typeof NOISE_TYPE_IDS[number], keyof typeof MaterialIcons.glyphMap> = {
  white: 'blur-on',
  pink: 'waves',
  sweep: 'wifi-tethering',
  tone: 'music-note',
};

// ---- Реальный синтез сигналов ----
// Генератор больше не только «рисует» монитор: собираем WAV-файлы и играем их
// через динамик (expo-audio). Файл генерируется один раз и кэшируется, громкость
// живёт на плеере и меняется ползунками без пересоздания.
const GEN_SAMPLE_RATE = 44100;
const wavFiles = new Map<string, string>();

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const len = bytes.length;
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunks.push(B64[(n >> 18) & 63], B64[(n >> 12) & 63], B64[(n >> 6) & 63], B64[n & 63]);
  }
  if (len - i === 1) {
    const n = bytes[i] << 16;
    chunks.push(B64[(n >> 18) & 63], B64[(n >> 12) & 63], '==');
  } else if (len - i === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    chunks.push(B64[(n >> 18) & 63], B64[(n >> 12) & 63], B64[(n >> 6) & 63], '=');
  }
  return chunks.join('');
}

function encodeWav(samples: Int16Array, sampleRate: number): string {
  const dataLen = samples.length * 2;
  const buf = new Uint8Array(44 + dataLen);
  const w = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  const u32 = (off: number, v: number) => {
    buf[off] = v & 0xff; buf[off + 1] = (v >>> 8) & 0xff; buf[off + 2] = (v >>> 16) & 0xff; buf[off + 3] = (v >>> 24) & 0xff;
  };
  const u16 = (off: number, v: number) => {
    buf[off] = v & 0xff; buf[off + 1] = (v >>> 8) & 0xff;
  };
  w(0, 'RIFF'); u32(4, buf.length - 8); w(8, 'WAVE');
  w(12, 'fmt '); u32(16, 16); u16(20, 1); u16(22, 1);
  u32(24, sampleRate); u32(28, sampleRate * 2); u16(32, 2); u16(34, 16);
  w(36, 'data'); u32(40, dataLen);
  for (let i = 0; i < samples.length; i++) {
    buf[44 + 2 * i] = samples[i] & 0xff;
    buf[45 + 2 * i] = (samples[i] >> 8) & 0xff;
  }
  return bytesToBase64(buf);
}

async function ensureGenWav(type: string, toneFreq: number): Promise<string | null> {
  const key = type === 'tone' ? `tone_${toneFreq}` : type;
  const cached = wavFiles.get(key);
  if (cached) return cached;
  try {
    const dir = FileSystem.cacheDirectory;
    if (!dir) return null;
    const fileUri = `${dir}spectrai_gen_${key}.wav`;
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) {
      const sr = GEN_SAMPLE_RATE;
      let n: number;
      if (type === 'tone') {
        const cycles = Math.max(1, Math.round(toneFreq * 2)); // ~2 с, фаза непрерывна на стыке лупа
        n = Math.round((cycles / toneFreq) * sr);
      } else {
        n = Math.round((type === 'sweep' ? 8 : 6) * sr);
      }
      const samples = new Int16Array(n);
      if (type === 'white') {
        for (let i = 0; i < n; i++) samples[i] = Math.round((Math.random() * 2 - 1) * 32000);
      } else if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < n; i++) {
          const wv = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + wv * 0.0555179;
          b1 = 0.99332 * b1 + wv * 0.0750759;
          b2 = 0.969 * b2 + wv * 0.153852;
          b3 = 0.8665 * b3 + wv * 0.3104856;
          b4 = 0.55 * b4 + wv * 0.5329522;
          b5 = -0.7616 * b5 - wv * 0.016898;
          const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + wv * 0.5362;
          b6 = wv * 0.115926;
          samples[i] = Math.round(Math.max(-1, Math.min(1, out * 0.11)) * 32000);
        }
      } else if (type === 'tone') {
        for (let i = 0; i < n; i++) {
          samples[i] = Math.round(Math.sin((2 * Math.PI * toneFreq * i) / sr) * 30000);
        }
      } else {
        // Лог-свип 20 Гц → 20 кГц за 8 секунд
        const T = 8; const k = Math.log(20000 / 20);
        let phase = 0;
        for (let i = 0; i < n; i++) {
          const t = i / sr;
          const f = 20 * Math.exp((t / T) * k);
          phase += (2 * Math.PI * f) / sr;
          samples[i] = Math.round(Math.sin(phase) * 30000);
        }
      }
      await FileSystem.writeAsStringAsync(fileUri, encodeWav(samples, sr), { encoding: FileSystem.EncodingType.Base64 });
    }
    wavFiles.set(key, fileUri);
    return fileUri;
  } catch {
    return null;
  }
}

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

  // Частота тона: ползунок 0..100 → 20..2000 Гц по логарифмической шкале
  const [tonePos, setTonePos] = useState(66);
  const toneFreq = Math.round(20 * Math.pow(100, tonePos / 100));

  // Реальный звук: плеер expo-audio поверх сгенерированного WAV-файла.
  const playerRef = useRef<any>(null);
  const playingKeyRef = useRef<string | null>(null);

  const stopPlayer = () => {
    const p = playerRef.current;
    if (p) {
      try { p.pause?.(); } catch {}
      try { p.remove?.(); } catch {}
      playerRef.current = null;
      playingKeyRef.current = null;
    }
  };

  const startPlayer = async (type: string, freq: number) => {
    if (Platform.OS === 'web') return; // в вебе синтеза нет — только монитор
    stopPlayer();
    const uri = await ensureGenWav(type, freq);
    if (!uri) return;
    try {
      const player: any = createAudioPlayer({ uri } as any);
      player.loop = type !== 'sweep';
      player.volume = Math.max(0, Math.min(1, (paramsRef.current.amplitude * paramsRef.current.outputLevel) / 10000));
      playerRef.current = player;
      playingKeyRef.current = `${type}:${freq}`;
      player.play();
    } catch {
      playerRef.current = null;
      playingKeyRef.current = null;
    }
  };

  // Старт/смена типа/частоты — играем правильный сигнал
  useEffect(() => {
    if (isPlaying) {
      const freq = activeType === 'tone' ? toneFreq : 0;
      const key = `${activeType}:${freq}`;
      if (playingKeyRef.current !== key) void startPlayer(activeType, freq);
    } else {
      stopPlayer();
    }
  }, [activeType, isPlaying, toneFreq]);

  // Громкость следует за ползунками без пересоздания плеера
  useEffect(() => {
    const p = playerRef.current;
    if (p) {
      try { p.volume = Math.max(0, Math.min(1, (amplitude * outputLevel) / 10000)); } catch {}
    }
  }, [amplitude, outputLevel]);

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
    return () => {
      stopFeed();
      stopPlayer();
    };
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

      {activeType === 'tone' ? (
        <View style={styles.amplitudeSection}>
          <View style={styles.amplitudeHeader}>
            <Text style={styles.paramLabel}>{t('studio.toneFreq')}</Text>
            <Text style={styles.paramValue}>{toneFreq} Hz</Text>
          </View>
          <DragSlider value={tonePos} onChange={setTonePos} color={colors.accentPrimary} />
        </View>
      ) : null}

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
      <Text style={styles.hint}>{t('studio.genSoundHint')}</Text>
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

