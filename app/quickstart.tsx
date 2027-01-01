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
import Slider from '@react-native-community/slider';

const DWELL_MIN_MS = 100;
const DWELL_MAX_MS = 500;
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
  const [cansMode, setCansMode] = useState(true); // true = canned (offline), false = internet
  const [voices, setVoices] = useState(2);
  const [engineError, setEngineError] = useState(false);
  // Блокировка запуска: пока старт идёт, повторные нажатия игнорируются
  const [launching, setLaunching] = useState(false);
  // Какой пресет сейчас звучит (для перезапуска при смене dwell)
  const activePresetRef = useRef<PresetData['id'] | null>(null);
  const dwellRef = useRef(dwellMs);
  dwellRef.current = dwellMs;
  const cansModeRef = useRef(cansMode);
  cansModeRef.current = cansMode;
  const voicesRef = useRef(voices);
  voicesRef.current = voices;

  const radioSignal = (cans: boolean) => (cans ? 'radio_cans' as const : 'radio_net' as const);

  const presetConfig = (id: PresetData['id'], cans: boolean) => {
    switch (id) {
      case 'ghost_hunt':
        return [t('quickstart.cfgGhostGenerator'), t('quickstart.cfgGhostAmplitude'), t('quickstart.cfgGhostFilters'), t('quickstart.cfgGhostAi')];
      case 'radio_scan':
        return [
          cans ? t('quickstart.cfgRadioGeneratorCans') : t('quickstart.cfgRadioGeneratorNet'),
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

  // Смена шага на ходу: применяем при отпускании ползунка — сигнал перезапускается
  const handleDwellCommit = (ms: number) => {
    if (!Number.isFinite(ms)) return; // защита от NaN с ползунка
    const value = Math.max(DWELL_MIN_MS, Math.min(DWELL_MAX_MS, ms));
    setDwellMs(value);
    if (rec.isRecording && activePresetRef.current === 'radio_scan') {
      void engineStart(radioSignal(cansModeRef.current), { dwellMs: value, stations: voicesRef.current });
    }
  };

  // Смена источника на ходу: банка ↔ интернет
  const handleSourceChange = (cans: boolean) => {
    setCansMode(cans);
    if (rec.isRecording && activePresetRef.current === 'radio_scan') {
      void engineStart(radioSignal(cans), { dwellMs: dwellRef.current, stations: voicesRef.current });
    }
  };

  // Смена числа одновременных каналов на ходу (только интернет-режим)
  const handleVoicesChange = (n: number) => {
    setVoices(n);
    if (rec.isRecording && activePresetRef.current === 'radio_scan' && !cansModeRef.current) {
      void engineStart('radio_net', { dwellMs: dwellRef.current, stations: n });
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
    if (launching) return; // запуск уже идёт — не плодим параллельные запуски
    if (mic.isRecording) {
      showAlert(
        t('quickstart.sessionStartedTitle'),
        t('quickstart.alreadyRecordingMsg'),
        [{ text: t('quickstart.goToStudio'), onPress: () => router.replace('/(tabs)') }]
      );
      return;
    }
    setLaunching(true);
    try {
    // Сигнал пресета звучит из динамика, микрофон его записывает — настоящая сессия
    const signal = preset.id === 'radio_scan' ? radioSignal(cansModeRef.current) : (preset.id === 'ghost_hunt' ? 'white' as const : preset.id === 'scientific' ? 'pink' as const : null);
    let engineOk = true;
    if (signal) {
      engineOk = await engineStart(signal, { dwellMs: dwellRef.current, stations: voicesRef.current });
      if (!engineOk) setEngineError(true);
    }
    // Реальный старт записи с микрофона: без этого «сессия» была только табличкой.
    // 15 с на ответ: если запуск записи не ответил (например, завис запрос
    // разрешений), честно снимаем «Запускаем…» и просим попробовать ещё раз.
    const started = await Promise.race([
      mic.start('wav', 30),
      new Promise<false>((resolve) => { setTimeout(() => resolve(false), 15000); }),
    ]);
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
    // Сразу в Студию: там запись уже идёт, монитор и кнопка остановки под рукой
    router.replace('/(tabs)');    } finally {
      setLaunching(false);
    }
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
            config={presetConfig(preset.id, cansMode)}
            dwellMs={dwellMs}
            cansMode={cansMode}
            voices={voices}
            onDwellChange={(v) => { if (Number.isFinite(v)) setDwellMs(v); }}
            onDwellCommit={handleDwellCommit}
            onSourceChange={handleSourceChange}
            onVoicesChange={handleVoicesChange}
            dwellActive={rec.isRecording && activePresetRef.current === 'radio_scan'}
            engineError={engineError}
            launching={launching}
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
  cansMode,
  voices,
  onDwellChange,
  onDwellCommit,
  onSourceChange,
  onVoicesChange,
  dwellActive,
  engineError,
  launching,
  onLaunch,
  t,
}: {
  preset: PresetData;
  title: string;
  description: string;
  noiseType: string;
  config: [string, string, string, string];
  dwellMs: number;
  cansMode: boolean;
  voices: number;
  onDwellChange: (ms: number) => void;
  onDwellCommit: (ms: number) => void;
  onSourceChange: (cans: boolean) => void;
  onVoicesChange: (n: number) => void;
  dwellActive: boolean;
  engineError: boolean;
  launching: boolean;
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
          <Text style={styles.dwellLabel}>{t('quickstart.srcLabel')}</Text>
          <View style={styles.dwellRow}>
            <Pressable
              onPress={() => onSourceChange(true)}
              style={[styles.dwellChip, cansMode && styles.dwellChipActive]}
            >
              <Text style={[styles.dwellChipText, cansMode && styles.dwellChipTextActive]}>
                {t('quickstart.srcCans')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onSourceChange(false)}
              style={[styles.dwellChip, !cansMode && styles.dwellChipActive]}
            >
              <Text style={[styles.dwellChipText, !cansMode && styles.dwellChipTextActive]}>
                {t('quickstart.srcNet')}
              </Text>
            </Pressable>
          </View>
          {!cansMode ? (
            <View>
              <Text style={styles.dwellLabel}>{t('quickstart.voicesLabel')}</Text>
              <View style={styles.dwellRow}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => onVoicesChange(n)}
                    style={[styles.dwellChip, voices === n && styles.dwellChipActive]}
                  >
                    <Text style={[styles.dwellChipText, voices === n && styles.dwellChipTextActive]}>
                      {String(n)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          <View style={styles.amplitudeHeader}>
            <Text style={styles.dwellLabel}>{t('quickstart.dwellLabel')}</Text>
            <Text style={styles.dwellValue}>{t('quickstart.dwellMs', { ms: dwellMs })}</Text>
          </View>
          <Slider
            style={styles.dwellSlider}
            value={dwellMs}
            minimumValue={DWELL_MIN_MS}
            maximumValue={DWELL_MAX_MS}
            step={10}
            minimumTrackTintColor="#58A6FF"
            maximumTrackTintColor="#3A4A5A"
            thumbTintColor="#58A6FF"
            onValueChange={(v: number) => { if (Number.isFinite(v)) onDwellChange(v); }}
            onSlidingComplete={(v: number) => { if (Number.isFinite(v)) onDwellCommit(v); }}
          />
          {dwellActive ? (
            <Text style={styles.dwellHint}>{t('quickstart.dwellLiveHint')}</Text>
          ) : null}
          {!cansMode ? (
            <Text style={styles.dwellHint}>{t('quickstart.netSlowHint')}</Text>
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
          { borderColor: preset.color, backgroundColor: pressed ? `${preset.color}20` : 'transparent', opacity: launching ? 0.6 : 1 },
        ]}
        disabled={launching}
        onPress={() => onLaunch(preset)}
      >
        <MaterialIcons name={launching ? 'hourglass-empty' : 'play-arrow'} size={20} color={preset.color} />
        <Text style={[styles.launchText, { color: preset.color }]}>
          {launching ? t('quickstart.launching') : t('quickstart.launchSession')}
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
  dwellSlider: { width: '100%', height: 40 },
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
  dwellValue: { color: colors.textPrimary, fontSize: 12, fontFamily: 'monospace' },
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
