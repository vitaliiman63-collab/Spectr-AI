import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { useServerOptional } from '@/contexts/ServerContext';

const STORAGE_KEY = '@spectrai_server_config';

// Маска ввода IPv4: только цифры и точки; каждая октета — до 3 цифр и не больше 255;
// точка проставляется автоматически после полного октета (максимум 4 октеты)
const maskIp = (raw: string): string => {
  let out = '';
  let oct = '';
  let dots = 0;
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') {
      if (oct.length >= 3) continue;
      const next = oct + ch;
      if (Number(next) > 255) continue;
      oct = next;
      out += ch;
      if (oct.length === 3 && dots < 3) {
        out += '.';
        dots += 1;
        oct = '';
      }
    } else if (ch === '.') {
      if (oct === '' || dots >= 3) continue;
      out += '.';
      dots += 1;
      oct = '';
    }
  }
  return out;
};

// Порт: только цифры, не длиннее 5 знаков, значение не больше 65535
const maskPort = (raw: string): string => {
  const v = raw.replace(/[^0-9]/g, '').slice(0, 5);
  return v.length > 0 && Number(v) > 65535 ? v.slice(0, -1) : v;
};

// Разбор IPv4 в 4 числа (или null, если формат неполный/неверный)
const parseIpParts = (v: string): number[] | null => {
  const parts = v.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    nums.push(n);
  }
  return nums;
};

const isValidIp = (v: string): boolean => parseIpParts(v) !== null;

// Маска подсети: октеты только из CIDR-набора, единицы идут подряд слева
const MASK_OCTETS = [0, 128, 192, 224, 240, 248, 252, 254, 255];
const isValidMask = (v: string): boolean => {
  const parts = parseIpParts(v);
  if (!parts) return false;
  if (parts.every((p) => p === 0)) return false;
  let seenPartial = false;
  for (const p of parts) {
    if (!MASK_OCTETS.includes(p)) return false;
    if (seenPartial && p !== 0) return false;
    if (p !== 255) seenPartial = true;
  }
  return true;
};

// Шлюз и IP должны попадать в одну подсеть по маске
const sameSubnet = (ip: string, gw: string, mask: string): boolean => {
  const a = parseIpParts(ip), b = parseIpParts(gw), m = parseIpParts(mask);
  if (!a || !b || !m) return false;
  return a.every((n, i) => (n & m[i]) === (b[i] & m[i]));
};

type ServerMode = 'local' | 'remote';

interface ServerFields {
  ip: string;
  port: string;
  mask: string;
  gateway: string;
  dns1: string;
  dns2: string;
}

interface ServerConfig extends ServerFields {
  mode: ServerMode;
  banks: { local: ServerFields; remote: ServerFields };
}

type FullTestState = 'idle' | 'ok' | 'warn' | 'fail';
type FullTestRow = {
  path: string;
  method: 'GET' | 'POST';
  state: FullTestState;
  ms: number | null;
  code: number | null;
};

const FULL_TEST_ENDPOINTS: Array<{ path: string; method: 'GET' | 'POST'; labelKey: string }> = [
  { path: '/health', method: 'GET', labelKey: 'server.epHealth' },
  { path: '/generate', method: 'POST', labelKey: 'server.epGenerate' },
  { path: '/analyze', method: 'POST', labelKey: 'server.epAnalyze' },
];

const DEFAULT_FIELDS: ServerFields = {
  ip: '192.168.1.100',
  port: '5000',
  mask: '255.255.255.0',
  gateway: '192.168.1.1',
  dns1: '8.8.8.8',
  dns2: '1.1.1.1',
};

const DEFAULT: ServerConfig = {
  mode: 'local',
  banks: { local: { ...DEFAULT_FIELDS }, remote: { ...DEFAULT_FIELDS } },
  ...DEFAULT_FIELDS,
};

export default function ServerConfigScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const server = useServerOptional();
  const [cfg, setCfg] = useState<ServerConfig>(DEFAULT);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<'unknown' | 'connected' | 'disconnected'>('unknown');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [fullTest, setFullTest] = useState<FullTestRow[]>([]);
  const [fullTesting, setFullTesting] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((data) => {
        if (data) {
          try {
            const parsed = JSON.parse(data) as any;
            const banks: ServerConfig['banks'] = {
              local: { ...DEFAULT_FIELDS },
              remote: { ...DEFAULT_FIELDS },
            };
            if (parsed && parsed.banks) {
              if (parsed.banks.local) banks.local = { ...DEFAULT_FIELDS, ...parsed.banks.local };
              if (parsed.banks.remote) banks.remote = { ...DEFAULT_FIELDS, ...parsed.banks.remote };
            } else if (parsed && parsed.ip !== undefined) {
              // старый формат (один банк): переносим в банк текущего режима
              const legacy: ServerFields = {
                ip: String(parsed.ip ?? DEFAULT_FIELDS.ip),
                port: String(parsed.port ?? DEFAULT_FIELDS.port),
                mask: String(parsed.mask ?? DEFAULT_FIELDS.mask),
                gateway: String(parsed.gateway ?? DEFAULT_FIELDS.gateway),
                dns1: String(parsed.dns1 ?? DEFAULT_FIELDS.dns1),
                dns2: String(parsed.dns2 ?? DEFAULT_FIELDS.dns2),
              };
              banks[parsed.mode === 'remote' ? 'remote' : 'local'] = legacy;
            }
            const mode: ServerMode = parsed && parsed.mode === 'remote' ? 'remote' : 'local';
            setCfg({ mode, banks, ...banks[mode] });
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const updateField = (key: keyof ServerFields, value: string) => {
    setCfg((prev) => ({
      ...prev,
      [key]: value,
      banks: { ...prev.banks, [prev.mode]: { ...prev.banks[prev.mode], [key]: value } },
    }));
    setStatus('unknown');
  };

  const switchMode = (mode: ServerMode) => {
    setCfg((prev) => {
      if (mode === prev.mode) return prev;
      return { ...prev, mode, ...prev.banks[mode] };
    });
    setStatus('unknown');
  };

  const handleTest = async () => {
    const testIssues: string[] = [];
    if (!isValidIp(cfg.ip)) testIssues.push(t('server.invalidIp'));
    if (!/^\d+$/.test(cfg.port) || Number(cfg.port) < 1 || Number(cfg.port) > 65535) testIssues.push(t('server.invalidPort'));
    if (testIssues.length > 0) {
      showAlert(t('server.validationTitle'), testIssues.join('\n'));
      return;
    }
    setTesting(true);
    setStatus('unknown');
    const start = Date.now();
    try {
      const url = `http://${cfg.ip}:${cfg.port}/health`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, { signal: controller.signal }).catch(() => null);
      clearTimeout(timeout);
      const ms = Date.now() - start;
      if (res && res.ok) {
        setStatus('connected');
        setPingMs(ms);
        showAlert(t('server.connectedTitle'), t('server.connectedMsg', { ms }));
      } else {
        setStatus('disconnected');
        setPingMs(null);
        showAlert(t('server.disconnectedTitle'), t('server.disconnectedMsg'));
      }
    } catch {
      setStatus('disconnected');
      setPingMs(null);
      showAlert(t('server.disconnectedTitle'), t('server.disconnectedMsg'));
    } finally {
      setTesting(false);
    }
  };

  const handleFullTest = async () => {
    const ftIssues: string[] = [];
    if (!isValidIp(cfg.ip)) ftIssues.push(t('server.invalidIp'));
    if (!/^\d+$/.test(cfg.port) || Number(cfg.port) < 1 || Number(cfg.port) > 65535) ftIssues.push(t('server.invalidPort'));
    if (ftIssues.length > 0) {
      showAlert(t('server.validationTitle'), ftIssues.join('\n'));
      return;
    }
    setFullTesting(true);
    try {
      const base = `http://${cfg.ip}:${cfg.port}`;
      const rows: FullTestRow[] = FULL_TEST_ENDPOINTS.map((e) => ({
        path: e.path, method: e.method, state: 'idle' as FullTestState, ms: null, code: null,
      }));
      setFullTest(rows);
      let okCount = 0;
      for (let i = 0; i < FULL_TEST_ENDPOINTS.length; i++) {
        const spec = FULL_TEST_ENDPOINTS[i];
        const t0 = Date.now();
        let code: number | null = null;
        let ms: number | null = null;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 6000);
          const init: RequestInit = { method: spec.method, signal: controller.signal };
          if (spec.method === 'POST') {
            init.headers = { 'Content-Type': 'application/json' };
            init.body = JSON.stringify(
              spec.path === '/generate'
                ? { prompt: 'ping', max_tokens: 8 }
                : { data: 'ping' }
            );
          }
          const res = await fetch(base + spec.path, init).catch(() => null);
          clearTimeout(timer);
          if (res) {
            code = res.status;
            try { await res.text(); } catch {}
          }
          ms = Date.now() - t0;
        } catch {
          ms = Date.now() - t0;
        }
        const state: FullTestState = code === null ? 'fail' : code < 400 ? 'ok' : 'warn';
        if (state === 'ok') okCount += 1;
        rows[i] = { ...rows[i], state, ms, code };
        setFullTest([...rows]);
      }
      const total = FULL_TEST_ENDPOINTS.length;
      try {
        if (okCount === total) {
          showAlert(t('server.fullTestDoneTitle'), t('server.fullTestDoneOk', { total }));
        } else {
          showAlert(t('server.fullTestDoneTitle'), t('server.fullTestDonePart', { ok: okCount, total }));
        }
      } catch {}
    } catch (err) {
      // раньше любая ошибка здесь приводила к падению приложения — теперь показываем её
      setFullTest([]);
      try {
        showAlert(t('server.fullTestDoneTitle'), String((err && (err as Error).message) || err));
      } catch {}
    } finally {
      setFullTesting(false);
    }
  };

  const handleSave = async (force = false) => {
    const fields = cfg.banks[cfg.mode];
    const issues: string[] = [];
    if (fields.ip === '') issues.push(t('server.errIpEmpty'));
    if (fields.port === '') issues.push(t('server.errPortEmpty'));
    if (fields.ip !== '' && !isValidIp(fields.ip)) issues.push(t('server.invalidIp'));
    if (fields.port !== '' && (!/^\d+$/.test(fields.port) || Number(fields.port) < 1 || Number(fields.port) > 65535))
      issues.push(t('server.invalidPort'));
    if (fields.mask !== '' && !isValidMask(fields.mask)) issues.push(t('server.invalidMask'));
    if (fields.gateway !== '' && !isValidIp(fields.gateway)) issues.push(t('server.invalidGateway'));
    for (const dns of [fields.dns1, fields.dns2]) {
      if (dns !== '' && !isValidIp(dns)) {
        issues.push(t('server.invalidDns'));
        break;
      }
    }
    if (issues.length > 0) {
      showAlert(t('server.validationTitle'), issues.join('\n'));
      return;
    }
    if (
      !force &&
      fields.ip !== '' &&
      fields.gateway !== '' &&
      fields.mask !== '' &&
      isValidIp(fields.ip) &&
      isValidIp(fields.gateway) &&
      isValidMask(fields.mask) &&
      !sameSubnet(fields.ip, fields.gateway, fields.mask)
    ) {
      showAlert(t('server.gatewayMismatchTitle'), t('server.gatewayMismatchMsg'), [
        { text: t('server.mismatchFix'), style: 'cancel', onPress: () => {} },
        { text: t('server.mismatchSaveAnyway'), onPress: () => { void handleSave(true); } },
      ]);
      return;
    }
    try {
      const payload = { mode: cfg.mode, ...cfg.banks[cfg.mode], banks: cfg.banks };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      if (server) await server.reloadConfig();
      showAlert(t('server.savedTitle'), blankConfig ? t('server.clearedMsg') : t('server.savedMsg'));
    } catch {}
  };

  const applyPreset = (preset: 'localhost' | 'lan' | 'tailscale') => {
    if (preset === 'localhost') updateField('ip', '127.0.0.1');
    else if (preset === 'lan') updateField('ip', '192.168.1.100');
    else updateField('ip', '100.100.100.100');
  };

  const statusColor =
    status === 'connected' ? colors.signalActive :
    status === 'disconnected' ? colors.aiHighConfidence :
    colors.textMuted;

  const statusText =
    status === 'connected' ? t('server.statusConnected') :
    status === 'disconnected' ? t('server.statusDisconnected') :
    t('server.statusUnknown');

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t('server.title')}</Text>
          <Text style={styles.headerSubtitle}>{t('server.subtitle')}</Text>
        </View>
        <View style={[styles.statusBadge, { borderColor: statusColor }]}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>{statusText}</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('server.modeLabel')}</Text>
          <View style={styles.modeRow}>
            <Pressable
              style={[styles.modeCard, cfg.mode === 'local' && styles.modeCardActive]}
              onPress={() => switchMode('local')}
            >
              <MaterialIcons name="computer" size={22} color={cfg.mode === 'local' ? colors.accentPrimary : colors.textSecondary} />
              <Text style={[styles.modeCardText, cfg.mode === 'local' && styles.modeCardTextActive]}>
                {t('server.modeLocal')}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modeCard, cfg.mode === 'remote' && styles.modeCardActive]}
              onPress={() => switchMode('remote')}
            >
              <MaterialIcons name="cloud" size={22} color={cfg.mode === 'remote' ? colors.accentPrimary : colors.textSecondary} />
              <Text style={[styles.modeCardText, cfg.mode === 'remote' && styles.modeCardTextActive]}>
                {t('server.modeRemote')}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>
            {cfg.mode === 'local' ? t('server.hintLocal') : t('server.hintRemote')}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('server.quickPresets')}</Text>
          <View style={styles.presetsRow}>
            <Pressable style={styles.presetBtn} onPress={() => applyPreset('localhost')}>
              <Text style={styles.presetBtnText}>{t('server.presetLocalhost')}</Text>
            </Pressable>
            <Pressable style={styles.presetBtn} onPress={() => applyPreset('lan')}>
              <Text style={styles.presetBtnText}>{t('server.presetLan')}</Text>
            </Pressable>
            <Pressable style={styles.presetBtn} onPress={() => applyPreset('tailscale')}>
              <Text style={styles.presetBtnText}>{t('server.presetTailscale')}</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.fieldPair}>
            <View style={{ flex: 2 }}>
              <Text style={styles.fieldLabel}>{t('server.ipLabel')}</Text>
              <TextInput
                style={styles.input}
                value={cfg.ip}
                maxLength={15}
                onChangeText={(v) => updateField('ip', maskIp(v))}
                placeholder={t('server.ipPlaceholder')}
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                autoCapitalize="none"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{t('server.portLabel')}</Text>
              <TextInput
                style={styles.input}
                value={cfg.port}
                maxLength={5}
                onChangeText={(v) => updateField('port', maskPort(v))}
                placeholder={t('server.portPlaceholder')}
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={styles.fieldSingle}>
            <Text style={styles.fieldLabel}>{t('server.maskLabel')}</Text>
            <TextInput
              style={styles.input}
              value={cfg.mask}
              maxLength={15}
              onChangeText={(v) => updateField('mask', maskIp(v))}
              placeholder={t('server.maskPlaceholder')}
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.fieldSingle}>
            <Text style={styles.fieldLabel}>{t('server.gatewayLabel')}</Text>
            <TextInput
              style={styles.input}
              value={cfg.gateway}
              maxLength={15}
              onChangeText={(v) => updateField('gateway', maskIp(v))}
              placeholder={t('server.gatewayPlaceholder')}
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.fieldPair}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{t('server.dns1Label')}</Text>
              <TextInput
                style={styles.input}
                value={cfg.dns1}
                maxLength={15}
                onChangeText={(v) => updateField('dns1', maskIp(v))}
                placeholder={t('server.dnsPlaceholder')}
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{t('server.dns2Label')}</Text>
              <TextInput
                style={styles.input}
                value={cfg.dns2}
                maxLength={15}
                onChangeText={(v) => updateField('dns2', maskIp(v))}
                placeholder="1.1.1.1"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
              />
            </View>
          </View>
        </View>

        <Pressable style={[styles.testBtn, testing && { opacity: 0.6 }]} onPress={handleTest} disabled={testing}>
          <MaterialIcons name={testing ? 'sync' : 'wifi-tethering'} size={18} color="#FFF" />
          <Text style={styles.testBtnText}>{testing ? t('server.testing') : t('server.testConnection')}</Text>
          {pingMs !== null && status === 'connected' ? (
            <Text style={styles.pingBadge}>{pingMs} ms</Text>
          ) : null}
        </Pressable>

        {/* Полный тест эндпоинтов */}
        <Pressable
          style={[styles.fullTestBtn, fullTesting && { opacity: 0.6 }]}
          onPress={handleFullTest}
          disabled={fullTesting}
        >
          <MaterialIcons name={fullTesting ? 'sync' : 'fact-check'} size={18} color="#FFF" />
          <Text style={styles.fullTestBtnText}>
            {fullTesting ? t('server.fullTestRunning') : t('server.fullTestBtn')}
          </Text>
        </Pressable>
        {fullTest.length > 0 ? (
          <View style={styles.fullTestCard}>
            {fullTest.map((row) => {
              const dotColor =
                row.state === 'ok' ? colors.signalActive :
                row.state === 'warn' ? '#F0D030' :
                row.state === 'fail' ? colors.aiHighConfidence :
                colors.textMuted;
              const stateText =
                row.state === 'ok' ? t('server.fullTestOk') :
                row.state === 'warn' ? t('server.fullTestWarn') :
                row.state === 'fail' ? t('server.fullTestFail') :
                '…';
              return (
                <View key={row.path} style={styles.fullTestRow}>
                  <View style={[styles.fullTestDot, { backgroundColor: dotColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fullTestLabel}>{t(row.labelKey)}</Text>
                    <Text style={styles.fullTestPath}>{row.method} {row.path}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.fullTestStatus}>{stateText}</Text>
                    <Text style={styles.fullTestMs}>
                      {row.ms !== null ? `${row.ms} ms` : '—'}{row.code !== null ? ` · ${row.code}` : ''}
                    </Text>
                  </View>
                </View>
              );
            })}
            <Text style={styles.fullTestHint}>{t('server.fullTestHint')}</Text>
          </View>
        ) : null}

        {/* Auto-reconnect toggle */}
        <View style={styles.autoReconnectRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.autoReconnectLabel}>{t('server.autoReconnectLabel')}</Text>
            <Text style={styles.autoReconnectHint}>{t('server.autoReconnectHint')}</Text>
          </View>
          <Switch
            value={autoReconnect}
            onValueChange={setAutoReconnect}
            trackColor={{ false: colors.surfaceElevated, true: `${colors.signalActive}80` }}
            thumbColor={autoReconnect ? colors.signalActive : colors.textMuted}
          />
        </View>

        {/* Real-time ping graph */}
        {server && server.pingSamples.length > 0 ? (
          <View style={styles.graphSection}>
            <View style={styles.graphHeader}>
              <Text style={styles.sectionLabel}>{t('server.pingGraphTitle')}</Text>
              {server.latency !== null ? (
                <Text style={styles.graphLatencyValue}>{server.latency} мс</Text>
              ) : null}
            </View>
            <View style={styles.graphContainer}>
              {server.pingSamples.slice(-20).map((s, idx) => {
                const maxMs = 500;
                const heightPct = s.ms !== null ? Math.min(100, (s.ms / maxMs) * 100) : 100;
                const color = !s.ok ? colors.aiHighConfidence : s.ms && s.ms > 300 ? colors.aiDetection : colors.signalActive;
                return (
                  <View key={idx} style={styles.graphBarWrap}>
                    <View style={[styles.graphBar, { height: `${Math.max(4, heightPct)}%`, backgroundColor: color }]} />
                  </View>
                );
              })}
            </View>
            <View style={styles.graphStatsRow}>
              <View style={styles.graphStat}>
                <Text style={styles.graphStatLabel}>{t('server.avgPingStat')}</Text>
                <Text style={styles.graphStatValue}>
                  {(() => {
                    const valid = server.pingSamples.filter((s) => s.ms !== null).map((s) => s.ms!);
                    if (valid.length === 0) return '—';
                    return `${Math.round(valid.reduce((a, b) => a + b, 0) / valid.length)} мс`;
                  })()}
                </Text>
              </View>
              <View style={styles.graphStat}>
                <Text style={styles.graphStatLabel}>{t('server.successRateStat')}</Text>
                <Text style={styles.graphStatValue}>
                  {(() => {
                    const ok = server.pingSamples.filter((s) => s.ok).length;
                    return `${Math.round((ok / server.pingSamples.length) * 100)}%`;
                  })()}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* Connection history */}
        {server ? (
          <View style={styles.historySection}>
            <View style={styles.graphHeader}>
              <Text style={styles.sectionLabel}>{t('server.historyTitle')}</Text>
              {server.history.length > 0 ? (
                <Pressable onPress={server.clearHistory} hitSlop={6}>
                  <Text style={styles.clearHistoryBtn}>{t('server.clearHistoryBtn')}</Text>
                </Pressable>
              ) : null}
            </View>
            {server.history.length === 0 ? (
              <Text style={styles.historyEmpty}>{t('server.historyEmpty')}</Text>
            ) : (
              <View style={styles.historyList}>
                {server.history.slice(0, 10).map((h, idx) => {
                  const time = new Date(h.at);
                  const timeStr = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}:${String(time.getSeconds()).padStart(2, '0')}`;
                  return (
                    <View key={idx} style={styles.historyItem}>
                      <View style={[styles.historyDot, { backgroundColor: h.ok ? colors.signalActive : colors.aiHighConfidence }]} />
                      <Text style={styles.historyTime}>{timeStr}</Text>
                      <Text style={styles.historyEndpoint}>{h.endpoint}</Text>
                      <Text style={[styles.historyMs, { color: h.ok ? colors.signalActive : colors.aiHighConfidence }]}>
                        {h.ms !== null ? `${h.ms} мс` : 'FAIL'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable style={styles.saveBtn} onPress={() => handleSave()}>
          <MaterialIcons name="save" size={18} color={colors.background} />
          <Text style={styles.saveBtnText}>{t('server.saveBtn')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  backBtn: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11 },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 12, borderWidth: 1,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 10, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: 100 },
  section: { gap: spacing.sm },
  sectionLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeCard: {
    flex: 1, alignItems: 'center', gap: 6,
    paddingVertical: 14, borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5, borderColor: colors.surfaceBorder,
  },
  modeCardActive: { borderColor: colors.accentPrimary, backgroundColor: 'rgba(88,166,255,0.08)' },
  modeCardText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  modeCardTextActive: { color: colors.accentPrimary },
  hint: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic' },
  presetsRow: { flexDirection: 'row', gap: 6 },
  presetBtn: {
    flex: 1, paddingVertical: 8, paddingHorizontal: 6,
    backgroundColor: colors.surfaceElevated, borderRadius: 4,
    alignItems: 'center', borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  presetBtnText: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700' },
  fieldPair: { flexDirection: 'row', gap: 8 },
  fieldSingle: { gap: 4 },
  fieldLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '600', marginBottom: 3 },
  input: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1, borderColor: colors.surfaceBorder,
    paddingHorizontal: 10, paddingVertical: 10,
    color: colors.textPrimary, fontSize: 13, fontFamily: 'monospace',
  },
  testBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 14,
    borderRadius: borderRadius.md,
    backgroundColor: colors.accentPrimary,
  },
  testBtnText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  pingBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    color: '#FFF', fontSize: 10, fontWeight: '700',
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 4, marginLeft: 4,
    fontFamily: 'monospace',
  },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1, borderTopColor: colors.surfaceBorder,
    backgroundColor: colors.surface,
  },
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 14,
    borderRadius: borderRadius.md,
    backgroundColor: colors.signalActive,
  },
  saveBtnText: { color: colors.background, fontSize: 14, fontWeight: '800' },
  autoReconnectRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.md, paddingVertical: 10,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1, borderColor: colors.surfaceBorder,
    marginTop: spacing.sm,
  },
  autoReconnectLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  autoReconnectHint: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
  graphSection: {
    backgroundColor: colors.surface, borderRadius: borderRadius.md,
    borderWidth: 1, borderColor: colors.surfaceBorder,
    padding: spacing.md, gap: 8, marginTop: spacing.sm,
  },
  graphHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  graphLatencyValue: { color: colors.signalActive, fontSize: 13, fontWeight: '800', fontFamily: 'monospace' },
  graphContainer: {
    flexDirection: 'row', alignItems: 'flex-end',
    height: 60, gap: 2,
    backgroundColor: colors.background, borderRadius: 4,
    paddingHorizontal: 4, paddingVertical: 4,
  },
  graphBarWrap: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  graphBar: { width: '100%', borderRadius: 1, minHeight: 3 },
  graphStatsRow: { flexDirection: 'row', gap: 8 },
  graphStat: {
    flex: 1, paddingVertical: 6, paddingHorizontal: 8,
    borderRadius: 4, backgroundColor: colors.surfaceElevated,
    alignItems: 'center', gap: 2,
  },
  graphStatLabel: { color: colors.textMuted, fontSize: 9, fontWeight: '600', letterSpacing: 0.5 },
  graphStatValue: { color: colors.textPrimary, fontSize: 12, fontWeight: '800', fontFamily: 'monospace' },
  historySection: {
    backgroundColor: colors.surface, borderRadius: borderRadius.md,
    borderWidth: 1, borderColor: colors.surfaceBorder,
    padding: spacing.md, gap: 8, marginTop: spacing.sm,
  },
  clearHistoryBtn: { color: colors.accentPrimary, fontSize: 10, fontWeight: '700' },
  historyEmpty: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic', textAlign: 'center', paddingVertical: 8 },
  historyList: { gap: 4 },
  historyItem: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: 3, backgroundColor: colors.surfaceElevated,
  },
  historyDot: { width: 6, height: 6, borderRadius: 3 },
  historyTime: { color: colors.textSecondary, fontSize: 10, fontFamily: 'monospace' },
  historyEndpoint: { color: colors.textPrimary, fontSize: 10, fontFamily: 'monospace', flex: 1 },
  historyMs: { fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  fullTestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(88,166,255,0.4)',
    backgroundColor: 'rgba(88,166,255,0.08)',
  },
  fullTestBtnText: { color: colors.accentPrimary, fontSize: 13, fontWeight: '700' },
  fullTestCard: {
    marginTop: 8,
    padding: 10,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    gap: 8,
  },
  fullTestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fullTestDot: { width: 10, height: 10, borderRadius: 5 },
  fullTestLabel: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  fullTestPath: { color: colors.textMuted, fontSize: 10, fontFamily: 'monospace' },
  fullTestStatus: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  fullTestMs: { color: colors.textSecondary, fontSize: 10, fontFamily: 'monospace' },
  fullTestHint: { color: colors.textMuted, fontSize: 9.5 },
});
