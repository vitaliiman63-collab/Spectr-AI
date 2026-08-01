import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ScrollView, Switch, PanResponder, Animated, TextInput } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { SelectionRegion, RegionEffectChain, ChainPreset, ChainCategory, MAX_CHAIN_LENGTH, BUILTIN_CHAIN_TEMPLATES, BuiltinChainTemplate } from '@/hooks/useTimeline';
import { useChainTemplates } from '@/hooks/useChainTemplates';
import { useLanguage } from '@/hooks/useLanguage';

export const REGION_EFFECTS_LIST: { id: string; icon: keyof typeof MaterialIcons.glyphMap; labelKey: string }[] = [
  { id: 'denoise', icon: 'auto-fix-high', labelKey: 'effects.denoiseEffect' },
  { id: 'amplify', icon: 'volume-up', labelKey: 'effects.amplify' },
  { id: 'reverb', icon: 'surround-sound', labelKey: 'effects.reverb' },
  { id: 'eq', icon: 'equalizer', labelKey: 'effects.eq' },
  { id: 'compressor', icon: 'compress', labelKey: 'effects.compressor' },
  { id: 'gate', icon: 'door-front', labelKey: 'effects.gate' },
  { id: 'pitch', icon: 'trending-up', labelKey: 'effects.pitch' },
  { id: 'normalize', icon: 'signal-cellular-alt', labelKey: 'effects.normalize' },
  { id: 'fade', icon: 'graphic-eq', labelKey: 'effects.fade' },
  { id: 'cut', icon: 'content-cut', labelKey: 'effects.cut' },
];

const CHAIN_CATEGORY_META: Record<ChainCategory, { color: string; icon: keyof typeof MaterialIcons.glyphMap }> = {
  clean: { color: '#3FB950', icon: 'cleaning-services' },
  creative: { color: '#A371F7', icon: 'auto-awesome' },
  mix: { color: '#58A6FF', icon: 'tune' },
};

type ChainFilter = 'all' | ChainCategory;

const INTENSITY_STEPS = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.0];
const ROW_HEIGHT = 68;

function triggerHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}
function triggerHapticMedium() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

interface Props {
  regions: SelectionRegion[];
  activeRegionId: string | null;
  regionEffectChains: Record<string, RegionEffectChain>;
  chainPresets: ChainPreset[];
  onSetActive: (id: string) => void;
  onReorderRegions: (fromIdx: number, toIdx: number) => void;
  onDuplicateRegion: (id: string) => void;
  onSplitRegion: (id: string) => void;
  onAddEffect: (regionId: string, effectId: string, intensity?: number) => void;
  onRemoveEffect: (regionId: string, chainEffectId: string) => void;
  onReorderEffect: (regionId: string, fromIdx: number, toIdx: number) => void;
  onUpdateIntensity: (regionId: string, chainEffectId: string, intensity: number) => void;
  onSetBypass: (regionId: string, bypass: boolean) => void;
  onSaveChainPreset: (regionId: string, name: string) => void;
  onApplyChainPreset: (presetId: string, regionId: string) => void;
  onApplyBuiltinTemplate: (templateId: string, regionId: string) => void;
  onDeleteChainPreset: (id: string) => void;
  onWarnEmptyChain: () => void;
  onApplyAll: () => void;
}

export function RegionEffectsPanel(props: Props) {
  const {
    regions,
    activeRegionId,
    regionEffectChains,
    chainPresets,
    onSetActive,
    onReorderRegions,
    onDuplicateRegion,
    onSplitRegion,
    onAddEffect,
    onRemoveEffect,
    onReorderEffect,
    onUpdateIntensity,
    onSetBypass,
    onSaveChainPreset,
    onApplyChainPreset,
    onApplyBuiltinTemplate,
    onDeleteChainPreset,
    onWarnEmptyChain,
    onApplyAll,
  } = props;

  const { t } = useLanguage();
  const [editingRegionId, setEditingRegionId] = useState<string | null>(null);

  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [targetIdx, setTargetIdx] = useState<number | null>(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const draggingIdxRef = useRef<number | null>(null);
  const targetIdxRef = useRef<number | null>(null);
  const shiftValues = useRef<Map<string, Animated.Value>>(new Map());

  regions.forEach((r) => {
    if (!shiftValues.current.has(r.id)) {
      shiftValues.current.set(r.id, new Animated.Value(0));
    }
  });

  useEffect(() => {
    const activeIds = new Set(regions.map((r) => r.id));
    const keysToDelete: string[] = [];
    shiftValues.current.forEach((_, id) => {
      if (!activeIds.has(id)) keysToDelete.push(id);
    });
    keysToDelete.forEach((id) => shiftValues.current.delete(id));
  }, [regions]);

  useEffect(() => {
    if (draggingIdx === null || targetIdx === null) {
      shiftValues.current.forEach((v) => {
        Animated.spring(v, { toValue: 0, useNativeDriver: false, tension: 140, friction: 14 }).start();
      });
      return;
    }
    regions.forEach((r, i) => {
      if (i === draggingIdx) return;
      const val = shiftValues.current.get(r.id);
      if (!val) return;
      let shift = 0;
      if (draggingIdx < targetIdx && i > draggingIdx && i <= targetIdx) shift = -ROW_HEIGHT;
      else if (draggingIdx > targetIdx && i >= targetIdx && i < draggingIdx) shift = ROW_HEIGHT;
      Animated.spring(val, { toValue: shift, useNativeDriver: false, tension: 140, friction: 14 }).start();
    });
  }, [draggingIdx, targetIdx, regions]);

  const startDrag = useCallback(
    (idx: number) => {
      draggingIdxRef.current = idx;
      targetIdxRef.current = idx;
      setDraggingIdx(idx);
      setTargetIdx(idx);
      dragY.setValue(0);
      triggerHapticMedium();
    },
    [dragY]
  );

  const updateDrag = useCallback(
    (dy: number) => {
      if (draggingIdxRef.current === null) return;
      dragY.setValue(dy);
      const newTarget = Math.max(
        0,
        Math.min(regions.length - 1, draggingIdxRef.current + Math.round(dy / ROW_HEIGHT))
      );
      if (newTarget !== targetIdxRef.current) {
        targetIdxRef.current = newTarget;
        setTargetIdx(newTarget);
        triggerHaptic();
      }
    },
    [regions.length, dragY]
  );

  const endDrag = useCallback(() => {
    const from = draggingIdxRef.current;
    const to = targetIdxRef.current;
    if (from !== null && to !== null && from !== to) {
      onReorderRegions(from, to);
      triggerHapticMedium();
    }
    draggingIdxRef.current = null;
    targetIdxRef.current = null;
    setDraggingIdx(null);
    setTargetIdx(null);
    dragY.setValue(0);
  }, [onReorderRegions, dragY]);

  if (regions.length === 0) return null;

  const totalAssigned = Object.values(regionEffectChains).reduce(
    (sum, c) => sum + (c.bypass ? 0 : c.effects.length),
    0
  );
  const regionsWithEffects = Object.keys(regionEffectChains).filter(
    (k) => regionEffectChains[k].effects.length > 0 && !regionEffectChains[k].bypass
  ).length;

  const editingChain = editingRegionId
    ? regionEffectChains[editingRegionId] || { bypass: false, effects: [] }
    : null;
  const editingNum = editingRegionId
    ? regions.findIndex((r) => r.id === editingRegionId) + 1
    : 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="settings-suggest" size={14} color={colors.accentPrimary} />
        <Text style={styles.title}>{t('editor.regionEffectsTitle')}</Text>
        <View style={styles.assignedBadge}>
          <Text style={styles.assignedBadgeText}>
            {regionsWithEffects}/{regions.length}
          </Text>
        </View>
      </View>

      <View style={styles.dragHint}>
        <MaterialIcons name="drag-indicator" size={11} color={colors.textMuted} />
        <Text style={styles.dragHintText}>{t('editor.dragOverHint')}</Text>
      </View>

      <View style={styles.list}>
        {regions.map((region, index) => {
          const isDragging = draggingIdx === index;
          const shiftValue = shiftValues.current.get(region.id) || new Animated.Value(0);
          return (
            <RegionRow
              key={region.id}
              region={region}
              index={index}
              isActive={region.id === activeRegionId}
              isDragging={isDragging}
              chain={regionEffectChains[region.id]}
              dragY={dragY}
              shiftValue={shiftValue}
              onSetActive={() => onSetActive(region.id)}
              onOpenChain={() => setEditingRegionId(region.id)}
              onDuplicate={() => onDuplicateRegion(region.id)}
              onSplit={() => onSplitRegion(region.id)}
              onToggleBypass={(b) => onSetBypass(region.id, b)}
              onStartDrag={() => startDrag(index)}
              onUpdateDrag={updateDrag}
              onEndDrag={endDrag}
            />
          );
        })}
      </View>

      <Pressable
        style={[styles.applyAllBtn, totalAssigned === 0 && styles.applyAllBtnDisabled]}
        onPress={onApplyAll}
        disabled={totalAssigned === 0}
      >
        <MaterialIcons
          name="done-all"
          size={16}
          color={totalAssigned === 0 ? colors.textMuted : colors.background}
        />
        <Text style={[styles.applyAllText, totalAssigned === 0 && { color: colors.textMuted }]}>
          {t('editor.appliedChainMsg', { effects: totalAssigned, regions: regionsWithEffects })}
        </Text>
      </Pressable>

      <Modal visible={editingRegionId !== null} transparent animationType="fade" onRequestClose={() => setEditingRegionId(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setEditingRegionId(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <ChainEditor
              regionNum={editingNum}
              chain={editingChain}
              regionId={editingRegionId}
              chainPresets={chainPresets}
              onClose={() => setEditingRegionId(null)}
              onAddEffect={onAddEffect}
              onRemoveEffect={onRemoveEffect}
              onReorderEffect={onReorderEffect}
              onUpdateIntensity={onUpdateIntensity}
              onSetBypass={onSetBypass}
              onSaveChainPreset={onSaveChainPreset}
              onApplyChainPreset={onApplyChainPreset}
              onApplyBuiltinTemplate={onApplyBuiltinTemplate}
              onDeleteChainPreset={onDeleteChainPreset}
              onWarnEmptyChain={onWarnEmptyChain}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function ChainVisualization({ chain }: { chain?: RegionEffectChain }) {
  const { t } = useLanguage();
  if (!chain || chain.effects.length === 0) {
    return (
      <View style={styles.chainVizEmpty}>
        <MaterialIcons name="remove" size={10} color={colors.textMuted} />
        <Text style={styles.chainVizEmptyText}>{t('editor.chainVisualEmpty')}</Text>
      </View>
    );
  }
  const maxDisplay = 3;
  const displayed = chain.effects.slice(0, maxDisplay);
  const remaining = chain.effects.length - maxDisplay;
  const bypassed = chain.bypass;

  return (
    <View style={[styles.chainViz, bypassed && styles.chainVizBypassed]}>
      {displayed.map((e, idx) => {
        const meta = REGION_EFFECTS_LIST.find((x) => x.id === e.effectId);
        return (
          <React.Fragment key={e.id}>
            {idx > 0 && (
              <MaterialIcons name="chevron-right" size={11} color={bypassed ? colors.textMuted : colors.textSecondary} />
            )}
            <View
              style={[
                styles.chainVizIconWrap,
                bypassed && { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
              ]}
            >
              <MaterialIcons
                name={meta?.icon || 'circle'}
                size={11}
                color={bypassed ? colors.textMuted : colors.accentPrimary}
              />
            </View>
          </React.Fragment>
        );
      })}
      {remaining > 0 ? (
        <>
          <MaterialIcons name="chevron-right" size={11} color={bypassed ? colors.textMuted : colors.textSecondary} />
          <View style={[styles.chainVizMore, bypassed && { backgroundColor: colors.surface }]}>
            <Text style={[styles.chainVizMoreText, bypassed && { color: colors.textMuted }]}>+{remaining}</Text>
          </View>
        </>
      ) : null}
      {bypassed ? (
        <View style={styles.bypassMarker}>
          <Text style={styles.bypassMarkerText}>{t('editor.chainVisualBypassed')}</Text>
        </View>
      ) : null}
    </View>
  );
}

function RegionRow({
  region,
  index,
  isActive,
  isDragging,
  chain,
  dragY,
  shiftValue,
  onSetActive,
  onOpenChain,
  onDuplicate,
  onSplit,
  onToggleBypass,
  onStartDrag,
  onUpdateDrag,
  onEndDrag,
}: {
  region: SelectionRegion;
  index: number;
  isActive: boolean;
  isDragging: boolean;
  chain?: RegionEffectChain;
  dragY: Animated.Value;
  shiftValue: Animated.Value;
  onSetActive: () => void;
  onOpenChain: () => void;
  onDuplicate: () => void;
  onSplit: () => void;
  onToggleBypass: (bypass: boolean) => void;
  onStartDrag: () => void;
  onUpdateDrag: (dy: number) => void;
  onEndDrag: () => void;
}) {
  const dyRef = useRef(0);

  const dragResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 4,
      onPanResponderGrant: () => {
        dyRef.current = 0;
        onStartDrag();
      },
      onPanResponderMove: (_, gs) => {
        dyRef.current = gs.dy;
        onUpdateDrag(gs.dy);
      },
      onPanResponderRelease: () => onEndDrag(),
      onPanResponderTerminate: () => onEndDrag(),
    })
  ).current;

  const effectsCount = chain?.effects.length ?? 0;
  const isBypassed = chain?.bypass ?? false;

  const animatedStyle = isDragging
    ? {
        transform: [{ translateY: dragY }, { scale: 1.02 }],
        zIndex: 100,
        elevation: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.5,
        shadowRadius: 12,
      }
    : { transform: [{ translateY: shiftValue }] };

  return (
    <Animated.View style={[styles.row, isActive && styles.rowActive, isDragging && styles.rowDragging, animatedStyle]}>
      <View {...dragResponder.panHandlers} style={styles.dragHandle} hitSlop={6}>
        <MaterialIcons name="drag-indicator" size={20} color={isDragging ? colors.accentPrimary : colors.textMuted} />
      </View>
      <Pressable style={styles.rowContent} onPress={onSetActive}>
        <View style={styles.rowTopLine}>
          <View style={[styles.numBadge, isActive && styles.numBadgeActive]}>
            <Text style={[styles.numText, isActive && styles.numTextActive]}>{index + 1}</Text>
          </View>
          <View style={styles.rowInfo}>
            <Text style={styles.rowTime}>
              {region.startTime.toFixed(1)}\u2013{region.endTime.toFixed(1)}s
            </Text>
            <Text style={styles.rowDur}>{region.duration.toFixed(1)}s</Text>
          </View>
          <Pressable style={styles.miniBtn} onPress={onSplit} hitSlop={6}>
            <MaterialIcons name="call-split" size={14} color={colors.aiDetection} />
          </Pressable>
          <Pressable style={styles.miniBtn} onPress={onDuplicate} hitSlop={6}>
            <MaterialIcons name="content-copy" size={14} color={colors.accentPrimary} />
          </Pressable>
          {effectsCount > 0 ? (
            <Switch
              value={!isBypassed}
              onValueChange={(v) => onToggleBypass(!v)}
              trackColor={{ false: colors.surfaceBorder, true: colors.accentPrimary }}
              thumbColor={isBypassed ? colors.textMuted : colors.background}
              style={styles.switch}
            />
          ) : null}
          <Pressable style={styles.gearBtn} onPress={onOpenChain} hitSlop={6}>
            <MaterialIcons name="tune" size={16} color={colors.textPrimary} />
          </Pressable>
        </View>
        <Pressable style={styles.chainVizRow} onPress={onOpenChain}>
          <ChainVisualization chain={chain} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

function ChainEditor({
  regionNum,
  chain,
  regionId,
  chainPresets,
  onClose,
  onAddEffect,
  onRemoveEffect,
  onReorderEffect,
  onUpdateIntensity,
  onSetBypass,
  onSaveChainPreset,
  onApplyChainPreset,
  onApplyBuiltinTemplate,
  onDeleteChainPreset,
  onWarnEmptyChain,
}: {
  regionNum: number;
  chain: RegionEffectChain | null;
  regionId: string | null;
  chainPresets: ChainPreset[];
  onClose: () => void;
  onAddEffect: (regionId: string, effectId: string, intensity?: number) => void;
  onRemoveEffect: (regionId: string, chainEffectId: string) => void;
  onReorderEffect: (regionId: string, fromIdx: number, toIdx: number) => void;
  onUpdateIntensity: (regionId: string, chainEffectId: string, intensity: number) => void;
  onSetBypass: (regionId: string, bypass: boolean) => void;
  onSaveChainPreset: (regionId: string, name: string) => void;
  onApplyChainPreset: (presetId: string, regionId: string) => void;
  onApplyBuiltinTemplate: (templateId: string, regionId: string) => void;
  onDeleteChainPreset: (id: string) => void;
  onWarnEmptyChain: () => void;
}) {
  const { t } = useLanguage();
  const { userTemplates } = useChainTemplates();
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [chainFilter, setChainFilter] = useState<ChainFilter>('all');
  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(null);

  const allTemplates: BuiltinChainTemplate[] = useMemo(
    () => [...BUILTIN_CHAIN_TEMPLATES, ...userTemplates],
    [userTemplates]
  );

  const isUserTemplate = (id: string) => userTemplates.some((u) => u.id === id);
  const getTemplateName = (tpl: BuiltinChainTemplate) => {
    return isUserTemplate(tpl.id) ? tpl.nameKey : t(tpl.nameKey);
  };
  const getTemplateDesc = (tpl: BuiltinChainTemplate) => {
    return isUserTemplate(tpl.id) ? tpl.descKey : t(tpl.descKey);
  };

  const filteredChainPresets = useMemo(
    () => (chainFilter === 'all' ? chainPresets : chainPresets.filter((p) => p.category === chainFilter)),
    [chainPresets, chainFilter]
  );

  const chainCounts = useMemo(() => {
    const c: Record<ChainFilter, number> = { all: chainPresets.length, clean: 0, creative: 0, mix: 0 };
    chainPresets.forEach((p) => {
      c[p.category]++;
    });
    return c;
  }, [chainPresets]);

  if (!chain || !regionId) return null;

  const isFull = chain.effects.length >= MAX_CHAIN_LENGTH;
  const canSaveChain = chain.effects.length > 0;

  const startSavePreset = () => {
    if (!canSaveChain) {
      onWarnEmptyChain();
      return;
    }
    setPresetName('');
    setSavingPreset(true);
  };

  const confirmSavePreset = () => {
    if (presetName.trim().length === 0) return;
    onSaveChainPreset(regionId, presetName.trim());
    setSavingPreset(false);
    setPresetName('');
  };

  const chainFilterOptions: ChainFilter[] = ['all', 'clean', 'creative', 'mix'];
  const getChainFilterLabel = (cat: ChainFilter) => {
    if (cat === 'all') return t('editor.chainCatAll');
    if (cat === 'clean') return t('editor.chainCatClean');
    if (cat === 'creative') return t('editor.chainCatCreative');
    return t('editor.chainCatMix');
  };

  return (
    <>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>{t('editor.chainTitleModal', { num: regionNum })}</Text>
        <Pressable onPress={onClose} hitSlop={6}>
          <MaterialIcons name="close" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>

      <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
        <View style={styles.templatesSection}>
          <View style={styles.chainPresetsHeader}>
            <MaterialIcons name="star" size={12} color={colors.aiDetection} />
            <Text style={styles.sectionLabel}>{t('editor.templatesTitle')}</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{BUILTIN_CHAIN_TEMPLATES.length}</Text>
            </View>
          </View>
          <Text style={styles.templatesHint}>{t('editor.templatesHint')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templatesScroll}>
            {allTemplates.map((tpl) => {
              const meta = CHAIN_CATEGORY_META[tpl.category];
              const isUser = isUserTemplate(tpl.id);
              return (
                <View
                  key={tpl.id}
                  style={[styles.templateCard, { borderColor: `${meta.color}80` }]}
                >
                  {isUser ? (
                    <View style={styles.userBadge}>
                      <Text style={styles.userBadgeText}>USER</Text>
                    </View>
                  ) : null}
                  <Pressable
                    style={{ gap: 4 }}
                    onPress={() => {
                      onApplyBuiltinTemplate(tpl.id, regionId);
                      triggerHapticMedium();
                    }}
                  >
                    <View style={[styles.templateIconWrap, { backgroundColor: `${meta.color}22` }]}>
                      <MaterialIcons name={tpl.icon as any} size={16} color={meta.color} />
                    </View>
                    <Text style={styles.templateName} numberOfLines={1}>{getTemplateName(tpl)}</Text>
                    <Text style={styles.templateDesc} numberOfLines={2}>{getTemplateDesc(tpl)}</Text>
                    <View style={styles.templateFooter}>
                      <View style={[styles.templateFxBadge, { backgroundColor: meta.color }]}>
                        <Text style={styles.templateFxText}>{tpl.effects.length} fx</Text>
                      </View>
                    </View>
                  </Pressable>
                  <Pressable
                    style={styles.templatePreviewBtn}
                    onPress={() => setPreviewTemplateId(tpl.id)}
                    hitSlop={4}
                  >
                    <MaterialIcons name="visibility" size={11} color={colors.accentPrimary} />
                    <Text style={styles.templatePreviewBtnText}>{t('editor.tplPreviewBtn')}</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.divider} />

        <View style={styles.chainPresetsSection}>
          <View style={styles.chainPresetsHeader}>
            <MaterialIcons name="bookmark" size={12} color={colors.accentPrimary} />
            <Text style={styles.sectionLabel}>{t('editor.chainPresetsTitle')}</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{chainPresets.length}</Text>
            </View>
          </View>

          {chainPresets.length > 0 && !savingPreset ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chainFilterRow}
            >
              {chainFilterOptions.map((cat) => {
                const isActive = chainFilter === cat;
                const color = cat === 'all' ? colors.accentPrimary : CHAIN_CATEGORY_META[cat].color;
                return (
                  <Pressable
                    key={cat}
                    style={[
                      styles.chainFilterChip,
                      isActive && { backgroundColor: color, borderColor: color },
                    ]}
                    onPress={() => setChainFilter(cat)}
                  >
                    <Text style={[styles.chainFilterText, isActive && { color: colors.background }]}>
                      {getChainFilterLabel(cat)}
                    </Text>
                    <View style={[styles.chainFilterCount, isActive && { backgroundColor: 'rgba(13,17,23,0.25)' }]}>
                      <Text style={[styles.chainFilterCountText, isActive && { color: colors.background }]}>
                        {chainCounts[cat] ?? 0}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {savingPreset ? (
            <View style={styles.saveForm}>
              <TextInput
                style={styles.saveInput}
                value={presetName}
                onChangeText={setPresetName}
                placeholder={t('editor.chainPresetNamePlaceholder')}
                placeholderTextColor={colors.textMuted}
                autoFocus
                maxLength={32}
                onSubmitEditing={confirmSavePreset}
                returnKeyType="done"
              />
              <Pressable
                style={[styles.saveConfirmBtn, presetName.trim().length === 0 && { opacity: 0.4 }]}
                onPress={confirmSavePreset}
                disabled={presetName.trim().length === 0}
                hitSlop={4}
              >
                <MaterialIcons name="check" size={16} color={colors.signalActive} />
              </Pressable>
              <Pressable
                style={styles.saveConfirmBtn}
                onPress={() => {
                  setSavingPreset(false);
                  setPresetName('');
                }}
                hitSlop={4}
              >
                <MaterialIcons name="close" size={16} color={colors.textSecondary} />
              </Pressable>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chainPresetsScroll}
            >
              <Pressable
                style={[styles.savePresetBtn, !canSaveChain && styles.savePresetBtnDisabled]}
                onPress={startSavePreset}
              >
                <MaterialIcons
                  name="bookmark-add"
                  size={12}
                  color={canSaveChain ? colors.accentPrimary : colors.textMuted}
                />
                <Text
                  style={[
                    styles.savePresetText,
                    !canSaveChain && { color: colors.textMuted },
                  ]}
                >
                  {t('editor.saveChainPreset')}
                </Text>
              </Pressable>

              {filteredChainPresets.length === 0 ? (
                <View style={styles.chainPresetEmpty}>
                  <Text style={styles.chainPresetEmptyText}>{t('editor.chainPresetsEmpty')}</Text>
                </View>
              ) : (
                filteredChainPresets.map((preset) => {
                  const meta = CHAIN_CATEGORY_META[preset.category];
                  return (
                    <View
                      key={preset.id}
                      style={[styles.chainPresetChip, { borderColor: `${meta.color}66` }]}
                    >
                      <Pressable
                        style={styles.chainPresetMain}
                        onPress={() => {
                          onApplyChainPreset(preset.id, regionId);
                          triggerHapticMedium();
                        }}
                      >
                        <View style={[styles.catDot, { backgroundColor: meta.color }]}>
                          <MaterialIcons name={meta.icon} size={9} color={colors.background} />
                        </View>
                        <View style={styles.chainPresetInfo}>
                          <Text style={styles.chainPresetName} numberOfLines={1}>
                            {preset.name}
                          </Text>
                          <Text style={styles.chainPresetCount}>
                            {preset.effects.length} fx
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable
                        style={styles.chainPresetDeleteBtn}
                        onPress={() => onDeleteChainPreset(preset.id)}
                        hitSlop={6}
                      >
                        <MaterialIcons name="close" size={11} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>

        <View style={styles.divider} />

        <View style={styles.bypassRow}>
          <View style={styles.bypassInfo}>
            <Text style={styles.bypassLabel}>{t('editor.chainBypass')}</Text>
            <Text style={styles.bypassDesc}>
              {chain.bypass ? t('editor.chainBypassed') : t('editor.chainBypassDesc')}
            </Text>
          </View>
          <Switch
            value={chain.bypass}
            onValueChange={(v) => onSetBypass(regionId, v)}
            trackColor={{ false: colors.surfaceBorder, true: colors.aiHighConfidence }}
            thumbColor={chain.bypass ? colors.background : colors.textMuted}
          />
        </View>

        <Text style={styles.sectionLabel}>
          {t('editor.chainEffects', { count: chain.effects.length, max: MAX_CHAIN_LENGTH })}
        </Text>

        {chain.effects.length === 0 ? (
          <View style={styles.emptyChain}>
            <MaterialIcons name="auto-awesome" size={20} color={colors.textMuted} />
            <Text style={styles.emptyChainText}>{t('editor.chainEmpty')}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.orderHint}>{t('editor.chainOrderHint')}</Text>
            {chain.effects.map((effect, idx) => {
              const meta = REGION_EFFECTS_LIST.find((e) => e.id === effect.effectId);
              if (!meta) return null;
              const closestIdx = INTENSITY_STEPS.reduce(
                (b, s, i) => (Math.abs(s - effect.intensity) < Math.abs(INTENSITY_STEPS[b] - effect.intensity) ? i : b),
                0
              );
              return (
                <View key={effect.id} style={styles.chainRow}>
                  <View style={styles.chainOrderBadge}>
                    <Text style={styles.chainOrderText}>{idx + 1}</Text>
                  </View>
                  <View style={styles.chainArrows}>
                    <Pressable
                      style={[styles.arrowBtn, idx === 0 && styles.arrowBtnDisabled]}
                      onPress={() => onReorderEffect(regionId, idx, idx - 1)}
                      disabled={idx === 0}
                      hitSlop={4}
                    >
                      <MaterialIcons
                        name="keyboard-arrow-up"
                        size={16}
                        color={idx === 0 ? colors.textMuted : colors.textPrimary}
                      />
                    </Pressable>
                    <Pressable
                      style={[styles.arrowBtn, idx === chain.effects.length - 1 && styles.arrowBtnDisabled]}
                      onPress={() => onReorderEffect(regionId, idx, idx + 1)}
                      disabled={idx === chain.effects.length - 1}
                      hitSlop={4}
                    >
                      <MaterialIcons
                        name="keyboard-arrow-down"
                        size={16}
                        color={idx === chain.effects.length - 1 ? colors.textMuted : colors.textPrimary}
                      />
                    </Pressable>
                  </View>
                  <MaterialIcons name={meta.icon} size={16} color={colors.accentPrimary} />
                  <View style={styles.chainEffectInfo}>
                    <Text style={styles.chainEffectName} numberOfLines={1}>
                      {t(meta.labelKey)}
                    </Text>
                    <View style={styles.miniSlider}>
                      {INTENSITY_STEPS.map((step, sIdx) => (
                        <Pressable
                          key={sIdx}
                          style={[
                            styles.miniStep,
                            sIdx <= closestIdx && styles.miniStepActive,
                          ]}
                          onPress={() => onUpdateIntensity(regionId, effect.id, step)}
                          hitSlop={4}
                        />
                      ))}
                    </View>
                  </View>
                  <Text style={styles.intensityValue}>{Math.round(effect.intensity * 100)}%</Text>
                  <Pressable
                    style={styles.removeBtn}
                    onPress={() => onRemoveEffect(regionId, effect.id)}
                    hitSlop={6}
                  >
                    <MaterialIcons name="close" size={14} color={colors.aiHighConfidence} />
                  </Pressable>
                </View>
              );
            })}
          </>
        )}

        <Text style={[styles.sectionLabel, { marginTop: spacing.md }]}>
          {t('editor.chainCatalog')}
        </Text>
        <Text style={styles.orderHint}>{t('editor.chainAddHint')}</Text>
        <View style={styles.catalog}>
          {REGION_EFFECTS_LIST.map((effect) => (
            <Pressable
              key={effect.id}
              style={[styles.catalogChip, isFull && styles.catalogChipDisabled]}
              onPress={() => !isFull && onAddEffect(regionId, effect.id)}
              disabled={isFull}
            >
              <MaterialIcons
                name={effect.icon}
                size={16}
                color={isFull ? colors.textMuted : colors.accentPrimary}
              />
              <Text
                style={[styles.catalogText, isFull && { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {t(effect.labelKey)}
              </Text>
            </Pressable>
          ))}
        </View>
        {isFull ? (
          <Text style={styles.maxHint}>{t('editor.chainMaxReached')}</Text>
        ) : null}
      </ScrollView>

      <View style={styles.modalActions}>
        <Pressable style={styles.doneBtn} onPress={onClose}>
          <MaterialIcons name="check" size={16} color={colors.background} />
          <Text style={styles.doneBtnText}>{t('common.ok')}</Text>
        </Pressable>
      </View>

      {/* Template Preview Modal */}
      <Modal
        visible={previewTemplateId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewTemplateId(null)}
      >
        <Pressable style={styles.previewOverlay} onPress={() => setPreviewTemplateId(null)}>
          <Pressable style={styles.previewCard} onPress={() => {}}>
            {(() => {
              const tpl = allTemplates.find((x) => x.id === previewTemplateId);
              if (!tpl) return null;
              const meta = CHAIN_CATEGORY_META[tpl.category];
              const totalIntensity = tpl.effects.reduce((s, e) => s + e.intensity, 0);
              const loadLabel =
                totalIntensity < 2 ? t('editor.tplLoadLight') :
                totalIntensity < 3.5 ? t('editor.tplLoadMedium') :
                t('editor.tplLoadHeavy');
              return (
                <>
                  <View style={styles.previewHeader}>
                    <View style={[styles.previewIconWrap, { backgroundColor: `${meta.color}22`, borderColor: `${meta.color}66` }]}>
                      <MaterialIcons name={tpl.icon as any} size={20} color={meta.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.previewTitle}>{t('editor.tplPreviewTitle', { name: getTemplateName(tpl) })}</Text>
                      <Text style={styles.previewSubtitle}>{getTemplateDesc(tpl)}</Text>
                    </View>
                    <Pressable onPress={() => setPreviewTemplateId(null)} hitSlop={6}>
                      <MaterialIcons name="close" size={20} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                  <Text style={styles.previewDesc}>{t('editor.tplPreviewDesc')}</Text>
                  <ScrollView style={styles.previewChain} contentContainerStyle={{ gap: 6 }}>
                    {tpl.effects.map((eff, idx) => {
                      const em = REGION_EFFECTS_LIST.find((e) => e.id === eff.effectId);
                      if (!em) return null;
                      return (
                        <View key={idx} style={styles.previewChainRow}>
                          <View style={styles.previewChainNum}>
                            <Text style={styles.previewChainNumText}>{idx + 1}</Text>
                          </View>
                          <MaterialIcons name={em.icon} size={14} color={colors.accentPrimary} />
                          <Text style={styles.previewChainName}>{t(em.labelKey)}</Text>
                          <View style={styles.previewIntensityBar}>
                            <View style={[styles.previewIntensityFill, { width: `${eff.intensity * 100}%` }]} />
                          </View>
                          <Text style={styles.previewChainIntensity}>{Math.round(eff.intensity * 100)}%</Text>
                        </View>
                      );
                    })}
                  </ScrollView>
                  <View style={styles.previewLoadRow}>
                    <MaterialIcons name="speed" size={12} color={colors.textMuted} />
                    <Text style={styles.previewLoadText}>
                      {t('editor.tplTotalDur', { level: loadLabel })}
                    </Text>
                  </View>
                  <View style={styles.previewActions}>
                    <Pressable style={styles.previewCancelBtn} onPress={() => setPreviewTemplateId(null)}>
                      <Text style={styles.previewCancelBtnText}>{t('common.cancel')}</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.previewApplyBtn, { backgroundColor: meta.color }]}
                      onPress={() => {
                        onApplyBuiltinTemplate(tpl.id, regionId);
                        setPreviewTemplateId(null);
                        triggerHapticMedium();
                      }}
                    >
                      <MaterialIcons name="check" size={16} color={colors.background} />
                      <Text style={styles.previewApplyBtnText}>{t('editor.tplPreviewApply')}</Text>
                    </Pressable>
                  </View>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    gap: spacing.sm,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, flex: 1 },
  assignedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: colors.surfaceElevated,
  },
  assignedBadgeText: { color: colors.textPrimary, fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  dragHint: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  dragHintText: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic' },
  list: { gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'transparent',
    minHeight: 60,
  },
  rowActive: { borderColor: 'rgba(88,166,255,0.4)', backgroundColor: 'rgba(88,166,255,0.05)' },
  rowDragging: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88,166,255,0.15)' },
  dragHandle: {
    paddingHorizontal: 2,
    paddingVertical: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowContent: { flex: 1, gap: 4, justifyContent: 'space-between' },
  rowTopLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  numBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numBadgeActive: { backgroundColor: colors.accentPrimary },
  numText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  numTextActive: { color: colors.background },
  rowInfo: { flex: 1 },
  rowTime: { color: colors.textPrimary, fontSize: 11, fontFamily: 'monospace', fontWeight: '600' },
  rowDur: { color: colors.textMuted, fontSize: 9, fontFamily: 'monospace' },
  miniBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(88,166,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.3)',
  },
  switch: { transform: [{ scaleX: 0.7 }, { scaleY: 0.7 }] },
  gearBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  chainVizRow: {
    marginTop: 2,
    paddingHorizontal: 4,
  },
  chainViz: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(88,166,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.2)',
  },
  chainVizBypassed: {
    backgroundColor: colors.surface,
    borderColor: colors.surfaceBorder,
    opacity: 0.65,
  },
  chainVizIconWrap: {
    width: 18,
    height: 18,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(88,166,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.35)',
  },
  chainVizMore: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(88,166,255,0.15)',
  },
  chainVizMoreText: { color: colors.accentPrimary, fontSize: 9, fontWeight: '700', fontFamily: 'monospace' },
  chainVizEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderStyle: 'dashed',
  },
  chainVizEmptyText: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic' },
  bypassMarker: {
    marginLeft: 'auto',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.aiHighConfidence,
  },
  bypassMarkerText: {
    color: colors.background,
    fontSize: 8,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  applyAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  applyAllBtnDisabled: { backgroundColor: colors.surfaceElevated },
  applyAllText: { color: colors.background, fontSize: 12, fontWeight: '700', textAlign: 'center', flex: 1 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  modalTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', flex: 1 },
  modalScroll: { padding: spacing.md, maxHeight: 520 },
  chainPresetsSection: {
    backgroundColor: 'rgba(88,166,255,0.05)',
    borderRadius: borderRadius.sm,
    padding: 10,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.2)',
    gap: 6,
  },
  chainPresetsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: colors.surface,
    minWidth: 20,
    alignItems: 'center',
  },
  countBadgeText: { color: colors.textPrimary, fontSize: 9, fontWeight: '700', fontFamily: 'monospace' },
  chainFilterRow: { gap: 5, paddingRight: 6 },
  chainFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chainFilterText: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  chainFilterCount: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: colors.surfaceElevated,
    minWidth: 16,
    alignItems: 'center',
  },
  chainFilterCountText: { color: colors.textPrimary, fontSize: 9, fontWeight: '700', fontFamily: 'monospace' },
  chainPresetsScroll: { gap: 6, paddingRight: 4, alignItems: 'center' },
  savePresetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.5)',
    borderStyle: 'dashed',
    backgroundColor: colors.surface,
  },
  savePresetBtnDisabled: { borderColor: colors.surfaceBorder, opacity: 0.5 },
  savePresetText: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700' },
  chainPresetEmpty: { paddingHorizontal: 10, paddingVertical: 8 },
  chainPresetEmptyText: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic' },
  chainPresetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 4,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    gap: 4,
    maxWidth: 180,
  },
  chainPresetMain: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  catDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chainPresetInfo: { flex: 1 },
  chainPresetName: { color: colors.textPrimary, fontSize: 10, fontWeight: '700' },
  chainPresetCount: { color: colors.textMuted, fontSize: 8, fontFamily: 'monospace' },
  chainPresetDeleteBtn: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: colors.surfaceElevated,
  },
  saveForm: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  saveInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: colors.textPrimary,
    fontSize: 12,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  saveConfirmBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  divider: { height: 1, backgroundColor: colors.surfaceBorder, marginVertical: spacing.xs },
  templatesSection: {
    backgroundColor: 'rgba(210,153,34,0.05)',
    borderRadius: borderRadius.sm,
    padding: 10,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: 'rgba(210,153,34,0.25)',
    gap: 6,
  },
  templatesHint: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic' },
  templatesScroll: { gap: 8, paddingRight: 6, paddingTop: 4 },
  templateCard: {
    width: 140,
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    gap: 4,
  },
  templateIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateName: { color: colors.textPrimary, fontSize: 11, fontWeight: '700' },
  templateDesc: { color: colors.textMuted, fontSize: 9, lineHeight: 12, minHeight: 24 },
  templateFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 2 },
  templateFxBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  templateFxText: {
    color: colors.background,
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  bypassRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    marginBottom: spacing.md,
  },
  bypassInfo: { flex: 1, gap: 2 },
  bypassLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  bypassDesc: { color: colors.textMuted, fontSize: 10 },
  sectionLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 4,
    flex: 1,
  },
  orderHint: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic', marginBottom: 8 },
  emptyChain: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 6,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
  },
  emptyChainText: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic' },
  chainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 6,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
    marginBottom: 4,
  },
  chainOrderBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chainOrderText: { color: colors.background, fontSize: 9, fontWeight: '800', fontFamily: 'monospace' },
  chainArrows: { gap: 1 },
  arrowBtn: {
    width: 20,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: 4,
  },
  arrowBtnDisabled: { opacity: 0.3 },
  chainEffectInfo: { flex: 1, gap: 4 },
  chainEffectName: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  miniSlider: { flexDirection: 'row', gap: 2, height: 6 },
  miniStep: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.surface },
  miniStepActive: { backgroundColor: colors.accentPrimary },
  intensityValue: {
    color: colors.accentPrimary,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    minWidth: 32,
    textAlign: 'right',
  },
  removeBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248,81,73,0.1)',
  },
  catalog: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catalogChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    width: '31%',
    flexGrow: 1,
    minWidth: 100,
  },
  catalogChipDisabled: { opacity: 0.4 },
  catalogText: { color: colors.textPrimary, fontSize: 11, fontWeight: '600', flex: 1 },
  maxHint: {
    color: colors.aiDetection,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 8,
    fontStyle: 'italic',
  },
  modalActions: {
    flexDirection: 'row',
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
  },
  doneBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  doneBtnText: { color: colors.background, fontSize: 13, fontWeight: '700' },
  templatePreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 4,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.4)',
    backgroundColor: 'rgba(88,166,255,0.08)',
  },
  templatePreviewBtnText: { color: colors.accentPrimary, fontSize: 9, fontWeight: '700' },
  userBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
    backgroundColor: '#A371F7',
    zIndex: 5,
  },
  userBadgeText: {
    color: '#FFF',
    fontSize: 7,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  previewCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.md,
    gap: spacing.sm,
  },
  previewHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  previewTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  previewSubtitle: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
  previewDesc: { color: colors.textSecondary, fontSize: 11, fontStyle: 'italic' },
  previewChain: { maxHeight: 240 },
  previewChainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 6,
  },
  previewChainNum: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewChainNumText: { color: colors.background, fontSize: 9, fontWeight: '800', fontFamily: 'monospace' },
  previewChainName: { color: colors.textPrimary, fontSize: 11, fontWeight: '600', flex: 1 },
  previewIntensityBar: {
    width: 60,
    height: 4,
    backgroundColor: colors.surface,
    borderRadius: 2,
    overflow: 'hidden',
  },
  previewIntensityFill: { height: '100%', backgroundColor: colors.accentPrimary, borderRadius: 2 },
  previewChainIntensity: {
    color: colors.accentPrimary,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    minWidth: 32,
    textAlign: 'right',
  },
  previewLoadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
  },
  previewLoadText: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic' },
  previewActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  previewCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCancelBtnText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  previewApplyBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: borderRadius.sm,
  },
  previewApplyBtnText: { color: colors.background, fontSize: 12, fontWeight: '700' },
});
