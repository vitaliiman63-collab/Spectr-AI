import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useAlert } from '@/template';
import { useLanguage } from '@/hooks/useLanguage';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';

interface PresetData {
  id: 'ghost_hunt' | 'radio_scan' | 'scientific' | 'voice_clean';
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
  generator: string;
  amplitude: string;
  filters: string;
  aiSensitivity: string;
}

const PRESET_DATA: PresetData[] = [
  {
    id: 'ghost_hunt',
    icon: 'radar',
    color: '#A371F7',
    generator: 'White Noise + FM Sweep (20–8000 Hz)',
    amplitude: '-18 dB',
    filters: 'Bandpass 300–3500 Hz, Noise Gate',
    aiSensitivity: 'High (threshold 0.55)',
  },
  {
    id: 'radio_scan',
    icon: 'wifi-tethering',
    color: '#58A6FF',
    generator: 'FM Sweep 88–108 MHz sim, 200ms dwell',
    amplitude: '-12 dB',
    filters: 'Demodulation filter, AGC',
    aiSensitivity: 'Balanced (threshold 0.65)',
  },
  {
    id: 'scientific',
    icon: 'science',
    color: '#3FB950',
    generator: 'Pink Noise (1/f spectrum)',
    amplitude: '-24 dB',
    filters: 'Flat response, no processing',
    aiSensitivity: 'Strict (threshold 0.80)',
  },
  {
    id: 'voice_clean',
    icon: 'record-voice-over',
    color: '#D29922',
    generator: 'Off (Microphone input only)',
    amplitude: 'Auto-gain',
    filters: 'Mic only — cleanup in editor',
    aiSensitivity: '—',
  },
];

export default function QuickStartScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showAlert } = useAlert();
  const { t } = useLanguage();
  const rec = useRecordingSessions();
  // Единый движок записи: LiveMonitor на главном экране увидит ту же запись
  const mic = useAudioRecorder();

  const getPresetTitle = (id: PresetData['id']) => {
    switch (id) {
      case 'ghost_hunt': return t('quickstart.ghostHuntTitle');
      case 'radio_scan': return t('quickstart.radioScanTitle');
      case 'scientific': return t('quickstart.scientificTitle');
      case 'voice_clean': return t('quickstart.voiceCleanTitle');
    }
  };

  const getPresetKey = (id: PresetData['id']) => {
    switch (id) {
      case 'ghost_hunt': return 'quickstart.ghostHuntTitle';
      case 'radio_scan': return 'quickstart.radioScanTitle';
      case 'scientific': return 'quickstart.scientificTitle';
      case 'voice_clean': return 'quickstart.voiceCleanTitle';
    }
  };

  const getPresetDesc = (id: PresetData['id']) => {
    switch (id) {
      case 'ghost_hunt': return t('quickstart.ghostHuntDesc');
      case 'radio_scan': return t('quickstart.radioScanDesc');
      case 'scientific': return t('quickstart.scientificDesc');
      case 'voice_clean': return t('quickstart.voiceCleanDesc');
    }
  };

  const getPresetNoise = (id: PresetData['id']) => {
    switch (id) {
      case 'ghost_hunt': return t('quickstart.ghostHuntNoise');
      case 'radio_scan': return t('quickstart.radioScanNoise');
      case 'scientific': return t('quickstart.scientificNoise');
      case 'voice_clean': return t('quickstart.voiceCleanNoise');
    }
  };

  const handleLaunch = async (preset: PresetData) => {
    if (mic.isRecording) {
      showAlert(
        t('quickstart.sessionStartedTitle'),
        t('quickstart.alreadyRecordingMsg'),
        [{ text: t('quickstart.goToStudio'), onPress: () => router.replace('/(tabs)') }]
      );
      return;
    }
    // Реальный старт записи с микрофона: без этого «сессия» была только табличкой
    const started = await mic.start('wav', 30);
    if (!started) {
      showAlert(
        t('common.error'),
        mic.error === 'permission' ? t('studio.permissionDeniedMsg') : (mic.error ?? 'unknown')
      );
      return;
    }
    if (!rec.isRecording) {
      rec.startRecording(`quickstart:${preset.id}`, getPresetTitle(preset.id), preset.color, getPresetKey(preset.id));
    }
    showAlert(
      t('quickstart.sessionStartedTitle'),
      t('quickstart.sessionStartedMsg', { name: getPresetTitle(preset.id), gen: preset.generator }),
      [{ text: t('quickstart.goToStudio'), onPress: () => router.replace('/(tabs)') }]
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('quickstart.title')}</Text>
          <Text style={styles.headerSubtitle}>{t('quickstart.subtitle')}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.infoBar}>
          <MaterialIcons name="info-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.infoText}>{t('quickstart.info')}</Text>
        </View>

        {PRESET_DATA.map((preset) => (
          <PresetCard
            key={preset.id}
            preset={preset}
            title={getPresetTitle(preset.id)}
            description={getPresetDesc(preset.id)}
            noiseType={getPresetNoise(preset.id)}
            onLaunch={handleLaunch}
            t={t}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function PresetCard({
  preset,
  title,
  description,
  noiseType,
  onLaunch,
  t,
}: {
  preset: PresetData;
  title: string;
  description: string;
  noiseType: string;
  onLaunch: (p: PresetData) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={[styles.iconCircle, { backgroundColor: `${preset.color}18` }]}>
          <MaterialIcons name={preset.icon} size={24} color={preset.color} />
        </View>
        <View style={styles.cardHeaderText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardNoiseType}>{noiseType}</Text>
        </View>
      </View>

      <Text style={styles.cardDescription}>{description}</Text>

      <View style={styles.configGrid}>
        <ConfigRow label={t('quickstart.cfgGenerator')} value={preset.generator} />
        <ConfigRow label={t('quickstart.cfgAmplitude')} value={preset.amplitude} />
        <ConfigRow label={t('quickstart.cfgFilters')} value={preset.filters} />
        <ConfigRow label={t('quickstart.cfgAiSensitivity')} value={preset.aiSensitivity} />
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.launchButton,
          { borderColor: preset.color, backgroundColor: pressed ? `${preset.color}20` : 'transparent' },
        ]}
        onPress={() => onLaunch(preset)}
      >
        <MaterialIcons name="play-arrow" size={20} color={preset.color} />
        <Text style={[styles.launchText, { color: preset.color }]}>
          {t('quickstart.launchSession')}
        </Text>
      </Pressable>
    </View>
  );
}

function ConfigRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.configRow}>
      <Text style={styles.configLabel}>{label}</Text>
      <Text style={styles.configValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder, gap: spacing.sm,
  },
  backButton: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  infoBar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md,
    backgroundColor: colors.surface, borderRadius: borderRadius.sm,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  infoText: { color: colors.textSecondary, fontSize: 12, flex: 1, lineHeight: 18 },
  card: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg, padding: spacing.md,
    borderWidth: 1, borderColor: colors.surfaceBorder, gap: spacing.sm + 4,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4 },
  iconCircle: {
    width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
  },
  cardHeaderText: { flex: 1 },
  cardTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  cardNoiseType: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace', marginTop: 2 },
  cardDescription: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  configGrid: {
    backgroundColor: colors.surfaceElevated, borderRadius: borderRadius.sm,
    padding: spacing.sm + 4, gap: spacing.sm,
  },
  configRow: { flexDirection: 'row', gap: spacing.sm },
  configLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600', width: 110, letterSpacing: 0.3 },
  configValue: { color: colors.textPrimary, fontSize: 11, fontFamily: 'monospace', flex: 1 },
  launchButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: 12, borderRadius: borderRadius.md, borderWidth: 1.5,
  },
  launchText: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
});
