
import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import * as ImagePicker from 'expo-image-picker';
import { usePhotoStore, deletePhotoSets, addPhotoSet } from '@/services/photoStore';

interface PhotoSet {
  id: string;
  title: string;
  date: string;
  frameCount: number;
  artifactCount: number;
  category: 'faces' | 'text' | 'edited';
  thumbUri: string;
}

type Filter = 'all' | 'faces' | 'text' | 'edited';

export default function PhotoLibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();

  const { sets } = usePhotoStore();
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');

  const filtered = filter === 'all' ? sets : sets.filter((s) => s.category === filter);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = () => {
    if (selectedIds.size === 0) return;
    showAlert(t('photoLib.deleteTitle'), t('photoLib.deleteMsg', { count: selectedIds.size }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deletePhotoSets(selectedIds);
          setSelectedIds(new Set());
          setSelectMode(false);
        },
      },
    ]);
  };

  const handleImport = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 1,
      });
      if (result.canceled) return;
      const uris = (result.assets ?? []).map((a) => a.uri).filter(Boolean);
      if (uris.length === 0) return;
      const now = new Date();
      const hhmm = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      addPhotoSet({ title: `${t('photoLib.importSetTitle')} · ${hhmm}`, uris, category: 'edited' });
      showAlert(t('photoLib.importDoneTitle'), t('photoLib.importDoneMsg', { count: uris.length }));
    } catch {
      showAlert(t('common.error'), t('photoLib.importFail'));
    }
  };

  const filterChip = (key: Filter, labelKey: string, icon: keyof typeof MaterialIcons.glyphMap) => (
    <Pressable
      key={key}
      style={[styles.filterChip, filter === key && styles.filterChipActive]}
      onPress={() => setFilter(key)}
    >
      <MaterialIcons name={icon} size={11} color={filter === key ? colors.background : colors.textSecondary} />
      <Text style={[styles.filterChipText, filter === key && { color: colors.background }]}>{t(labelKey)}</Text>
    </Pressable>
  );

  const renderItem = ({ item }: { item: PhotoSet }) => {
    const isSelected = selectedIds.has(item.id);
    return (
      <Pressable
        style={[styles.card, isSelected && styles.cardSelected]}
        onPress={() => {
          if (selectMode) toggleSelect(item.id);
          else router.push({ pathname: '/photo-editor', params: { source: 'set', uri: item.thumbUri, frameNum: '1' } });
        }}
        onLongPress={() => {
          if (selectMode) {
            toggleSelect(item.id);
            return;
          }
          showAlert(t('photoLib.deleteTitle'), t('photoLib.deleteSetMsg', { title: item.title }), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('common.delete'), style: 'destructive', onPress: () => deletePhotoSets([item.id]) },
          ]);
        }}
      >
        <Image source={{ uri: item.thumbUri }} style={styles.cardImg} contentFit="cover" transition={150} />
        <View style={styles.cardOverlay}>
          {selectMode ? (
            <View style={[styles.checkbox, isSelected && styles.checkboxActive]}>
              {isSelected ? <MaterialIcons name="check" size={12} color={colors.background} /> : null}
            </View>
          ) : null}
          <View style={styles.cardBadge}>
            <MaterialIcons name="auto-awesome" size={9} color="#F0D030" />
            <Text style={styles.cardBadgeText}>{item.artifactCount}</Text>
          </View>
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.cardMeta}>
            {t('photoLib.frameCount', { count: item.frameCount })} · {item.date}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <MaterialIcons name="photo-library" size={20} color="#A371F7" />
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('photoLib.title')}</Text>
          <Text style={styles.headerSubtitle}>{t('photoLib.setsCount', { count: sets.length })}</Text>
        </View>
        <Pressable onPress={handleImport} hitSlop={6} style={styles.headerBtn}>
          <MaterialIcons name="add-photo-alternate" size={16} color={colors.accentPrimary} />
        </Pressable>
        <Pressable
          onPress={() => { setSelectMode(!selectMode); setSelectedIds(new Set()); }}
          hitSlop={6}
          style={styles.headerBtn}
        >
          <MaterialIcons name={selectMode ? 'close' : 'checklist'} size={16} color={colors.accentPrimary} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersRow} contentContainerStyle={styles.filtersContent}>
        {filterChip('all', 'photoLib.filterAll', 'apps')}
        {filterChip('faces', 'photoLib.filterFaces', 'face')}
        {filterChip('text', 'photoLib.filterText', 'text-fields')}
        {filterChip('edited', 'photoLib.filterEdited', 'edit')}
      </ScrollView>

      {sets.length === 0 ? (
        <View style={styles.empty}>
          <MaterialIcons name="photo-library" size={48} color={colors.textMuted} />
          <Text style={styles.emptyText}>{t('photoLib.empty')}</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={{ gap: 8 }}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}

      {selectMode && selectedIds.size > 0 ? (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable style={styles.deleteBtn} onPress={handleDelete}>
            <MaterialIcons name="delete-outline" size={18} color={colors.background} />
            <Text style={styles.deleteBtnText}>{t('photoLib.deleteBtn')} ({selectedIds.size})</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder,
  },
  backBtn: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11 },
  headerBtn: {
    padding: 6, borderRadius: 4,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  filtersRow: { flexGrow: 0, backgroundColor: colors.surface },
  filtersContent: { gap: 5, paddingHorizontal: spacing.md, paddingVertical: 8 },
  filterChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  filterChipActive: { backgroundColor: '#A371F7', borderColor: '#A371F7' },
  filterChipText: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  list: { padding: spacing.md, gap: 8, paddingBottom: 80 },
  card: {
    flex: 1, backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1, borderColor: colors.surfaceBorder,
    overflow: 'hidden', marginBottom: 4,
  },
  cardSelected: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88,166,255,0.1)' },
  cardImg: { width: '100%', aspectRatio: 1 },
  cardOverlay: {
    position: 'absolute', top: 6, left: 6, right: 6,
    flexDirection: 'row', justifyContent: 'space-between',
  },
  checkbox: {
    width: 20, height: 20, borderRadius: 4,
    borderWidth: 1.5, borderColor: '#FFF',
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  cardBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.7)',
    marginLeft: 'auto',
  },
  cardBadgeText: { color: '#F0D030', fontSize: 9, fontWeight: '800', fontFamily: 'monospace' },
  cardInfo: { padding: 8, gap: 2 },
  cardTitle: { color: colors.textPrimary, fontSize: 11, fontWeight: '700' },
  cardMeta: { color: colors.textMuted, fontSize: 9, fontFamily: 'monospace' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { color: colors.textMuted, fontSize: 14 },
  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: spacing.md, paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1, borderTopColor: colors.surfaceBorder,
  },
  deleteBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 14,
    borderRadius: borderRadius.md,
    backgroundColor: colors.aiHighConfidence,
  },
  deleteBtnText: { color: colors.background, fontSize: 14, fontWeight: '800' },
});
