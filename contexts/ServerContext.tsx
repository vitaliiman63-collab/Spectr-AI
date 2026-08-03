import React, { createContext, useContext, useEffect, useState, useCallback, useRef, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@spectrai_server_config';
const PING_INTERVAL_MS = 5000;
const RECONNECT_DELAY_MS = 8000;

export interface PingSample {
  at: number;
  ms: number | null;
  ok: boolean;
}

export interface ConnHistoryEntry {
  at: number;
  ok: boolean;
  ms: number | null;
  endpoint: string;
}

interface ServerConfig {
  mode: 'local' | 'remote';
  ip: string;
  port: string;
}

interface ServerCtxValue {
  config: ServerConfig | null;
  isConnected: boolean;
  latency: number | null;
  pingSamples: PingSample[];
  history: ConnHistoryEntry[];
  pingNow: () => Promise<void>;
  sendGenerate: (prompt: string) => Promise<any>;
  sendAnalyze: (data: any) => Promise<any>;
  reloadConfig: () => Promise<void>;
  clearHistory: () => void;
}

const ServerContext = createContext<ServerCtxValue | null>(null);

export function ServerProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [pingSamples, setPingSamples] = useState<PingSample[]>([]);
  const [history, setHistory] = useState<ConnHistoryEntry[]>([]);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reloadConfig = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ip && parsed.port) {
          setConfig({
            mode: parsed.mode === 'remote' ? 'remote' : 'local',
            ip: String(parsed.ip),
            port: String(parsed.port),
          });
          return;
        }
      }
      setConfig(null);
    } catch {
      setConfig(null);
    }
  }, []);

  useEffect(() => {
    reloadConfig();
  }, [reloadConfig]);

  const pingNow = useCallback(async () => {
    if (!config) return;
    const start = Date.now();
    try {
      const url = `http://${config.ip}:${config.port}/health`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(url, { signal: controller.signal }).catch(() => null);
      clearTimeout(timeout);
      const ms = Date.now() - start;
      const ok = !!res && res.ok;
      setIsConnected(ok);
      setLatency(ok ? ms : null);
      setPingSamples((prev) => [...prev.slice(-19), { at: Date.now(), ms: ok ? ms : null, ok }]);
      setHistory((prev) => [
        { at: Date.now(), ok, ms: ok ? ms : null, endpoint: '/health' },
        ...prev,
      ].slice(0, 30));
    } catch {
      setIsConnected(false);
      setLatency(null);
      setPingSamples((prev) => [...prev.slice(-19), { at: Date.now(), ms: null, ok: false }]);
      setHistory((prev) => [
        { at: Date.now(), ok: false, ms: null, endpoint: '/health' },
        ...prev,
      ].slice(0, 30));
    }
  }, [config]);

  // Auto-ping every 5s
  useEffect(() => {
    if (!config) {
      setIsConnected(false);
      setLatency(null);
      return;
    }
    pingNow();
    const interval = setInterval(pingNow, PING_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [config, pingNow]);

  // Auto-reconnect on disconnect
  useEffect(() => {
    if (!isConnected && config) {
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      reconnectRef.current = setTimeout(() => {
        pingNow();
      }, RECONNECT_DELAY_MS);
    }
    return () => {
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
    };
  }, [isConnected, config, pingNow]);

  const sendRequest = useCallback(
    async (endpoint: string, body: any) => {
      if (!config) throw new Error('No server config');
      const start = Date.now();
      const url = `http://${config.ip}:${config.port}${endpoint}`;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        const ms = Date.now() - start;
        setLatency(ms);
        setHistory((prev) => [
          { at: Date.now(), ok: res.ok, ms, endpoint },
          ...prev,
        ].slice(0, 30));
        try {
          return await res.json();
        } catch {
          return { ok: res.ok, status: res.status };
        }
      } catch (err) {
        const ms = Date.now() - start;
        setHistory((prev) => [
          { at: Date.now(), ok: false, ms: null, endpoint },
          ...prev,
        ].slice(0, 30));
        throw err;
      }
    },
    [config]
  );

  const sendGenerate = useCallback(
    (prompt: string) => sendRequest('/generate', { prompt }),
    [sendRequest]
  );

  const sendAnalyze = useCallback(
    (data: any) => sendRequest('/analyze', data),
    [sendRequest]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    setPingSamples([]);
  }, []);

  return (
    <ServerContext.Provider
      value={{
        config,
        isConnected,
        latency,
        pingSamples,
        history,
        pingNow,
        sendGenerate,
        sendAnalyze,
        reloadConfig,
        clearHistory,
      }}
    >
      {children}
    </ServerContext.Provider>
  );
}

export function useServer() {
  const ctx = useContext(ServerContext);
  if (!ctx) throw new Error('useServer must be used within ServerProvider');
  return ctx;
}

export function useServerOptional() {
  return useContext(ServerContext);
}
