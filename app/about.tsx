import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useAlert } from '@/template';
import { useLanguage } from '@/hooks/useLanguage';

const APP_VERSION = '1.0.0';
// Почта обратной связи: заменяется на личную почту владельца (одна строка).
const FEEDBACK_EMAIL = 'vitaliiman@mail.ru';
const BUILD_NUMBER = '2026.05.30.001';

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showAlert } = useAlert();
  const { t } = useLanguage();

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
            <Text style={styles.buildLabel}>{t('about.build')} {BUILD_NUMBER}</Text>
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
              onPress={() => router.push('/privacy-policy')}
            />
            <View style={styles.divider} />
            <LinkRow
              icon="description"
              label={t('about.terms')}
              description={t('about.termsDesc')}
              onPress={() => router.push({ pathname: '/privacy-policy', params: { page: 'terms' } })}
            />
            <View style={styles.divider} />
            <LinkRow
              icon="source"
              label={t('about.licenses')}
              description={t('about.licensesDesc')}
              onPress={() => router.push({ pathname: '/privacy-policy', params: { page: 'licenses' } })}
            />
            <View style={styles.divider} />
            <LinkRow
              icon="storage"
              label={t('about.dataProc')}
              description={t('about.dataProcDesc')}
              onPress={() => router.push({ pathname: '/privacy-policy', params: { page: 'data' } })}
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
});
