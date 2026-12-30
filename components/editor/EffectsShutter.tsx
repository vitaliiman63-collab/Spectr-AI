import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  PanResponder,
  GestureResponderEvent,
  PanResponderGestureState,
  useWindowDimensions,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { PresetManager } from './PresetManager';
import { diagLog } from '@/services/diagnostics';
import { SelectionPreset } from '@/hooks/useTimeline';
import { EFFECTS, EffectConfig } from './EffectsRack';
import { DragSlider } from '@/components/common/DragSlider';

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
  const { width: winW } = useWindowDimensions();
  // Явная ширина карточек: left/right-растяжка на этом устройстве ненадёжна
  // (absolute без width на Android рушится в нулевую ширину).
  // 86 — до колонки эффектов, 32 — отступ дальнего края: компромисс между шириной
  // карточки и системной edge-зоной жеста «назад» (зона ~20–24dp, отступ 32 с запасом).
  const cardW = Math.max(240, winW - 86 - spacing.xl);
  const [open, setOpen] = useState(false);
  const [activeEffect, setActiveEffect] = useState<string | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, Record<string, number>>>({});
  const [showMore, setShowMore] = useState(false);
  const isRight = side === 'right';
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const closeAll = () => {
    setOpen(false);
    setActiveEffect(null);
    setShowMore(false);
  };

  // Полоска у края экрана: тап/свайп к центру — открыть, к краю — задвинуть.
  // Отдельный узкий View, чтобы жесты не мешали кнопкам и не требовали прокрутки колонки.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponderCapture: (_e: GestureResponderEvent, g: PanResponderGestureState) =>
          Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_e: GestureResponderEvent, g: PanResponderGestureState) => {
          const towardCenter = isRight ? -g.dx : g.dx;
          const towardEdge = isRight ? g.dx : -g.dx;
          if (!openRef.current && towardCenter > 24) setOpen(true);
          if (openRef.current && towardEdge > 24) closeAll();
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

  // Тап по иконке эффекта ВСЕГДА открывает карточку (без тогла) — предсказуемо для пользователя.
  // Закрытие карточки: крестик на карточке, язычок, тап по фону.
  const onEffectPress = (effect: EffectConfig) => {
    diagLog('fx', `shutter:effect:${effect.id}`);
    setShowMore(false);
    setActiveEffect(effect.id);
  };

  const formatParamValue = (val: number, unit: string, paramId: string, decimals: number) => {
    if (paramId === 'type') {
      const types = [t('effects.fadeIn'), t('effects.fadeOut'), t('effects.fadeBoth')];
      return types[Math.round(val)] || types[0];
    }
    const formatted = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
    return unit ? `${formatted} ${unit}` : formatted;
  };

  const ordered = useMemo(() => {
    const quick = EFFECTS.filter((e) => e.isQuickAction);
    const rest = EFFECTS.filter((e) => !e.isQuickAction);
    return [...quick, ...rest];
  }, []);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, isRight ? { right: 0 } : { left: 0 }]}
    >
      {/* Полоска свайпа у края — тонкая, работает всегда */}
      <View
        style={[styles.edgeStrip, isRight ? { right: 0 } : { left: 0 }]}
        {...pan.panHandlers}
      />

      {/* Затемнение фона: тап мимо шторки закрывает её */}
      {open ? (
        <Pressable
          style={styles.backdrop}
          onPress={() => {
            diagLog('fx', 'shutter:backdrop');
            closeAll();
          }}
          accessibilityLabel={t('common.close')}
        />
      ) : null}

      {/* Язычок — всегда виден; открытая шторка: тап задвигает */}
      <View style={[styles.tabWrap, isRight ? { right: 0 } : { left: 0 }]} pointerEvents="box-none">
        <Pressable
          style={[styles.tab, isRight ? styles.tabRight : styles.tabLeft]}
          onPress={() => {
            diagLog('fx', `shutter:tab:${open ? 'close' : 'open'}`);
            if (open) closeAll();
            else setOpen(true);
          }}
          hitSlop={8}
          accessibilityLabel={open ? t('common.close') : t('effects.title')}
        >
          <MaterialIcons
            name={open ? (isRight ? 'chevron-right' : 'chevron-left') : isRight ? 'chevron-left' : 'chevron-right'}
            size={18}
            color={colors.accentPrimary}
          />
        </Pressable>
      </View>

      {/* Карточка пресетов / QR / импорт-экспорт */}
      {open && showMore ? (
        <View style={[styles.moreCard, { width: cardW }, isRight ? { right: 86 } : { left: 86 }]}>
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

      {/* Карточка параметров эффекта */}
      {open && activeConfig && !showMore ? (
        <View style={[styles.paramsCard, { width: cardW }, isRight ? { right: 86 } : { left: 86 }]}>
          <View style={styles.paramsHeader}>
            <MaterialIcons name={activeConfig.icon} size={18} color={colors.accentPrimary} />
            <Text style={styles.paramsTitle} numberOfLines={1}>
              {t(`effects.${activeConfig.id}`)}
            </Text>
            <Pressable onPress={() => setActiveEffect(null)} hitSlop={8}>
              <MaterialIcons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          </View>
          {activeConfig.params.map((param) => {
            const currentValue = getParamValue(activeConfig.id, param.id, param.value);
            const decimals = param.scale === 'log2'
              ? 2
              : param.step && param.step < 1
              ? (param.step < 0.1 ? 2 : 1)
              : 0;
            const isLog = param.scale === 'log2';
            const step = isLog ? (param.step ?? 0.05) : (param.step ?? (param.max - param.min) / 100);
            const sliderScale = 1 / step;
            const sliderMin = Math.round((isLog ? Math.log2(param.min) : param.min) * sliderScale);
            const sliderMax = Math.round((isLog ? Math.log2(param.max) : param.max) * sliderScale);
            const rawSliderValue = Math.round((isLog ? Math.log2(currentValue) : currentValue) * sliderScale);
            const sliderValue = Math.min(sliderMax, Math.max(sliderMin, rawSliderValue));
            const currentIndex = param.steps.reduce(
              (closest, step, idx) =>
                Math.abs(step - currentValue) < Math.abs(param.steps[closest] - currentValue) ? idx : closest,
              0
            );
            return (
              <View key={param.id} style={styles.paramColumn}>
                <View style={styles.paramHead}>
                  <Text style={styles.paramLabel} numberOfLines={1}>
                    {t(param.labelKey)}
                  </Text>
                  <Text style={styles.paramValue} numberOfLines={1}>
                    {formatParamValue(currentValue, param.unit, param.id, decimals)}
                  </Text>
                </View>
                {param.steps.length <= 3 ? (
                  <View style={styles.paramSteps}>
                    {param.steps.map((step, idx) => (
                      <Pressable
                        key={idx}
                        style={[styles.paramStep, idx <= currentIndex && styles.paramStepActive]}
                        onPress={() => setParamValue(activeConfig.id, param.id, step)}
                        hitSlop={5}
                      />
                    ))}
                  </View>
                ) : (
                  <DragSlider
                    value={sliderValue}
                    min={sliderMin}
                    max={sliderMax}
                    onChange={(v) => {
                      const raw = v / sliderScale;
                      const exact = isLog ? Math.pow(2, raw) : raw;
                      const out = Math.max(param.min, Math.min(param.max, exact));
                      setParamValue(activeConfig.id, param.id, out);
                    }}
                  />
                )}
              </View>
            );
          })}
          {activeConfig.hintKey ? (
            <Text style={styles.paramHint}>{t(activeConfig.hintKey)}</Text>
          ) : null}
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.previewBtn, isPreviewingId === activeConfig.id && styles.previewBtnActive]}
              onPress={handlePreview}
            >
              <MaterialIcons
                name={isPreviewingId === activeConfig.id ? 'stop' : 'play-arrow'}
                size={18}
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
              <MaterialIcons name="check" size={18} color={colors.background} />
              <Text style={styles.applyBtnText}>{t('common.apply')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Колонка эффектов — целиком, без прокрутки (все иконки влезают) */}
      {open ? (
        <View style={[styles.column, isRight ? { right: 26 } : { left: 26 }]}>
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
                  size={22}
                  color={isActive ? colors.accentPrimary : colors.textSecondary}
                />
              </Pressable>
            );
          })}
          <View style={styles.divider} />
          <Pressable
            style={styles.iconBtn}
            onPress={() => {
              diagLog('fx', `shutter:more:${showMore ? 'off' : 'on'}`);
              setShowMore((v) => !v);
              setActiveEffect(null);
            }}
          >
            <MaterialIcons
              name="bookmarks"
              size={22}
              color={showMore ? colors.accentPrimary : colors.textSecondary}
            />
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            onPress={() => {
              diagLog('fx', 'shutter:closeBtn');
              closeAll();
            }}
          >
            <MaterialIcons name="close" size={22} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 60,
  },
  edgeStrip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 26,
    zIndex: 62,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '100%',
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 61,
  },
  column: {
    position: 'absolute',
    bottom: 104,
    width: 54,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingVertical: 6,
    zIndex: 63,
    elevation: 8,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 3,
  },
  iconBtnActive: { backgroundColor: 'rgba(88,166,255,0.18)' },
  divider: { height: 1, backgroundColor: colors.surfaceBorder, marginVertical: 6, marginHorizontal: 8 },
  tabWrap: { position: 'absolute', bottom: 108, zIndex: 64 },
  tab: {
    width: 24,
    height: 64,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRight: { borderTopLeftRadius: 10, borderBottomLeftRadius: 10, borderRightWidth: 0 },
  tabLeft: { borderTopRightRadius: 10, borderBottomRightRadius: 10, borderLeftWidth: 0 },
  paramsCard: {
    position: 'absolute',
    bottom: 104,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: 12,
    gap: 8,
    zIndex: 64,
    elevation: 9,
  },
  moreCard: {
    position: 'absolute',
    bottom: 104,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: 12,
    maxHeight: 420,
    zIndex: 64,
    elevation: 9,
  },
  paramsHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  paramsTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', flex: 1 },
  paramColumn: { gap: 5 },
  paramHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  paramLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '500', flex: 1, marginRight: 8 },
  paramSteps: { flexDirection: 'row', gap: 3, height: 24, alignItems: 'center' },
  paramStep: { flex: 1, height: 14, borderRadius: 7, backgroundColor: colors.background },
  paramStepActive: { backgroundColor: colors.accentPrimary },
  paramValue: {
    color: colors.textPrimary,
    fontSize: 12,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
  paramHint: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  previewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 12,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  previewBtnText: { color: colors.accentPrimary, fontSize: 13, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  previewBtnActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  applyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 12,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  applyBtnText: { color: colors.background, fontSize: 13, fontWeight: '700' },
});
