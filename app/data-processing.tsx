import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

const { TITLE_RU, TITLE_EN, SECTIONS_RU, SECTIONS_EN, FEEDBACK_EMAIL } = {
  TITLE_RU: 'Обработка данных',
  TITLE_EN: 'Data Processing',
  FEEDBACK_EMAIL: 'feedback@spectrai.app',
  SECTIONS_RU: [
    { icon: 'storage', title: 'ЧТО ХРАНИТСЯ ЛОКАЛЬНО', items: [
      'Записи (аудио-файлы) — в папках приложения.',
      'Уровни сигнала записей — в локальном хранилище (нужны для реальной волны в редакторе).',
      'Шаблоны цепочек эффектов, настройки языка и экспорта — там же.',
      'Ни один из этих файлов не покидает устройство сам по себе.',
    ]},
    { icon: 'block', title: 'ЧЕГО НЕТ', items: [
      'Аккаунтов, логинов и паролей.',
      'Аналитики, рекламы, телеметрии.',
      'Копий твоих записей «в облаке» от имени приложения.',
    ]},
    { icon: 'cloud-upload', title: 'КОГДА ДАННЫЕ УХОДЯТ', items: [
      'Экспорт файла — по твоей команде, в место, которое ты выберешь.',
      'Письмо обратной связи — содержимое письма создаёшь ты, отправляет твоя почта.',
      'Подключение к серверу — только к адресу, который настроил ты, и только выбранные данные.',
    ]},
  ],
  SECTIONS_EN: [
    { icon: 'storage', title: 'WHAT IS STORED LOCALLY', items: [
      'Recordings (audio files) — in app folders.',
      'Recording signal levels — in local storage (needed for the real waveform in the editor).',
      'Effect chain templates, language and export settings — in the same place.',
      'None of these files leaves the device by itself.',
    ]},
    { icon: 'block', title: 'WHAT DOES NOT EXIST', items: [
      'Accounts, logins or passwords.',
      'Analytics, ads or telemetry.',
      'Cloud copies of your recordings made by the app.',
    ]},
    { icon: 'cloud-upload', title: 'WHEN DATA LEAVES', items: [
      'File export — on your command, to a place you choose.',
      'Feedback email — you compose the content, your mail app sends it.',
      'Server connection — only to the address you configured, only with the selected data.',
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
