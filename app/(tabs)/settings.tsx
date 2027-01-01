import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Switch, Platform, PanResponder } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useAlert } from '@/template';
import { useLanguage } from '@/hooks/useLanguage';
import { SUPPORTED_LANGUAGES, Language } from '@/services/i18n';
import { getDiagLines, clearDiagLog } from '@/services/diagnostics';
import * as Clipboard from 'expo-clipboard';
import { usePhotoAI } from '@/hooks/usePhotoAI';
import ProjectPlan from '@/components/common/ProjectPlan';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useEffect as useEffectRN, useState as useStateRN, useRef } from 'react';
import {
  getInstalledBuild,
  fetchAndStoreUpdate,
  readStoredUpdate,
  openUpdateApk,
  openReleasePage,
  type UpdateInfo,
} from '@/services/updater';

const PHOTO_SENSITIVITY_KEY = '@spectrai_photo_sensitivity';

// Номер версии из app config (package.json -> expo.version)
const APP_VERSION = (Constants.expoConfig && Constants.expoConfig.version) || '—';

const SAMPLE_RATES = [22050, 44100, 48000] as const;
const EXPORT_FORMATS = ['mp3', 'wav'] as const;

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { settings, loaded, updateSetting, resetSettings } = useSettings();
  const { showAlert } = useAlert();
  const { t, language, setLanguage } = useLanguage();
  const photoAI = usePhotoAI();
  const [photoSensitivity, setPhotoSensitivity] = useStateRN(0.65);
  const [updateState, setUpdateState] = useStateRN<UpdateInfo | null>(null);
  const [updateChecking, setUpdateChecking] = useStateRN(false);
  const [updateCheckedAt, setUpdateCheckedAt] = useStateRN<number | null>(null);
  const [diagOpen, setDiagOpen] = useStateRN(false);
  const [diagLines, setDiagLines] = useStateRN<string[]>([]);
  const [diagCopied, setDiagCopied] = useStateRN(false);
  const [shutterSide, setShutterSideState] = useStateRN<'right' | 'left'>('right');
  useEffectRN(() => {
    AsyncStorage.getItem('@spectrai_shutter_side')
      .then((v: string | null) => {
        if (v === 'left' || v === 'right') setShutterSideState(v);
      })
      .catch(() => {});
  }, []);
  const setShutterSidePersisted = (s: 'right' | 'left') => {
    setShutterSideState(s);
    AsyncStorage.setItem('@spectrai_shutter_side', s).catch(() => {});
  };

  useEffectRN(() => {
    AsyncStorage.getItem(PHOTO_SENSITIVITY_KEY).then((v) => {
      if (v) {
        const n = parseFloat(v);
        if (!isNaN(n)) setPhotoSensitivity(n);
      }
    }).catch(() => {});
  }, []);

  const updatePhotoSensitivity = (v: number) => {
    setPhotoSensitivity(v);
    AsyncStorage.setItem(PHOTO_SENSITIVITY_KEY, String(v)).catch(() => {});
  };
  const refreshDiag = async () => {
    const lines = await getDiagLines(40);
    setDiagLines(lines);
  };
  const toggleDiag = () => {
    const next = !diagOpen;
    setDiagOpen(next);
    if (next) void refreshDiag();
  };
  const copyDiag = async () => {
    const all = await getDiagLines(200);
    try {
      await Clipboard.setStringAsync(all.join('\n'));
      setDiagCopied(true);
      setTimeout(() => setDiagCopied(false), 2000);
    } catch {
      // на некоторых устройствах буфер обмена может быть недоступен
    }
  };
  const clearDiag = async () => {
    await clearDiagLog();
    setDiagLines([]);
  };
  const runUpdateCheck = async () => {
    setUpdateChecking(true);
    try {
      const res = await fetchAndStoreUpdate();
      setUpdateState(res);
      setUpdateCheckedAt(Date.now());
    } catch {
      setUpdateState({
        status: 'unknown',
        installedBuild: null,
        latestBuild: null,
        apkUrl: null,
        releaseUrl: '',
        notes: null,
      });
    } finally {
      setUpdateChecking(false);
    }
  };

  const updateBuildLabel = () => {
    if (Platform.OS === 'web') return t('update.webNote');
    const n = getInstalledBuild();
    return n === null ? t('update.noBuildInfo') : t('update.buildNumber', { n });
  };

  // Автопроверка обновлений при входе на вкладку (не чаще 1 раза в 6 часов)
  useEffectRN(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await readStoredUpdate();
        if (!cancelled && stored) {
          setUpdateState(stored.result);
          setUpdateCheckedAt(stored.checkedAt);
        }
        if (!stored || Date.now() - stored.checkedAt > 6 * 60 * 60 * 1000) {
          const res = await fetchAndStoreUpdate();
          if (!cancelled) {
            setUpdateState(res);
            setUpdateCheckedAt(Date.now());
          }
        }
      } catch {
        // проверка обновлений не критична
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);


  const handleResetPhotoAI = () => {
    showAlert(t('aiPhoto.resetTitle'), t('aiPhoto.resetMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.ok'),
        style: 'destructive',
        onPress: () => {
          photoAI.reset();
          updatePhotoSensitivity(0.65);
          showAlert(t('aiPhoto.resetDoneTitle'), t('aiPhoto.resetDoneMsg'));
        },
      },
    ]);
  };

  const handleResetAudioAI = () => {
    showAlert(t('aiAudio.resetTitle'), t('aiAudio.resetMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.ok'),
        style: 'destructive',
        onPress: () => {
          updateSetting('aiSensitivity', 0.65);
          showAlert(t('aiAudio.resetDoneTitle'), t('aiAudio.resetDoneMsg'));
        },
      },
    ]);
  };

  const handleReset = () => {
    showAlert(t('settings.resetTitle'), t('settings.resetMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.reset'), style: 'destructive', onPress: resetSettings },
    ]);
  };

  const getSampleRateHint = () => {
    if (settings.sampleRate === 22050) return t('settings.sampleRateLow');
    if (settings.sampleRate === 44100) return t('settings.sampleRateMid');
    return t('settings.sampleRateHigh');
  };

  const getSensitivityLabel = (value: number): string => {
    if (value >= 0.8) return t('settings.sensHighLabel');
    if (value >= 0.6) return t('settings.sensBalanced');
    return t('settings.sensStrict');
  };

  const getSensitivityHint = (value: number): string => {
    if (value < 0.5) return t('settings.sensHintLow');
    if (value < 0.75) return t('settings.sensHintMid');
    return t('settings.sensHintHigh');
  };

  const handleCloudToggle = (v: boolean) => {
    if (v) {
      showAlert(t('settings.cloudEnableTitle'), t('settings.cloudEnableMsg'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.enable'),
          onPress: () => {
            updateSetting('cloudAnalysis', true);
            router.push('/server-config');
          },
        },
      ]);
    } else {
      updateSetting('cloudAnalysis', false);
    }
  };

  if (!loaded) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.loadingContainer}>
          <MaterialIcons name="settings" size={32} color={colors.textMuted} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <MaterialIcons name="settings" size={22} color={colors.accentPrimary} />
        <Text style={styles.title}>{t('settings.title')}</Text>
        <Pressable onPress={handleReset} hitSlop={12}>
          <MaterialIcons name="restart-alt" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Language */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.languageTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="language" size={18} color={colors.accentPrimary} />
                <Text style={styles.settingLabel}>{t('settings.interfaceLanguage')}</Text>
              </View>
              <View style={styles.langRow}>
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const isActive = language === lang.code;
                  return (
                    <Pressable
                      key={lang.code}
                      style={[styles.langCard, isActive && styles.langCardActive]}
                      onPress={() => setLanguage(lang.code as Language)}
                    >
                      <Text style={[styles.langFlag, isActive && styles.langFlagActive]}>
                        {lang.code === 'ru' ? 'РУ' : 'EN'}
                      </Text>
                      <Text style={[styles.langName, isActive && styles.langNameActive]}>
                        {lang.nativeName}
                      </Text>
                      {isActive ? (
                        <View style={styles.langCheck}>
                          <MaterialIcons name="check-circle" size={16} color={colors.accentPrimary} />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.hintText}>{t('settings.languageDesc')}</Text>
            </View>
          </View>
        </View>

        {/* Effects Panel Side */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.shutterSideTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="flip" size={18} color={colors.textSecondary} />
                <Text style={styles.settingLabel}>{t('settings.shutterSideLabel')}</Text>
              </View>
              <View style={styles.chipRow}>
                {(['right', 'left'] as const).map((side) => {
                  const isActive = shutterSide === side;
                  return (
                    <Pressable
                      key={side}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => setShutterSidePersisted(side)}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {side === 'right' ? t('settings.shutterSideRight') : t('settings.shutterSideLeft')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.hintText}>{t('settings.shutterSideDesc')}</Text>
            </View>
          </View>
        </View>

        {/* Privacy & Processing */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.privacyTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleInfo}>
                <MaterialIcons name="shield" size={18} color={colors.signalActive} />
                <View style={styles.toggleTexts}>
                  <Text style={styles.toggleLabel}>{t('settings.localProcessing')}</Text>
                  <Text style={styles.toggleDescription}>{t('settings.localProcessingDesc')}</Text>
                </View>
              </View>
              <Switch
                value={settings.localProcessing}
                onValueChange={(v) => updateSetting('localProcessing', v)}
                trackColor={{ false: colors.surfaceElevated, true: `${colors.signalActive}60` }}
                thumbColor={settings.localProcessing ? colors.signalActive : colors.textMuted}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.toggleRow}>
              <View style={styles.toggleInfo}>
                <MaterialIcons
                  name={settings.cloudAnalysis ? 'cloud' : 'cloud-off'}
                  size={18}
                  color={settings.cloudAnalysis ? colors.accentPrimary : colors.textSecondary}
                />
                <View style={styles.toggleTexts}>
                  <Text style={styles.toggleLabel}>{t('settings.cloudAnalysis')}</Text>
                  <Text style={styles.toggleDescription}>
                    {settings.cloudAnalysis ? t('settings.cloudOn') : t('settings.cloudOff')}
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.cloudAnalysis}
                onValueChange={handleCloudToggle}
                trackColor={{ false: colors.surfaceElevated, true: `${colors.accentPrimary}60` }}
                thumbColor={settings.cloudAnalysis ? colors.accentPrimary : colors.textMuted}
              />
            </View>

            {settings.cloudAnalysis ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  style={({ pressed }) => [styles.linkRow, pressed && styles.rowPressed]}
                  onPress={() => router.push('/server-config')}
                >
                  <View style={styles.toggleInfo}>
                    <MaterialIcons name="dns" size={18} color={colors.accentPrimary} />
                    <View style={styles.toggleTexts}>
                      <Text style={styles.toggleLabel}>{t('settings.serverSettings')}</Text>
                      <Text style={styles.toggleDescription}>{t('settings.serverSettingsDesc')}</Text>
                    </View>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
                </Pressable>
              </>
            ) : null}
          </View>
        </View>

        {/* Audio Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.audioTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="mic" size={18} color={colors.textSecondary} />
                <Text style={styles.settingLabel}>{t('settings.sampleRate')}</Text>
                <Text style={styles.settingValueSmall}>{(settings.sampleRate / 1000).toFixed(1)} kHz</Text>
              </View>
              <View style={styles.chipRow}>
                {SAMPLE_RATES.map((rate) => {
                  const isActive = settings.sampleRate === rate;
                  return (
                    <Pressable
                      key={rate}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => updateSetting('sampleRate', rate)}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {rate === 22050 ? '22.05' : rate === 44100 ? '44.1' : '48'} kHz
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.hintText}>{getSampleRateHint()}</Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="hearing" size={18} color={colors.textSecondary} />
                <Text style={styles.settingLabel}>{t('settings.bitDepth')}</Text>
              </View>
              <View style={styles.chipRow}>
                {(['16-bit', '24-bit'] as const).map((depth) => {
                  const isActive = settings.bitDepth === depth;
                  return (
                    <Pressable
                      key={depth}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => updateSetting('bitDepth', depth)}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {depth}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </View>

        {/* AI Audio Engine */}
        <View style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>{t('aiAudio.title')}</Text>
            <View style={styles.engineBadge}>
              <MaterialIcons name="graphic-eq" size={9} color={colors.accentPrimary} />
              <Text style={styles.engineBadgeText}>AUDIO #1</Text>
            </View>
          </View>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="auto-awesome" size={18} color={colors.aiDetection} />
                <Text style={styles.settingLabel}>{t('settings.aiSensitivity')}</Text>
                <Text style={[styles.settingValueSmall, { color: getSensitivityColor(settings.aiSensitivity) }]}>
                  {getSensitivityLabel(settings.aiSensitivity)}
                </Text>
              </View>

              <View style={styles.sliderContainer}>
                <Text style={styles.sliderEdge}>{t('settings.sensLow')}</Text>
                <View style={styles.sliderTrackOuter}>
                  <CustomSlider
                    value={settings.aiSensitivity}
                    onValueChange={(v) => updateSetting('aiSensitivity', v)}
                  />
                </View>
                <Text style={styles.sliderEdge}>{t('settings.sensHigh')}</Text>
              </View>

              <View style={styles.thresholdPreview}>
                <Text style={styles.thresholdLabel}>{t('settings.threshold')}</Text>
                <Text style={[styles.thresholdValue, { color: getSensitivityColor(settings.aiSensitivity) }]}>
                  {(settings.aiSensitivity * 100).toFixed(0)}%
                </Text>
              </View>

              <View style={styles.sensitivityBar}>
                {Array.from({ length: 20 }, (_, i) => {
                  const threshold = (i + 1) / 20;
                  const isActive = threshold <= settings.aiSensitivity;
                  return (
                    <View
                      key={i}
                      style={[
                        styles.sensitivitySegment,
                        {
                          backgroundColor: isActive
                            ? getSensitivityColor(threshold)
                            : colors.surfaceElevated,
                        },
                      ]}
                    />
                  );
                })}
              </View>

              <Text style={styles.hintText}>{getSensitivityHint(settings.aiSensitivity)}</Text>
            </View>

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.resetModelBtn, pressed && { opacity: 0.7 }]}
              onPress={handleResetAudioAI}
            >
              <MaterialIcons name="restart-alt" size={16} color="#F85149" />
              <Text style={styles.resetModelBtnText}>{t('aiAudio.resetBtn')}</Text>
            </Pressable>

            <View style={styles.divider} />

            <View style={styles.modelInfoBlock}>
              <View style={styles.miRow}>
                <MaterialIcons name="memory" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miModel')}</Text>
                <Text style={styles.miValue}>{t('aiAudio.modelName')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="architecture" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miArch')}</Text>
                <Text style={styles.miValue}>{t('aiAudio.archValue')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="speed" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miLatency')}</Text>
                <Text style={styles.miValue}>{t('aiAudio.latencyValue')}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* AI Photo Engine */}
        <View style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>{t('aiPhoto.title')}</Text>
            <View style={[styles.engineBadge, { borderColor: '#A371F7' }]}>
              <MaterialIcons name="photo-camera" size={9} color="#A371F7" />
              <Text style={[styles.engineBadgeText, { color: '#A371F7' }]}>PHOTO #2</Text>
            </View>
          </View>
          <View style={styles.sectionCard}>
            <View style={styles.modelInfoBlock}>
              <View style={styles.miRow}>
                <MaterialIcons name="memory" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miModel')}</Text>
                <Text style={styles.miValue}>{t('aiPhoto.modelName')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="architecture" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miArch')}</Text>
                <Text style={styles.miValue}>{t('aiPhoto.architecture')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="crop" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miInput')}</Text>
                <Text style={styles.miValue}>{t('aiPhoto.inputSize')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="label" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miClasses')}</Text>
                <Text style={styles.miValue}>{t('aiPhoto.classes')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="speed" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miLatency')}</Text>
                <Text style={styles.miValue}>{t('aiPhoto.latency')}</Text>
              </View>
              <View style={styles.miRow}>
                <MaterialIcons name="save" size={12} color={colors.textMuted} />
                <Text style={styles.miLabel}>{t('settings.miSize')}</Text>
                <Text style={styles.miValue}>{t('aiPhoto.modelSize')}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="tune" size={16} color="#A371F7" />
                <Text style={styles.settingLabel}>{t('aiPhoto.sensitivityLabel')}</Text>
                <Text style={[styles.settingValueSmall, { color: '#A371F7' }]}>
                  {(photoSensitivity * 100).toFixed(0)}%
                </Text>
              </View>
              <View style={styles.photoSensRow}>
                {[0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((v) => {
                  const isActive = Math.abs(photoSensitivity - v) < 0.01;
                  return (
                    <Pressable
                      key={v}
                      style={[styles.photoSensChip, isActive && styles.photoSensChipActive]}
                      onPress={() => updatePhotoSensitivity(v)}
                    >
                      <Text style={[styles.photoSensChipText, isActive && { color: colors.background }]}>
                        {v.toFixed(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.hintText}>{t('aiPhoto.sensitivityHint')}</Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="folder-shared" size={16} color="#A371F7" />
                <Text style={styles.settingLabel}>{t('aiPhoto.trainingDataTitle')}</Text>
              </View>
              <View style={styles.trainingDataBox}>
                <MaterialIcons
                  name={photoAI.state.datasetCount > 0 ? 'check-circle' : 'info-outline'}
                  size={14}
                  color={photoAI.state.datasetCount > 0 ? colors.signalActive : colors.textMuted}
                />
                <Text style={styles.trainingDataText}>
                  {photoAI.state.datasetCount > 0
                    ? t('aiPhoto.trainingDataCount', { count: photoAI.state.datasetCount })
                    : t('aiPhoto.trainingDataEmpty')}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.resetModelBtn, pressed && { opacity: 0.7 }]}
              onPress={handleResetPhotoAI}
            >
              <MaterialIcons name="restart-alt" size={16} color="#F85149" />
              <Text style={styles.resetModelBtnText}>{t('aiPhoto.resetBtn')}</Text>
            </Pressable>
          </View>
        </View>

        {/* AI Training Guide */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.trainingSection')}</Text>
          <Pressable
            style={({ pressed }) => [styles.guideCard, pressed && styles.rowPressed]}
            onPress={() => router.push('/ai-training-guide')}
          >
            <View style={styles.guideIcon}>
              <MaterialIcons name="school" size={20} color="#F0D030" />
            </View>
            <View style={styles.guideContent}>
              <Text style={styles.guideTitle}>{t('aiGuide.title')}</Text>
              <Text style={styles.guideDesc}>{t('aiGuide.subtitle')}</Text>
              <View style={styles.guideTags}>
                <View style={styles.guideTag}><Text style={styles.guideTagText}>PYTHON</Text></View>
                <View style={styles.guideTag}><Text style={styles.guideTagText}>FASTAPI</Text></View>
                <View style={styles.guideTag}><Text style={styles.guideTagText}>ONNX</Text></View>
              </View>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.guideCard,
              { borderColor: 'rgba(88,166,255,0.35)', marginTop: spacing.sm },
              pressed && styles.rowPressed,
            ]}
            onPress={() => router.push('/user-guide')}
          >
            <View
              style={[
                styles.guideIcon,
                { backgroundColor: 'rgba(88,166,255,0.15)', borderColor: 'rgba(88,166,255,0.35)' },
              ]}
            >
              <MaterialIcons name="menu-book" size={20} color="#58A6FF" />
            </View>
            <View style={styles.guideContent}>
              <Text style={styles.guideTitle}>{t('userGuide.title')}</Text>
              <Text style={styles.guideDesc}>{t('userGuide.subtitle')}</Text>
              <View style={styles.guideTags}>
                <View style={styles.guideTag}>
                  <Text style={styles.guideTagText}>APP GUIDE</Text>
                </View>
              </View>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
          </Pressable>
        </View>

        {/* Project Plan */}
        <ProjectPlan />

        {/* Export */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.exportTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="file-download" size={18} color={colors.textSecondary} />
                <Text style={styles.settingLabel}>{t('settings.defaultFormat')}</Text>
              </View>
              <View style={styles.formatRow}>
                {EXPORT_FORMATS.map((fmt) => {
                  const isActive = settings.exportFormat === fmt;
                  return (
                    <Pressable
                      key={fmt}
                      style={[styles.formatCard, isActive && styles.formatCardActive]}
                      onPress={() => updateSetting('exportFormat', fmt)}
                    >
                      <MaterialIcons
                        name={fmt === 'wav' ? 'high-quality' : 'compress'}
                        size={22}
                        color={isActive ? colors.accentPrimary : colors.textMuted}
                      />
                      <Text style={[styles.formatName, isActive && styles.formatNameActive]}>
                        {fmt.toUpperCase()}
                      </Text>
                      <Text style={styles.formatDesc}>
                        {fmt === 'wav' ? t('settings.wavDesc') : t('settings.mp3Desc')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </View>


        {/* Updates */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('update.sectionTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="system-update" size={18} color={colors.accentPrimary} />
                <Text style={styles.settingLabel}>
            {t('update.installedLabel')} · {APP_VERSION}
          </Text>
              </View>
              <Text style={styles.hintText}>{updateBuildLabel()}</Text>
              {updateState?.status === 'available' && updateState.apkUrl && Platform.OS !== 'web' ? (
                <View style={styles.updateBanner}>
                  <Text style={styles.updateBannerTitle}>{t('update.availableTitle')}</Text>
                  <Text style={styles.updateBannerText}>
                    {t('update.availableBody', {
                      new: updateState.latestBuild ?? 0,
                      current: updateState.installedBuild ?? 0,
                    })}
                  </Text>
                  <View style={styles.updateActions}>
                    <Pressable
                      style={[styles.updateBtn, styles.updateBtnPrimary]}
                      onPress={() => { void openUpdateApk(updateState.apkUrl as string); }}
                    >
                      <Text style={styles.updateBtnTextPrimary}>{t('update.installBtn')}</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.updateBtn, styles.updateBtnSecondary]}
                      onPress={() => { void openReleasePage(updateState.releaseUrl); }}
                    >
                      <Text style={styles.updateBtnTextSecondary}>{t('update.releasePageBtn')}</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.hintText}>{t('update.installHint')}</Text>
                </View>
              ) : null}
              {updateState?.status === 'up-to-date' && Platform.OS !== 'web' ? (
                <Text style={styles.updateStatusOk}>{t('update.upToDate')}</Text>
              ) : null}
              {updateState?.status === 'unknown' ? (
                <Text style={styles.updateStatusFail}>{t('update.checkFailed')}</Text>
              ) : null}
              {updateState?.status === 'no-build-info' && Platform.OS !== 'web' ? (
                <Text style={styles.updateStatusFail}>{t('update.noBuildInfo')}</Text>
              ) : null}
              <Pressable
                style={[styles.updateBtn, styles.updateBtnSecondary]}
                onPress={() => { void runUpdateCheck(); }}
                disabled={updateChecking}
              >
                <Text style={styles.updateBtnTextSecondary}>
                  {updateChecking ? t('update.checking') : t('update.checkBtn')}
                </Text>
              </Pressable>
              {updateCheckedAt ? (
                <Text style={styles.hintText}>
                  {t('update.updatedAt', { time: new Date(updateCheckedAt).toLocaleString() })}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* Diagnostics */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.diagTitle')}</Text>
          <View style={styles.sectionCard}>
            <View style={styles.settingBlock}>
              <View style={styles.settingHeader}>
                <MaterialIcons name="bug-report" size={18} color={colors.textSecondary} />
                <Text style={styles.settingLabel}>{t('settings.diagHint')}</Text>
              </View>
              <View style={styles.updateActions}>
                <Pressable style={[styles.updateBtn, styles.updateBtnPrimary]} onPress={toggleDiag}>
                  <Text style={styles.updateBtnTextPrimary}>
                    {diagOpen ? t('settings.diagHide') : t('settings.diagShow')}
                  </Text>
                </Pressable>
                <Pressable style={[styles.updateBtn, styles.updateBtnSecondary]} onPress={() => { void copyDiag(); }}>
                  <Text style={styles.updateBtnTextSecondary}>
                    {diagCopied ? t('settings.diagCopied') : t('settings.diagCopy')}
                  </Text>
                </Pressable>
                <Pressable style={[styles.updateBtn, styles.updateBtnSecondary]} onPress={() => { void clearDiag(); }}>
                  <Text style={styles.updateBtnTextSecondary}>{t('settings.diagClear')}</Text>
                </Pressable>
              </View>
              {diagOpen ? (
                diagLines.length === 0 ? (
                  <Text style={styles.hintText}>{t('settings.diagEmpty')}</Text>
                ) : (
                  <ScrollView style={styles.diagScroll} nestedScrollEnabled>
                    <Text style={styles.diagMono} selectable>
                      {diagLines.join('\n')}
                    </Text>
                  </ScrollView>
                )
              ) : null}
            </View>
          </View>
        </View>

        {/* About */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('settings.aboutTitle')}</Text>
          <Pressable
            style={({ pressed }) => [styles.aboutRow, pressed && styles.aboutRowPressed]}
            onPress={() => router.push('/about')}
          >
            <View style={styles.aboutLeft}>
              <MaterialIcons name="info-outline" size={18} color={colors.textSecondary} />
              <View>
                <Text style={styles.aboutLabel}>{t('settings.aboutLabel')}</Text>
                <Text style={styles.aboutDesc}>{t('settings.aboutDesc')}</Text>
              </View>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
          </Pressable>
        </View>

        <View style={styles.infoFooter}>
          <MaterialIcons name="info-outline" size={14} color={colors.textMuted} />
          <Text style={styles.infoFooterText}>{t('settings.footerInfo')}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function CustomSlider({ value, onValueChange }: { value: number; onValueChange: (v: number) => void }) {
  const steps = [0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9];
  const trackW = useRef(0);
  const startX = useRef(0);
  const lastValue = useRef(value);
  lastValue.current = value;
  const currentIndex = steps.reduce((closest, step, idx) =>
    Math.abs(step - value) < Math.abs(steps[closest] - value) ? idx : closest, 0
  );

  const applyRatio = (ratio: number) => {
    if (trackW.current <= 0) return;
    const clamped = Math.min(1, Math.max(0, ratio));
    const idx = Math.round(clamped * (steps.length - 1));
    const next = steps[idx];
    if (next !== lastValue.current) onValueChange(next);
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        startX.current = e.nativeEvent.locationX;
        applyRatio(e.nativeEvent.locationX / trackW.current);
      },
      onPanResponderMove: (_e, g) => {
        applyRatio((startX.current + g.dx) / trackW.current);
      },
    })
  ).current;

  return (
    <View
      style={sliderStyles.container}
      onLayout={(e) => { trackW.current = e.nativeEvent.layout.width; }}
      {...pan.panHandlers}
    >
      <View style={sliderStyles.track} pointerEvents="none">
        <View style={[sliderStyles.fill, { width: `${(currentIndex / (steps.length - 1)) * 100}%` }]} />
      </View>
      <View style={sliderStyles.stepsRow} pointerEvents="none">
        {steps.map((step, idx) => (
          <View
            key={step}
            style={[
              sliderStyles.stepHit,
              { left: `${(idx / (steps.length - 1)) * 100}%` },
            ]}
          >
            <View
              style={[
                sliderStyles.stepDot,
                idx === currentIndex && sliderStyles.stepDotActive,
                idx <= currentIndex && { backgroundColor: getSensitivityColor(step) },
              ]}
            />
          </View>
        ))}
      </View>
      <View
        pointerEvents="none"
        style={[sliderStyles.thumb, { left: `${(currentIndex / (steps.length - 1)) * 100}%` }]}
      >
        <View style={[sliderStyles.thumbInner, { backgroundColor: getSensitivityColor(value) }]} />
      </View>
    </View>
  );
}

function getSensitivityColor(value: number): string {
  if (value >= 0.8) return colors.aiHighConfidence;
  if (value >= 0.6) return colors.aiDetection;
  return colors.signalActive;
}

const sliderStyles = StyleSheet.create({
  container: { height: 40, justifyContent: 'center', position: 'relative' },
  track: { height: 4, backgroundColor: colors.surfaceElevated, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.accentPrimary, borderRadius: 2 },
  stepsRow: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' },
  stepHit: { position: 'absolute', width: 20, height: 40, marginLeft: -10, alignItems: 'center', justifyContent: 'center' },
  stepDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.surfaceBorder },
  stepDotActive: { width: 8, height: 8, borderRadius: 4 },
  thumb: { position: 'absolute', width: 24, height: 24, marginLeft: -12, top: 8, alignItems: 'center', justifyContent: 'center' },
  thumbInner: {
    width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: colors.background,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3, elevation: 4,
  },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder,
  },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: '700', flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xxl },
  section: { gap: spacing.sm },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: spacing.xs },
  sectionTitle: {
    color: colors.textSecondary, fontSize: 11, fontWeight: '700',
    letterSpacing: 1.2, paddingLeft: spacing.xs,
  },
  engineBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1, borderColor: colors.accentPrimary,
    backgroundColor: 'rgba(88,166,255,0.12)',
  },
  engineBadgeText: { color: colors.accentPrimary, fontSize: 8, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 0.5 },
  sectionCard: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg, borderWidth: 1,
    borderColor: colors.surfaceBorder, overflow: 'hidden',
  },
  divider: { height: 1, backgroundColor: colors.surfaceBorder, marginHorizontal: spacing.md },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.md, paddingVertical: 14,
  },
  linkRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.md, paddingVertical: 12,
  },
  rowPressed: { opacity: 0.7, backgroundColor: colors.surfaceElevated },
  toggleInfo: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, flex: 1, marginRight: spacing.sm,
  },
  toggleTexts: { flex: 1 },
  toggleLabel: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  toggleDescription: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  settingBlock: { padding: spacing.md, gap: spacing.sm + 2 },
  settingHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  settingLabel: { color: colors.textPrimary, fontSize: 14, fontWeight: '600', flex: 1 },
  settingValueSmall: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace', fontWeight: '600' },
  modelInfoBlock: { padding: spacing.md, gap: 6 },
  miRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600', minWidth: 70 },
  miValue: { color: colors.textPrimary, fontSize: 11, fontFamily: 'monospace', flex: 1 },
  chipRow: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    flex: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: 'transparent', alignItems: 'center',
  },
  chipActive: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88, 166, 255, 0.08)' },
  chipText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600', fontFamily: 'monospace' },
  chipTextActive: { color: colors.accentPrimary },
  hintText: { color: colors.textMuted, fontSize: 11, lineHeight: 16, paddingLeft: 2 },
  sliderContainer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sliderTrackOuter: { flex: 1 },
  sliderEdge: { color: colors.textMuted, fontSize: 10, fontWeight: '600', width: 36 },
  thresholdPreview: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.surfaceElevated, borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.sm,
  },
  thresholdLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '500' },
  thresholdValue: { fontSize: 16, fontWeight: '700', fontFamily: 'monospace' },
  sensitivityBar: { flexDirection: 'row', gap: 2, height: 8 },
  sensitivitySegment: { flex: 1, borderRadius: 2 },
  formatRow: { flexDirection: 'row', gap: spacing.sm + 4 },
  formatCard: {
    flex: 1, alignItems: 'center', gap: 6, paddingVertical: spacing.md, paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md, backgroundColor: colors.surfaceElevated,
    borderWidth: 1.5, borderColor: 'transparent',
  },
  formatCardActive: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88, 166, 255, 0.06)' },
  formatName: { color: colors.textSecondary, fontSize: 15, fontWeight: '700' },
  formatNameActive: { color: colors.accentPrimary },
  formatDesc: { color: colors.textMuted, fontSize: 10, textAlign: 'center', lineHeight: 14 },
  infoFooter: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.xs, paddingVertical: spacing.sm,
  },
  infoFooterText: { color: colors.textMuted, fontSize: 11 },
  aboutRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.surface, borderRadius: borderRadius.lg, borderWidth: 1,
    borderColor: colors.surfaceBorder, paddingHorizontal: spacing.md, paddingVertical: 14,
  },
  aboutRowPressed: { opacity: 0.8 },
  aboutLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 },
  aboutLabel: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  aboutDesc: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  langRow: { flexDirection: 'row', gap: spacing.sm + 4 },
  langCard: {
    flex: 1, alignItems: 'center', gap: 6, paddingVertical: spacing.md, paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md, backgroundColor: colors.surfaceElevated,
    borderWidth: 1.5, borderColor: 'transparent', position: 'relative',
  },
  langCardActive: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88, 166, 255, 0.06)' },
  langFlag: {
    color: colors.textMuted, fontSize: 18, fontWeight: '800', fontFamily: 'monospace', letterSpacing: 1,
  },
  langFlagActive: { color: colors.accentPrimary },
  langName: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  langNameActive: { color: colors.textPrimary },
  langCheck: { position: 'absolute', top: 8, right: 8 },
  guideCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    borderWidth: 1, borderColor: 'rgba(240,208,48,0.35)',
    paddingHorizontal: spacing.md, paddingVertical: 12,
  },
  guideIcon: {
    width: 36, height: 36, borderRadius: 8,
    backgroundColor: 'rgba(240,208,48,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(240,208,48,0.35)',
  },
  guideContent: { flex: 1, gap: 3 },
  guideTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  guideDesc: { color: colors.textSecondary, fontSize: 10 },
  guideTags: { flexDirection: 'row', gap: 4, marginTop: 2 },
  guideTag: {
    paddingHorizontal: 5, paddingVertical: 1,
    borderRadius: 3, backgroundColor: colors.surfaceElevated,
  },
  guideTagText: { color: '#F0D030', fontSize: 8, fontWeight: '800', fontFamily: 'monospace' },
  photoSensRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  photoSensChip: {
    flex: 1, minWidth: 42, paddingVertical: 8, paddingHorizontal: 4,
    borderRadius: 4, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: 'transparent', alignItems: 'center',
  },
  photoSensChipActive: { backgroundColor: '#A371F7', borderColor: '#A371F7' },
  photoSensChipText: { color: colors.textPrimary, fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  trainingDataBox: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 4, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  trainingDataText: { color: colors.textSecondary, fontSize: 11, fontFamily: 'monospace' },
  resetModelBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, marginHorizontal: spacing.md, marginVertical: 10,
    paddingVertical: 10, borderRadius: 6,
    backgroundColor: 'rgba(248,81,73,0.12)',
    borderWidth: 1, borderColor: 'rgba(248,81,73,0.4)',
  },
  resetModelBtnText: { color: '#F85149', fontSize: 12, fontWeight: '700' },
  updateBanner: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: 'rgba(63, 185, 80, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.35)',
    gap: spacing.sm,
  },
  updateBannerTitle: {
    color: colors.signalActive,
    fontSize: 15,
    fontWeight: '700',
  },
  updateBannerText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  updateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  updateBtn: {
    flex: 1,
    minWidth: 150,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  updateBtnPrimary: {
    backgroundColor: colors.signalActive,
    borderColor: colors.signalActive,
  },
  updateBtnSecondary: {
    backgroundColor: 'transparent',
    borderColor: colors.surfaceBorder,
  },
  updateBtnTextPrimary: {
    color: '#0D1117',
    fontSize: 14,
    fontWeight: '700',
  },
  updateBtnTextSecondary: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  updateStatusOk: {
    color: colors.signalActive,
    fontSize: 13,
  },
  updateStatusFail: {
    color: colors.aiDetection,
    fontSize: 13,
  },
  diagScroll: {
    maxHeight: 240,
  },
  diagMono: {
    color: colors.textSecondary,
    fontSize: 10,
    fontFamily: 'monospace',
    lineHeight: 14,
  },
});
