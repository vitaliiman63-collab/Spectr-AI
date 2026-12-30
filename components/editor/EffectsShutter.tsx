import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  PanResponder,
  GestureResponderEvent,
  PanResponderGestureState,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { PresetManager } from './PresetManager';
import { SelectionPreset } from '@/hooks/useTimeline';
import { EFFECTS, EffectConfig } from './EffectsRack';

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
  side?: 'right' | 'left';
}

export function EffectsShutter({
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
  side = 'right',
}: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [activeEffect, setActiveEffect] = useState<string | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, Record<string, number>>>({});
  const [showMore, setShowMore] = useState(false);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const closeAll = () => {
    setOpen(false);
    setActiveEffect(null);
    setShowMore(false);
  };

  // Свайп от края к центру — открыть; к краю — задвинуть (выход одним пальцем).
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e: GestureResponderEvent, g: PanResponderGestureState) =>
          Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_e: GestureResponderEvent, g: PanResponderGestureState) => {
          const towardCenter = side === 'right' ? -g.dx : g.dx;
          const towardEdge = side === 'right' ? g.dx : -g.dx;
          if (towardCenter > 24 && !openRef.current) setOpen(true);
          if (towardEdge > 24 && openRef.current) closeAll();
        },
      }),
    [side]
  );

  const getParamValue = (effectId: string, paramId: string, defaultVal: number) =>
    paramValues[effectId]?.[paramId] ?? defaultVal;

  const setParamValue = (effectId: string, paramId: string, value: number) => {
    setParamValues((prev) => ({
      ...prev,
      [effectId]: { ...(prev[effectId] || {}), [paramId]: value },
    }));
  };

  const activeConfig = EFFECTS.find((e) => e.id === activeEffect) || null;

  const buildParams = (effect: EffectConfig): Record<string, number> => {
    const params: Record<string, number> = {};
    effect.params.forEach((p) => {
      params[p.id] = getParamValue(effect.id, p.id, p.value);
    });
    return params;
  };

  const handleApply = () => {
    if (!activeConfig) return;
    onApplyEffect(activeConfig.id, buildParams(activeConfig));
  };

  const handlePreview = () => {
    if (!activeConfig || !onPreview) return;
    const scope: 'selection' | 'full' = hasSelection ? 'selection' : 'full';
    onPreview(activeConfig.id, buildParams(activeConfig), scope);
  };

  const onEffectPress = (effect: EffectConfig) => {
    setShowMore(false);
    setActiveEffect(activeEffect === effect.id ? null : effect.id);
  };

  const formatParamValue = (val: number, unit: string, paramId: string) => {
    if (paramId === 'type') {
      const types = [t('effects.fadeIn'), t('effects.fadeOut'), t('effects.fadeBoth')];
      return types[Math.round(val)] || types[0];
    }
    const formatted = val % 1 !== 0 ? val.toFixed(2) : val.toString();
    return unit ? `${formatted} ${unit}` : formatted;
  };

  // Быстрые действия первыми, затем по категориям.
  const ordered = useMemo(() => {
    const quick = EFFECTS.filter((e) => e.isQuickAction);
    const rest = EFFECTS.filter((e) => !e.isQuickAction);
    return [...quick, ...rest];
  }, []);

  const isRight = side === 'right';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        isRight ? { right: 0 } : { left: 0 },
        { flexDirection: isRight ? 'row-reverse' : 'row' },
      ]}
    >
      {open && showMore ? (
        <View style={styles.moreCard}>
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
      ) : null}

      {open && activeConfig && !showMore ? (
        <View style={styles.paramsCard}>
          <View style={styles.paramsHeader}>
            <MaterialIcons name={activeConfig.icon} size={14} color={colors.accentPrimary} />
            <Text style={styles.paramsTitle} numberOfLines={1}>
              {t(`effects.${activeConfig.id}`)}
            </Text>
            <Pressable onPress={() => setActiveEffect(null)} hitSlop={6}>
              <MaterialIcons name="close" size={14} color={colors.textMuted} />
            </Pressable>
          </View>
          {activeConfig.params.map((param) => {
            const currentValue = getParamValue(activeConfig.id, param.id, param.value);
            const currentIndex = param.steps.reduce(
              (closest, step, idx) =>
                Math.abs(step - currentValue) < Math.abs(param.steps[closest] - currentValue) ? idx : closest,
              0
            );
            return (
              <View key={param.id} style={styles.paramRow}>
                <Text style={styles.paramLabel} numberOfLines={1}>
                  {t(param.labelKey)}
                </Text>
                <View style={styles.paramSteps}>
                  {param.steps.map((step, idx) => (
                    <Pressable
                      key={idx}
                      style={[styles.paramStep, idx <= currentIndex && styles.paramStepActive]}
                      onPress={() => setParamValue(activeConfig.id, param.id, step)}
                      hitSlop={4}
                    />
                  ))}
                </View>
                <Text style={styles.paramValue} numberOfLines={1}>
                  {formatParamValue(currentValue, param.unit, param.id)}
                </Text>
              </View>
            );
          })}
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.previewBtn, isPreviewingId === activeConfig.id && styles.previewBtnActive]}
              onPress={handlePreview}
            >
              <MaterialIcons
                name={isPreviewingId === activeConfig.id ? 'stop' : 'play-arrow'}
                size={16}
                color={isPreviewingId === activeConfig.id ? colors.background : colors.accentPrimary}
              />
              <Text
                style={[styles.previewBtnText, isPreviewingId === activeConfig.id && { color: colors.background }]}
              >
                {isPreviewingId === activeConfig.id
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

      {open ? (
        <View style={styles.column} {...pan.panHandlers}>
          <ScrollView style={styles.columnScroll} showsVerticalScrollIndicator={false}>
            {ordered.map((effect) => {
              const isActive = activeEffect === effect.id;
              return (
                <Pressable
                  key={effect.id}
                  style={[styles.iconBtn, isActive && styles.iconBtnActive]}
                  onPress={() => onEffectPress(effect)}
                >
                  <MaterialIcons
                    name={effect.icon}
                    size={19}
                    color={isActive ? colors.accentPrimary : colors.textSecondary}
                  />
                </Pressable>
              );
            })}
            <View style={styles.divider} />
            <Pressable style={styles.iconBtn} onPress={() => { setShowMore((v) => !v); setActiveEffect(null); }}>
              <MaterialIcons
                name="bookmarks"
                size={19}
                color={showMore ? colors.accentPrimary : colors.textSecondary}
              />
            </Pressable>
            <Pressable style={styles.iconBtn} onPress={closeAll}>
              <MaterialIcons name="close" size={19} color={colors.textMuted} />
            </Pressable>
          </ScrollView>
        </View>
      ) : (
        <Pressable
          style={[styles.tab, isRight ? styles.tabRight : styles.tabLeft]}
          onPress={() => setOpen(true)}
          {...pan.panHandlers}
          hitSlop={8}
        >
          <MaterialIcons name={isRight ? 'chevron-left' : 'chevron-right'} size={14} color={colors.accentPrimary} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 60,
  },
  column: {
    width: 44,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingVertical: 6,
    marginHorizontal: 4,
    zIndex: 62,
    elevation: 6,
  },
  columnScroll: { maxHeight: 400 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 3,
  },
  iconBtnActive: { backgroundColor: 'rgba(88,166,255,0.18)' },
  divider: { height: 1, backgroundColor: colors.surfaceBorder, marginVertical: 5, marginHorizontal: 8 },
  tab: {
    width: 16,
    height: 96,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
    zIndex: 61,
  },
  tabRight: { borderTopLeftRadius: 8, borderBottomLeftRadius: 8, borderRightWidth: 0 },
  tabLeft: { borderTopRightRadius: 8, borderBottomRightRadius: 8, borderLeftWidth: 0 },
  paramsCard: {
    width: 218,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.sm + 2,
    gap: 6,
    marginHorizontal: 8,
    maxHeight: 420,
    zIndex: 63,
    elevation: 8,
  },
  moreCard: {
    width: 252,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.sm,
    marginHorizontal: 8,
    maxHeight: 440,
    zIndex: 63,
    elevation: 8,
  },
  paramsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  paramsTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '600', flex: 1 },
  paramRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  paramLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '500', width: 64 },
  paramSteps: { flex: 1, flexDirection: 'row', gap: 3, height: 16, alignItems: 'center' },
  paramStep: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.background },
  paramStepActive: { backgroundColor: colors.accentPrimary },
  paramValue: {
    color: colors.textPrimary,
    fontSize: 10,
    fontFamily: 'monospace',
    fontWeight: '600',
    width: 52,
    textAlign: 'right',
  },
  actionRow: { flexDirection: 'row', gap: spacing.sm, marginTop: 2 },
  previewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  previewBtnText: { color: colors.accentPrimary, fontSize: 11, fontWeight: '600' },
  previewBtnActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  applyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  applyBtnText: { color: colors.background, fontSize: 11, fontWeight: '700' },
});
