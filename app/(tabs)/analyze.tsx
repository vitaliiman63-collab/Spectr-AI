import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { usePhotoAI } from '@/hooks/usePhotoAI';

export default function PhotoAIScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const { state, addDataset, markTrained } = usePhotoAI();
  const [width] = useState(() => Dimensions.get('window').width);

  const scale = Math.min(1.15, Math.max(0.85, width / 375));

  const handleImportTraining = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'video/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const count = result.assets?.length ?? 0;
      if (count === 0) return;
      addDataset(count);
      markTrained();
      showAlert(t('photo.trainingImportedTitle'), t('photo.trainingImportedMsg', { count }));
    } catch {
      showAlert(t('common.error'), t('photo.permissionCamera'));
    }
  };

  const handleExportModel = async () => {
    try {
      const modelData = {
        version: 1,
        app: 'SpectrAI',
        type: 'photo_ai_model',
        exportedAt: new Date().toISOString(),
        modelVersion: state.modelVersion,
        datasetSize: state.datasetCount,
        processedFrames: state.processedFrames,
        artifactsFound: state.artifactsFound,
        architecture: 'demo-heuristic (no neural model)',
        classes: ['face', 'digit', 'letter'],
        modelSize: '0 MB',
      };
      const json = JSON.stringify(modelData, null, 2);
      const fileUri = `${FileSystem.documentDirectory}spectrai_photo_ai_${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(fileUri, json, { encoding: FileSystem.EncodingType.UTF8 });
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'SpectrAI Photo AI Model',
        });
      }
      showAlert(t('photo.modelExportedTitle'), t('photo.modelExportedMsg'));
    } catch {
      showAlert(t('common.error'), t('photo.modelExportedMsg'));
    }
  };

  const handleLiveCapture = () => {
    router.push('/photo-capture');
  };

  const handleOpenEditor = () => {
    router.push({ pathname: '/photo-editor', params: { source: 'blank' } });
  };

  const handleOpenLibrary = () => {
    router.push('/photo-library');
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <MaterialIcons name="photo-camera" size={Math.round(22 * scale)} color="#A371F7" />
        <Text style={[styles.title, { fontSize: Math.round(18 * scale) }]}>{t('photo.title')}</Text>
        <View style={styles.aiTypeBadge}>
          <Text style={styles.aiTypeBadgeText}>AI #2</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.hubCard}>
          <View style={styles.hubHeader}>
            <MaterialIcons name="psychology" size={16} color="#A371F7" />
            <Text style={styles.hubTitle}>{t('photo.hubTitle')}</Text>
          </View>
          <Text style={styles.hubHint}>{t('photo.hubHint')}</Text>

          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <MaterialIcons name="folder" size={16} color={colors.accentPrimary} />
              <Text style={styles.statValue}>{state.datasetCount}</Text>
              <Text style={styles.statLabel}>{t('photo.statMedia')}</Text>
            </View>
            <View style={styles.statCard}>
              <MaterialIcons name="image" size={16} color={colors.signalActive} />
              <Text style={styles.statValue}>{state.processedFrames}</Text>
              <Text style={styles.statLabel}>{t('photo.statFrames')}</Text>
            </View>
            <View style={styles.statCard}>
              <MaterialIcons name="auto-awesome" size={16} color={colors.aiDetection} />
              <Text style={styles.statValue}>{state.artifactsFound}</Text>
              <Text style={styles.statLabel}>{t('photo.statArtifacts')}</Text>
            </View>
          </View>

          <View style={styles.modelInfoRow}>
            <MaterialIcons name="memory" size={12} color={colors.textMuted} />
            <Text style={styles.modelInfoText}>{state.modelVersion} · {t('photo.modelSize')}</Text>
          </View>
        </View>

        <View style={styles.actionsGrid}>
          <Pressable style={[styles.actionCard, styles.actionPrimary]} onPress={handleLiveCapture}>
            <MaterialIcons name="videocam" size={22} color="#FFF" />
            <Text style={styles.actionPrimaryTitle}>{t('photo.liveCaptureBtn')}</Text>
            <Text style={styles.actionPrimaryDesc}>{t('photo.liveCaptureDesc')}</Text>
          </Pressable>

          <Pressable style={styles.actionCard} onPress={handleImportTraining}>
            <MaterialIcons name="file-upload" size={20} color={colors.accentPrimary} />
            <Text style={styles.actionTitle}>{t('photo.importTraining')}</Text>
            <Text style={styles.actionDesc}>{t('photo.importTrainingDesc')}</Text>
          </Pressable>

          <Pressable style={styles.actionCard} onPress={handleExportModel}>
            <MaterialIcons name="file-download" size={20} color={colors.signalActive} />
            <Text style={styles.actionTitle}>{t('photo.exportModel')}</Text>
            <Text style={styles.actionDesc}>{t('photo.exportModelDesc')}</Text>
          </Pressable>

          <Pressable style={styles.actionCard} onPress={handleOpenEditor}>
            <MaterialIcons name="edit" size={20} color={colors.aiDetection} />
            <Text style={styles.actionTitle}>{t('photo.editorBtn')}</Text>
            <Text style={styles.actionDesc}>{t('photo.editorDesc')}</Text>
          </Pressable>

          <Pressable style={styles.actionCard} onPress={handleOpenLibrary}>
            <MaterialIcons name="photo-library" size={20} color="#A371F7" />
            <Text style={styles.actionTitle}>{t('photoLib.openBtn')}</Text>
            <Text style={styles.actionDesc}>{t('photoLib.openDesc')}</Text>
          </Pressable>
        </View>

        <View style={styles.separatorSection}>
          <View style={styles.sepBar} />
          <Text style={styles.sepText}>{t('photo.indepTag')}</Text>
          <View style={styles.sepBar} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  title: { color: colors.textPrimary, fontWeight: '700', flex: 1 },
  aiTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: 'rgba(163,113,247,0.18)',
    borderWidth: 1,
    borderColor: '#A371F7',
  },
  aiTypeBadgeText: { color: '#A371F7', fontSize: 10, fontWeight: '800', fontFamily: 'monospace' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  hubCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(163,113,247,0.35)',
    gap: 8,
  },
  hubHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hubTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  hubHint: { color: colors.textSecondary, fontSize: 11 },
  statsGrid: { flexDirection: 'row', gap: 6, marginTop: 4 },
  statCard: {
    flex: 1,
    padding: 8,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    gap: 3,
  },
  statValue: { color: colors.textPrimary, fontSize: 16, fontWeight: '800', fontFamily: 'monospace' },
  statLabel: { color: colors.textMuted, fontSize: 9, textTransform: 'uppercase' },
  modelInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
  },
  modelInfoText: { color: colors.textMuted, fontSize: 10, fontFamily: 'monospace' },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionCard: {
    width: '48.5%',
    padding: 12,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    gap: 4,
  },
  actionPrimary: {
    width: '100%',
    backgroundColor: '#A371F7',
    borderColor: '#A371F7',
    alignItems: 'flex-start',
  },
  actionPrimaryTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  actionPrimaryDesc: { color: 'rgba(255,255,255,0.85)', fontSize: 11 },
  actionTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  actionDesc: { color: colors.textMuted, fontSize: 10 },
  separatorSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  sepBar: { flex: 1, height: 1, backgroundColor: colors.surfaceBorder },
  sepText: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    fontFamily: 'monospace',
  },
});
