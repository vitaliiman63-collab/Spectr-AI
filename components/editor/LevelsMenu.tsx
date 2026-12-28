import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ScrollView, Dimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

type LevelsCategory = 'all' | 'filters' | 'denoise' | 'repair' | 'utility';

interface LevelsTool {
  id: string;
  labelKey: string;
  descKey: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  category: Exclude<LevelsCategory, 'all'>;
  requiresSample?: boolean;
  needsSelection?: boolean;
}

export const LEVELS_TOOLS: LevelsTool[] = [
  { id: 'auto_gain', labelKey: 'levels.autoGain', descKey: 'levels.autoGainDesc', icon: 'auto-graph', category: 'utility' },
  { id: 'auto_gain_adv', labelKey: 'levels.autoGainAdv', descKey: 'levels.autoGainAdvDesc', icon: 'tune', category: 'utility' },
  { id: 'high_pass', labelKey: 'levels.highPass', descKey: 'levels.highPassDesc', icon: 'trending-up', category: 'filters' },
  { id: 'low_pass', labelKey: 'levels.lowPass', descKey: 'levels.lowPassDesc', icon: 'trending-down', category: 'filters' },
  { id: 'dc_offset', labelKey: 'levels.dcOffset', descKey: 'levels.dcOffsetDesc', icon: 'straighten', category: 'utility' },
  { id: 'noise_removal', labelKey: 'levels.noiseRemoval', descKey: 'levels.noiseRemovalDesc', icon: 'noise-aware', category: 'denoise' },
  { id: 'noise_gate', labelKey: 'levels.noiseGate', descKey: 'levels.noiseGateDesc', icon: 'door-front', category: 'denoise' },
  { id: 'multiband_gate', labelKey: 'levels.multiBandGate', descKey: 'levels.multiBandGateDesc', icon: 'graphic-eq', category: 'denoise' },
  { id: 'auto_spectral', labelKey: 'levels.autoSpectral', descKey: 'levels.autoSpectralDesc', icon: 'auto-fix-high', category: 'denoise' },
  { id: 'grab_noise', labelKey: 'levels.grabNoise', descKey: 'levels.grabNoiseDesc', icon: 'colorize', category: 'denoise', needsSelection: true },
  { id: 'apply_subtract', labelKey: 'levels.applySubtract', descKey: 'levels.applySubtractDesc', icon: 'filter-alt-off', category: 'denoise', requiresSample: true },
  { id: 'click_pop_auto', labelKey: 'levels.clickPopAuto', descKey: 'levels.clickPopAutoDesc', icon: 'flash-auto', category: 'repair' },
  { id: 'click_pop_manual', labelKey: 'levels.clickPopManual', descKey: 'levels.clickPopManualDesc', icon: 'touch-app', category: 'repair', needsSelection: true },
  { id: 'de_esser', labelKey: 'levels.deEsser', descKey: 'levels.deEsserDesc', icon: 'record-voice-over', category: 'repair' },
  { id: 'channel_swap', labelKey: 'levels.channelSwap', descKey: 'levels.channelSwapDesc', icon: 'swap-horiz', category: 'utility' },
];

const CATEGORY_META: Record<Exclude<LevelsCategory, 'all'>, { color: string; icon: keyof typeof MaterialIcons.glyphMap }> = {
  filters: { color: '#58A6FF', icon: 'filter-alt' },
  denoise: { color: '#3FB950', icon: 'cleaning-services' },
  repair: { color: '#D29922', icon: 'build' },
  utility: { color: '#A371F7', icon: 'settings' },
};

interface Props {
  visible: boolean;
  onClose: () => void;
  hasSelection: boolean;
  hasNoiseSample: boolean;
  noiseSampleDuration?: number;
  onApplyTool: (toolId: string) => void;
  onGrabNoiseSample: () => void;
}

export function LevelsMenu({
  visible,
  onClose,
  hasSelection,
  hasNoiseSample,
  noiseSampleDuration,
  onApplyTool,
  onGrabNoiseSample,
}: Props) {
  const { t } = useLanguage();
  const [category, setCategory] = useState<LevelsCategory>('all');
  const [screenWidth, setScreenWidth] = useState(() => Dimensions.get('window').width);

  React.useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      setScreenWidth(window.width);
    });
    return () => sub?.remove();
  }, []);

  const isCompact = screenWidth < 500;

  const filtered = useMemo(
    () => (category === 'all' ? LEVELS_TOOLS : LEVELS_TOOLS.filter((tool) => tool.category === category)),
    [category]
  );

  const counts = useMemo(() => {
    const c: Record<LevelsCategory, number> = { all: LEVELS_TOOLS.length, filters: 0, denoise: 0, repair: 0, utility: 0 };
    LEVELS_TOOLS.forEach((tool) => {
      c[tool.category]++;
    });
    return c;
  }, []);

  const handleToolPress = (tool: LevelsTool) => {
    if (tool.id === 'grab_noise') {
      onGrabNoiseSample();
      return;
    }
    if (tool.needsSelection && !hasSelection) return;
    if (tool.requiresSample && !hasNoiseSample) return;
    onApplyTool(tool.id);
  };

  const isToolDisabled = (tool: LevelsTool) => {
    if (tool.needsSelection && !hasSelection) return true;
    if (tool.requiresSample && !hasNoiseSample) return true;
    return false;
  };

  const categories: LevelsCategory[] = ['all', 'filters', 'denoise', 'repair', 'utility'];
  const getCategoryLabel = (cat: LevelsCategory) => {
    if (cat === 'all') return t('levels.catAll');
    return t(`levels.cat${cat.charAt(0).toUpperCase() + cat.slice(1)}`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <View style={styles.headerInfo}>
              <MaterialIcons name="tune" size={16} color={colors.accentPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t('levels.title')}</Text>
                <Text style={styles.subtitle}>{t('levels.subtitle')}</Text>
              </View>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <MaterialIcons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={[styles.noiseBar, hasNoiseSample && styles.noiseBarActive]}>
            <MaterialIcons
              name={hasNoiseSample ? 'check-circle' : 'radio-button-unchecked'}
              size={12}
              color={hasNoiseSample ? colors.signalActive : colors.textMuted}
            />
            <Text style={[styles.noiseBarText, hasNoiseSample && { color: colors.signalActive }]} numberOfLines={1}>
              {hasNoiseSample
                ? t('levels.noiseSampleGrabbedMsg', { dur: noiseSampleDuration?.toFixed(1) ?? '0.0' })
                : t('levels.noiseSampleNoneMsg')}
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categories}
            style={styles.categoriesWrap}
          >
            {categories.map((cat) => {
              const isActive = category === cat;
              const catColor = cat === 'all' ? colors.accentPrimary : CATEGORY_META[cat].color;
              return (
                <Pressable
                  key={cat}
                  style={[
                    styles.catChip,
                    isCompact && styles.catChipCompact,
                    isActive && { backgroundColor: catColor, borderColor: catColor }
                  ]}
                  onPress={() => setCategory(cat)}
                >
                  {cat !== 'all' ? (
                    <MaterialIcons
                      name={CATEGORY_META[cat].icon}
                      size={10}
                      color={isActive ? colors.background : catColor}
                    />
                  ) : null}
                  <Text style={[styles.catChipText, isActive && { color: colors.background }]}>
                    {getCategoryLabel(cat)}
                  </Text>
                  <View style={[styles.catCount, isActive && { backgroundColor: 'rgba(13,17,23,0.25)' }]}>
                    <Text style={[styles.catCountText, isActive && { color: colors.background }]}>
                      {counts[cat] ?? 0}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.hint} numberOfLines={2}>{t('levels.hint')}</Text>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.md }}>
            {filtered.map((tool) => {
              const meta = CATEGORY_META[tool.category];
              const disabled = isToolDisabled(tool);
              return (
                <Pressable
                  key={tool.id}
                  style={[styles.toolRow, disabled && styles.toolRowDisabled]}
                  onPress={() => handleToolPress(tool)}
                  disabled={disabled}
                >
                  <View style={[styles.toolIcon, { backgroundColor: `${meta.color}22`, borderColor: `${meta.color}66` }]}>
                    <MaterialIcons name={tool.icon} size={16} color={disabled ? colors.textMuted : meta.color} />
                  </View>
                  <View style={styles.toolInfo}>
                    <Text style={[styles.toolName, disabled && { color: colors.textMuted }]} numberOfLines={1}>
                      {t(tool.labelKey)}
                    </Text>
                    <Text style={styles.toolDesc} numberOfLines={2}>
                      {t(tool.descKey)}
                    </Text>
                    {tool.needsSelection && !hasSelection ? (
                      <View style={styles.reqTag}>
                        <MaterialIcons name="info" size={9} color={colors.aiDetection} />
                        <Text style={styles.reqTagText}>{t('levels.needsSelectionTag')}</Text>
                      </View>
                    ) : null}
                    {tool.requiresSample && !hasNoiseSample ? (
                      <View style={styles.reqTag}>
                        <MaterialIcons name="info" size={9} color={colors.aiDetection} />
                        <Text style={styles.reqTagText}>{t('levels.needsSampleTag')}</Text>
                      </View>
                    ) : null}
                  </View>
                  <MaterialIcons
                    name="chevron-right"
                    size={18}
                    color={disabled ? colors.textMuted : colors.textSecondary}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  container: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '92%',
    minHeight: '75%',
    paddingBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    gap: 8,
  },
  headerInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  title: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 9, marginTop: 1 },
  closeBtn: { padding: 4 },
  noiseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginHorizontal: spacing.md,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  noiseBarActive: { borderColor: 'rgba(63,185,80,0.4)', backgroundColor: 'rgba(63,185,80,0.08)' },
  noiseBarText: { color: colors.textSecondary, fontSize: 10, fontWeight: '500', flex: 1 },
  categoriesWrap: { flexGrow: 0, maxHeight: 42 },
  categories: { gap: 4, paddingHorizontal: spacing.md, paddingVertical: 6, alignItems: 'center' },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'transparent',
    minHeight: 26,
  },
  catChipCompact: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  catChipText: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  catCount: {
    paddingHorizontal: 4,
    paddingVertical: 0,
    borderRadius: 5,
    backgroundColor: colors.surface,
    minWidth: 16,
    alignItems: 'center',
  },
  catCountText: { color: colors.textPrimary, fontSize: 8, fontWeight: '700', fontFamily: 'monospace' },
  hint: {
    color: colors.textMuted,
    fontSize: 10,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 3,
    paddingHorizontal: spacing.md,
  },
  list: { flex: 1, paddingHorizontal: spacing.md, paddingTop: 2 },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  toolRowDisabled: { opacity: 0.5 },
  toolIcon: {
    width: 32,
    height: 32,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  toolInfo: { flex: 1, gap: 1 },
  toolName: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  toolDesc: { color: colors.textMuted, fontSize: 9, lineHeight: 12 },
  reqTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'flex-start',
    paddingHorizontal: 4,
    paddingVertical: 1,
    marginTop: 2,
    backgroundColor: 'rgba(210,153,34,0.15)',
    borderRadius: 3,
  },
  reqTagText: { color: colors.aiDetection, fontSize: 8, fontWeight: '600' },
});
