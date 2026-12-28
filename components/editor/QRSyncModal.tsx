import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, TextInput, Platform } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { SelectionPreset } from '@/hooks/useTimeline';
import { useLanguage } from '@/hooks/useLanguage';

interface Props {
  visible: boolean;
  onClose: () => void;
  presets: SelectionPreset[];
  onImport: (preset: SelectionPreset) => void;
  onInvalid: () => void;
}

const QR_SIZE = 210;
const IS_WEB = Platform.OS === 'web';
const SCANNER_ELEMENT_ID = 'qr-scanner-region';
const BATCH_INTERVAL_MS = 4000;

type ShowMode = 'single' | 'batch';

export function QRSyncModal({ visible, onClose, presets, onImport, onInvalid }: Props) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'show' | 'scan'>('show');
  const [showMode, setShowMode] = useState<ShowMode>('single');
  const [autoScroll, setAutoScroll] = useState(true);
  const [presetIdx, setPresetIdx] = useState(0);
  const [importText, setImportText] = useState('');
  const [copied, setCopied] = useState(false);
  const [scanActive, setScanActive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const scannerRef = useRef<any>(null);
  const mountedRef = useRef(true);
  const batchTimerRef = useRef<any>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (visible) {
      setTab('show');
      setShowMode('single');
      setAutoScroll(true);
      setPresetIdx(0);
      setImportText('');
      setCopied(false);
      setScanError(null);
    } else {
      stopScanner();
      stopBatchTimer();
    }
  }, [visible]);

  useEffect(() => {
    if (presetIdx >= presets.length && presets.length > 0) setPresetIdx(0);
  }, [presets.length, presetIdx]);

  // Batch auto-scroll timer
  useEffect(() => {
    stopBatchTimer();
    if (visible && tab === 'show' && showMode === 'batch' && autoScroll && presets.length > 1) {
      batchTimerRef.current = setInterval(() => {
        setPresetIdx((i) => (i + 1) % presets.length);
      }, BATCH_INTERVAL_MS);
    }
    return () => stopBatchTimer();
  }, [visible, tab, showMode, autoScroll, presets.length]);

  const stopBatchTimer = () => {
    if (batchTimerRef.current) {
      clearInterval(batchTimerRef.current);
      batchTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!scanActive || !IS_WEB) return;
    let mounted = true;
    const timer = setTimeout(async () => {
      try {
        const html5QrCodeMod = require('html5-qrcode');
        const Html5Qrcode = html5QrCodeMod.Html5Qrcode;
        if (!mounted) return;
        const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (decodedText: string) => {
            if (!mounted) return;
            handleImportText(decodedText);
          },
          () => {}
        );
      } catch (e) {
        if (mounted && mountedRef.current) {
          setScanError(t('editor.qrScanErrorMsg'));
          setScanActive(false);
        }
      }
    }, 200);
    return () => {
      mounted = false;
      clearTimeout(timer);
      stopScanner();
    };
  }, [scanActive]);

  const stopScanner = () => {
    if (scannerRef.current) {
      try {
        scannerRef.current.stop().then(() => {
          try { scannerRef.current?.clear(); } catch {}
        }).catch(() => {});
      } catch {}
      scannerRef.current = null;
    }
    if (mountedRef.current) setScanActive(false);
  };

  const handleImportText = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || !parsed.id || !parsed.name || !Array.isArray(parsed.regions) || parsed.regions.length === 0) {
        throw new Error('Invalid');
      }
      const ok = parsed.regions.every(
        (r: any) => r && r.id && typeof r.startPercent === 'number' && typeof r.endPercent === 'number'
      );
      if (!ok) throw new Error('Invalid');
      stopScanner();
      onImport(parsed as SelectionPreset);
      setImportText('');
      onClose();
    } catch {
      onInvalid();
    }
  };

  const currentPreset = presets[presetIdx];
  const qrValue = currentPreset ? JSON.stringify(currentPreset) : '';

  const copyPayload = async () => {
    if (!qrValue) return;
    try {
      await Clipboard.setStringAsync(qrValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const pasteFromClipboard = async () => {
    try {
      const content = await Clipboard.getStringAsync();
      if (content) setImportText(content);
    } catch {}
  };

  const nextPreset = () => setPresetIdx((i) => (i + 1) % Math.max(1, presets.length));
  const prevPreset = () => setPresetIdx((i) => (i - 1 + Math.max(1, presets.length)) % Math.max(1, presets.length));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <MaterialIcons name="qr-code-2" size={18} color={colors.accentPrimary} />
            <Text style={styles.title}>{t('editor.qrSyncTitle')}</Text>
            <Pressable onPress={onClose} hitSlop={6}>
              <MaterialIcons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            <Pressable
              style={[styles.tab, tab === 'show' && styles.tabActive]}
              onPress={() => {
                setTab('show');
                stopScanner();
              }}
            >
              <MaterialIcons name="qr-code" size={14} color={tab === 'show' ? colors.accentPrimary : colors.textSecondary} />
              <Text style={[styles.tabText, tab === 'show' && styles.tabTextActive]}>{t('editor.qrGenerateTab')}</Text>
            </Pressable>
            <Pressable style={[styles.tab, tab === 'scan' && styles.tabActive]} onPress={() => setTab('scan')}>
              <MaterialIcons
                name={IS_WEB ? 'photo-camera' : 'content-paste'}
                size={14}
                color={tab === 'scan' ? colors.accentPrimary : colors.textSecondary}
              />
              <Text style={[styles.tabText, tab === 'scan' && styles.tabTextActive]}>{t('editor.qrScanTab')}</Text>
            </Pressable>
          </View>

          {tab === 'show' ? (
            <View style={styles.showSection}>
              {presets.length === 0 ? (
                <View style={styles.emptyState}>
                  <MaterialIcons name="bookmark-border" size={44} color={colors.textMuted} />
                  <Text style={styles.emptyText}>{t('editor.qrNoPresetsMsg')}</Text>
                </View>
              ) : (
                <>
                  {/* Mode toggle (single vs batch) */}
                  {presets.length > 1 ? (
                    <View style={styles.modeToggle}>
                      <Pressable
                        style={[styles.modeChip, showMode === 'single' && styles.modeChipActive]}
                        onPress={() => setShowMode('single')}
                      >
                        <MaterialIcons name="crop-portrait" size={12} color={showMode === 'single' ? colors.background : colors.textSecondary} />
                        <Text style={[styles.modeChipText, showMode === 'single' && styles.modeChipTextActive]}>
                          {t('editor.singleModeBtn')}
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[styles.modeChip, showMode === 'batch' && styles.modeChipActive]}
                        onPress={() => setShowMode('batch')}
                      >
                        <MaterialIcons name="dynamic-feed" size={12} color={showMode === 'batch' ? colors.background : colors.textSecondary} />
                        <Text style={[styles.modeChipText, showMode === 'batch' && styles.modeChipTextActive]}>
                          {t('editor.batchModeBtn')} ({presets.length})
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {currentPreset ? (
                    <>
                      <View style={styles.qrContainer}>
                        <QRCode
                          value={qrValue}
                          size={QR_SIZE}
                          color="#000000"
                          backgroundColor="#FFFFFF"
                          ecl="M"
                        />
                      </View>
                      <View style={styles.localBadge}>
                        <MaterialIcons name="verified" size={10} color={colors.signalActive} />
                        <Text style={styles.localBadgeText}>{t('editor.qrLocalGenLabel')}</Text>
                      </View>
                      <Text style={styles.presetName} numberOfLines={1}>{currentPreset.name}</Text>
                      <Text style={styles.presetInfo}>
                        {currentPreset.regions.length} · {currentPreset.category}
                      </Text>
                    </>
                  ) : null}

                  {showMode === 'batch' && presets.length > 1 ? (
                    <View style={styles.batchControls}>
                      <View style={styles.progressBar}>
                        <View style={[styles.progressFill, { width: `${((presetIdx + 1) / presets.length) * 100}%` }]} />
                      </View>
                      <View style={styles.batchInfoRow}>
                        <Text style={styles.batchProgressText}>
                          {t('editor.batchProgress', { current: presetIdx + 1, total: presets.length })}
                        </Text>
                        <Pressable
                          style={[styles.autoBtn, autoScroll && styles.autoBtnActive]}
                          onPress={() => setAutoScroll(!autoScroll)}
                        >
                          <MaterialIcons
                            name={autoScroll ? 'play-circle' : 'pause-circle'}
                            size={13}
                            color={autoScroll ? colors.signalActive : colors.textSecondary}
                          />
                          <Text style={[styles.autoBtnText, autoScroll && { color: colors.signalActive }]}>
                            {autoScroll ? t('editor.autoScrollOn') : t('editor.autoScrollOff')}
                          </Text>
                        </Pressable>
                      </View>
                      <View style={styles.presetNav}>
                        <Pressable style={styles.navBtn} onPress={prevPreset} hitSlop={6}>
                          <MaterialIcons name="chevron-left" size={22} color={colors.textPrimary} />
                        </Pressable>
                        <Text style={styles.batchScanHint}>{t('editor.batchScanHint')}</Text>
                        <Pressable style={styles.navBtn} onPress={nextPreset} hitSlop={6}>
                          <MaterialIcons name="chevron-right" size={22} color={colors.textPrimary} />
                        </Pressable>
                      </View>
                    </View>
                  ) : presets.length > 1 ? (
                    <View style={styles.presetNav}>
                      <Pressable style={styles.navBtn} onPress={prevPreset} hitSlop={6}>
                        <MaterialIcons name="chevron-left" size={22} color={colors.textPrimary} />
                      </Pressable>
                      <Text style={styles.presetCounter}>
                        {t('editor.qrPresetCounter', { current: presetIdx + 1, total: presets.length })}
                      </Text>
                      <Pressable style={styles.navBtn} onPress={nextPreset} hitSlop={6}>
                        <MaterialIcons name="chevron-right" size={22} color={colors.textPrimary} />
                      </Pressable>
                    </View>
                  ) : null}

                  <Text style={styles.hint}>{t('editor.qrHint')}</Text>
                  <Pressable style={styles.copyBtn} onPress={copyPayload}>
                    <MaterialIcons
                      name={copied ? 'check' : 'content-copy'}
                      size={14}
                      color={copied ? colors.signalActive : colors.accentPrimary}
                    />
                    <Text style={[styles.copyBtnText, copied && { color: colors.signalActive }]}>
                      {copied ? 'Copied' : 'Copy JSON'}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          ) : (
            <View style={styles.scanSection}>
              {IS_WEB ? (
                <>
                  {scanActive ? (
                    <>
                      <Text style={styles.scanHint}>{t('editor.qrScanActiveHint')}</Text>
                      <View nativeID={SCANNER_ELEMENT_ID} style={styles.scannerBox as any} />
                      <Pressable style={styles.stopScanBtn} onPress={stopScanner}>
                        <MaterialIcons name="stop" size={14} color={colors.background} />
                        <Text style={styles.stopScanText}>{t('editor.qrScanStopBtn')}</Text>
                      </Pressable>
                    </>
                  ) : (
                    <View style={styles.scanStartArea}>
                      <MaterialIcons name="photo-camera" size={48} color={colors.textMuted} />
                      <Text style={styles.scanHint}>{t('editor.qrScanHint')}</Text>
                      {scanError ? (
                        <Text style={styles.errorText}>{scanError}</Text>
                      ) : null}
                      <Pressable style={styles.startScanBtn} onPress={() => { setScanError(null); setScanActive(true); }}>
                        <MaterialIcons name="play-arrow" size={16} color={colors.background} />
                        <Text style={styles.startScanText}>{t('editor.qrScanStartBtn')}</Text>
                      </Pressable>
                    </View>
                  )}
                  <View style={styles.divider} />
                </>
              ) : null}
              <Text style={styles.scanHint}>{IS_WEB ? t('editor.qrPasteOrLabel') : t('editor.qrScanHint')}</Text>
              <TextInput
                style={styles.pasteInput}
                value={importText}
                onChangeText={setImportText}
                placeholder='{"id":"...","name":"...","regions":[...]}'
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
              />
              <View style={styles.scanActions}>
                <Pressable style={styles.pasteBtn} onPress={pasteFromClipboard}>
                  <MaterialIcons name="content-paste" size={14} color={colors.accentPrimary} />
                  <Text style={styles.pasteBtnText}>{t('editor.qrPasteBtn')}</Text>
                </Pressable>
                <Pressable
                  style={[styles.importBtn, importText.trim().length === 0 && styles.importBtnDisabled]}
                  onPress={() => handleImportText(importText)}
                  disabled={importText.trim().length === 0}
                >
                  <MaterialIcons
                    name="check"
                    size={14}
                    color={importText.trim().length === 0 ? colors.textMuted : colors.background}
                  />
                  <Text style={[styles.importBtnText, importText.trim().length === 0 && { color: colors.textMuted }]}>
                    Import
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  card: { width: '100%', maxWidth: 400, backgroundColor: colors.surface, borderRadius: borderRadius.lg, borderWidth: 1, borderColor: colors.surfaceBorder, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4, borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder },
  title: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', flex: 1 },
  tabs: { flexDirection: 'row', padding: 4, gap: 4, backgroundColor: colors.background },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: borderRadius.sm },
  tabActive: { backgroundColor: colors.surfaceElevated },
  tabText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: colors.accentPrimary },
  showSection: { padding: spacing.md, alignItems: 'center', gap: 8 },
  modeToggle: { flexDirection: 'row', gap: 4, backgroundColor: colors.surfaceElevated, borderRadius: 12, padding: 3, marginBottom: 4 },
  modeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10,
  },
  modeChipActive: { backgroundColor: colors.accentPrimary },
  modeChipText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  modeChipTextActive: { color: colors.background },
  qrContainer: { padding: 10, backgroundColor: '#FFFFFF', borderRadius: borderRadius.md, marginTop: 4 },
  localBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(63,185,80,0.15)' },
  localBadgeText: { color: colors.signalActive, fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  presetName: { color: colors.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 2 },
  presetInfo: { color: colors.textMuted, fontSize: 11, fontFamily: 'monospace' },
  batchControls: { width: '100%', gap: 8, paddingTop: 4 },
  progressBar: {
    width: '100%', height: 4, backgroundColor: colors.surfaceElevated,
    borderRadius: 2, overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.signalActive, borderRadius: 2 },
  batchInfoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  batchProgressText: { color: colors.accentPrimary, fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  autoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 8, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  autoBtnActive: { borderColor: 'rgba(63,185,80,0.5)', backgroundColor: 'rgba(63,185,80,0.1)' },
  autoBtnText: { color: colors.textSecondary, fontSize: 9, fontWeight: '700' },
  batchScanHint: { color: colors.textMuted, fontSize: 10, textAlign: 'center', flex: 1, fontStyle: 'italic' },
  presetNav: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceElevated, borderRadius: 20, padding: 4, width: '100%', justifyContent: 'space-between' },
  navBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  presetCounter: { color: colors.accentPrimary, fontSize: 12, fontWeight: '700', fontFamily: 'monospace', flex: 1, textAlign: 'center' },
  hint: { color: colors.textMuted, fontSize: 11, textAlign: 'center', paddingHorizontal: spacing.sm, fontStyle: 'italic' },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: borderRadius.sm, borderWidth: 1, borderColor: 'rgba(88,166,255,0.4)' },
  copyBtnText: { color: colors.accentPrimary, fontSize: 11, fontWeight: '700' },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: 12 },
  emptyText: { color: colors.textSecondary, fontSize: 12, textAlign: 'center', paddingHorizontal: spacing.md },
  scanSection: { padding: spacing.md, gap: 10 },
  scanStartArea: { alignItems: 'center', gap: 10, paddingVertical: spacing.md },
  scanHint: { color: colors.textSecondary, fontSize: 12, textAlign: 'center', fontStyle: 'italic' },
  errorText: { color: colors.aiHighConfidence, fontSize: 11, textAlign: 'center' },
  scannerBox: { width: '100%', height: 260, backgroundColor: '#000', borderRadius: borderRadius.sm, overflow: 'hidden' },
  startScanBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 20, paddingVertical: 12, borderRadius: borderRadius.sm, backgroundColor: colors.accentPrimary },
  startScanText: { color: colors.background, fontSize: 13, fontWeight: '700' },
  stopScanBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: borderRadius.sm, backgroundColor: colors.aiHighConfidence },
  stopScanText: { color: colors.background, fontSize: 12, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.surfaceBorder, marginVertical: 4 },
  pasteInput: { minHeight: 100, backgroundColor: colors.background, borderRadius: borderRadius.sm, borderWidth: 1, borderColor: colors.surfaceBorder, padding: spacing.sm + 2, color: colors.textPrimary, fontSize: 12, fontFamily: 'monospace' },
  scanActions: { flexDirection: 'row', gap: 8 },
  pasteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: borderRadius.sm, borderWidth: 1, borderColor: 'rgba(88,166,255,0.4)', flex: 1 },
  pasteBtnText: { color: colors.accentPrimary, fontSize: 12, fontWeight: '700' },
  importBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: borderRadius.sm, backgroundColor: colors.accentPrimary, flex: 1 },
  importBtnDisabled: { backgroundColor: colors.surfaceElevated },
  importBtnText: { color: colors.background, fontSize: 12, fontWeight: '700' },
});
