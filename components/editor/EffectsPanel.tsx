import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';

interface Effect {
  id: string;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  description: string;
}

const EFFECTS: Effect[] = [
  { id: 'cut', label: 'Cut', icon: 'content-cut', description: 'Cut selected region' },
  { id: 'amplify', label: 'Amplify', icon: 'volume-up', description: 'Adjust amplitude' },
  { id: 'filter', label: 'Filter', icon: 'filter-list', description: 'Band-pass filter' },
  { id: 'denoise', label: 'Denoise', icon: 'noise-aware', description: 'AI noise reduction' },
  { id: 'enhance', label: 'Enhance', icon: 'auto-fix-high', description: 'Speech enhancement' },
];

interface Props {
  onApplyEffect: (effectId: string) => void;
}

export function EffectsPanel({ onApplyEffect }: Props) {
  const [activeEffect, setActiveEffect] = useState<string | null>(null);

  const handlePress = (effectId: string) => {
    setActiveEffect(activeEffect === effectId ? null : effectId);
    onApplyEffect(effectId);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="auto-awesome-motion" size={14} color={colors.accentPrimary} />
        <Text style={styles.title}>EFFECTS</Text>
      </View>

      <View style={styles.effectsGrid}>
        {EFFECTS.map((effect) => {
          const isActive = activeEffect === effect.id;
          return (
            <Pressable
              key={effect.id}
              style={[styles.effectButton, isActive && styles.effectButtonActive]}
              onPress={() => handlePress(effect.id)}
            >
              <MaterialIcons
                name={effect.icon}
                size={20}
                color={isActive ? colors.accentPrimary : colors.textSecondary}
              />
              <Text style={[styles.effectLabel, isActive && styles.effectLabelActive]}>
                {effect.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeEffect ? (
        <EffectDetail effect={EFFECTS.find((e) => e.id === activeEffect) || null} />
      ) : null}
    </View>
  );
}

function EffectDetail({ effect }: { effect: Effect | null }) {
  if (!effect) return null;

  return (
    <View style={styles.detailContainer}>
      <Text style={styles.detailTitle}>{effect.label}</Text>
      <Text style={styles.detailDescription}>{effect.description}</Text>

      {effect.id === 'amplify' ? (
        <View style={styles.paramRow}>
          <Text style={styles.paramLabel}>Gain</Text>
          <View style={styles.paramSlider}>
            <View style={styles.paramSliderTrack}>
              <View style={[styles.paramSliderFill, { width: '60%' }]} />
            </View>
          </View>
          <Text style={styles.paramValue}>+6 dB</Text>
        </View>
      ) : null}

      {effect.id === 'filter' ? (
        <>
          <View style={styles.paramRow}>
            <Text style={styles.paramLabel}>Low Cut</Text>
            <View style={styles.paramSlider}>
              <View style={styles.paramSliderTrack}>
                <View style={[styles.paramSliderFill, { width: '25%' }]} />
              </View>
            </View>
            <Text style={styles.paramValue}>300 Hz</Text>
          </View>
          <View style={styles.paramRow}>
            <Text style={styles.paramLabel}>High Cut</Text>
            <View style={styles.paramSlider}>
              <View style={styles.paramSliderTrack}>
                <View style={[styles.paramSliderFill, { width: '75%' }]} />
              </View>
            </View>
            <Text style={styles.paramValue}>3000 Hz</Text>
          </View>
        </>
      ) : null}

      {effect.id === 'denoise' ? (
        <View style={styles.paramRow}>
          <Text style={styles.paramLabel}>Strength</Text>
          <View style={styles.paramSlider}>
            <View style={styles.paramSliderTrack}>
              <View style={[styles.paramSliderFill, { width: '70%' }]} />
            </View>
          </View>
          <Text style={styles.paramValue}>70%</Text>
        </View>
      ) : null}

      <View style={styles.applyRow}>
        <Pressable style={styles.previewButton}>
          <MaterialIcons name="play-arrow" size={16} color={colors.accentPrimary} />
          <Text style={styles.previewText}>Preview</Text>
        </Pressable>
        <Pressable style={styles.applyButton}>
          <Text style={styles.applyText}>Apply</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  title: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  effectsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  effectButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 4,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 4,
  },
  effectButtonActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
  },
  effectLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  effectLabelActive: {
    color: colors.accentPrimary,
  },
  detailContainer: {
    marginTop: spacing.md,
    padding: spacing.sm + 2,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.sm,
    gap: spacing.sm,
  },
  detailTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  detailDescription: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  paramRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  paramLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    width: 60,
  },
  paramSlider: {
    flex: 1,
  },
  paramSliderTrack: {
    height: 4,
    backgroundColor: colors.background,
    borderRadius: 2,
    overflow: 'hidden',
  },
  paramSliderFill: {
    height: 4,
    backgroundColor: colors.accentPrimary,
    borderRadius: 2,
  },
  paramValue: {
    color: colors.textPrimary,
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '600',
    width: 55,
    textAlign: 'right',
  },
  applyRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  previewButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  previewText: {
    color: colors.accentPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  applyButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  applyText: {
    color: colors.background,
    fontSize: 12,
    fontWeight: '700',
  },
});
