import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Linking, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useAlert } from '@/template';
import { useLanguage } from '@/hooks/useLanguage';
import Constants from 'expo-constants';

// Юридические страницы открываются модалкой внутри этого экрана (не через router.push):
// среда предпросмотра не подхватывает новые маршруты, поэтому всё живёт в одном файле.
type LegalSection = { icon: string; title: string; items: string[] };
type LegalPageData = { titleRu: string; titleEn: string; sectionsRu: LegalSection[]; sectionsEn: LegalSection[] };

const LEGAL_PAGES: Record<string, LegalPageData> = {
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

function LegalOverlay({ pageKey, insets, onClose }: { pageKey: string; insets: { top: number }; onClose: () => void }) {
  const { language } = useLanguage();
  const page = LEGAL_PAGES[pageKey] ?? LEGAL_PAGES.privacy;
  const isRu = language !== 'en';
  const sections = isRu ? page.sectionsRu : page.sectionsEn;
  return (
    <View style={[styles.legalContainer, { paddingTop: insets.top }]}>
      <View style={styles.legalHeader}>
        <Pressable onPress={onClose} hitSlop={12} style={styles.legalBackBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.legalHeaderTitle}>{isRu ? page.titleRu : page.titleEn}</Text>
        <View style={{ width: 30 }} />
      </View>
      <ScrollView style={styles.legalScroll} contentContainerStyle={styles.legalScrollContent} showsVerticalScrollIndicator={false}>
        {sections.map((s, idx) => (
          <View key={idx} style={styles.legalCard}>
            <View style={styles.legalCardHeader}>
              <MaterialIcons name={s.icon as any} size={18} color="#58A6FF" />
              <Text style={styles.legalCardTitle}>{s.title}</Text>
            </View>
            {s.items.map((item, i) => (
              <View key={i} style={styles.legalItemRow}>
                <View style={styles.legalBullet} />
                <Text style={styles.legalItemText}>{item}</Text>
              </View>
            ))}
          </View>
        ))}
        <View style={styles.legalContactCard}>
          <MaterialIcons name="mail-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.legalContactText}>
            {(isRu ? 'Связь: ' : 'Contact: ') + FEEDBACK_EMAIL}
          </Text>
        </View>
        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </View>
  );
}

// Версия — из app.json; номер и дата сборки запекаются workflow при каждой сборке APK.
const APP_VERSION = Constants.expoConfig?.version || '1.0.0';
// Почта обратной связи: заменяется на личную почту владельца (одна строка).
const FEEDBACK_EMAIL = 'vitaliiman@mail.ru';

function formatBuildDate(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

const BUILD_NUMBER = process.env.EXPO_PUBLIC_BUILD_NUMBER || '';
const BUILD_DATE = formatBuildDate(process.env.EXPO_PUBLIC_BUILD_DATE || '');
const BUILD_INFO = [BUILD_NUMBER, BUILD_DATE].filter(Boolean).join(' · ');

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showAlert } = useAlert();
  const { t } = useLanguage();
  const [legalPage, setLegalPage] = useState<string | null>(null);

  const handleFeedback = () => {
    showAlert(
      t('about.feedbackTitle'),
      t('about.feedbackMsg'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('about.email'),
          onPress: () =>
            Linking.openURL(`mailto:${FEEDBACK_EMAIL}?subject=SpectrAI Feedback v` + APP_VERSION),
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>{t('about.headerTitle')}</Text>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* App Identity */}
        <View style={styles.identitySection}>
          <View style={styles.appIcon}>
            <MaterialIcons name="graphic-eq" size={36} color={colors.accentPrimary} />
          </View>
          <Text style={styles.appName}>{t('about.appName')}</Text>
          <Text style={styles.appTagline}>{t('about.appTagline')}</Text>
          <View style={styles.versionRow}>
            <Text style={styles.versionLabel}>v{APP_VERSION}</Text>
            <View style={styles.versionDot} />
            <Text style={styles.buildLabel}>{t('about.build')} {BUILD_INFO || 'dev'}</Text>
          </View>
        </View>

        {/* AI Model */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('about.aiTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.aiHeader}>
              <View style={styles.aiIconBox}>
                <MaterialIcons name="auto-awesome" size={20} color={colors.aiDetection} />
              </View>
              <View style={styles.aiHeaderText}>
                <Text style={styles.aiModelName}>{t('about.aiModelName')}</Text>
                <Text style={styles.aiModelType}>{t('about.aiModelType')}</Text>
              </View>
            </View>

            <View style={styles.aiSpecs}>
              <SpecRow label={t('about.architecture')} value={t('about.archValue')} />
              <SpecRow label={t('about.input')} value={t('about.inputValue')} />
              <SpecRow label={t('about.latency')} value={t('about.latencyValue')} />
              <SpecRow label={t('about.classes')} value={t('about.classesValue')} />
              <SpecRow label={t('about.sizeLabel')} value={t('about.sizeValue')} />
              <SpecRow label={t('about.runtime')} value={t('about.runtimeValue')} />
            </View>

            <View style={styles.aiDisclaimer}>
              <MaterialIcons name="info-outline" size={13} color={colors.textSecondary} />
              <Text style={styles.aiDisclaimerText}>{t('about.aiDisclaimer')}</Text>
            </View>
          </View>
        </View>

        {/* Links */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('about.legalTitle')}</Text>
          <View style={styles.sectionCard}>
            <LinkRow
              icon="security"
              label={t('about.privacyPolicy')}
              description={t('about.privacyPolicyDesc')}
              onPress={() => setLegalPage('privacy')}
            />
            <View style={styles.divider} />
            <LinkRow
              icon="description"
              label={t('about.terms')}
              description={t('about.termsDesc')}
              onPress={() => setLegalPage('terms')}
            />
            <View style={styles.divider} />
            <LinkRow
              icon="source"
              label={t('about.licenses')}
              description={t('about.licensesDesc')}
              onPress={() => setLegalPage('licenses')}
            />
            <View style={styles.divider} />
            <LinkRow
              icon="storage"
              label={t('about.dataProc')}
              description={t('about.dataProcDesc')}
              onPress={() => setLegalPage('data')}
            />
          </View>
        </View>

        {/* Feedback */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('about.supportTitle')}</Text>
          <View style={styles.sectionCard}>
            <Pressable
              style={({ pressed }) => [styles.feedbackButton, pressed && styles.feedbackPressed]}
              onPress={handleFeedback}
            >
              <MaterialIcons name="mail-outline" size={20} color={colors.accentPrimary} />
              <View style={styles.feedbackText}>
                <Text style={styles.feedbackLabel}>{t('about.feedbackLabel')}</Text>
                <Text style={styles.feedbackDesc}>{t('about.feedbackDesc')}</Text>
              </View>
              <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
        </View>

        {/* Tech Stack */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('about.techTitle')}</Text>
          <View style={styles.techGrid}>
            <TechBadge label="React Native" icon="phone-android" />
            <TechBadge label="ONNX Runtime" icon="memory" />
            <TechBadge label="Expo" icon="rocket-launch" />
            <TechBadge label="TypeScript" icon="code" />
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>{t('about.footerText')}</Text>
          <Text style={styles.copyright}>{t('about.copyright')}</Text>
        </View>
      </ScrollView>

      <Modal visible={legalPage !== null} animationType="slide" onRequestClose={() => setLegalPage(null)}>
        {legalPage !== null && (
          <LegalOverlay pageKey={legalPage} insets={insets} onClose={() => setLegalPage(null)} />
        )}
      </Modal>
    </View>
  );
}

function SpecRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.specRow}>
      <Text style={styles.specLabel}>{label}</Text>
      <Text style={styles.specValue}>{value}</Text>
    </View>
  );
}

function LinkRow({
  icon,
  label,
  description,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  description: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.linkRow, pressed && styles.linkRowPressed]} onPress={onPress}>
      <MaterialIcons name={icon} size={18} color={colors.textSecondary} />
      <View style={styles.linkTexts}>
        <Text style={styles.linkLabel}>{label}</Text>
        <Text style={styles.linkDesc}>{description}</Text>
      </View>
      <MaterialIcons name="open-in-new" size={14} color={colors.textMuted} />
    </Pressable>
  );
}

function TechBadge({ label, icon }: { label: string; icon: keyof typeof MaterialIcons.glyphMap }) {
  return (
    <View style={styles.techBadge}>
      <MaterialIcons name={icon} size={16} color={colors.accentPrimary} />
      <Text style={styles.techLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder,
  },
  backButton: { padding: 4 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xxl },
  identitySection: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.sm },
  appIcon: {
    width: 72, height: 72, borderRadius: 18, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.surfaceBorder,
    alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm,
  },
  appName: { color: colors.textPrimary, fontSize: 24, fontWeight: '700', letterSpacing: 0.5 },
  appTagline: { color: colors.textSecondary, fontSize: 13 },
  versionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  versionLabel: { color: colors.accentPrimary, fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  versionDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: colors.textMuted },
  buildLabel: { color: colors.textMuted, fontSize: 11, fontFamily: 'monospace' },
  section: { gap: spacing.sm },
  sectionTitle: {
    color: colors.textSecondary, fontSize: 11, fontWeight: '700',
    letterSpacing: 1.2, paddingLeft: spacing.xs,
  },
  sectionCard: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    borderWidth: 1, borderColor: colors.surfaceBorder, overflow: 'hidden',
  },
  aiHeader: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4,
    padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder,
  },
  aiIconBox: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: 'rgba(210, 153, 34, 0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  aiHeaderText: { flex: 1 },
  aiModelName: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  aiModelType: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  aiSpecs: { padding: spacing.md, gap: spacing.sm },
  specRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  specLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '500' },
  specValue: { color: colors.textPrimary, fontSize: 12, fontFamily: 'monospace', fontWeight: '600' },
  aiDisclaimer: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm,
    padding: spacing.md, paddingTop: 0,
  },
  aiDisclaimerText: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, flex: 1 },
  divider: { height: 1, backgroundColor: colors.surfaceBorder, marginHorizontal: spacing.md },
  linkRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2,
    paddingHorizontal: spacing.md, paddingVertical: 14,
  },
  linkRowPressed: { backgroundColor: colors.surfaceElevated },
  linkTexts: { flex: 1 },
  linkLabel: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  linkDesc: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  feedbackButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, padding: spacing.md },
  feedbackPressed: { backgroundColor: colors.surfaceElevated },
  feedbackText: { flex: 1 },
  feedbackLabel: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  feedbackDesc: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  techGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  techBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: borderRadius.sm,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  techLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  footer: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.md },
  footerText: { color: colors.textSecondary, fontSize: 12 },
  copyright: { color: colors.textMuted, fontSize: 11 },
  legalContainer: { flex: 1, backgroundColor: colors.background },
  legalHeader: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder,
  },
  legalBackBtn: { padding: 4 },
  legalHeaderTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: '700', flex: 1 },
  legalScroll: { flex: 1 },
  legalScrollContent: { padding: spacing.md, gap: spacing.md },
  legalCard: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder, gap: spacing.sm + 2,
  },
  legalCardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  legalCardTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '800', flex: 1 },
  legalItemRow: { flexDirection: 'row', gap: spacing.sm + 2, alignItems: 'flex-start' },
  legalBullet: { width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: '#58A6FF', opacity: 0.8 },
  legalItemText: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, flex: 1 },
  legalContactCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, borderRadius: borderRadius.md,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  legalContactText: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace', flex: 1 },
});
