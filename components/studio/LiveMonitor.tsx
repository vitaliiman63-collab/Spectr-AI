import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';
import { useAlert } from '@/template';

export function LiveMonitor() {
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const rec = useRecordingSessions();
  const mic = useAudioRecorder();
  const [timer, setTimer] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isRecording = rec.isRecording;

  // Реальный уровень микрофона 0..1 (метринг) из глобального движка записи.
  const levelPercent = isRecording ? Math.max(2, Math.round(mic.level * 100)) : 4;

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
        rec.startRecording('mic', 'Live Monitor', '#58A6FF');
      } else if (mic.error) {
        showAlert(t('common.error'), mic.error);
      }
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <MaterialIcons name="monitor" size={16} color={colors.accentPrimary} />
          <Text style={styles.title}>{t('studio.liveMonitor')}</Text>
        </View>
        <View style={styles.headerRight}>
          {isRecording ? (
            <View style={styles.recBadge}>
              <View style={styles.recDot} />
              <Text style={styles.recText}>{t('studio.rec')}</Text>
            </View>
          ) : null}
          <Text style={styles.timer}>{formatTime(timer)}</Text>
        </View>
      </View>

      <View style={styles.spectrogram}>
        <SpectrogramPlaceholder isActive={isRecording} />
        <View style={styles.freqLabels}>
          <Text style={styles.freqLabel}>8k</Text>
          <Text style={styles.freqLabel}>4k</Text>
          <Text style={styles.freqLabel}>2k</Text>
          <Text style={styles.freqLabel}>500</Text>
          <Text style={styles.freqLabel}>Hz</Text>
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

      <View style={styles.levelSection}>
        <Text style={styles.levelLabel}>{t('studio.inputLevel')}</Text>
        <View style={styles.levelBarContainer}>
          <View style={styles.levelBar}>
            <View
              style={[
                styles.levelFill,
                {
                  width: `${levelPercent}%`,
                  backgroundColor: isRecording ? colors.signalActive : colors.textMuted,
                },
              ]}
            />
          </View>
          <View style={styles.levelBar}>
            <View
              style={[
                styles.levelFill,
                {
                  width: `${isRecording ? levelPercent : 3}%`,
                  backgroundColor: isRecording ? colors.signalActive : colors.textMuted,
                },
              ]}
            />
          </View>
        </View>
        <View style={styles.channelLabels}>
          <Text style={styles.channelLabel}>L</Text>
          <Text style={styles.channelLabel}>R</Text>
        </View>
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

function SpectrogramPlaceholder({ isActive }: { isActive: boolean }) {
  const [columns, setColumns] = useState<number[][]>([]);

  useEffect(() => {
    const generateColumn = () => {
      const col: number[] = [];
      for (let i = 0; i < 20; i++) {
        const baseIntensity = isActive ? Math.random() * 0.6 + 0.1 : 0.05;
        const freqWeight = 1 - (i / 20) * 0.7;
        col.push(baseIntensity * freqWeight);
      }
      return col;
    };

    const interval = setInterval(() => {
      setColumns((prev) => {
        const newCols = [...prev, generateColumn()];
        if (newCols.length > 30) {
          return newCols.slice(-30);
        }
        return newCols;
      });
    }, isActive ? 200 : 800);

    return () => clearInterval(interval);
  }, [isActive]);

  return (
    <View style={styles.spectrogramCanvas}>
      {columns.map((col, colIdx) => (
        <View key={colIdx} style={styles.spectrogramColumn}>
          {col.map((intensity, rowIdx) => (
            <View
              key={rowIdx}
              style={[
                styles.spectrogramCell,
                {
                  backgroundColor: getSpectrogramColor(intensity, isActive),
                  opacity: intensity > 0.01 ? 1 : 0.3,
                },
              ]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function getSpectrogramColor(intensity: number, isActive: boolean): string {
  if (!isActive) return colors.surfaceElevated;
  if (intensity > 0.5) return colors.accentPrimary;
  if (intensity > 0.35) return '#1F6FEB';
  if (intensity > 0.2) return '#0E4A8A';
  if (intensity > 0.1) return '#0D2D5C';
  return colors.surfaceElevated;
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
  spectrogram: {
    flexDirection: 'row', marginBottom: spacing.md, height: 140,
    backgroundColor: colors.background, borderRadius: borderRadius.sm, overflow: 'hidden',
  },
  spectrogramCanvas: { flex: 1, flexDirection: 'row', alignItems: 'stretch', padding: 2, gap: 1 },
  spectrogramColumn: { flex: 1, flexDirection: 'column', gap: 1 },
  spectrogramCell: { flex: 1, borderRadius: 1 },
  freqLabels: {
    width: 28, justifyContent: 'space-between',
    paddingVertical: 4, paddingRight: 4, alignItems: 'flex-end',
  },
  freqLabel: { color: colors.textMuted, fontSize: 8, fontFamily: 'monospace' },
  levelSection: { marginBottom: spacing.md },
  levelLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '500', marginBottom: spacing.xs },
  levelBarContainer: { gap: 3 },
  levelBar: { height: 4, backgroundColor: colors.surfaceElevated, borderRadius: 2, overflow: 'hidden' },
  levelFill: { height: 4, borderRadius: 2 },
  channelLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  channelLabel: { color: colors.textMuted, fontSize: 9, fontFamily: 'monospace' },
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
