import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useAlert } from '@/template';
import { useLanguage } from '@/hooks/useLanguage';
import { useRecordingSessions } from '@/hooks/useRecordingSessions';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';
import { engineStart, engineStop } from '@/services/signalEngine';

const DWELL_OPTIONS = [100, 200, 300, 400, 500];
const DEFAULT_DWELL_MS = 200;

interface PresetData {
  id: 'ghost_hunt' | 'radio_scan' | 'scientific' | 'voice_clean';
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
}

// Описания пресетов — честные строки из словаря: что реально включает сессия.
// Радиосканер играет синтез «переключения каналов», шаг задаётся на карточке.
const PRESET_DATA: PresetData[] = [
  { id: 'ghost_hunt', icon: 'radar', color: '#A371F7' },
  { id: 'radio_scan', icon: 'wifi-tethering', color: '#58A6FF' },
  { id: 'scientific', icon: 'science', color: '#3FB950' },
  { id: 'voice_clean', icon: 'record-voice-over', color: '#D29922' },
];

export default function QuickStartScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showAlert } = useAlert();
  const { t } = useLanguage();
  const rec = useRecordingSessions();
  // Единый движок записи: LiveMonitor на главном экране увидит ту же запись
  const mic = useAudioRecorder();
  const [dwellMs, setDwellMs] = useState(DEFAULT_DWELL_MS);
  const [engineError, setEngineError] = useState(false);
  // Какой пресет сейчас звучит (для перезапуска при смене dwell)
  const activePresetRef = useRef<PresetData['id'] | null>(null);
  const dwellRef = useRef(dwellMs);
  dwellRef.current = dwellMs;

  const signalFor = (id: PresetData['id']) => {
    switch (id) {
      case 'ghost_hunt': return 'white' as const;
      case 'radio_scan': return 'fm_scan' as const;
      case 'scientific': return 'pink' as const;
      case 'voice_clean': return null;
    }
  };

  const presetConfig = (id: PresetData['id'], dwell: number) => {
    switch (id) {
      case 'ghost_hunt':
        return [t('quickstart.cfgGhostGenerator'), t('quickstart.cfgGhostAmplitude'), t('quickstart.cfgGhostFilters'), t('quickstart.cfgGhostAi')];
      case 'radio_scan':
        return [
          t('quickstart.cfgRadioGenerator', { ms: dwell }),
          t('quickstart.cfgRadioAmplitude'),
          t('quickstart.cfgRadioFilters'),
          t('quickstart.cfgRadioAi'),
        ];
      case 'scientific':
        return [t('quickstart.cfgSciGenerator'), t('quickstart.cfgSciAmplitude'), t('quickstart.cfgSciFilters'), t('quickstart.cfgSciAi')];
      case 'voice_clean':
        return [t('quickstart.cfgVoiceGenerator'), t('quickstart.cfgVoiceAmplitude'), t('quickstart.cfgVoiceFilters'), t('quickstart.cfgVoiceAi')];
    }
  };

  // Остановка записи на любом экране гасит и генератор сессии
  useEffect(() => {
    if (!rec.isRecording && activePresetRef.current) {
      engineStop();
      activePresetRef.current = null;
      setEngineError(false);
    }
  }, [rec.isRecording]);

  // Смена шага сканера на ходу: перезапускаем сигнал с новым dwell
  const handleDwellChange = (ms: number) => {
    setDwellMs(ms);
    if (rec.isRecording && activePresetRef.current === 'radio_scan') {
      void engineStart('fm_scan', { dwellMs: ms });
    }
  };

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
    // Сигнал пресета звучит из динамика, микрофон его записывает — настоящая сессия
    const signal = signalFor(preset.id);
    let engineOk = true;
    if (signal) {
      engineOk = await engineStart(signal, { dwellMs: dwellRef.current });
      if (!engineOk) setEngineError(true);
    }
    // Реальный старт записи с микрофона: без этого «сессия» была только табличкой
    const started = await mic.start('wav', 30);
    if (!started) {
      if (signal) engineStop();
      setEngineError(false);
      showAlert(
        t('common.error'),
        mic.error === 'permission' ? t('studio.permissionDeniedMsg') : (mic.error ?? 'unknown')
      );
      return;
    }
    activePresetRef.current = signal ? preset.id : null;
    if (!rec.isRecording) {
      rec.startRecording(`quickstart:${preset.id}`, getPresetTitle(preset.id), preset.color, getPresetKey(preset.id));
    }
    showAlert(
      t('quickstart.sessionStartedTitle'),
      t('quickstart.sessionStartedMsg', { name: getPresetTitle(preset.id), gen: presetConfig(preset.id, dwellRef.current)[0] }),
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
            config={presetConfig(preset.id, dwellMs)}
            dwellMs={dwellMs}
            onDwellChange={handleDwellChange}
            dwellActive={rec.isRecording && activePresetRef.current === 'radio_scan'}
            engineError={engineError}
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
  config,
  dwellMs,
  onDwellChange,
  dwellActive,
  engineError,
  onLaunch,
  t,
}: {
  preset: PresetData;
  title: string;
  description: string;
  noiseType: string;
  config: [string, string, string, string];
  dwellMs: number;
  onDwellChange: (ms: number) => void;
  dwellActive: boolean;
  engineError: boolean;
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

      {preset.id === 'radio_scan' ? (
        <View style={styles.dwellBlock}>
          <Text style={styles.dwellLabel}>{t('quickstart.dwellLabel')}</Text>
          <View style={styles.dwellRow}>
            {DWELL_OPTIONS.map((ms) => (
              <Pressable
                key={ms}
                onPress={() => onDwellChange(ms)}
                style={[
                  styles.dwellChip,
                  dwellMs === ms && styles.dwellChipActive,
                ]}
              >
                <Text style={[
                  styles.dwellChipText,
                  dwellMs === ms && styles.dwellChipTextActive,
                ]}>
                  {t('quickstart.dwellMs', { ms })}
                </Text>
              </Pressable>
            ))}
          </View>
          {dwellActive ? (
            <Text style={styles.dwellHint}>{t('quickstart.dwellLiveHint')}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.configGrid}>
        <ConfigRow label={t('quickstart.cfgGenerator')} value={config[0]} />
        <ConfigRow label={t('quickstart.cfgAmplitude')} value={config[1]} />
        <ConfigRow label={t('quickstart.cfgFilters')} value={config[2]} />
        <ConfigRow label={t('quickstart.cfgAiSensitivity')} value={config[3]} />
      </View>

      {engineError ? (
        <Text style={styles.engineErrorText}>{t('quickstart.engineNotStarted')}</Text>
      ) : null}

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
  dwellBlock: { gap: spacing.sm + 2 },
  dwellLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  dwellRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dwellChip: {
    paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: borderRadius.sm,
    borderWidth: 1, borderColor: colors.surfaceBorder, backgroundColor: colors.surfaceElevated,
  },
  dwellChipActive: { borderColor: '#58A6FF', backgroundColor: '#58A6FF20' },
  dwellChipText: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace' },
  dwellChipTextActive: { color: '#58A6FF', fontWeight: '700' },
  dwellHint: { color: colors.textMuted, fontSize: 11 },
  engineErrorText: { color: colors.aiHighConfidence, fontSize: 12, lineHeight: 17 },
  configRow: { flexDirection: 'row', gap: spacing.sm },
  configLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600', width: 110, letterSpacing: 0.3 },
  configValue: { color: colors.textPrimary, fontSize: 11, fontFamily: 'monospace', flex: 1 },
  launchButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: 12, borderRadius: borderRadius.md, borderWidth: 1.5,
  },
  launchText: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
});
