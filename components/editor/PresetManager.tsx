import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { SelectionPreset, PresetCategory } from '@/hooks/useTimeline';
import { useLanguage } from '@/hooks/useLanguage';

const CATEGORY_META: Record<PresetCategory, { color: string; icon: keyof typeof MaterialIcons.glyphMap }> = {
  voice: { color: '#A371F7', icon: 'record-voice-over' },
  noise: { color: '#58A6FF', icon: 'graphic-eq' },
  tones: { color: '#D29922', icon: 'tune' },
  custom: { color: '#3FB950', icon: 'star' },
};

type FilterCategory = 'all' | PresetCategory;

interface Props {
  presets: SelectionPreset[];
  hasRegions: boolean;
  onSave: (name: string) => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onQRSync: () => void;
  onWarnNoRegions: () => void;
}

export function PresetManager({
  presets,
  hasRegions,
  onSave,
  onLoad,
  onDelete,
  onExportJson,
  onImportJson,
  onQRSync,
  onWarnNoRegions,
}: Props) {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState('');
  const [filter, setFilter] = useState<FilterCategory>('all');

  const filteredPresets = useMemo(
    () => (filter === 'all' ? presets : presets.filter((p) => p.category === filter)),
    [presets, filter]
  );

  const counts = useMemo(() => {
    const c = { all: presets.length, voice: 0, noise: 0, tones: 0, custom: 0 } as Record<FilterCategory, number>;
    presets.forEach((p) => {
      c[p.category]++;
    });
    return c;
  }, [presets]);

  const startSave = () => {
    if (!hasRegions) {
      onWarnNoRegions();
      return;
    }
    setName('');
    setIsEditing(true);
  };

  const confirmSave = () => {
    if (name.trim().length === 0) return;
    onSave(name.trim());
    setIsEditing(false);
    setName('');
  };

  const cancelSave = () => {
    setIsEditing(false);
    setName('');
  };

  const filterOptions: FilterCategory[] = ['all', 'voice', 'noise', 'tones', 'custom'];
  const getLabel = (cat: FilterCategory) => {
    if (cat === 'all') return t('editor.catAll');
    return t(`editor.cat${cat.charAt(0).toUpperCase() + cat.slice(1)}`);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="bookmark" size={14} color={colors.accentPrimary} />
        <Text style={styles.title}>{t('editor.presetsRackTitle')}</Text>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{presets.length}</Text>
        </View>
      </View>

      <View style={styles.ioRow}>
        <Pressable style={styles.ioBtn} onPress={onImportJson} hitSlop={6}>
          <MaterialIcons name="file-download" size={12} color={colors.accentPrimary} />
          <Text style={styles.ioBtnText}>{t('editor.importJsonBtn')}</Text>
        </Pressable>
        <Pressable
          style={[styles.ioBtn, presets.length === 0 && styles.ioBtnDisabled]}
          onPress={onExportJson}
          hitSlop={6}
        >
          <MaterialIcons
            name="ios-share"
            size={12}
            color={presets.length === 0 ? colors.textMuted : colors.accentPrimary}
          />
          <Text style={[styles.ioBtnText, presets.length === 0 && { color: colors.textMuted }]}>
            {t('editor.exportJsonBtn')}
          </Text>
        </Pressable>
        <Pressable style={styles.qrBtn} onPress={onQRSync} hitSlop={6}>
          <MaterialIcons name="qr-code-2" size={12} color={colors.signalActive} />
          <Text style={styles.qrBtnText}>{t('editor.qrSyncBtn')}</Text>
        </Pressable>
      </View>

      {presets.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {filterOptions.map((cat) => {
            const isActive = filter === cat;
            const color = cat === 'all' ? colors.accentPrimary : CATEGORY_META[cat].color;
            return (
              <Pressable
                key={cat}
                style={[
                  styles.filterChip,
                  isActive && { backgroundColor: color, borderColor: color },
                ]}
                onPress={() => setFilter(cat)}
              >
                <Text style={[styles.filterChipText, isActive && { color: colors.background }]}>
                  {getLabel(cat)}
                </Text>
                <View style={[styles.filterCount, isActive && { backgroundColor: 'rgba(13,17,23,0.25)' }]}>
                  <Text style={[styles.filterCountText, isActive && { color: colors.background }]}>
                    {counts[cat] ?? 0}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {isEditing ? (
        <View style={styles.saveForm}>
          <MaterialIcons name="edit" size={14} color={colors.accentPrimary} />
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={t('editor.presetNamePlaceholder')}
            placeholderTextColor={colors.textMuted}
            autoFocus
            maxLength={32}
            onSubmitEditing={confirmSave}
            returnKeyType="done"
          />
          <Pressable
            style={[styles.iconBtn, name.trim().length === 0 && styles.iconBtnDisabled]}
            onPress={confirmSave}
            disabled={name.trim().length === 0}
            hitSlop={4}
          >
            <MaterialIcons
              name="check"
              size={18}
              color={name.trim().length === 0 ? colors.textMuted : colors.signalActive}
            />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={cancelSave} hitSlop={4}>
            <MaterialIcons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <Pressable
            style={[styles.saveBtn, !hasRegions && styles.saveBtnDisabled]}
            onPress={startSave}
          >
            <MaterialIcons
              name="bookmark-add"
              size={14}
              color={hasRegions ? colors.accentPrimary : colors.textMuted}
            />
            <Text style={[styles.saveBtnText, !hasRegions && { color: colors.textMuted }]}>
              {t('editor.savePreset')}
            </Text>
          </Pressable>
          {filteredPresets.length === 0 ? (
            <View style={styles.emptyHint}>
              <Text style={styles.emptyHintText}>{t('editor.presetEmptyHint')}</Text>
            </View>
          ) : (
            filteredPresets.map((preset) => {
              const meta = CATEGORY_META[preset.category];
              return (
                <View key={preset.id} style={[styles.presetChip, { borderColor: `${meta.color}66` }]}>
                  <Pressable style={styles.presetChipMain} onPress={() => onLoad(preset.id)}>
                    <View style={[styles.catDot, { backgroundColor: meta.color }]}>
                      <MaterialIcons name={meta.icon} size={9} color={colors.background} />
                    </View>
                    <View style={styles.presetChipText}>
                      <Text style={styles.presetName} numberOfLines={1}>
                        {preset.name}
                      </Text>
                      <Text style={styles.presetCount}>
                        {t('editor.presetCount', { count: preset.regions.length })}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={styles.presetDeleteBtn}
                    onPress={() => onDelete(preset.id)}
                    hitSlop={6}
                  >
                    <MaterialIcons name="close" size={12} color={colors.textMuted} />
                  </Pressable>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    gap: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1.2, flex: 1 },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: colors.surfaceElevated,
    minWidth: 22,
    alignItems: 'center',
  },
  countText: { color: colors.textPrimary, fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  ioRow: { flexDirection: 'row', gap: 6 },
  ioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.4)',
    flex: 1,
    justifyContent: 'center',
  },
  ioBtnDisabled: { borderColor: colors.surfaceBorder, opacity: 0.5 },
  ioBtnText: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700' },
  qrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(63,185,80,0.5)',
    backgroundColor: 'rgba(63,185,80,0.1)',
    flex: 1,
    justifyContent: 'center',
  },
  qrBtnText: { color: colors.signalActive, fontSize: 10, fontWeight: '800' },
  filterRow: { gap: 5, paddingRight: 6 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  filterChipText: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  filterCount: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: colors.surface,
    minWidth: 16,
    alignItems: 'center',
  },
  filterCountText: { color: colors.textPrimary, fontSize: 9, fontWeight: '700', fontFamily: 'monospace' },
  scroll: { gap: 6, paddingRight: 6, alignItems: 'center' },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.4)',
    borderStyle: 'dashed',
  },
  saveBtnDisabled: { borderColor: colors.surfaceBorder, backgroundColor: 'transparent' },
  saveBtnText: { color: colors.accentPrimary, fontSize: 11, fontWeight: '700' },
  emptyHint: { paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center' },
  emptyHintText: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic' },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 4,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    gap: 6,
    maxWidth: 200,
  },
  presetChipMain: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  catDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: { flex: 1 },
  presetName: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  presetCount: { color: colors.textMuted, fontSize: 9, fontFamily: 'monospace' },
  presetDeleteBtn: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  saveForm: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    flex: 1,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: colors.textPrimary,
    fontSize: 12,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
  },
  iconBtnDisabled: { opacity: 0.5 },
});
