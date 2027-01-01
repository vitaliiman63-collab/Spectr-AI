
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Dimensions, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { SignalGenerator } from '@/components/studio/SignalGenerator';
import { LiveMonitor } from '@/components/studio/LiveMonitor';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  autoCheckUpdate,
  openUpdateApk,
  readStoredUpdate,
  type UpdateInfo,
} from '@/services/updater';

const UPDATE_PROMPTED_KEY = '@spectrai_update_prompted_build';

export default function StudioScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const micRecorder = useAudioRecorder();
  const rec = useRecordingSessions();

  const [dimensions, setDimensions] = useState(() => Dimensions.get('window'));
  const [datasetCount, setDatasetCount] = useState(0);
  const [recordSource, setRecordSource] = useState<'mic' | 'aux' | null>(null);
  const [recordStartTime, setRecordStartTime] = useState<number | null>(null);
  const [recordElapsed, setRecordElapsed] = useState(0);

  useEffect(() => {
    const update = () => setDimensions(Dimensions.get('window'));
    const sub = Dimensions.addEventListener('change', update);
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    if (!recordStartTime) {
      setRecordElapsed(0);
      return;
    }
    const timer = setInterval(() => {
      setRecordElapsed(Math.floor((Date.now() - recordStartTime) / 1000));
    }, 250);
    return () => clearInterval(timer);
  }, [recordStartTime]);

  // Автообновление: тихая проверка раз в сутки, алерт при новой сборке
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (Platform.OS === 'web') return;
        const stored = await readStoredUpdate();
        let info: UpdateInfo | null = null;
        if (
          stored &&
          stored.result.status === 'available' &&
          Date.now() - stored.checkedAt < 24 * 60 * 60 * 1000
        ) {
          info = stored.result;
        } else {
          const res = await autoCheckUpdate(24 * 60 * 60 * 1000);
          info = res;
        }
        if (cancelled || !info || info.status !== 'available' || !info.apkUrl) return;
        const prompted = await AsyncStorage.getItem(UPDATE_PROMPTED_KEY);
        if (prompted === String(info.latestBuild)) return;
        await AsyncStorage.setItem(UPDATE_PROMPTED_KEY, String(info.latestBuild)).catch(() => {});
        if (cancelled) return;
        showAlert(
          t('update.startPromptTitle'),
          t('update.startPromptMsg', {
            new: info.latestBuild ?? 0,
            current: info.installedBuild ?? 0,
          }),
          [
            { text: t('update.startPromptLater'), style: 'cancel' },
            {
              text: t('update.startPromptInstall'),
              onPress: () => { void openUpdateApk(info!.apkUrl as string); },
            },
          ]
        );
      } catch {
        // обновление — необязательный путь: сбой не должен ломать запуск
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const baseWidth = 375;
  const width = Math.max(1, dimensions.width);
  const scale = Math.min(1.15, Math.max(0.82, width / baseWidth));
  const isTablet = width >= 600;
  const contentMaxWidth = isTablet ? 720 : width - spacing.md * 2;

  const handleImportMedia = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const count = result.assets?.length ?? 0;
      if (count === 0) return;
      setDatasetCount((prev) => prev + count);
      showAlert(
        t('studio.trainingImportedTitle'),
        t('studio.trainingImportedMsg', { count })
      );
    } catch {
      showAlert(t('common.error'), t('studio.permissionDeniedMsg'));
    }
  };

  const handleExportModel = async () => {
    try {
      const modelData = {
        version: 1,
        app: 'SpectrAI',
        type: 'ai_model_profile',
        exportedAt: new Date().toISOString(),
        datasetSize: datasetCount,
        modelSize: 'GTCRN: 523 KB',
        preferences: {
          denoise: 0.7,
          voice: 0.85,
          learningRate: 0.05,
        },
      };
      const json = JSON.stringify(modelData, null, 2);
      const fileUri = `${FileSystem.documentDirectory}spectrai_model_${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(fileUri, json, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'SpectrAI AI Model',
        });
      }
      showAlert(t('studio.trainingExportedTitle'), t('studio.trainingExportedMsg'));
    } catch {
      showAlert(t('common.error'), t('studio.trainingExportedMsg'));
    }
  };

  const micErrorText = (err: string | null) =>
    err === 'permission'
      ? t('studio.permissionDeniedMsg')
      : err === 'web-unsupported'
        ? t('studio.webNotSupportedMsg')
        : (err ?? 'unknown');

  const handleRecord = async (src: 'mic' | 'aux') => {
    if (src === 'mic') {
      if (recordSource === 'mic') {
        const dur = recordStartTime
          ? ((Date.now() - recordStartTime) / 1000).toFixed(1)
          : '0';
        const result = await micRecorder.stop();
        setRecordSource(null);
        setRecordStartTime(null);
        const session = rec.stopRecording(result?.uri);
        if (result && session) {
          showAlert(
            t('studio.recordingSavedTitle'),
            t('studio.recordingSavedMsg', { dur: session.duration })
          );
        } else if (result) {
          showAlert(
            t('studio.recordStoppedTitle'),
            t('studio.recordStoppedMsg', { dur })
          );
        } else {
          showAlert(t('common.error'), micErrorText(micRecorder.error));
        }
      } else if (recordSource === null && !rec.isRecording) {
        const started = await micRecorder.start('m4a');
        if (started) {
          const srcLabel = t('studio.sourceMic');
          setRecordSource('mic');
          setRecordStartTime(Date.now());
          rec.startRecording('mic', srcLabel, '#F85149', 'studio.sourceMic');
          showAlert(
            t('studio.recordStartedTitle'),
            t('studio.recordStartedMsg', { src: srcLabel })
          );
        } else if (micRecorder.error === 'permission') {
          showAlert(t('studio.permissionDeniedTitle'), t('studio.permissionDeniedMsg'));
        } else {
          showAlert(t('common.error'), micErrorText(micRecorder.error));
        }
      }
    } else {
      if (recordSource === src) {
        const dur = recordStartTime
          ? ((Date.now() - recordStartTime) / 1000).toFixed(1)
          : '0';
        setRecordSource(null);
        setRecordStartTime(null);
        showAlert(
          t('studio.recordStoppedTitle'),
          t('studio.recordStoppedMsg', { dur })
        );
      } else if (recordSource === null && !rec.isRecording) {
        setRecordSource(src);
        setRecordStartTime(Date.now());
        const srcLabel = t('studio.sourceAux');
        showAlert(
          t('studio.recordStartedTitle'),
          t('studio.recordStartedMsg', { src: srcLabel })
        );
      }
    }
  };

  const formatElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <MaterialIcons
            name="graphic-eq"
            size={Math.round(22 * scale)}
            color={colors.accentPrimary}
          />
          <Text style={[styles.headerTitle, { fontSize: Math.round(18 * scale) }]}>
            {t('studio.appTitle')}
          </Text>
        </View>
        <Pressable
          style={styles.quickStartButton}
          onPress={() => router.push('/quickstart')}
        >
          <MaterialIcons name="bolt" size={16} color={colors.background} />
          <Text style={styles.quickStartText}>{t('studio.quickStart')}</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%' }}>
          <SignalGenerator />
        </View>
        <View style={{ width: '100%' }}>
          <LiveMonitor />
        </View>

        <View style={styles.trainingSection}>
          <View style={styles.trainingHeader}>
            <MaterialIcons name="psychology" size={16} color={colors.accentPrimary} />
            <Text style={styles.trainingTitle}>{t('studio.aiTrainingTitle')}</Text>
            <View style={styles.datasetBadge}>
              <Text style={styles.datasetBadgeText}>
                {t('studio.datasetSize', { count: datasetCount })}
              </Text>
            </View>
          </View>
          <Text style={styles.trainingHint}>{t('studio.aiTrainingHint')}</Text>

          {recordSource ? (
            <View style={styles.recordingIndicator}>
              <View style={styles.recordingDot} />
              <Text style={styles.recordingText}>
                {recordSource === 'mic'
                  ? t('studio.sourceMic')
                  : t('studio.sourceAux')}
              </Text>
              <Text style={styles.recordingTime}>{formatElapsed(recordElapsed)}</Text>
            </View>
          ) : null}

          <View style={styles.trainingGrid}>
            <Pressable style={styles.trainingBtn} onPress={handleImportMedia}>
              <MaterialIcons name="file-upload" size={20} color={colors.accentPrimary} />
              <Text style={styles.trainingBtnTitle} numberOfLines={1}>
                {t('studio.importTrainingMedia')}
              </Text>
              <Text style={styles.trainingBtnDesc} numberOfLines={1}>
                {t('studio.importTrainingDesc')}
              </Text>
            </Pressable>

            <Pressable style={styles.trainingBtn} onPress={handleExportModel}>
              <MaterialIcons name="file-download" size={20} color={colors.signalActive} />
              <Text style={styles.trainingBtnTitle} numberOfLines={1}>
                {t('studio.exportTrainedModel')}
              </Text>
              <Text style={styles.trainingBtnDesc} numberOfLines={1}>
                {t('studio.exportTrainedDesc')}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.trainingBtn,
                recordSource === 'mic' && styles.trainingBtnRecording,
              ]}
              onPress={() => handleRecord('mic')}
              disabled={recordSource === 'aux' || (rec.isRecording && recordSource === null)}
            >
              <MaterialIcons
                name={recordSource === 'mic' ? 'stop-circle' : 'mic'}
                size={20}
                color={
                  recordSource === 'mic'
                    ? colors.aiHighConfidence
                    : recordSource === 'aux'
                    ? colors.textMuted
                    : colors.aiDetection
                }
              />
              <Text
                style={[
                  styles.trainingBtnTitle,
                  recordSource === 'aux' && { color: colors.textMuted },
                ]}
                numberOfLines={1}
              >
                {t('studio.recordFromMic')}
              </Text>
              <Text style={styles.trainingBtnDesc} numberOfLines={1}>
                {t('studio.recordFromMicDesc')}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.trainingBtn,
                recordSource === 'aux' && styles.trainingBtnRecording,
              ]}
              onPress={() => handleRecord('aux')}
              disabled={recordSource === 'mic' || rec.isRecording}
            >
              <MaterialIcons
                name={recordSource === 'aux' ? 'stop-circle' : 'input'}
                size={20}
                color={
                  recordSource === 'aux'
                    ? colors.aiHighConfidence
                    : recordSource === 'mic'
                    ? colors.textMuted
                    : '#A371F7'
                }
              />
              <Text
                style={[
                  styles.trainingBtnTitle,
                  recordSource === 'mic' && { color: colors.textMuted },
                ]}
                numberOfLines={1}
              >
                {t('studio.recordFromAux')}
              </Text>
              <Text style={styles.trainingBtnDesc} numberOfLines={1}>
                {t('studio.recordFromAuxDesc')}
              </Text>
            </Pressable>
          </View>

          <View style={styles.modelInfo}>
            <MaterialIcons name="storage" size={12} color={colors.textMuted} />
            <Text style={styles.modelInfoText}>{t('studio.modelSize')}</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  quickStartButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  quickStartText: {
    color: colors.background,
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  trainingSection: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    gap: 8,
  },
  trainingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trainingTitle: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    flex: 1,
  },
  datasetBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.surfaceElevated,
  },
  datasetBadgeText: {
    color: colors.signalActive,
    fontSize: 9,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  trainingHint: {
    color: colors.textMuted,
    fontSize: 11,
    fontStyle: 'italic',
  },
  recordingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: 'rgba(248,81,73,0.15)',
    borderWidth: 1,
    borderColor: colors.aiHighConfidence,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.aiHighConfidence,
  },
  recordingText: {
    color: colors.aiHighConfidence,
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  recordingTime: {
    color: colors.aiHighConfidence,
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  trainingGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  trainingBtn: {
    width: '48.5%',
    padding: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
    gap: 4,
  },
  trainingBtnRecording: {
    backgroundColor: 'rgba(248,81,73,0.15)',
    borderColor: colors.aiHighConfidence,
  },
  trainingBtnTitle: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  trainingBtnDesc: {
    color: colors.textMuted,
    fontSize: 9,
    textAlign: 'center',
  },
  modelInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
    marginTop: 4,
  },
  modelInfoText: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'monospace',
  },
});


