
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { colors, spacing, borderRadius } from '@/constants/theme';

// Lazy load expo-camera to avoid web crash
let CameraModule: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  CameraModule = require('expo-camera');
} catch {}
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { usePhotoAI, generateMockFrames, FrameData, ArtifactType } from '@/hooks/usePhotoAI';
import { addPhotoSet } from '@/services/photoStore';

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
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const frameCaptureRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);
  const cameraRef = useRef<any>(null);
  const captureFailRef = useRef(0);
  const cameraFailAlertedRef = useRef(false);
  const capturedUrisRef = useRef<string[]>([]);

  const CameraView = CameraModule?.CameraView;
  const useCameraPermissions = CameraModule?.useCameraPermissions;
  const [permission, requestPermission] = useCameraPermissions ? useCameraPermissions() : [null, () => Promise.resolve({ granted: false })];
  const cameraSupported = !!CameraView && Platform.OS !== 'web';

  useEffect(() => {
    if (permission?.granted) setHasCameraPermission(true);
    else if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission().then((res: any) => {
        setHasCameraPermission(!!res?.granted);
      });
    } else if (permission) {
      setHasCameraPermission(!!permission.granted);
    }
  }, [permission]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (frameCaptureRef.current) clearInterval(frameCaptureRef.current);
    };
  }, []);

  const captureFrameFromCamera = useCallback(async (): Promise<string | null> => {
    if (!cameraRef.current || !cameraSupported) return null;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.6, skipProcessing: true });
      if (!photo?.uri) return null;
      // Save to persistent location
      const filename = `frame_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
      const dest = `${FileSystem.documentDirectory}spectrai_frames/${filename}`;
      const dir = `${FileSystem.documentDirectory}spectrai_frames`;
      try {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      } catch {}
      try {
        await FileSystem.copyAsync({ from: photo.uri, to: dest });
        return dest;
      } catch {
        return photo.uri;
      }
    } catch {
      captureFailRef.current += 1;
      if (captureFailRef.current >= 2 && !cameraFailAlertedRef.current) {
        cameraFailAlertedRef.current = true;
        showAlert(t('photo.captureFailTitle'), t('photo.captureFailMsg'));
      }
      return null;
    }
  }, [cameraSupported]);

  const artifactCount = useMemo(() => frames.filter((f) => f.artifact !== 'none').length, [frames]);
  const emptyCount = useMemo(() => frames.filter((f) => f.artifact === 'none').length, [frames]);

  const stopRecording = (auto: boolean = false) => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (frameCaptureRef.current) {
      clearInterval(frameCaptureRef.current);
      frameCaptureRef.current = null;
    }
    setIsRecording(false);
    setProcessing(true);
    const durationSec = Math.max(3, Math.floor((Date.now() - startTimeRef.current) / 1000));
    const frameCount = Math.min(24, Math.max(6, Math.floor(durationSec / 2.5)));

    setTimeout(() => {
      // Use real captured frames if available, otherwise mock
      const realUris = capturedUrisRef.current;
      const newFrames = realUris.length > 0
        ? realUris.slice(0, frameCount).map((uri, idx) => {
            const mock = generateMockFrames(1)[0];
            return { ...mock, id: `real_${idx}_${Date.now()}`, uri, index: idx + 1, artifact: 'none' as ArtifactType, confidence: 0 };
          })
        : generateMockFrames(frameCount);
      capturedUrisRef.current = [];
      setFrames(newFrames);
      recordFrameProcessing(newFrames);
      if (realUris.length > 0) {
        const d = new Date();
        const hm = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
        addPhotoSet({
          title: `${t('photo.setDefaultTitle')} · ${hm}`,
          uris: newFrames.map((f) => f.uri),
          category: 'edited',
          artifactCount: 0,
        });
      }
      setProcessing(false);
      const empty = newFrames.filter((f) => f.artifact === 'none').length;
      if (empty > 0 && realUris.length === 0) {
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
    if (cameraSupported && hasCameraPermission && !cameraReady && !cameraError) {
      showAlert(t('photo.cameraBusyTitle'), t('photo.cameraBusyMsg'));
    }
    setIsRecording(true);
    setElapsedSec(0);
    capturedUrisRef.current = [];
    startTimeRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const el = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setElapsedSec(el);
      if (el >= MAX_DURATION_SEC) {
        stopRecording(true);
      }
    }, 250);
    // Capture a frame every 2.5s during recording
    if (cameraSupported && cameraReady) {
      frameCaptureRef.current = setInterval(async () => {
        const uri = await captureFrameFromCamera();
        if (uri) capturedUrisRef.current.push(uri);
      }, 2500);
    }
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
          {cameraSupported && hasCameraPermission && CameraView ? (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              onCameraReady={() => {
                setCameraReady(true);
                setCameraError(null);
              }}
              onMountError={(e: { nativeEvent?: { message?: string } }) =>
                setCameraError(e?.nativeEvent?.message || t('photo.cameraErrorMsg'))
              }
            />
          ) : null}
          {cameraError ? (
            <View style={styles.cameraErrorBox} pointerEvents="none">
              <MaterialIcons name="error-outline" size={26} color="#E36262" />
              <Text style={styles.cameraErrorTitle}>{t('photo.cameraErrorTitle')}</Text>
              <Text style={styles.cameraErrorMsg}>{cameraError}</Text>
            </View>
          ) : null}
          {isRecording ? (
            <>
              <View style={styles.recIndicator}>
                <View style={styles.recDot} />
                <Text style={styles.recText}>{t('photo.recTime', { sec: elapsedSec })}</Text>
              </View>
              {!cameraSupported || !hasCameraPermission ? (
                <View style={styles.livePreviewBg}>
                  <MaterialIcons name="videocam" size={48} color="#A371F7" />
                  <Text style={styles.livePreviewLabel}>{t('photo.livePreviewLabel')}</Text>
                </View>
              ) : (
                <View style={styles.recOverlayFrames}>
                  <MaterialIcons name="camera" size={18} color="#FFF" />
                  <Text style={styles.recOverlayText}>{t('photo.framesCount', { count: capturedUrisRef.current.length })}</Text>
                </View>
              )}
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${(elapsedSec / MAX_DURATION_SEC) * 100}%` }]} />
              </View>
            </>
          ) : processing ? (
            <View style={styles.processingBox}>
              <MaterialIcons name="hourglass-empty" size={32} color="#A371F7" />
              <Text style={styles.processingText}>{t('photo.processing')}</Text>
            </View>
          ) : cameraSupported && hasCameraPermission ? null : (
            <View style={styles.readyBox}>
              <MaterialIcons name={hasCameraPermission === false ? 'no-photography' : 'camera-alt'} size={48} color={colors.textMuted} />
              <Text style={styles.readyText}>
                {hasCameraPermission === false ? t('photo.permissionCamera') : t('photo.livePreviewLabel')}
              </Text>
              {hasCameraPermission === false && permission?.canAskAgain ? (
                <Pressable style={styles.grantBtn} onPress={requestPermission}>
                  <Text style={styles.grantBtnText}>{t('photo.permissionCameraGrant')}</Text>
                </Pressable>
              ) : null}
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
  recOverlayFrames: {
    position: 'absolute', bottom: 10, right: 10, zIndex: 10,
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.65)',
  },
  recOverlayText: { color: '#FFF', fontSize: 10, fontFamily: 'monospace', fontWeight: '700' },
  grantBtn: {
    marginTop: 8, paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 6, backgroundColor: '#A371F7',
  },
  grantBtnText: { color: '#FFF', fontSize: 12, fontWeight: '800' },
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
  cameraErrorBox: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 20,
    backgroundColor: 'rgba(10, 20, 32, 0.85)',
  },
  cameraErrorTitle: {
    color: '#E36262',
    fontSize: 14,
    fontWeight: '700',
  },
  cameraErrorMsg: {
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
});
