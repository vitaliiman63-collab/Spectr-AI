import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { AILearningState, NoiseProfile } from '@/services/aiProcessor';
import { useLanguage } from '@/hooks/useLanguage';
import { DragSlider } from '@/components/common/DragSlider';

interface Props {
  aiState: AILearningState | null;
  isProcessing: boolean;
  processProgress: number;
  onProcess: (profileId?: string) => void;
  onRateSatisfaction: (profileId: string, rating: number) => void;
  onUpdatePreference: (key: 'preferredStrength' | 'preferredVoicePreserve', value: number) => void;
  onToggleAuto: () => void;
  autoNormalize?: boolean;
  onToggleNormalize?: () => void;
  engine?: 'classic' | 'neural';
  onSetEngine?: (engine: 'classic' | 'neural') => void;
  showProfiles?: boolean;
  onToggleProfiles?: () => void;
}

export function AICleanPanel({
  aiState,
  isProcessing,
  processProgress,
  onProcess,
  onUpdatePreference,
  onToggleAuto,
  autoNormalize,
  onToggleNormalize,
  engine,
  onSetEngine,
  showProfiles,
  onToggleProfiles,
}: Props) {
  const { t } = useLanguage();
  const [selectedProfile, setSelectedProfile] = useState<string | null>('default_voice');
  const [internalShowProfiles, setInternalShowProfiles] = useState(false);
  const profilesOpen = showProfiles ?? internalShowProfiles;
  const toggleProfiles = onToggleProfiles ?? (() => setInternalShowProfiles(v => !v));

  if (!aiState) return null;

  const learningPercent = aiState.learningProgress;

  const getLearningHint = () => {
    if (learningPercent < 30) return t('ai.hintLow');
    if (learningPercent < 70) return t('ai.hintMid');
    return t('ai.hintHigh');
  };

  const content = (
    <>
      {/* Header with AI status */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.aiIconBox}>
            <MaterialIcons name="psychology" size={18} color={colors.accentPrimary} />
          </View>
          <View>
            <Text style={styles.title}>{t('ai.title')}</Text>
            <Text style={styles.subtitle}>
              {aiState.autoMode
                ? t('ai.autoModeActive')
                : t('ai.filesProcessed', { count: aiState.totalProcessed })}
            </Text>
          </View>
        </View>
        <Pressable
          style={[styles.autoToggle, aiState.autoMode && styles.autoToggleActive]}
          onPress={onToggleAuto}
        >
          <MaterialIcons
            name={aiState.autoMode ? 'auto-awesome' : 'auto-awesome-mosaic'}
            size={14}
            color={aiState.autoMode ? colors.background : colors.textSecondary}
          />
          <Text style={[styles.autoText, aiState.autoMode && styles.autoTextActive]}>
            {t('ai.auto')}
          </Text>
        </Pressable>
      </View>

      {/* Learning Progress */}
      <View style={styles.learningSection}>
        <View style={styles.learningHeader}>
          <Text style={styles.learningLabel}>{t('ai.learning')}</Text>
          <Text style={styles.learningPercent}>{learningPercent}%</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${learningPercent}%` }]} />
        </View>
        <Text style={styles.learningHint}>{getLearningHint()}</Text>
      </View>

      {/* Strength Controls */}
      <View style={styles.controlsSection}>
        <SliderControl
          label={t('ai.denoiseStrength')}
          value={aiState.preferredStrength}
          onChange={(v) => onUpdatePreference('preferredStrength', v)}
          color={colors.accentPrimary}
          icon="cleaning-services"
        />
        <SliderControl
          label={t('ai.voicePreserve')}
          value={aiState.preferredVoicePreserve}
          onChange={(v) => onUpdatePreference('preferredVoicePreserve', v)}
          color={colors.signalActive}
          icon="record-voice-over"
        />
      </View>

      {/* Engine: classic spectral subtraction or real GTCRN neural network */}
      {onSetEngine ? (
        <View style={styles.engineRow}>
          <Pressable
            style={[styles.engineButton, (engine ?? 'classic') === 'classic' && styles.engineButtonActive]}
            onPress={() => onSetEngine('classic')}
          >
            <MaterialIcons name="tune" size={14} color={(engine ?? 'classic') === 'classic' ? colors.background : colors.textSecondary} />
            <Text style={[styles.engineText, (engine ?? 'classic') === 'classic' && styles.engineTextActive]}>
              {t('ai.engineClassic')}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.engineButton, (engine ?? 'classic') === 'neural' && styles.engineButtonActive]}
            onPress={() => onSetEngine('neural')}
          >
            <MaterialIcons name="memory" size={14} color={(engine ?? 'classic') === 'neural' ? colors.background : colors.textSecondary} />
            <Text style={[styles.engineText, (engine ?? 'classic') === 'neural' && styles.engineTextActive]}>
              {t('ai.engineNeural')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Auto-normalize: выравнивание громкости сразу после очистки */}
      {onToggleNormalize ? (
        <View style={styles.normalizeSection}>
          <Pressable
            style={[styles.engineButton, autoNormalize !== false && styles.engineButtonActive]}
            onPress={onToggleNormalize}
          >
            <MaterialIcons
              name={(autoNormalize ?? true) ? 'volume_up' : 'volume_off'}
              size={14}
              color={(autoNormalize ?? true) ? colors.background : colors.textSecondary}
            />
            <Text style={[styles.engineText, autoNormalize !== false && styles.engineTextActive]}>
              {t('ai.autoNormalize')}
            </Text>
          </Pressable>
          <Text style={styles.normalizeHint}>{t('ai.autoNormalizeHint')}</Text>
        </View>
      ) : null}

      {/* Profiles */}
      <View style={styles.profilesSection}>
        <Pressable
          style={styles.profilesHeader}
          onPress={toggleProfiles}
        >
          <Text style={styles.profilesTitle}>
            {t('ai.profilesTitle', { count: aiState.profiles.length })}
          </Text>
          <MaterialIcons
            name={profilesOpen ? 'expand-less' : 'expand-more'}
            size={20}
            color={colors.textSecondary}
          />
        </Pressable>

        {profilesOpen ? (
          <View style={styles.profilesList}>
            {aiState.profiles.map((profile) => (
              <ProfileCard
                key={profile.id}
                profile={profile}
                isSelected={selectedProfile === profile.id}
                onSelect={() => {
                  setSelectedProfile(profile.id);
                  onUpdatePreference('preferredStrength', profile.settings.denoiseStrength);
                  onUpdatePreference('preferredVoicePreserve', profile.settings.voicePreserve);
                }}
                t={t}
              />
            ))}
          </View>
        ) : null}
      </View>

    </>
  );

  const button = (
    <Pressable
      style={({ pressed }) => [
        styles.processButton,
        pressed && styles.processButtonPressed,
        isProcessing && styles.processButtonActive,
        profilesOpen && styles.processButtonPinned,
      ]}
      onPress={() => onProcess(selectedProfile || undefined)}
      disabled={isProcessing}
    >
      {isProcessing ? (
        <View style={styles.processingContent}>
          <View style={styles.processProgressBar}>
            <View style={[styles.processProgressFill, { width: `${Math.min(processProgress, 100)}%` }]} />
          </View>
          <Text style={styles.processButtonText}>
            {t('ai.processing', { percent: Math.min(Math.round(processProgress), 100) })}
          </Text>
        </View>
      ) : (
        <View style={styles.processReadyContent}>
          <MaterialIcons name="auto-fix-high" size={20} color={colors.background} />
          <Text style={styles.processButtonText}>
            {aiState.autoMode ? t('ai.autoClean') : t('ai.cleanAudio')}
          </Text>
        </View>
      )}
    </Pressable>
  );

  if (profilesOpen) {
    return (
      <View style={[styles.container, { flex: 1 }]}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.containerContent} showsVerticalScrollIndicator={false}>
          {content}
        </ScrollView>
        {button}
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.containerContent} showsVerticalScrollIndicator={false}>
      {content}
      {button}
    </ScrollView>
  );
}

function SliderControl({
  label,
  value,
  onChange,
  color,
  icon,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  color: string;
  icon: keyof typeof MaterialIcons.glyphMap;
}) {
  return (
    <View style={styles.sliderControl}>
      <View style={styles.sliderHeader}>
        <MaterialIcons name={icon} size={14} color={color} />
        <Text style={styles.sliderLabel}>{label}</Text>
        <Text style={[styles.sliderValue, { color }]}>{(value * 100).toFixed(0)}%</Text>
      </View>
      <DragSlider
        value={Math.round(value * 100)}
        min={10}
        max={100}
        onChange={(v) => onChange(v / 100)}
      />
    </View>
  );
}

const PROFILE_NAME_KEYS: Record<string, string> = {
  default_voice: 'ai.profileNameVoiceClean',
  aggressive: 'ai.profileNameHeavyDenoise',
  subtle: 'ai.profileNameGentleTouch',
};

function ProfileCard({
  profile,
  isSelected,
  onSelect,
  t,
}: {
  profile: NoiseProfile;
  isSelected: boolean;
  onSelect: () => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}) {
  return (
    <Pressable
      style={[styles.profileCard, isSelected && styles.profileCardSelected]}
      onPress={onSelect}
    >
      <Text style={styles.profileName} numberOfLines={1}>
        {PROFILE_NAME_KEYS[profile.id] ? t(PROFILE_NAME_KEYS[profile.id]) : profile.name}
      </Text>
      {isSelected ? (
        <MaterialIcons name="check-circle" size={16} color={colors.accentPrimary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  containerContent: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 },
  aiIconBox: {
    width: 34, height: 34, borderRadius: 8,
    backgroundColor: 'rgba(88, 166, 255, 0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  title: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  subtitle: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  autoToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  autoToggleActive: { backgroundColor: colors.signalActive, borderColor: colors.signalActive },
  autoText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  autoTextActive: { color: colors.background },
  learningSection: { gap: spacing.xs + 2 },
  learningHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  learningLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  learningPercent: { color: colors.accentPrimary, fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  progressTrack: { height: 6, backgroundColor: colors.surfaceElevated, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: colors.accentPrimary, borderRadius: 3 },
  learningHint: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  controlsSection: { gap: spacing.sm + 4 },
  sliderControl: { gap: spacing.xs + 2 },
  sliderHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  sliderLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '500', flex: 1 },
  sliderValue: { fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  profilesSection: { gap: spacing.sm },
  profilesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profilesTitle: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  profilesList: { gap: spacing.sm },
  scroll: { flex: 1 },
  processButtonPinned: { marginTop: spacing.md },
  profileCard: {
    backgroundColor: colors.surfaceElevated, borderRadius: borderRadius.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 10, borderWidth: 1, borderColor: 'transparent', gap: 6,
  },
  profileCardSelected: {
    borderColor: colors.accentPrimary,
    backgroundColor: 'rgba(88, 166, 255, 0.06)',
  },
  profileName: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  engineRow: { flexDirection: 'row', gap: spacing.sm },
  engineButton: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 8, borderRadius: 12,
    backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  engineButtonActive: { backgroundColor: colors.signalActive, borderColor: colors.signalActive },
  engineText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  engineTextActive: { color: colors.background },
  normalizeSection: { gap: spacing.xs + 2 },
  normalizeHint: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  processButton: {
    borderRadius: borderRadius.md, backgroundColor: colors.accentPrimary,
    paddingVertical: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  processButtonPressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  processButtonActive: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.accentPrimary,
  },
  processingContent: {
    alignItems: 'center', gap: 6, width: '100%', paddingHorizontal: spacing.md,
  },
  processProgressBar: {
    width: '100%', height: 4,
    backgroundColor: colors.background,
    borderRadius: 2, overflow: 'hidden',
  },
  processProgressFill: { height: 4, backgroundColor: colors.accentPrimary, borderRadius: 2 },
  processReadyContent: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  processButtonText: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
});
