import React, { useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  TextInput,
  Modal,
  PanResponder,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { ChainCategory, BuiltinChainTemplate } from '@/hooks/useTimeline';
import { useChainTemplates, createUserTemplate } from '@/hooks/useChainTemplates';
import { REGION_EFFECTS_LIST } from '@/components/editor/RegionEffectsPanel';
import { useAlert } from '@/template';

const CATEGORY_META: Record<
  ChainCategory,
  { color: string; icon: keyof typeof MaterialIcons.glyphMap; labelKey: string }
> = {
  clean: { color: '#3FB950', icon: 'cleaning-services', labelKey: 'templateEditor.catClean' },
  creative: { color: '#A371F7', icon: 'auto-awesome', labelKey: 'templateEditor.catCreative' },
  mix: { color: '#58A6FF', icon: 'tune', labelKey: 'templateEditor.catMix' },
};

const ICONS: string[] = [
  'auto-awesome',
  'radio',
  'mic',
  'music-note',
  'tune',
  'graphic-eq',
  'equalizer',
  'auto-fix-high',
  'cleaning-services',
  'surround-sound',
];

const INTENSITY_STEPS = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.0];
const ROW_HEIGHT = 68;

interface DraftEffect {
  key: string;
  effectId: string;
  intensity: number;
}

function triggerHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerHapticMedium() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

export default function ChainTemplateEditor() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const { userTemplates, saveTemplate, deleteTemplate, duplicateTemplate } = useChainTemplates();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ChainCategory>('mix');
  const [icon, setIcon] = useState<string>('auto-awesome');
  const [effects, setEffects] = useState<DraftEffect[]>([]);
  const [effectPickerOpen, setEffectPickerOpen] = useState(false);

  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [targetIdx, setTargetIdx] = useState<number | null>(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const draggingIdxRef = useRef<number | null>(null);
  const targetIdxRef = useRef<number | null>(null);

  const canSave = name.trim().length > 0 && effects.length > 0;

  const addEffect = (effectId: string) => {
    setEffects((prev) => [
      ...prev,
      {
        key: `e_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        effectId,
        intensity: 0.6,
      },
    ]);
    setEffectPickerOpen(false);
  };

  const removeEffect = (key: string) => {
    setEffects((prev) => prev.filter((e) => e.key !== key));
  };

  const updateIntensity = (key: string, intensity: number) => {
    setEffects((prev) => prev.map((e) => (e.key === key ? { ...e, intensity } : e)));
  };

  const reorderEffect = useCallback((from: number, to: number) => {
    setEffects((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const handleSave = () => {
    if (!canSave) return;
    const template = createUserTemplate(
      name.trim(),
      category,
      effects.map((e) => ({ effectId: e.effectId, intensity: e.intensity })),
      icon
    );
    saveTemplate(template);
    triggerHapticMedium();
    showAlert(
      t('templateEditor.savedTitle'),
      t('templateEditor.savedMsg', { name: name.trim(), count: effects.length })
    );
    setName('');
    setEffects([]);
    setCategory('mix');
    setIcon('auto-awesome');
  };

  const handleDeleteUserTemplate = (id: string, tplName: string) => {
    showAlert(
      t('templateEditor.deleteTitle'),
      t('templateEditor.deleteMsg', { name: tplName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => deleteTemplate(id) },
      ]
    );
  };

  const handleDuplicateUserTemplate = (tpl: BuiltinChainTemplate) => {
    const copy = duplicateTemplate(tpl.id);
    if (!copy) return;
    setName(copy.nameKey);
    setCategory(copy.category);
    setIcon(copy.icon);
    setEffects(
      copy.effects.map((e, i) => ({
        key: `e_dup_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        effectId: e.effectId,
        intensity: e.intensity,
      }))
    );
    triggerHapticMedium();
    showAlert(
      t('templateEditor.duplicatedTitle'),
      t('templateEditor.duplicatedMsg', { name: copy.nameKey })
    );
  };

  const handleEditUserTemplate = (tpl: BuiltinChainTemplate) => {
    setName(tpl.nameKey);
    setCategory(tpl.category);
    setIcon(tpl.icon);
    setEffects(
      tpl.effects.map((e, i) => ({
        key: `e_edit_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        effectId: e.effectId,
        intensity: e.intensity,
      }))
    );
    showAlert(
      t('templateEditor.loadedForEditTitle'),
      t('templateEditor.loadedForEditMsg', { name: tpl.nameKey })
    );
  };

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
        Math.min(effects.length - 1, draggingIdxRef.current + Math.round(dy / ROW_HEIGHT))
      );
      if (newTarget !== targetIdxRef.current) {
        targetIdxRef.current = newTarget;
        setTargetIdx(newTarget);
        triggerHaptic();
      }
    },
    [effects.length, dragY]
  );

  const endDrag = useCallback(() => {
    const from = draggingIdxRef.current;
    const to = targetIdxRef.current;
    if (from !== null && to !== null && from !== to) {
      reorderEffect(from, to);
      triggerHapticMedium();
    }
    draggingIdxRef.current = null;
    targetIdxRef.current = null;
    setDraggingIdx(null);
    setTargetIdx(null);
    dragY.setValue(0);
  }, [reorderEffect, dragY]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('templateEditor.title')}</Text>
          <Text style={styles.headerSubtitle}>{t('templateEditor.subtitle')}</Text>
        </View>
        <Pressable
          onPress={handleSave}
          disabled={!canSave}
          style={[styles.saveHeaderBtn, !canSave && styles.saveHeaderBtnDisabled]}
        >
          <MaterialIcons name="save" size={14} color={canSave ? colors.background : colors.textMuted} />
          <Text style={[styles.saveHeaderText, !canSave && { color: colors.textMuted }]}>
            {t('templateEditor.saveBtn')}
          </Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('templateEditor.nameLabel')}</Text>
          <TextInput
            style={styles.nameInput}
            value={name}
            onChangeText={setName}
            placeholder={t('templateEditor.namePlaceholder')}
            placeholderTextColor={colors.textMuted}
            maxLength={32}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('templateEditor.categoryLabel')}</Text>
          <View style={styles.catRow}>
            {(['clean', 'creative', 'mix'] as ChainCategory[]).map((cat) => {
              const meta = CATEGORY_META[cat];
              const isActive = category === cat;
              return (
                <Pressable
                  key={cat}
                  style={[
                    styles.catChip,
                    isActive && { backgroundColor: meta.color, borderColor: meta.color },
                  ]}
                  onPress={() => setCategory(cat)}
                >
                  <MaterialIcons
                    name={meta.icon}
                    size={14}
                    color={isActive ? colors.background : meta.color}
                  />
                  <Text style={[styles.catChipText, isActive && { color: colors.background }]}>
                    {t(meta.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('templateEditor.iconLabel')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconRow}>
            {ICONS.map((ic) => {
              const isActive = icon === ic;
              return (
                <Pressable
                  key={ic}
                  style={[styles.iconChip, isActive && styles.iconChipActive]}
                  onPress={() => setIcon(ic)}
                >
                  <MaterialIcons
                    name={ic as any}
                    size={18}
                    color={isActive ? colors.background : colors.textPrimary}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <View style={styles.effectsHeader}>
            <Text style={styles.sectionLabel}>
              {t('templateEditor.effectsLabel', { count: effects.length })}
            </Text>
            <Pressable style={styles.addBtn} onPress={() => setEffectPickerOpen(true)}>
              <MaterialIcons name="add" size={14} color={colors.accentPrimary} />
              <Text style={styles.addBtnText}>{t('templateEditor.addEffectBtn')}</Text>
            </Pressable>
          </View>
          <Text style={styles.dragHint}>{t('templateEditor.dragHint')}</Text>

          {effects.length === 0 ? (
            <View style={styles.emptyEffects}>
              <MaterialIcons name="auto-awesome" size={28} color={colors.textMuted} />
              <Text style={styles.emptyText}>{t('templateEditor.emptyEffects')}</Text>
            </View>
          ) : (
            <View style={styles.effectsList}>
              {effects.map((effect, idx) => (
                <EffectRow
                  key={effect.key}
                  effect={effect}
                  index={idx}
                  isDragging={draggingIdx === idx}
                  dragY={dragY}
                  totalCount={effects.length}
                  onStartDrag={() => startDrag(idx)}
                  onUpdateDrag={updateDrag}
                  onEndDrag={endDrag}
                  onIntensityChange={(v) => updateIntensity(effect.key, v)}
                  onRemove={() => removeEffect(effect.key)}
                />
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>
            {t('templateEditor.myTemplatesTitle', { count: userTemplates.length })}
          </Text>
          {userTemplates.length === 0 ? (
            <View style={styles.emptyUser}>
              <Text style={styles.emptyUserText}>{t('templateEditor.noUserTemplates')}</Text>
            </View>
          ) : (
            <View style={styles.userList}>
              {userTemplates.map((tpl) => {
                const meta = CATEGORY_META[tpl.category];
                return (
                  <View key={tpl.id} style={[styles.userRow, { borderColor: `${meta.color}66` }]}>
                    <View style={[styles.userIconWrap, { backgroundColor: `${meta.color}22` }]}>
                      <MaterialIcons name={tpl.icon as any} size={18} color={meta.color} />
                    </View>
                    <View style={styles.userInfo}>
                      <Text style={styles.userName} numberOfLines={1}>{tpl.nameKey}</Text>
                      <Text style={styles.userMeta}>
                        {t(CATEGORY_META[tpl.category].labelKey)} · {tpl.effects.length} fx
                      </Text>
                    </View>
                    <Pressable
                      style={styles.userActionBtn}
                      onPress={() => handleEditUserTemplate(tpl)}
                      hitSlop={6}
                    >
                      <MaterialIcons name="edit" size={14} color={colors.accentPrimary} />
                    </Pressable>
                    <Pressable
                      style={styles.userActionBtn}
                      onPress={() => handleDuplicateUserTemplate(tpl)}
                      hitSlop={6}
                    >
                      <MaterialIcons name="content-copy" size={14} color="#A371F7" />
                    </Pressable>
                    <Pressable
                      style={styles.userDeleteBtn}
                      onPress={() => handleDeleteUserTemplate(tpl.id, tpl.nameKey)}
                      hitSlop={6}
                    >
                      <MaterialIcons name="delete-outline" size={16} color={colors.aiHighConfidence} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.saveBigBtn, !canSave && styles.saveBigBtnDisabled]}
          onPress={handleSave}
          disabled={!canSave}
        >
          <MaterialIcons name="save" size={18} color={canSave ? colors.background : colors.textMuted} />
          <Text style={[styles.saveBigText, !canSave && { color: colors.textMuted }]}>
            {canSave ? t('templateEditor.saveBtn') : t('templateEditor.saveDisabled')}
          </Text>
        </Pressable>
      </View>

      <Modal visible={effectPickerOpen} transparent animationType="fade" onRequestClose={() => setEffectPickerOpen(false)}>
        <Pressable style={styles.pickerOverlay} onPress={() => setEffectPickerOpen(false)}>
          <Pressable style={styles.pickerCard} onPress={() => {}}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{t('templateEditor.selectEffectTitle')}</Text>
              <Pressable onPress={() => setEffectPickerOpen(false)} hitSlop={6}>
                <MaterialIcons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <ScrollView style={styles.pickerList}>
              {REGION_EFFECTS_LIST.map((eff) => (
                <Pressable key={eff.id} style={styles.pickerItem} onPress={() => addEffect(eff.id)}>
                  <MaterialIcons name={eff.icon} size={18} color={colors.accentPrimary} />
                  <Text style={styles.pickerItemText}>{t(eff.labelKey)}</Text>
                  <MaterialIcons name="add-circle-outline" size={16} color={colors.textSecondary} />
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function EffectRow({
  effect,
  index,
  isDragging,
  dragY,
  totalCount,
  onStartDrag,
  onUpdateDrag,
  onEndDrag,
  onIntensityChange,
  onRemove,
}: {
  effect: DraftEffect;
  index: number;
  isDragging: boolean;
  dragY: Animated.Value;
  totalCount: number;
  onStartDrag: () => void;
  onUpdateDrag: (dy: number) => void;
  onEndDrag: () => void;
  onIntensityChange: (v: number) => void;
  onRemove: () => void;
}) {
  const { t } = useLanguage();
  const meta = REGION_EFFECTS_LIST.find((e) => e.id === effect.effectId);
  const dyRef = useRef(0);

  const responder = useRef(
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

  if (!meta) return null;

  const closestIdx = INTENSITY_STEPS.reduce(
    (b, s, i) => (Math.abs(s - effect.intensity) < Math.abs(INTENSITY_STEPS[b] - effect.intensity) ? i : b),
    0
  );

  const animatedStyle = isDragging
    ? {
        transform: [{ translateY: dragY }, { scale: 1.03 }],
        zIndex: 100,
        elevation: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.5,
        shadowRadius: 12,
      }
    : {};

  return (
    <Animated.View style={[styles.effectRow, isDragging && styles.effectRowDragging, animatedStyle]}>
      <View {...responder.panHandlers} style={styles.dragHandle} hitSlop={6}>
        <MaterialIcons name="drag-indicator" size={22} color={isDragging ? colors.accentPrimary : colors.textMuted} />
      </View>
      <View style={styles.orderBadge}>
        <Text style={styles.orderText}>{index + 1}</Text>
      </View>
      <MaterialIcons name={meta.icon} size={18} color={colors.accentPrimary} />
      <View style={styles.effectInfo}>
        <Text style={styles.effectName} numberOfLines={1}>{t(meta.labelKey)}</Text>
        <View style={styles.intensityRow}>
          <Text style={styles.intensityLbl}>{t('templateEditor.intensityLabel')}:</Text>
          <View style={styles.miniSlider}>
            {INTENSITY_STEPS.map((step, sIdx) => (
              <Pressable
                key={sIdx}
                style={[styles.miniStep, sIdx <= closestIdx && styles.miniStepActive]}
                onPress={() => onIntensityChange(step)}
                hitSlop={4}
              />
            ))}
          </View>
          <Text style={styles.intensityVal}>{Math.round(effect.intensity * 100)}%</Text>
        </View>
      </View>
      <Pressable style={styles.rmBtn} onPress={onRemove} hitSlop={6}>
        <MaterialIcons name="close" size={16} color={colors.aiHighConfidence} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    gap: spacing.sm,
  },
  backBtn: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  saveHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  saveHeaderBtnDisabled: { backgroundColor: colors.surfaceElevated },
  saveHeaderText: { color: colors.background, fontSize: 11, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: 80 },
  section: { gap: 8 },
  sectionLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    flex: 1,
  },
  nameInput: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 14,
  },
  catRow: { flexDirection: 'row', gap: 8 },
  catChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  catChipText: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  iconRow: { gap: 6, paddingRight: 6 },
  iconChip: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconChipActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  effectsHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.5)',
    backgroundColor: 'rgba(88,166,255,0.08)',
  },
  addBtnText: { color: colors.accentPrimary, fontSize: 11, fontWeight: '700' },
  dragHint: { color: colors.textMuted, fontSize: 10, fontStyle: 'italic' },
  emptyEffects: {
    alignItems: 'center',
    padding: spacing.lg,
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderStyle: 'dashed',
  },
  emptyText: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  effectsList: { gap: 6 },
  effectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  effectRowDragging: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88,166,255,0.15)' },
  dragHandle: { padding: 2, justifyContent: 'center' },
  orderBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: { color: colors.background, fontSize: 10, fontWeight: '800', fontFamily: 'monospace' },
  effectInfo: { flex: 1, gap: 4 },
  effectName: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  intensityRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  intensityLbl: { color: colors.textMuted, fontSize: 9 },
  miniSlider: { flex: 1, flexDirection: 'row', gap: 2, height: 6, alignItems: 'center' },
  miniStep: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.surfaceElevated },
  miniStepActive: { backgroundColor: colors.accentPrimary },
  intensityVal: {
    color: colors.accentPrimary,
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    minWidth: 30,
    textAlign: 'right',
  },
  rmBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(248,81,73,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyUser: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
  },
  emptyUserText: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic' },
  userList: { gap: 6 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
  },
  userIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userInfo: { flex: 1 },
  userName: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  userMeta: { color: colors.textMuted, fontSize: 10, fontFamily: 'monospace', marginTop: 2 },
  userDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248,81,73,0.1)',
  },
  userActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
    backgroundColor: colors.surface,
  },
  saveBigBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: borderRadius.md,
    backgroundColor: colors.accentPrimary,
  },
  saveBigBtnDisabled: { backgroundColor: colors.surfaceElevated },
  saveBigText: { color: colors.background, fontSize: 14, fontWeight: '700' },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '70%',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    overflow: 'hidden',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  pickerTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', flex: 1 },
  pickerList: { padding: spacing.sm },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 12,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    marginBottom: 4,
  },
  pickerItemText: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', flex: 1 },
});
