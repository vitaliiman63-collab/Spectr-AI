import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';

interface Session {
  id: string;
  title: string;
  date: string;
  duration: number;
  detections: number;
  maxConfidence: number;
  preset: string;
  presetColor: string;
  audioUri?: string;
}

const INITIAL_SESSIONS: Session[] = [
  { id: 'session_001', title: 'Night Session #12', date: '2026-05-28 23:14', duration: 847, detections: 7, maxConfidence: 0.91, preset: 'Ghost Hunt', presetColor: '#A371F7' },
  { id: 'session_002', title: 'Radio Scan - AM Band', date: '2026-05-27 21:30', duration: 1203, detections: 12, maxConfidence: 0.84, preset: 'Radio Scan', presetColor: '#58A6FF' },
  { id: 'session_003', title: 'Control Experiment A', date: '2026-05-26 14:05', duration: 600, detections: 2, maxConfidence: 0.67, preset: 'Scientific Control', presetColor: '#3FB950' },
  { id: 'session_004', title: 'Voice Recording - Interview', date: '2026-05-25 10:22', duration: 1856, detections: 0, maxConfidence: 0, preset: 'Voice Clean', presetColor: '#D29922' },
  { id: 'session_005', title: 'Basement Investigation', date: '2026-05-24 01:45', duration: 2410, detections: 15, maxConfidence: 0.94, preset: 'Ghost Hunt', presetColor: '#A371F7' },
  { id: 'session_006', title: 'FM Sweep 88-108', date: '2026-05-23 19:10', duration: 542, detections: 4, maxConfidence: 0.76, preset: 'Radio Scan', presetColor: '#58A6FF' },
];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();

  const rec = useRecordingSessions();
  const [baseSessions, setBaseSessions] = useState<Session[]>(INITIAL_SESSIONS);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const sessions = useMemo<Session[]>(() => {
    const userAsSessions: Session[] = rec.sessions.map((s) => ({
      id: s.id,
      title: s.title,
      date: s.date,
      duration: s.duration,
      detections: s.detections,
      maxConfidence: s.maxConfidence,
      preset: s.preset,
      presetColor: s.presetColor,
      audioUri: s.audioUri,
    }));
    return [...userAsSessions, ...baseSessions];
  }, [rec.sessions, baseSessions]);

  const selectedCount = selectedIds.size;
  const allSelected = selectedCount === sessions.length && sessions.length > 0;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sessions.map((s) => s.id)));
    }
  };

  const enterSelectMode = () => {
    setSelectMode(true);
    setSelectedIds(new Set());
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const handleDeleteSelected = () => {
    if (selectedCount === 0) return;
    showAlert(t('library.deleteTitle'), t('library.deleteMsg', { count: selectedCount }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          const count = selectedIds.size;
          rec.deleteSessions(selectedIds);
          setBaseSessions((prev) => prev.filter((s) => !selectedIds.has(s.id)));
          setSelectedIds(new Set());
          setSelectMode(false);
          showAlert(t('library.deletedTitle'), t('library.deletedMsg', { count }));
        },
      },
    ]);
  };

  const handleOpenSession = (session: Session) => {
    if (selectMode) {
      toggleSelect(session.id);
      return;
    }
    router.push({
      pathname: '/editor',
      params: {
        id: session.id,
        title: session.title,
        duration: session.duration.toString(),
        detections: session.detections.toString(),
        preset: session.preset,
        ...(session.audioUri ? { audioUri: session.audioUri } : {}),
      },
    });
  };

  const handleQuickDelete = (session: Session) => {
    showAlert(t('library.deleteTitle'), t('library.deleteMsg', { count: 1 }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          rec.deleteSessions([session.id]);
          showAlert(t('library.deletedTitle'), t('library.deletedMsg', { count: 1 }));
        },
      },
    ]);
  };

  const handleExportSession = (session: Session) => {
    router.push({
      pathname: '/export',
      params: {
        id: session.id,
        title: session.title,
        duration: session.duration.toString(),
        detections: session.detections.toString(),
        preset: session.preset,
      },
    });
  };

  const renderSession = ({ item }: { item: Session }) => {
    const isSelected = selectedIds.has(item.id);
    return (
      <Pressable
        style={({ pressed }) => [
          styles.card,
          pressed && styles.cardPressed,
          isSelected && styles.cardSelected,
        ]}
        onPress={() => handleOpenSession(item)}
        onLongPress={() => {
          if (!selectMode) {
            setSelectMode(true);
            setSelectedIds(new Set([item.id]));
          }
        }}
      >
        {selectMode ? (
          <View style={styles.selectCheckWrap}>
            <View style={[styles.checkbox, isSelected && styles.checkboxActive]}>
              {isSelected ? <MaterialIcons name="check" size={14} color={colors.background} /> : null}
            </View>
          </View>
        ) : null}
        <View style={{ flex: 1, gap: spacing.sm + 4 }}>
          <View style={styles.cardTop}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
              {!selectMode ? (
                <View style={styles.cardActions}>
                  <Pressable
                    onPress={(e) => { e.stopPropagation(); handleQuickDelete(item); }}
                    hitSlop={8}
                    style={styles.exportIconButton}
                  >
                    <MaterialIcons name="delete-outline" size={18} color={colors.accentPrimary} />
                  </Pressable>
                  <Pressable
                    onPress={(e) => { e.stopPropagation(); handleExportSession(item); }}
                    hitSlop={8}
                    style={styles.exportIconButton}
                  >
                    <MaterialIcons name="ios-share" size={18} color={colors.accentPrimary} />
                  </Pressable>
                  <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
                </View>
              ) : null}
            </View>
            <View style={styles.cardMeta}>
              <Text style={styles.cardDate}>{item.date}</Text>
              <View style={[styles.presetBadge, { backgroundColor: `${item.presetColor}18` }]}>
                <View style={[styles.presetDot, { backgroundColor: item.presetColor }]} />
                <Text style={[styles.presetLabel, { color: item.presetColor }]}>{item.preset}</Text>
              </View>
            </View>
          </View>

          <View style={styles.cardStats}>
            <View style={styles.stat}>
              <MaterialIcons name="timer" size={14} color={colors.textSecondary} />
              <Text style={styles.statValue}>{formatDuration(item.duration)}</Text>
              <Text style={styles.statLabel}>{t('library.duration')}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <MaterialIcons name="auto-awesome" size={14} color={item.detections > 0 ? colors.aiDetection : colors.textMuted} />
              <Text style={[styles.statValue, item.detections > 0 && { color: colors.aiDetection }]}>
                {item.detections}
              </Text>
              <Text style={styles.statLabel}>{t('library.detections')}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <MaterialIcons name="speed" size={14} color={item.maxConfidence >= 0.8 ? colors.aiHighConfidence : colors.textSecondary} />
              <Text style={[styles.statValue, item.maxConfidence >= 0.8 && { color: colors.aiHighConfidence }]}>
                {item.maxConfidence > 0 ? `${(item.maxConfidence * 100).toFixed(0)}%` : '—'}
              </Text>
              <Text style={styles.statLabel}>{t('library.maxConf')}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <MaterialIcons name="folder-open" size={22} color={colors.accentPrimary} />
        <Text style={styles.title}>{t('library.title')}</Text>
        {selectMode ? (
          <>
            <Text style={styles.selectedText}>{t('library.selectedCount', { count: selectedCount })}</Text>
            <Pressable onPress={toggleAll} hitSlop={6} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>{allSelected ? t('library.deselectAll') : t('library.selectAll')}</Text>
            </Pressable>
            <Pressable onPress={exitSelectMode} hitSlop={6} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>{t('library.cancelSelect')}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.count}>{t('library.sessionsCount', { count: sessions.length })}</Text>
            <Pressable onPress={enterSelectMode} hitSlop={6} style={styles.headerBtn}>
              <MaterialIcons name="checklist" size={16} color={colors.accentPrimary} />
              <Text style={styles.headerBtnText}>{t('library.selectBtn')}</Text>
            </Pressable>
          </>
        )}
      </View>

      {sessions.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialIcons name="folder-off" size={48} color={colors.textMuted} />
          <Text style={styles.emptyText}>{t('library.emptyLibrary')}</Text>
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={(item) => item.id}
          renderItem={renderSession}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}

      {selectMode && selectedCount > 0 ? (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable style={styles.deleteBtn} onPress={handleDeleteSelected}>
            <MaterialIcons name="delete-outline" size={18} color={colors.background} />
            <Text style={styles.deleteBtnText}>{t('library.deleteSelectedBtn')} ({selectedCount})</Text>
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
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: '700', flex: 1 },
  count: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace' },
  selectedText: { color: colors.accentPrimary, fontSize: 12, fontFamily: 'monospace', fontWeight: '700', flex: 1 },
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
  list: { padding: spacing.md, gap: spacing.sm + 4, paddingBottom: 80 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  cardPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  cardSelected: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88,166,255,0.08)' },
  selectCheckWrap: { justifyContent: 'center' },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  cardTop: { gap: spacing.xs + 2 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exportIconButton: { padding: 4 },
  cardTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '600', flex: 1 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4 },
  cardDate: { color: colors.textMuted, fontSize: 11, fontFamily: 'monospace' },
  presetBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  presetDot: { width: 6, height: 6, borderRadius: 3 },
  presetLabel: { fontSize: 10, fontWeight: '600' },
  cardStats: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
  },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { color: colors.textPrimary, fontSize: 13, fontWeight: '700', fontFamily: 'monospace' },
  statLabel: { color: colors.textMuted, fontSize: 9, fontWeight: '500' },
  statDivider: { width: 1, height: 28, backgroundColor: colors.surfaceBorder },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyText: { color: colors.textMuted, fontSize: 14 },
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
  deleteBtnText: { color: colors.background, fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
});
