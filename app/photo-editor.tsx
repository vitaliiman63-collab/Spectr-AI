import React, { useState, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, PanResponder } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';

interface Tool {
  id: string;
  labelKey: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  min: number;
  max: number;
  default: number;
}

const TOOLS: Tool[] = [
  { id: 'brightness', labelKey: 'photo.toolBrightness', icon: 'brightness-6', min: -100, max: 100, default: 0 },
  { id: 'contrast', labelKey: 'photo.toolContrast', icon: 'contrast', min: -100, max: 100, default: 0 },
  { id: 'saturation', labelKey: 'photo.toolSaturation', icon: 'palette', min: -100, max: 100, default: 0 },
  { id: 'sharpen', labelKey: 'photo.toolSharpen', icon: 'blur-off', min: 0, max: 100, default: 0 },
  { id: 'denoise', labelKey: 'photo.toolDenoise', icon: 'auto-fix-high', min: 0, max: 100, default: 0 },
];

const FILTERS = ['normal', 'mono', 'sepia', 'vivid', 'cool', 'warm', 'noir'];

interface SliderProps {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}

function Slider({ value, min, max, onChange }: SliderProps) {
  const [width, setWidth] = useState(200);
  const widthRef = useRef(200);
  const rafRef = useRef<number | null>(null);
  const pendingValueRef = useRef<number>(value);

  const scheduleUpdate = (newVal: number) => {
    pendingValueRef.current = newVal;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      onChange(pendingValueRef.current);
    });
  };

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const pct = Math.max(0, Math.min(1, e.nativeEvent.locationX / widthRef.current));
        scheduleUpdate(Math.round(min + pct * (max - min)));
      },
      onPanResponderMove: (e) => {
        const pct = Math.max(0, Math.min(1, e.nativeEvent.locationX / widthRef.current));
        scheduleUpdate(Math.round(min + pct * (max - min)));
      },
      onPanResponderRelease: () => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        onChange(pendingValueRef.current);
      },
    })
  ).current;

  const pos = ((value - min) / (max - min)) * 100;
  const centerAt50 = min < 0;

  return (
    <View
      style={styles.sliderHit}
      {...responder.panHandlers}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
        widthRef.current = e.nativeEvent.layout.width;
      }}
    >
      <View style={styles.sliderTrack}>
        {centerAt50 ? <View style={styles.sliderCenter} /> : null}
        {centerAt50 ? (
          <View
            style={[
              styles.sliderFillCenter,
              {
                left: value < 0 ? `${pos}%` : '50%',
                width: `${Math.abs(pos - 50)}%`,
              },
            ]}
          />
        ) : (
          <View style={[styles.sliderFillLinear, { width: `${pos}%` }]} />
        )}
        <View style={[styles.sliderThumb, { left: `${pos}%` }]} />
      </View>
    </View>
  );
}

export default function PhotoEditorScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const params = useLocalSearchParams<{ source?: string; uri?: string; frameNum?: string; frameId?: string }>();

  const [adjustments, setAdjustments] = useState<Record<string, number>>({
    brightness: 0,
    contrast: 0,
    saturation: 0,
    sharpen: 0,
    denoise: 0,
  });
  const [selectedFilter, setSelectedFilter] = useState<string>('normal');
  const [rotation, setRotation] = useState(0);
  const [activeTool, setActiveTool] = useState<string>('brightness');

  const currentUri = params.uri || 'https://images.unsplash.com/photo-1502685104226-ee32379fefbe?w=800';
  const currentTool = TOOLS.find((t) => t.id === activeTool);

  const applyPresetFilter = (filter: string) => {
    setSelectedFilter(filter);
    if (filter === 'mono') setAdjustments({ ...adjustments, saturation: -100 });
    else if (filter === 'sepia') setAdjustments({ ...adjustments, saturation: -60, brightness: 5 });
    else if (filter === 'vivid') setAdjustments({ ...adjustments, saturation: 40, contrast: 15 });
    else if (filter === 'cool') setAdjustments({ ...adjustments, brightness: -5, saturation: 10 });
    else if (filter === 'warm') setAdjustments({ ...adjustments, brightness: 5, saturation: 10 });
    else if (filter === 'noir') setAdjustments({ ...adjustments, saturation: -100, contrast: 30 });
    else setAdjustments({ brightness: 0, contrast: 0, saturation: 0, sharpen: 0, denoise: 0 });
  };

  const handleReset = () => {
    setAdjustments({ brightness: 0, contrast: 0, saturation: 0, sharpen: 0, denoise: 0 });
    setSelectedFilter('normal');
    setRotation(0);
  };

  const handleSave = () => {
    showAlert(t('photo.editSavedTitle'), t('photo.editSavedMsg'), [
      { text: t('common.ok'), onPress: () => router.back() },
    ]);
  };

  const handleShare = async () => {
    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) return;
      const fileUri = `${FileSystem.cacheDirectory}frame_${Date.now()}.txt`;
      await FileSystem.writeAsStringAsync(fileUri, JSON.stringify({
        uri: currentUri,
        adjustments,
        filter: selectedFilter,
        rotation,
      }));
      await Sharing.shareAsync(fileUri, { dialogTitle: 'SpectrAI Frame' });
      showAlert(t('photo.frameSharedTitle'), t('photo.frameSharedMsg'));
    } catch {
      showAlert(t('common.error'), t('photo.frameSharedMsg'));
    }
  };

  const brightnessFilter = adjustments.brightness / 100;
  const saturationFilter = 1 + adjustments.saturation / 100;
  const contrastFilter = 1 + adjustments.contrast / 100;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('photo.editorTitle')}</Text>
          {params.frameNum ? (
            <Text style={styles.headerSubtitle}>Frame #{params.frameNum}</Text>
          ) : null}
        </View>
        <Pressable onPress={handleShare} hitSlop={6} style={styles.headerIconBtn}>
          <MaterialIcons name="ios-share" size={16} color={colors.accentPrimary} />
        </Pressable>
        <Pressable onPress={handleSave} hitSlop={6} style={styles.saveHeaderBtn}>
          <MaterialIcons name="check" size={14} color={colors.background} />
          <Text style={styles.saveHeaderText}>{t('photo.saveEdits')}</Text>
        </Pressable>
      </View>

      <View style={styles.previewWrap}>
        <View
          style={[
            styles.imageContainer,
            {
              transform: [{ rotate: `${rotation}deg` }],
              opacity: 0.5 + Math.min(1, Math.max(0, 0.5 + brightnessFilter * 0.5)),
            },
          ]}
        >
          <Image source={{ uri: currentUri }} style={styles.image} contentFit="cover" transition={150} />
        </View>
        <View style={styles.previewOverlay}>
          <View style={styles.previewBadge}>
            <MaterialIcons name="edit" size={10} color={colors.accentPrimary} />
            <Text style={styles.previewBadgeText}>{selectedFilter.toUpperCase()}</Text>
          </View>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow} contentContainerStyle={styles.filterRowContent}>
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            style={[styles.filterChip, selectedFilter === f && styles.filterChipActive]}
            onPress={() => applyPresetFilter(f)}
          >
            <Text style={[styles.filterChipText, selectedFilter === f && styles.filterChipTextActive]}>{f}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.toolsRow} contentContainerStyle={styles.toolsRowContent}>
        {TOOLS.map((tool) => (
          <Pressable
            key={tool.id}
            style={[styles.toolChip, activeTool === tool.id && styles.toolChipActive]}
            onPress={() => setActiveTool(tool.id)}
          >
            <MaterialIcons name={tool.icon} size={16} color={activeTool === tool.id ? colors.background : colors.accentPrimary} />
            <Text style={[styles.toolChipText, activeTool === tool.id && { color: colors.background }]}>
              {t(tool.labelKey)}
            </Text>
          </Pressable>
        ))}
        <Pressable style={styles.toolChip} onPress={() => setRotation((r) => (r + 90) % 360)}>
          <MaterialIcons name="rotate-right" size={16} color={colors.accentPrimary} />
          <Text style={styles.toolChipText}>{t('photo.toolRotate')}</Text>
        </Pressable>
      </ScrollView>

      {currentTool ? (
        <View style={styles.sliderSection}>
          <View style={styles.sliderHeader}>
            <Text style={styles.sliderLabel}>{t(currentTool.labelKey)}</Text>
            <Text style={styles.sliderValue}>
              {adjustments[currentTool.id] > 0 ? '+' : ''}{adjustments[currentTool.id]}
            </Text>
          </View>
          <Slider
            value={adjustments[currentTool.id]}
            min={currentTool.min}
            max={currentTool.max}
            onChange={(v) => setAdjustments((prev) => ({ ...prev, [currentTool.id]: v }))}
          />
        </View>
      ) : null}

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable style={styles.footerBtn} onPress={handleReset}>
          <MaterialIcons name="refresh" size={16} color={colors.textSecondary} />
          <Text style={styles.footerBtnText}>{t('photo.resetEdits')}</Text>
        </Pressable>
        <Pressable style={[styles.footerBtn, styles.footerBtnPrimary]} onPress={handleSave}>
          <MaterialIcons name="save" size={16} color={colors.background} />
          <Text style={[styles.footerBtnText, { color: colors.background }]}>{t('photo.saveEdits')}</Text>
        </Pressable>
      </View>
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
  headerIconBtn: { padding: 6 },
  saveHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  saveHeaderText: { color: colors.background, fontSize: 11, fontWeight: '800' },
  previewWrap: {
    flex: 1,
    margin: spacing.md,
    backgroundColor: '#000',
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    minHeight: 240,
    maxHeight: '55%',
  },
  imageContainer: { flex: 1 },
  image: { width: '100%', height: '100%' },
  previewOverlay: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  previewBadgeText: {
    color: colors.accentPrimary,
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 1,
  },
  filterRow: { flexGrow: 0 },
  filterRowContent: {
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  filterChipActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  filterChipText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    textTransform: 'uppercase',
  },
  filterChipTextActive: { color: colors.background },
  toolsRow: { flexGrow: 0 },
  toolsRowContent: {
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  toolChipActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  toolChipText: { color: colors.textPrimary, fontSize: 11, fontWeight: '700' },
  sliderSection: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    gap: 4,
  },
  sliderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sliderLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  sliderValue: { color: colors.accentPrimary, fontSize: 12, fontWeight: '800', fontFamily: 'monospace' },
  sliderHit: { paddingVertical: 10 },
  sliderTrack: {
    height: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 2,
    position: 'relative',
  },
  sliderCenter: {
    position: 'absolute',
    left: '50%',
    top: -2,
    bottom: -2,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  sliderFillLinear: { height: '100%', backgroundColor: colors.accentPrimary, borderRadius: 2 },
  sliderFillCenter: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.accentPrimary, borderRadius: 2 },
  sliderThumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFF',
    top: -6,
    marginLeft: -8,
    borderWidth: 2,
    borderColor: colors.accentPrimary,
  },
  footer: {
    flexDirection: 'row',
    padding: spacing.md,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
    backgroundColor: colors.surface,
  },
  footerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  footerBtnPrimary: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  footerBtnText: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
});
