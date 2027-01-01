
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Svg, Rect, Line, Text as SvgText } from 'react-native-svg';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';
import { useAlert } from '@/template';

// ---- Монитор реального времени ----
// Данные честные: ровно то, что отдаёт движок записи (метринг микрофона в дБ,
// раз в 90 мс). Сырых сэмплов expo-audio не даёт, поэтому частотный спектр
// не рисуем — вместо заглушки со случайными цветами показываем реальную
// историю сигнала (живую волну) и пик-метр с dB-шкалой.
const METER_FLOOR_DB = -55; // тот же порог тишины, что и в движке записи
const WAVE_H = 150;
const HIST_CAP = 400; // ~36 секунд истории в памяти

export function LiveMonitor() {
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const rec = useRecordingSessions();
  const mic = useAudioRecorder();
  const [timer, setTimer] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isRecording = rec.isRecording;
  // Генератор сигнала подаёт уровень напрямую в движок. Когда текущая сессия
  // записи запущена генератором, монитор показывает именно его сигнал:
  // раньше в этом случае показывался уровень микрофона (тишина), и монитор
  // «ничего не показывал» при активной записи.
  const feedLevel = mic.feed ?? 0;
  const genActive = isRecording && !!rec.source?.startsWith('signal_gen:');
  const hasSignal = isRecording || feedLevel > 0;

  // История уровней (0..1) и пик с медленным спадом — обновляются на каждый
  // опрос движка (~90 мс), поэтому волна и метр движутся в такт звуку.
  const histRef = useRef<number[]>([]);
  const peakRef = useRef(0);
  const [, setTick] = useState(0);

  // Свежий уровень всегда в ref: сэмплирование не зависит от частоты ре-рендеров движка
  const levelRef = useRef(0);
  levelRef.current = genActive
    ? Math.max(feedLevel, mic.level)
    : isRecording
      ? mic.level
      : feedLevel;

  useEffect(() => {
    if (!hasSignal) {
      histRef.current = [];
      peakRef.current = 0;
      setTick((x) => x + 1);
      return;
    }
    // Собственный тикер: волна и пик-метр двигаются даже если движок
    // обновляет состояние реже или уровень не меняется между опросами
    const id = setInterval(() => {
      const v = levelRef.current;
      const hist = histRef.current;
      hist.push(v);
      if (hist.length > HIST_CAP) hist.splice(0, hist.length - HIST_CAP);
      peakRef.current = Math.max(peakRef.current * 0.94, v);
      setTick((x) => x + 1);
    }, 100);
    return () => clearInterval(id);
  }, [hasSignal]);

  useEffect(() => {
    if (isRecording) {
      if (rec.startedAt) {
        setTimer(Math.floor((Date.now() - rec.startedAt) / 1000));
      }
      intervalRef.current = setInterval(() => {
        if (rec.startedAt) {
          setTimer(Math.floor((Date.now() - rec.startedAt) / 1000));
        }
      }, 500);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setTimer(0);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRecording, rec.startedAt]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const micErrorText = (err: string | null) =>
    err === 'permission'
      ? t('studio.permissionDeniedMsg')
      : err === 'web-unsupported'
        ? t('studio.webNotSupportedMsg')
        : (err ?? 'unknown');

  const handleToggleRecord = async () => {
    if (isRecording) {
      const result = await mic.stop();
      const session = rec.stopRecording(result?.uri);
      if (session) {
        showAlert(
          t('studio.recordingSavedTitle'),
          t('studio.recordingSavedMsg', { dur: session.duration })
        );
      }
    } else {
      const started = await mic.start('m4a');
      if (started) {
        rec.startRecording('mic', t('studio.liveMonitor'), '#58A6FF', 'studio.liveMonitor');
      } else if (mic.error) {
        showAlert(t('common.error'), micErrorText(mic.error));
      }
    }
  };

  const level = hasSignal ? levelRef.current : 0;
  const peak = hasSignal ? peakRef.current : 0;
  const dbText = !hasSignal
    ? '--'
    : level <= 0.02
      ? `−∞ ${t('studio.monitorDb')}`
      : `-${(METER_FLOOR_DB * (1 - level)).toFixed(1)} ${t('studio.monitorDb')}`;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <MaterialIcons name="monitor" size={16} color={colors.accentPrimary} />
          <Text style={styles.title}>{t('studio.liveMonitor')}</Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.dbChip}>
            <Text style={styles.dbText}>{dbText}</Text>
          </View>
          {isRecording ? (
            <View style={styles.recBadge}>
              <View style={styles.recDot} />
              <Text style={styles.recText}>{t('studio.rec')}</Text>
            </View>
          ) : null}
          <Text style={styles.timer}>{formatTime(timer)}</Text>
        </View>
      </View>

      {isRecording && rec.presetLabel ? (
        <View style={[styles.sourceBadge, { borderColor: rec.presetColor || colors.accentPrimary }]}>
          <View style={[styles.sourceBadgeDot, { backgroundColor: rec.presetColor || colors.accentPrimary }]} />
          <Text style={[styles.sourceBadgeText, { color: rec.presetColor || colors.accentPrimary }]}>
            {rec.presetLabel}
          </Text>
        </View>
      ) : null}

      <View style={styles.visualRow}>
        <View style={styles.waveArea}>
          <MonitorWave histRef={histRef} isRecording={isRecording} idleLabel={t('studio.monitorIdle')} />
        </View>
        <View style={styles.meterCol}>
          <PeakMeter level={level} peak={peak} />
        </View>
      </View>
      <View style={styles.visualFooter}>
        <Text style={styles.footerLabel}>{t('studio.monitorWindow')}</Text>
        <Text style={styles.footerLabel}>{t('studio.inputLevel')} · {t('studio.monitorPeak')}</Text>
      </View>

      <View style={styles.aiStatus}>
        <MaterialIcons name="auto-awesome" size={14} color={colors.aiDetection} />
        <Text style={styles.aiText}>
          {t('studio.aiAnalysis')}: {isRecording ? t('common.active') : t('common.standby')}
        </Text>
        <Text style={styles.aiDetections}>{t('studio.detections')}: 0</Text>
      </View>

      <View style={styles.controls}>
        <Pressable
          style={[styles.recordButton, isRecording && styles.recordButtonActive]}
          onPress={handleToggleRecord}
        >
          <View style={[styles.recordIcon, isRecording && styles.recordIconActive]} />
        </Pressable>
        <Text style={styles.recordLabel}>{isRecording ? t('studio.stopBtn') : t('studio.record')}</Text>
      </View>
    </View>
  );
}

// ---- Живая волна: реальная история уровней, новее — правее ----
function MonitorWave({
  histRef,
  isRecording,
  idleLabel,
}: {
  histRef: React.MutableRefObject<number[]>;
  isRecording: boolean;
  idleLabel: string;
}) {
  const [w, setW] = useState(0);
  const onLayout = (e: { nativeEvent: { layout: { width: number } } }) =>
    setW(e.nativeEvent.layout.width);

  const centerY = WAVE_H / 2;
  const maxHalf = WAVE_H / 2 - 8;

  if (w < 40) {
    return <View style={styles.wavePlaceholder} onLayout={onLayout} />;
  }

  const N = Math.max(50, Math.min(140, Math.floor(w / 4)));
  const barW = w / N;
  const hist = histRef.current;
  const vals = hist.slice(Math.max(0, hist.length - N));
  const pad = N - vals.length;

  const rects: React.ReactNode[] = [];
  for (let i = 0; i < N; i++) {
    const idx = i - pad;
    const v = idx >= 0 ? vals[idx] : 0;
    if (v <= 0.02) continue;
    const h = Math.max(2, v * maxHalf);
    const x = i * barW;
    const color =
      v >= 0.88 ? '#E36262' : v >= 0.62 ? '#F0D030' : v >= 0.06 ? '#58A6FF' : '#3B4753';
    const opacity = Math.min(1, 0.5 + v);
    rects.push(
      <Rect
        key={i}
        x={x + 0.5}
        y={centerY - h}
        width={Math.max(1, barW - 1.5)}
        height={h * 2}
        fill={color}
        opacity={opacity}
        rx={1}
      />
    );
  }

  return (
    <View style={{ flex: 1, height: WAVE_H }} onLayout={onLayout}>
      <Svg width={w} height={WAVE_H}>
        <Line x1={0} y1={centerY} x2={w} y2={centerY} stroke="#E6EDF3" strokeWidth={1} opacity={0.25} />
        <Line x1={0} y1={centerY - maxHalf * 0.55} x2={w} y2={centerY - maxHalf * 0.55}
          stroke={colors.surfaceBorder} strokeWidth={1} strokeDasharray="3 5" />
        <Line x1={0} y1={centerY + maxHalf * 0.55} x2={w} y2={centerY + maxHalf * 0.55}
          stroke={colors.surfaceBorder} strokeWidth={1} strokeDasharray="3 5" />
        {rects}
      </Svg>
      {!isRecording ? (
        <View style={styles.idleOverlay} pointerEvents="none">
          <Text style={styles.idleText}>{idleLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ---- Пик-метр: LED-сегменты, пиковый маркер, dB-шкала ----
function PeakMeter({ level, peak }: { level: number; peak: number }) {
  const SEG = 20;
  const GAP = 2;
  const TRACK_W = 14;
  const segH = (WAVE_H - (SEG - 1) * GAP) / SEG;
  const lit = Math.round(level * SEG);

  const segs: React.ReactNode[] = [];
  for (let s = 0; s < SEG; s++) {
    const y = WAVE_H - (s + 1) * segH - s * GAP;
    const color = s < 12 ? '#58A6FF' : s < 17 ? '#F0D030' : '#E36262';
    segs.push(
      <Rect key={s} x={0} y={y} width={TRACK_W} height={segH}
        fill={color} opacity={s < lit ? 1 : 0.14} rx={1.5} />
    );
  }

  const peakY = WAVE_H - peak * WAVE_H;
  const dbMarks = [0, -20, -40];
  const labels = dbMarks.map((db) => {
    const y = (-db / METER_FLOOR_DB) * WAVE_H;
    const clamped = Math.max(7, Math.min(WAVE_H - 1, y + 2.5));
    return <SvgText key={db} x={TRACK_W + 6} y={clamped} fill={colors.textMuted} fontSize={7.5} fontFamily="monospace">{String(db)}</SvgText>;
  });

  return (
    <View style={{ width: 38, height: WAVE_H }}>
      <Svg width={38} height={WAVE_H}>
        {segs}
        {peak > 0.03 ? (
          <Rect x={-3} y={Math.max(0, Math.min(WAVE_H - 2, peakY - 1))} width={TRACK_W + 6} height={2}
            fill="#E6EDF3" opacity={0.9} rx={1} />
        ) : null}
        {labels}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  dbChip: {
    backgroundColor: colors.background, borderWidth: 1, borderColor: colors.surfaceBorder,
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 4,
  },
  dbText: { color: colors.textPrimary, fontSize: 10, fontFamily: 'monospace', fontWeight: '600' },
  recBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(248, 81, 73, 0.15)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4,
  },
  recDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.recording },
  recText: { color: colors.recording, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  timer: { color: colors.textPrimary, fontSize: 14, fontFamily: 'monospace', fontWeight: '600' },
  sourceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
    marginBottom: spacing.sm,
  },
  sourceBadgeDot: { width: 6, height: 6, borderRadius: 3 },
  sourceBadgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  visualRow: {
    flexDirection: 'row', marginBottom: spacing.xs, height: WAVE_H,
    backgroundColor: colors.background, borderRadius: borderRadius.sm, overflow: 'hidden',
  },
  waveArea: { flex: 1 },
  wavePlaceholder: { flex: 1, height: WAVE_H },
  meterCol: {
    width: 38, alignItems: 'flex-start', justifyContent: 'center',
    paddingLeft: 4, borderLeftWidth: 1, borderLeftColor: colors.surfaceBorder,
  },
  visualFooter: {
    flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.md,
  },
  footerLabel: { color: colors.textMuted, fontSize: 8.5, fontFamily: 'monospace' },
  idleOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center', justifyContent: 'center',
  },
  idleText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  aiStatus: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: 'rgba(210, 153, 34, 0.08)',
    paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm, marginBottom: spacing.md,
    borderWidth: 1, borderColor: 'rgba(210, 153, 34, 0.2)',
  },
  aiText: { color: colors.aiDetection, fontSize: 11, fontWeight: '500', flex: 1 },
  aiDetections: { color: colors.textSecondary, fontSize: 11, fontFamily: 'monospace' },
  controls: { alignItems: 'center', gap: spacing.xs },
  recordButton: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: colors.surfaceElevated, borderWidth: 3,
    borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center',
  },
  recordButtonActive: { borderColor: colors.recording },
  recordIcon: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.recording },
  recordIconActive: { width: 18, height: 18, borderRadius: 4, backgroundColor: colors.recording },
  recordLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '500' },
});


