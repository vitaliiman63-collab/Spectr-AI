import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { PresetManager } from './PresetManager';
import { SelectionPreset } from '@/hooks/useTimeline';

type EffectId = string;
export type EffectCategory = 'clean' | 'creative' | 'utility';
export type EffectGroup = 'edit' | 'sound' | 'more';

const GROUPS: { id: EffectGroup; icon: React.ComponentProps<typeof MaterialIcons>['name'] }[] = [
  { id: 'edit', icon: 'content-cut' },
  { id: 'sound', icon: 'volume-up' },
  { id: 'more', icon: 'more-horiz' },
];

export interface EffectParam {
  id: string;
  labelKey: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  steps: number[];
  step?: number;
  scale?: 'log2';
}

export interface EffectConfig {
  id: EffectId;
  icon: keyof typeof MaterialIcons.glyphMap;
  category: EffectCategory;
  group: EffectGroup;
  isQuickAction?: boolean;
  hintKey?: string;
  params: EffectParam[];
}

export const EFFECTS: EffectConfig[] = [
  { id: 'reverb', icon: 'surround-sound', category: 'creative', group: 'more', params: [
    { id: 'room', labelKey: 'effects.paramRoom', value: 0.4, min: 0, max: 1, unit: '', step: 0.01, steps: [0.1, 0.25, 0.4, 0.6, 0.8, 1.0] },
    { id: 'decay', labelKey: 'effects.paramDecay', value: 2.5, min: 0.1, max: 10, unit: 's', step: 0.1, steps: [0.5, 1.5, 2.5, 4.0, 6.0, 10.0] },
    { id: 'wet', labelKey: 'effects.paramWet', value: 0.3, min: 0, max: 1, unit: '', step: 0.01, steps: [0.0, 0.15, 0.3, 0.5, 0.7, 1.0] },
    { id: 'damping', labelKey: 'effects.paramDamping', value: 0.5, min: 0, max: 1, unit: '', step: 0.01, steps: [0.1, 0.3, 0.5, 0.7, 0.9, 1.0] },
  ]},
  { id: 'eq', icon: 'equalizer', category: 'utility', group: 'more', params: [
    { id: 'low', labelKey: 'effects.paramLow', value: 0, min: -12, max: 12, unit: 'dB', step: 0.5, steps: [-12, -6, 0, 6, 12] },
    { id: 'mid', labelKey: 'effects.paramMid', value: 0, min: -12, max: 12, unit: 'dB', step: 0.5, steps: [-12, -6, 0, 6, 12] },
    { id: 'high', labelKey: 'effects.paramHigh', value: 0, min: -12, max: 12, unit: 'dB', step: 0.5, steps: [-12, -6, 0, 6, 12] },
    { id: 'presence', labelKey: 'effects.paramPresence', value: 0, min: -12, max: 12, unit: 'dB', step: 0.5, steps: [-12, -6, 0, 6, 12] },
  ]},
  { id: 'compressor', icon: 'compress', category: 'utility', group: 'more', params: [
    { id: 'threshold', labelKey: 'effects.paramThreshold', value: -20, min: -60, max: 0, unit: 'dB', step: 0.5, steps: [-60, -40, -20, -10, -5, 0] },
    { id: 'ratio', labelKey: 'effects.paramRatio', value: 4, min: 1, max: 20, unit: ':1', step: 0.5, steps: [1, 2, 4, 8, 12, 20] },
    { id: 'attack', labelKey: 'effects.paramAttack', value: 10, min: 0.1, max: 100, unit: 'ms', step: 0.5, steps: [0.1, 5, 10, 25, 50, 100] },
    { id: 'release', labelKey: 'effects.paramRelease', value: 100, min: 10, max: 1000, unit: 'ms', step: 5, steps: [10, 50, 100, 250, 500, 1000] },
  ]},
  { id: 'gate', icon: 'door-front', category: 'clean', group: 'more', params: [
    { id: 'threshold', labelKey: 'effects.paramThreshold', value: -40, min: -80, max: 0, unit: 'dB', step: 0.5, steps: [-80, -60, -40, -20, -10, 0] },
    { id: 'attack', labelKey: 'effects.paramAttack', value: 1, min: 0.1, max: 50, unit: 'ms', step: 0.5, steps: [0.1, 1, 5, 10, 25, 50] },
    { id: 'hold', labelKey: 'effects.paramHold', value: 50, min: 1, max: 500, unit: 'ms', step: 1, steps: [1, 10, 50, 100, 250, 500] },
    { id: 'release', labelKey: 'effects.paramRelease', value: 100, min: 5, max: 1000, unit: 'ms', step: 5, steps: [5, 25, 100, 250, 500, 1000] },
  ]},
  { id: 'pitch', icon: 'trending-up', category: 'creative', group: 'more', params: [
    { id: 'semitones', labelKey: 'effects.paramSemitones', value: 0, min: -12, max: 12, unit: 'st', step: 0.5, steps: [-12, -7, -3, 0, 3, 7] },
    { id: 'fine', labelKey: 'effects.paramFine', value: 0, min: -100, max: 100, unit: 'cent', step: 1, steps: [-100, -50, 0, 50, 100] },
  ]},
  { id: 'normalize', icon: 'signal-cellular-alt', category: 'utility', group: 'sound', params: [
    { id: 'target', labelKey: 'effects.paramTarget', value: -1, min: -12, max: 0, unit: 'dB', step: 0.5, steps: [-12, -6, -3, -1, -0.5, 0] },
  ]},
  // Quick actions with controls
  { id: 'cut', icon: 'content-cut', category: 'utility', isQuickAction: true, hintKey: 'effects.hintJoin', group: 'edit', params: [
    { id: 'fade', labelKey: 'effects.paramCrossfade', value: 5, min: 0, max: 100, unit: 'ms', step: 1, steps: [0, 10, 25, 50, 75, 100] },
  ]},
  { id: 'amplify', icon: 'volume-up', category: 'utility', isQuickAction: true, group: 'sound', params: [
    { id: 'gain', labelKey: 'effects.paramGain', value: 0, min: -24, max: 24, unit: 'dB', step: 0.5, steps: [-24, -12, -6, 0, 6, 12, 24] },
  ]},
  { id: 'reverse', icon: 'flip', category: 'creative', isQuickAction: true, group: 'edit', params: [
    { id: 'crossfade', labelKey: 'effects.paramCrossfade', value: 5, min: 0, max: 200, unit: 'ms', step: 1, steps: [0, 25, 50, 100, 150, 200] },
  ]},
  { id: 'speed', icon: 'speed', category: 'creative', isQuickAction: true, group: 'edit', params: [
    { id: 'rate', labelKey: 'effects.paramRate', value: 1, min: 0.25, max: 4, unit: 'x', step: 0.05, scale: 'log2', steps: [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 4.0] },
  ]},
  { id: 'fade', icon: 'graphic-eq', category: 'clean', isQuickAction: true, group: 'edit', params: [
    { id: 'duration', labelKey: 'effects.paramFadeMs', value: 500, min: 0, max: 5000, unit: 'ms', step: 10, steps: [0, 100, 500, 1000, 2000, 5000] },
    { id: 'type', labelKey: 'effects.paramFadeType', value: 2, min: 0, max: 2, unit: '', step: 1, steps: [0, 1, 2] },
  ]},
  { id: 'trim', icon: 'crop', category: 'clean', isQuickAction: true, group: 'edit', params: [
    { id: 'threshold', labelKey: 'effects.paramSilenceThreshold', value: -40, min: -60, max: -10, unit: 'dB', step: 0.5, steps: [-60, -50, -40, -30, -20, -10] },
  ]},
];

interface Props {
  onApplyEffect: (effectId: string, params: Record<string, number>) => void;
  presets: SelectionPreset[];
  hasRegions: boolean;
  hasSelection?: boolean;
  onSavePreset: (name: string) => void;
  onLoadPreset: (id: string) => void;
  onDeletePreset: (id: string) => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onQRSync: () => void;
  onWarnNoRegions: () => void;
  onPreview?: (effectId: string, params: Record<string, number>, scope: 'selection' | 'full') => void;
  isPreviewingId?: string | null;
}

export function EffectsRack({
  onApplyEffect,
  presets,
  hasRegions,
  hasSelection = false,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onExportJson,
  onImportJson,
  onQRSync,
  onWarnNoRegions,
  onPreview,
  isPreviewingId,
}: Props) {
  const { t } = useLanguage();
  const [activeEffect, setActiveEffect] = useState<EffectId | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, Record<string, number>>>({});
  const [openGroup, setOpenGroup] = useState<EffectGroup | null>('edit');

  const getParamValue = (effectId: string, paramId: string, defaultVal: number) => {
    return paramValues[effectId]?.[paramId] ?? defaultVal;
  };

  const setParamValue = (effectId: string, paramId: string, value: number) => {
    setParamValues((prev) => ({
      ...prev,
      [effectId]: { ...(prev[effectId] || {}), [paramId]: value },
    }));
  };

  const handleApply = () => {
    if (!activeEffect) return;
    const effect = EFFECTS.find((e) => e.id === activeEffect);
    if (!effect) return;

    const params: Record<string, number> = {};
    effect.params.forEach((p) => {
      params[p.id] = getParamValue(activeEffect, p.id, p.value);
    });

    onApplyEffect(activeEffect, params);
  };

  const handlePreview = () => {
    if (!activeEffect || !onPreview) return;
    const effect = EFFECTS.find((e) => e.id === activeEffect);
    if (!effect) return;
    const params: Record<string, number> = {};
    effect.params.forEach((p) => {
      params[p.id] = getParamValue(activeEffect, p.id, p.value);
    });
    const scope: 'selection' | 'full' = hasSelection ? 'selection' : 'full';
    onPreview(activeEffect, params, scope);
  };

  const activeConfig = EFFECTS.find((e) => e.id === activeEffect);

  const getEffectLabel = (id: EffectId) => t(`effects.${id}`);
  const getGroupLabel = (id: EffectGroup) => t(`effects.group${id[0].toUpperCase()}${id.slice(1)}`);

  const formatParamValue = (val: number, unit: string, paramId: string) => {
    if (paramId === 'type') {
      const types = [t('effects.fadeIn'), t('effects.fadeOut'), t('effects.fadeBoth')];
      return types[Math.round(val)] || types[0];
    }
    const formatted = val % 1 !== 0 ? val.toFixed(2) : val.toString();
    return unit ? `${formatted} ${unit}` : formatted;
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.container}>
        <View style={styles.header}>
          <MaterialIcons name="tune" size={14} color={colors.accentPrimary} />
          <Text style={styles.title}>{t('effects.title')}</Text>
        </View>

        {GROUPS.map((group) => {
          const isOpen = openGroup === group.id;
          const items = EFFECTS.filter((e) => e.group === group.id);
          return (
            <View key={group.id} style={styles.groupBlock}>
              <Pressable
                style={styles.groupRow}
                onPress={() => setOpenGroup(isOpen ? null : group.id)}
              >
                <MaterialIcons
                  name={group.icon}
                  size={14}
                  color={isOpen ? colors.accentPrimary : colors.textSecondary}
                />
                <Text style={[styles.groupLabel, isOpen && styles.groupLabelActive]}>
                  {getGroupLabel(group.id)}
                </Text>
                <Text style={styles.groupCount}>{items.length}</Text>
                <MaterialIcons
                  name={isOpen ? 'expand-less' : 'expand-more'}
                  size={14}
                  color={colors.textMuted}
                />
              </Pressable>
              {isOpen ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.effectsScroll}
                >
                  {items.map((effect) => {
                    const isActive = activeEffect === effect.id;
                    const isQA = effect.isQuickAction;
                    return (
                      <Pressable
                        key={effect.id}
                        style={[
                          styles.effectChip,
                          isActive && styles.effectChipActive,
                          isQA && styles.effectChipQuick,
                          isActive && isQA && styles.effectChipQuickActive,
                        ]}
                        onPress={() => setActiveEffect(isActive ? null : effect.id)}
                      >
                        {isQA ? (
                          <View style={styles.qaMarker}>
                            <MaterialIcons name="flash-on" size={7} color={colors.background} />
                          </View>
                        ) : null}
                        <MaterialIcons
                          name={effect.icon}
                          size={18}
                          color={isActive ? colors.accentPrimary : colors.textSecondary}
                        />
                        <Text style={[styles.effectChipLabel, isActive && styles.effectChipLabelActive]}>
                          {getEffectLabel(effect.id)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          );
        })}

        {activeConfig ? (
          <View style={styles.paramsSection}>
            <View style={styles.paramsHeader}>
              <MaterialIcons
                name={activeConfig.icon}
                size={14}
                color={activeConfig.isQuickAction ? colors.aiDetection : colors.accentPrimary}
              />
              <Text style={styles.paramsTitle}>
                {t('effects.parameters', { name: getEffectLabel(activeConfig.id) })}
              </Text>
            </View>
            {activeConfig.params.map((param) => {
              const currentValue = getParamValue(activeConfig.id, param.id, param.value);
              const currentIndex = param.steps.reduce((closest, step, idx) =>
                Math.abs(step - currentValue) < Math.abs(param.steps[closest] - currentValue) ? idx : closest, 0
              );

              return (
                <View key={param.id} style={styles.paramRow}>
                  <Text style={styles.paramLabel}>{t(param.labelKey)}</Text>
                  <View style={styles.paramSteps}>
                    {param.steps.map((step, idx) => (
                      <Pressable
                        key={idx}
                        style={[
                          styles.paramStep,
                          idx <= currentIndex && styles.paramStepActive,
                        ]}
                        onPress={() => setParamValue(activeConfig.id, param.id, step)}
                        hitSlop={4}
                      />
                    ))}
                  </View>
                  <Text style={styles.paramValue}>
                    {formatParamValue(currentValue, param.unit, param.id)}
                  </Text>
                </View>
              );
            })}

            <View style={styles.actionRow}>
              <Pressable
                style={[
                  styles.previewBtn,
                  isPreviewingId === activeEffect && styles.previewBtnActive,
                ]}
                onPress={handlePreview}
              >
                <MaterialIcons
                  name={isPreviewingId === activeEffect ? 'stop' : 'play-arrow'}
                  size={16}
                  color={isPreviewingId === activeEffect ? colors.background : colors.accentPrimary}
                />
                <Text
                  style={[
                    styles.previewBtnText,
                    isPreviewingId === activeEffect && { color: colors.background },
                  ]}
                >
                  {isPreviewingId === activeEffect
                    ? t('common.stop')
                    : hasSelection
                    ? t('editor.previewSelBtn')
                    : t('common.preview')}
                </Text>
              </Pressable>
              <Pressable style={styles.applyBtn} onPress={handleApply}>
                <MaterialIcons name="check" size={16} color={colors.background} />
                <Text style={styles.applyBtnText}>{t('common.apply')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      <PresetManager
        presets={presets}
        hasRegions={hasRegions}
        onSave={onSavePreset}
        onLoad={onLoadPreset}
        onDelete={onDeletePreset}
        onExportJson={onExportJson}
        onImportJson={onImportJson}
        onQRSync={onQRSync}
        onWarnNoRegions={onWarnNoRegions}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm + 2 },
  container: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder,
    gap: spacing.sm + 4,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  groupBlock: { gap: spacing.xs },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  groupLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '700', flex: 1 },
  groupLabelActive: { color: colors.accentPrimary },
  groupCount: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  effectsScroll: { gap: spacing.sm, paddingVertical: spacing.xs },
  effectChip: {
    alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md,
    borderRadius: borderRadius.sm, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: 'transparent', minWidth: 90,
    position: 'relative',
  },
  effectChipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
  },
  effectChipQuick: {
    borderColor: 'rgba(210,153,34,0.35)',
  },
  effectChipQuickActive: {
    borderColor: colors.aiDetection,
    backgroundColor: 'rgba(210,153,34,0.08)',
  },
  qaMarker: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.aiDetection,
    alignItems: 'center',
    justifyContent: 'center',
  },
  effectChipLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '600' },
  effectChipLabelActive: { color: colors.accentPrimary },
  paramsSection: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
    padding: spacing.sm + 4, gap: spacing.sm + 2,
  },
  paramsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  paramsTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  paramRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  paramLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '500', width: 90 },
  paramSteps: { flex: 1, flexDirection: 'row', gap: 3, height: 16, alignItems: 'center' },
  paramStep: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.background },
  paramStepActive: { backgroundColor: colors.accentPrimary },
  paramValue: {
    color: colors.textPrimary, fontSize: 11, fontFamily: 'monospace',
    fontWeight: '600', width: 60, textAlign: 'right',
  },
  actionRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  previewBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 4, paddingVertical: 10, borderRadius: borderRadius.sm,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  previewBtnText: { color: colors.accentPrimary, fontSize: 12, fontWeight: '600' },
  previewBtnActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  applyBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 4, paddingVertical: 10, borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  applyBtnText: { color: colors.background, fontSize: 12, fontWeight: '700' },
});
