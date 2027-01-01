import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import {
  fetchFreshPlan,
  loadCachedPlan,
  type PlanData,
  type PlanSource,
  type PlanStatus,
} from '@/services/plan';

// ---- Блок «План проекта» в Настройках ----
// Показывает единый список шагов проекта: что готово, что делается, что ждёт.
// Данные берутся из plan.json в репо: свежая версия подтягивается при открытии
// и по кнопке «Обновить»; последняя удачная копия хранится локально, а при
// отсутствии сети и кэша показывается вшитая версия (services/plan.ts).

const STATUS_COLORS: Record<PlanStatus, string> = {
  done: '#3FB950',
  current: '#F0D030',
  queued: '#8B949E',
};

const STATUS_ICONS: Record<PlanStatus, any> = {
  done: 'check-circle',
  current: 'radio-button-checked',
  queued: 'radio-button-unchecked',
};

const STATUS_KEYS: Record<PlanStatus, string> = {
  done: 'plan.statusDone',
  current: 'plan.statusCurrent',
  queued: 'plan.statusQueued',
};

export default function ProjectPlan() {
  const { t, language } = useLanguage();

  const [plan, setPlan] = useState<PlanData | null>(null);
  const [source, setSource] = useState<PlanSource>('embedded');
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const loadCache = useCallback(() => {
    loadCachedPlan().then(({ plan: cached, source: src }) => {
      setPlan(cached);
      setSource(src);
    });
  }, []);

  useEffect(() => {
    loadCache();
  }, [loadCache]);

  const refresh = useCallback(async () => {
    setLoading(true);
    const res = await fetchFreshPlan();
    setPlan(res.plan);
    setSource(res.ok ? 'fresh' : res.source);
    setLoading(false);
    setLoadedOnce(true);
  }, []);

  useEffect(() => {
    // тихое обновление при первом открытии экрана
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sections = plan?.sections ?? [];
  const total = sections.reduce((acc, s) => acc + s.steps.length, 0);
  const done = sections.reduce(
    (acc, s) => acc + s.steps.filter((st) => st.status === 'done').length,
    0
  );
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const sourceKey =
    loading && !loadedOnce
      ? 'plan.refreshing'
      : source === 'fresh'
        ? 'plan.sourceFresh'
        : source === 'cache'
          ? 'plan.sourceCache'
          : 'plan.sourceEmbedded';

  const updatedRaw = plan?.updated ? new Date(plan.updated) : null;
  const updatedText =
    updatedRaw && !Number.isNaN(updatedRaw.getTime())
      ? updatedRaw.toLocaleString('ru-RU', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  return (
    <View style={styles.section}>
      <View style={styles.titleRow}>
        <Text style={styles.sectionTitle}>{t('plan.title')}</Text>
        <View style={[styles.badge, { borderColor: '#3FB950' }]}>
          <MaterialIcons name="flag" size={9} color="#3FB950" />
          <Text style={[styles.badgeText, { color: '#3FB950' }]}>{t('plan.badge')}</Text>
        </View>
      </View>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.progressText}>{t('plan.doneOf', { done, total })}</Text>
          <Pressable
            onPress={refresh}
            disabled={loading}
            style={({ pressed }) => [
              styles.refreshBtn,
              pressed && { opacity: 0.7 },
              loading && { opacity: 0.5 },
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#3FB950" />
            ) : (
              <MaterialIcons name="refresh" size={15} color="#3FB950" />
            )}
            <Text style={styles.refreshText}>{t('plan.refresh')}</Text>
          </Pressable>
        </View>

        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>

        {sections.map((section) => (
          <View key={section.id} style={styles.sectionBlock}>
            <Text style={styles.sectionName}>
              {language === 'ru' ? section.ru : section.en}
            </Text>
            {section.steps.map((step, idx) => (
              <View key={idx} style={styles.stepRow}>
                <MaterialIcons
                  name={STATUS_ICONS[step.status]}
                  size={14}
                  color={STATUS_COLORS[step.status]}
                  style={styles.stepIcon}
                />
                <Text
                  style={[styles.stepTitle, step.status === 'done' && styles.stepDone]}
                  numberOfLines={2}
                >
                  {language === 'ru' ? step.ru : step.en}
                </Text>
                <View style={[styles.chip, { borderColor: STATUS_COLORS[step.status] }]}>
                  <Text style={[styles.chipText, { color: STATUS_COLORS[step.status] }]}>
                    {t(STATUS_KEYS[step.status])}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ))}

        <View style={styles.footer}>
          <Text style={styles.footerText}>{t(sourceKey)}</Text>
          {updatedText ? (
            <Text style={styles.footerText}>{t('plan.updatedOn', { date: updatedText })}</Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  badgeText: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  card: {
    backgroundColor: colors.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  progressText: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(63,185,80,0.4)',
  },
  refreshText: { color: '#3FB950', fontSize: 12, fontWeight: '600' },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  fill: { height: 4, borderRadius: 2, backgroundColor: '#3FB950' },
  sectionBlock: { marginBottom: spacing.md },
  sectionName: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    gap: 8,
  },
  stepIcon: { width: 16 },
  stepTitle: { flex: 1, color: colors.textPrimary, fontSize: 13, lineHeight: 18 },
  stepDone: { color: colors.textMuted },
  chip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  chipText: { fontSize: 10, fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  footerText: { color: colors.textMuted, fontSize: 10 },
});
