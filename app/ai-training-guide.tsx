import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';

interface Section {
  titleKey: string;
  bodyKey: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
  hasCode?: boolean;
}

const SECTIONS: Section[] = [
  { titleKey: 'aiGuide.section1', bodyKey: 'aiGuide.section1Body', icon: 'model-training', color: '#58A6FF' },
  { titleKey: 'aiGuide.section2', bodyKey: 'aiGuide.section2Body', icon: 'inventory', color: '#3FB950' },
  { titleKey: 'aiGuide.section3', bodyKey: 'aiGuide.section3Body', icon: 'terminal', color: '#D29922', hasCode: true },
  { titleKey: 'aiGuide.section4', bodyKey: 'aiGuide.section4Body', icon: 'code', color: '#A371F7', hasCode: true },
  { titleKey: 'aiGuide.section5', bodyKey: 'aiGuide.section5Body', icon: 'compress', color: '#F0D030', hasCode: true },
  { titleKey: 'aiGuide.section6', bodyKey: 'aiGuide.section6Body', icon: 'dns', color: '#58A6FF', hasCode: true },
  { titleKey: 'aiGuide.section7', bodyKey: 'aiGuide.section7Body', icon: 'fact-check', color: '#3FB950', hasCode: true },
  { titleKey: 'aiGuide.section8', bodyKey: 'aiGuide.section8Body', icon: 'memory', color: '#D29922' },
  { titleKey: 'aiGuide.section9', bodyKey: 'aiGuide.section9Body', icon: 'sync-alt', color: '#A371F7' },
  { titleKey: 'aiGuide.requirementsTitle', bodyKey: 'aiGuide.requirementsBody', icon: 'article', color: '#F85149', hasCode: true },
  { titleKey: 'aiGuide.section11', bodyKey: 'aiGuide.section11Body', icon: 'storage', color: '#3FB950', hasCode: true },
  { titleKey: 'aiGuide.section12', bodyKey: 'aiGuide.section12Body', icon: 'error-outline', color: '#F85149', hasCode: true },
];

export default function AITrainingGuideScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const [expanded, setExpanded] = useState<number | null>(0);

  const handleCopy = async (text: string) => {
    try {
      await Clipboard.setStringAsync(text);
      showAlert(t('aiGuide.copiedTitle'), t('aiGuide.copiedMsg'));
    } catch {}
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('aiGuide.title')}</Text>
          <Text style={styles.headerSubtitle}>{t('aiGuide.subtitle')}</Text>
        </View>
        <MaterialIcons name="school" size={22} color={colors.accentPrimary} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.scrollContent, { paddingBottom: spacing.xl + insets.bottom }]} showsVerticalScrollIndicator={false}>
        {SECTIONS.map((section, idx) => {
          const isExpanded = expanded === idx;
          const body = t(section.bodyKey);
          return (
            <View key={idx} style={[styles.card, { borderLeftColor: section.color }]}>
              <Pressable style={styles.cardHeader} onPress={() => setExpanded(isExpanded ? null : idx)}>
                <View style={[styles.cardIcon, { backgroundColor: `${section.color}22`, borderColor: `${section.color}55` }]}>
                  <MaterialIcons name={section.icon} size={16} color={section.color} />
                </View>
                <Text style={styles.cardTitle}>{t(section.titleKey)}</Text>
                <MaterialIcons name={isExpanded ? 'expand-less' : 'expand-more'} size={20} color={colors.textSecondary} />
              </Pressable>
              {isExpanded ? (
                <View style={styles.cardBody}>
                  <View style={section.hasCode ? styles.codeBlock : undefined}>
                    <Text style={section.hasCode ? styles.codeText : styles.bodyText}>{body}</Text>
                  </View>
                  {section.hasCode ? (
                    <Pressable style={styles.copyBtn} onPress={() => handleCopy(body)}>
                      <MaterialIcons name="content-copy" size={12} color={colors.accentPrimary} />
                      <Text style={styles.copyBtnText}>{t('aiGuide.copyBtn')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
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
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11 },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: 8, paddingBottom: spacing.xl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderLeftWidth: 3,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1,
    borderTopColor: colors.surfaceBorder,
    borderRightColor: colors.surfaceBorder,
    borderBottomColor: colors.surfaceBorder,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 10,
  },
  cardIcon: {
    width: 28, height: 28, borderRadius: 6,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
  cardTitle: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  cardBody: {
    paddingHorizontal: 10, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: colors.surfaceBorder,
    backgroundColor: colors.surfaceElevated, gap: 8,
  },
  bodyText: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  codeBlock: {
    backgroundColor: '#0A0F14', padding: 10,
    borderRadius: 4, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  codeText: { color: '#7EDC7E', fontSize: 11, fontFamily: 'monospace', lineHeight: 16 },
  copyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 4, backgroundColor: 'rgba(88,166,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(88,166,255,0.35)',
  },
  copyBtnText: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700' },
});
