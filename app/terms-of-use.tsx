import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

const { TITLE_RU, TITLE_EN, SECTIONS_RU, SECTIONS_EN, FEEDBACK_EMAIL } = {
  TITLE_RU: 'Условия использования',
  TITLE_EN: 'Terms of Use',
  FEEDBACK_EMAIL: 'feedback@spectrai.app',
  SECTIONS_RU: [
    { icon: 'radio-button-checked', title: 'НАЗНАЧЕНИЕ', items: [
      'SpectrAI — исследовательский и образовательный инструмент для энтузиастов: анализ звука, запись, ИИ-обработка.',
      'Приложение не является медицинским, юридическим, судебным или охранным прибором.',
    ]},
    { icon: 'warning', title: 'ИСПОЛЬЗОВАНИЕ «КАК ЕСТЬ»', items: [
      'Приложение предоставляется без гарантий; в пределах, допускаемых законом, автор не отвечает за убытки от его использования.',
      'Результаты обработки ИИ — гипотезы, а не факты: проверяй их самостоятельно.',
    ]},
    { icon: 'group', title: 'ЗАПИСЬ ДРУГИХ ЛЮДЕЙ', items: [
      'Не записывай чужую речь там, где это требует согласия или запрещено законом.',
      'За законность записи и использования материалов отвечает пользователь.',
    ]},
    { icon: 'person', title: 'ПРАВА НА ИСПОЛЬЗОВАНИЕ', items: [
      'Личное некоммерческое использование — свободно.',
      'Передавая копии другим, передавай вместе с ними этот текст об условиях.',
    ]},
  ],
  SECTIONS_EN: [
    { icon: 'radio-button-checked', title: 'PURPOSE', items: [
      'SpectrAI is a research and education tool for enthusiasts: audio analysis, recording, AI processing.',
      'The app is not a medical, legal, forensic or security instrument.',
    ]},
    { icon: 'warning', title: 'AS-IS USE', items: [
      'The app is provided without warranties; to the extent permitted by law, the author is not liable for losses from its use.',
      'AI results are hypotheses, not facts: verify them yourself.',
    ]},
    { icon: 'group', title: 'RECORDING OTHER PEOPLE', items: [
      'Do not record other people where their consent is required or recording is prohibited by law.',
      'The user is responsible for the legality of recording and using the material.',
    ]},
    { icon: 'person', title: 'USAGE RIGHTS', items: [
      'Personal non-commercial use is free.',
      'When sharing copies with others, share these terms with them.',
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
