import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { usePhotoAI, generateMockFrames, FrameData, ArtifactType } from '@/hooks/usePhotoAI';

const ARTIFACT_META: Record<ArtifactType, { color: string; icon: keyof typeof MaterialIcons.glyphMap; labelKey: string }> = {
  face: { color: '#F0D030', icon: 'face', labelKey: 'photo.artifactFace' },
  digit: { color: '#58A6FF', icon: 'looks-one', labelKey: 'photo.artifactDigit' },
  letter: { color: '#3FB950', icon: 'text-fields', labelKey: 'photo.artifactLetter' },
  none: { color: '#8B949E', icon: 'radio-button-unchecked', labelKey: 'photo.artifactNone' },
};

const MAX_DURATION_SEC = 60;

export default function PhotoCaptureScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const { recordFrameProcessing } = usePhotoAI();

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [frames, setFrames] = useState<FrameData[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [processing, setProcessing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const artifactCount = useMemo(() => frames.filter((f) => f.artifact !== 'none').length, [frames]);
  const emptyCount = useMemo(() => frames.filter((f) => f.artifact === 'none').length, [frames]);

  const stopRecording = (auto: boolean = false) => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setProcessing(true);
    const durationSec = Math.max(3, Math.floor((Date.now() - startTimeRef.current) / 1000));
    const frameCount = Math.min(24, Math.max(6, Math.floor(durationSec / 2.5)));

    setTimeout(() => {
      const newFrames = generateMockFrames(frameCount);
      setFrames(newFrames);
      recordFrameProcessing(newFrames);
      setProcessing(false);
      const empty = newFrames.filter((f) => f.artifact === 'none').length;
      if (empty > 0) {
        showAlert(t('photo.autoCleanTitle'), t('photo.autoCleanMsg', { count: empty }), [
          { text: t('photo.autoCleanKeepBtn'), style: 'cancel' },
          {
            text: t('photo.autoCleanReviewBtn'),
            onPress: () => {
              setSelectMode(true);
              setSelectedIds(new Set(newFrames.filter((f) => f.artifact === 'none').map((f) => f.id)));
            },
          },
          {
            text: t('photo.autoCleanDeleteAllBtn'),
            style: 'destructive',
            onPress: () => {
              setFrames(newFrames.filter((f) => f.artifact !== 'none'));
            },
          },
        ]);
      }
    }, 800);
  };

  const startRecording = () => {
    setIsRecording(true);
    setElapsedSec(0);
    startTimeRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const el = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setElapsedSec(el);
      if (el >= MAX_DURATION_SEC) {
        stopRecording(true);
      }
    }, 250);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    showAlert(t('photo.deleteConfirmTitle'), t('photo.deleteConfirmMsg', { count: selectedIds.size }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          setFrames((prev) => prev.filter((f) => !selectedIds.has(f.id)));
          setSelectedIds(new Set());
          setSelectMode(false);
        },
      },
    ]);
  };

  const handleEditFrame = (frame: FrameData) => {
    router.push({
      pathname: '/photo-editor',
      params: { source: 'frame', frameId: frame.id, uri: frame.uri, frameNum: String(frame.index) },
    });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('photo.captureTitle')}</Text>
          <Text style={styles.headerSubtitle}>{t('photo.captureSubtitle')}</Text>
        </View>
        {selectMode ? (
          <Pressable onPress={() => { setSelectMode(false); setSelectedIds(new Set()); }} hitSlop={6} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>{t('library.cancelSelect')}</Text>
          </Pressable>
        ) : frames.length > 0 ? (
          <Pressable onPress={() => setSelectMode(true)} hitSlop={6} style={styles.headerBtn}>
            <MaterialIcons name="checklist" size={14} color={colors.accentPrimary} />
            <Text style={styles.headerBtnText}>{t('library.selectBtn')}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.cameraPreview}>
          {isRecording ? (
            <>
              <View style={styles.recIndicator}>
                <View style={styles.recDot} />
                <Text style={styles.recText}>{t('photo.recTime', { sec: elapsedSec })}</Text>
              </View>
              <View style={styles.livePreviewBg}>
                <MaterialIcons name="videocam" size={48} color="#A371F7" />
                <Text style={styles.livePreviewLabel}>{t('photo.livePreviewLabel')}</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${(elapsedSec / MAX_DURATION_SEC) * 100}%` }]} />
              </View>
            </>
          ) : processing ? (
            <View style={styles.processingBox}>
              <MaterialIcons name="hourglass-empty" size={32} color="#A371F7" />
              <Text style={styles.processingText}>{t('photo.processing')}</Text>
            </View>
          ) : (
            <View style={styles.readyBox}>
              <MaterialIcons name="camera-alt" size={48} color={colors.textMuted} />
              <Text style={styles.readyText}>{t('photo.livePreviewLabel')}</Text>
            </View>
          )}
        </View>

        <Pressable
          style={[styles.recordBtn, isRecording && styles.recordBtnActive]}
          onPress={() => (isRecording ? stopRecording(false) : startRecording())}
          disabled={processing}
        >
          <MaterialIcons name={isRecording ? 'stop' : 'fiber-manual-record'} size={22} color="#FFF" />
          <Text style={styles.recordBtnText}>
            {isRecording ? t('photo.stopRecording') : t('photo.startRecording')}
          </Text>
        </Pressable>

        {frames.length > 0 ? (
          <>
            <View style={styles.framesHeader}>
              <Text style={styles.framesTitle}>{t('photo.framesTitle', { count: frames.length })}</Text>
              <Text style={styles.framesSubtitle}>
                {t('photo.framesFound', { count: artifactCount, empty: emptyCount })}
              </Text>
            </View>

            <View style={styles.framesGrid}>
              {frames.map((frame) => {
                const meta = ARTIFACT_META[frame.artifact];
                const isSelected = selectedIds.has(frame.id);
                return (
                  <Pressable
                    key={frame.id}
                    style={[
                      styles.frameCard,
                      { borderColor: isSelected ? colors.accentPrimary : `${meta.color}55` },
                      isSelected && { backgroundColor: 'rgba(88,166,255,0.15)' },
                    ]}
                    onPress={() => (selectMode ? toggleSelect(frame.id) : handleEditFrame(frame))}
                    onLongPress={() => {
                      if (!selectMode) {
                        setSelectMode(true);
                        setSelectedIds(new Set([frame.id]));
                      }
                    }}
                  >
                    <View style={styles.frameImgWrap}>
                      <Image source={{ uri: frame.uri }} style={styles.frameImg} contentFit="cover" transition={150} />
                      <View style={[styles.frameArtifactBadge, { backgroundColor: meta.color }]}>
                        <MaterialIcons name={meta.icon} size={10} color={colors.background} />
                      </View>
                      {selectMode ? (
                        <View style={[styles.frameCheckbox, isSelected && styles.frameCheckboxActive]}>
                          {isSelected ? <MaterialIcons name="check" size={12} color={colors.background} /> : null}
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.frameInfo}>
                      <Text style={styles.frameLabel}>#{frame.index}</Text>
                      <Text style={[styles.frameArtifactLabel, { color: meta.color }]} numberOfLines={1}>
                        {t(meta.labelKey)}
                        {frame.confidence > 0 ? ` ${Math.round(frame.confidence * 100)}%` : ''}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : !isRecording && !processing ? (
          <View style={styles.noFramesBox}>
            <MaterialIcons name="photo-library" size={32} color={colors.textMuted} />
            <Text style={styles.noFramesText}>{t('photo.noFramesYet')}</Text>
          </View>
        ) : null}
      </ScrollView>

      {selectMode && selectedIds.size > 0 ? (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable style={styles.deleteBtn} onPress={handleDeleteSelected}>
            <MaterialIcons name="delete-outline" size={18} color={colors.background} />
            <Text style={styles.deleteBtnText}>{t('photo.deleteSelectedBtn', { count: selectedIds.size })}</Text>
          </Pressable>
        </View>
      ) : null}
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
  backBtn: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11 },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  headerBtnText: { color: colors.accentPrimary, fontSize: 11, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: 80 },
  cameraPreview: {
    height: 220,
    backgroundColor: '#0A0F14',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    overflow: 'hidden',
    position: 'relative',
  },
  livePreviewBg: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(163,113,247,0.05)',
  },
  livePreviewLabel: { color: '#A371F7', fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  recIndicator: {
    position: 'absolute',
    top: 10,
    left: 10,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: 'rgba(248,81,73,0.9)',
  },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFF' },
  recText: { color: '#FFF', fontSize: 11, fontWeight: '800', fontFamily: 'monospace' },
  progressBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  progressFill: { height: '100%', backgroundColor: colors.aiHighConfidence },
  processingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  processingText: { color: '#A371F7', fontSize: 12, fontWeight: '700' },
  readyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  readyText: { color: colors.textMuted, fontSize: 11, letterSpacing: 1.5, fontWeight: '600' },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: borderRadius.md,
    backgroundColor: '#A371F7',
  },
  recordBtnActive: { backgroundColor: colors.aiHighConfidence },
  recordBtnText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  framesHeader: { gap: 3 },
  framesTitle: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  framesSubtitle: { color: colors.textMuted, fontSize: 10 },
  framesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  frameCard: {
    width: '31.5%',
    borderRadius: borderRadius.sm,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  frameImgWrap: { width: '100%', aspectRatio: 1, position: 'relative' },
  frameImg: { width: '100%', height: '100%' },
  frameArtifactBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  frameCheckbox: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#FFF',
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameCheckboxActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  frameInfo: { padding: 6, gap: 2 },
  frameLabel: { color: colors.textPrimary, fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  frameArtifactLabel: { fontSize: 9, fontWeight: '700' },
  noFramesBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderStyle: 'dashed',
  },
  noFramesText: { color: colors.textMuted, fontSize: 12 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: borderRadius.md,
    backgroundColor: colors.aiHighConfidence,
  },
  deleteBtnText: { color: colors.background, fontSize: 14, fontWeight: '800' },
});
