import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

// Все юридические экраны собраны в один маршрут /privacy-policy с параметром page.
// Причина: среда предпросмотра регистрирует маршруты один раз при старте и не подхватывает
// новые файлы — а этот маршрут существовал в шаблоне с самого начала.
const FEEDBACK_EMAIL = 'vitaliiman@mail.ru';

type Section = { icon: string; title: string; items: string[] };
type PageData = { titleRu: string; titleEn: string; sectionsRu: Section[]; sectionsEn: Section[] };

const PAGES: Record<string, PageData> = {
  privacy: {
    titleRu: 'Политика конфиденциальности',
    titleEn: 'Privacy Policy',
    sectionsRu: [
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
    sectionsEn: [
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
  },
  terms: {
    titleRu: 'Условия использования',
    titleEn: 'Terms of Use',
    sectionsRu: [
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
    sectionsEn: [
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
  },
  licenses: {
    titleRu: 'Лицензии',
    titleEn: 'Licenses',
    sectionsRu: [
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
    sectionsEn: [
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
  },
  data: {
    titleRu: 'Обработка данных',
    titleEn: 'Data Processing',
    sectionsRu: [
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
    sectionsEn: [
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
  },
};

export default function LegalScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { language } = useLanguage();
  const params = useLocalSearchParams<{ page?: string }>();
  const pageKey = typeof params.page === 'string' && PAGES[params.page] ? params.page : 'privacy';
  const page = PAGES[pageKey];
  const isRu = language !== 'en';
  const title = isRu ? page.titleRu : page.titleEn;
  const sections = isRu ? page.sectionsRu : page.sectionsEn;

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
              <MaterialIcons name={s.icon as any} size={18} color="#58A6FF" />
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
