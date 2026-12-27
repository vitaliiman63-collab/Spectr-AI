import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

const { TITLE_RU, TITLE_EN, SECTIONS_RU, SECTIONS_EN, FEEDBACK_EMAIL } = {
  TITLE_RU: 'Лицензии',
  TITLE_EN: 'Licenses',
  FEEDBACK_EMAIL: 'feedback@spectrai.app',
  SECTIONS_RU: [
    { icon: 'source', title: 'ОТКРЫТЫЕ КОМПОНЕНТЫ', items: [
      'Приложение собрано на свободных технологиях: React Native, Expo SDK, TypeScript.',
      'Модули: expo-av, expo-audio, expo-router, react-native-svg, AsyncStorage, Supabase JS, expo-clipboard.',
      'Все они публикуются под свободными лицензиями (MIT, Apache 2.0 и подобные).',
      'Полные тексты лицензий — в репозиториях соответствующих проектов.',
    ]},
    { icon: 'volunteer-activism', title: 'БЛАГОДАРНОСТИ', items: [
      'Спасибо сообществам React Native, Expo и Supabase за инструменты.',
    ]},
  ],
  SECTIONS_EN: [
    { icon: 'source', title: 'OPEN COMPONENTS', items: [
      'The app is built on free technologies: React Native, Expo SDK, TypeScript.',
      'Modules: expo-av, expo-audio, expo-router, react-native-svg, AsyncStorage, Supabase JS, expo-clipboard.',
      'All are published under free licenses (MIT, Apache 2.0 and similar).',
      'Full license texts are available in the repositories of those projects.',
    ]},
    { icon: 'volunteer-activism', title: 'CREDITS', items: [
      'Thanks to the React Native, Expo and Supabase communities for their tools.',
    ]},
  ],
};

export default function Screen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { language } = useLanguage();
  const isRu = language !== 'en';
  const title = isRu ? TITLE_RU : TITLE_EN;
  const sections = isRu ? SECTIONS_RU : SECTIONS_EN;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {sections.map((s, idx) => (
          <View key={idx} style={styles.card}>
            <View style={styles.cardHeader}>
              <MaterialIcons name={s.icon} size={18} color="#58A6FF" />
              <Text style={styles.cardTitle}>{s.title}</Text>
            </View>
            {s.items.map((item, i) => (
              <View key={i} style={styles.itemRow}>
                <View style={styles.bullet} />
                <Text style={styles.itemText}>{item}</Text>
              </View>
            ))}
          </View>
        ))}
        <View style={styles.contactCard}>
          <MaterialIcons name="mail-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.contactText}>
            {(isRu ? 'Связь: ' : 'Contact: ') + FEEDBACK_EMAIL}
          </Text>
        </View>
        <View style={{ height: spacing.xl }} />
      </ScrollView>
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
  headerTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: '700', flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md },
  card: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder, gap: spacing.sm + 2,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '800', flex: 1 },
  itemRow: { flexDirection: 'row', gap: spacing.sm + 2, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: '#58A6FF', opacity: 0.8 },
  itemText: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, flex: 1 },
  contactCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, borderRadius: borderRadius.md,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  contactText: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace', flex: 1 },
});
