import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

const { TITLE_RU, TITLE_EN, SECTIONS_RU, SECTIONS_EN, FEEDBACK_EMAIL } = {
  TITLE_RU: 'Политика конфиденциальности',
  TITLE_EN: 'Privacy Policy',
  FEEDBACK_EMAIL: 'feedback@spectrai.app',
  SECTIONS_RU: [
    { icon: 'lock', title: 'ГЛАВНОЕ', items: [
      'Все записи и результаты хранятся только на твоём устройстве.',
      'Приложение не собирает и не передаёт персональные данные, не требует аккаунта.',
      'Ничего не отправляется в интернет без твоего явного действия.',
    ]},
    { icon: 'mic', title: 'ЧТО ОБРАБАТЫВАЕТСЯ И ГДЕ ХРАНИТСЯ', items: [
      'Аудио-записи — в файлах приложения на устройстве.',
      'Уровни сигнала, шаблоны эффектов и настройки — в локальном хранилище (AsyncStorage).',
      'Фото для Фото-AI — в файлах приложения на устройстве.',
      'Удаление приложения удаляет и всё это.',
    ]},
    { icon: 'cloud', title: 'КОГДА ЧТО-ТО УХОДИТ С УСТРОЙСТВА', items: [
      'Только по твоему явному действию: отправка письма обратной связи, экспорт файла, подключение к серверу.',
      'Сервер-обработка подключается только к серверу, который настроил ты сам, и обменивается только тем, что ты выбрал.',
      'Аналитики, рекламы и трекеров в приложении нет.',
    ]},
    { icon: 'gavel', title: 'ОТВЕТСТВЕННОСТЬ', items: [
      'Приложение предоставляется «как есть», без гарантий.',
      'Результаты ИИ могут быть ошибочными; не используй их как медицинские, юридические или судебные данные.',
      'Ответственность за законность записи чужой речи и за соблюдение законов твоей страны — на пользователе.',
    ]},
  ],
  SECTIONS_EN: [
    { icon: 'lock', title: 'ESSENTIALS', items: [
      'All recordings and results are stored only on your device.',
      'The app collects and shares no personal data and requires no account.',
      'Nothing is sent to the internet without your explicit action.',
    ]},
    { icon: 'mic', title: 'WHAT IS PROCESSED AND WHERE IT LIVES', items: [
      'Audio recordings — in app files on the device.',
      'Signal levels, effect templates and settings — in local storage (AsyncStorage).',
      'Photos for Photo AI — in app files on the device.',
      'Removing the app removes all of this.',
    ]},
    { icon: 'cloud', title: 'WHEN DATA LEAVES THE DEVICE', items: [
      'Only by your explicit action: sending a feedback email, exporting a file, connecting to the server.',
      'Server processing connects only to the server you configured and exchanges only what you selected.',
      'No analytics, ads or trackers are embedded.',
    ]},
    { icon: 'gavel', title: 'LIABILITY', items: [
      'The app is provided "as is", without warranties.',
      'AI results can be wrong; do not use them as medical, legal or forensic data.',
      'The user is responsible for the legality of recording other people and for following local laws.',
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
