import { useEffect, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

// Записи пользователя переживают перезапуск приложения: храним список в AsyncStorage.
const SESSIONS_KEY = '@spectrai_user_sessions';
const MAX_PERSISTED = 200;
let sessionsLoaded = false;

async function persistUserSessions() {
  try {
    await AsyncStorage.setItem(SESSIONS_KEY, JSON.stringify(userSessions.slice(0, MAX_PERSISTED)));
  } catch {}
}

async function ensureUserSessionsLoaded() {
  if (sessionsLoaded) return;
  sessionsLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        const seen = new Set(userSessions.map((s) => s.id));
        const restored = parsed.filter((s) => s && typeof s.id === 'string' && !seen.has(s.id));
        if (restored.length) {
          userSessions = [...restored, ...userSessions];
          notify();
        }
      }
    }
  } catch {}
}

export interface UserSession {
  id: string;
  title: string;
  date: string;
  duration: number;
  detections: number;
  maxConfidence: number;
  preset: string;
  presetColor: string;
  presetKey?: string;
  source: string;
  createdAt: number;
  audioUri?: string;
}

interface RecordingState {
  isRecording: boolean;
  source: string | null;
  startedAt: number | null;
  presetLabel: string | null;
  presetColor: string | null;
  presetKey: string | null;
}

let recordingState: RecordingState = {
  isRecording: false,
  source: null,
  startedAt: null,
  presetLabel: null,
  presetColor: null,
  presetKey: null,
};
let userSessions: UserSession[] = [];
const listeners: Set<() => void> = new Set();

function notify() {
  listeners.forEach((l) => l());
}

function pad(n: number) {
  return n.toString().padStart(2, '0');
}

function formatDateTime(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function startRecording(
  source: string,
  presetLabel: string = 'Recording',
  presetColor: string = '#58A6FF',
  presetKey?: string
) {
  if (recordingState.isRecording) return;
  recordingState = {
    isRecording: true,
    source,
    startedAt: Date.now(),
    presetLabel,
    presetColor,
    presetKey: presetKey ?? null,
  };
  notify();
}

export function stopRecording(audioUri?: string): UserSession | null {
  if (!recordingState.isRecording || !recordingState.startedAt) return null;
  const durationSec = Math.max(1, Math.round((Date.now() - recordingState.startedAt) / 1000));
  const now = new Date();
  const dateStr = formatDateTime(now);
  const label = recordingState.presetLabel || 'Recording';
  const color = recordingState.presetColor || '#58A6FF';
  const src = recordingState.source || 'unknown';
  const session: UserSession = {
    id: `user_rec_${Date.now()}`,
    title: `${label} · ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    date: dateStr,
    duration: durationSec,
    detections: 0,
    maxConfidence: 0,
    preset: label,
    presetColor: color,
    ...(recordingState.presetKey ? { presetKey: recordingState.presetKey } : {}),
    source: src,
    createdAt: Date.now(),
    audioUri,
  };
  userSessions = [session, ...userSessions];
  recordingState = { isRecording: false, source: null, startedAt: null, presetLabel: null, presetColor: null, presetKey: null };
  persistUserSessions();
  notify();
  return session;
}

// Удаляем и сам файл записи с диска — записи не должны копить место вечно.
async function deleteSessionFiles(uris: (string | undefined)[]) {
  for (const uri of uris) {
    if (!uri) continue;
    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch {}
  }
}

export function deleteUserSession(id: string) {
  const removed = userSessions.filter((s) => s.id === id);
  userSessions = userSessions.filter((s) => s.id !== id);
  persistUserSessions();
  notify();
  void deleteSessionFiles(removed.map((s) => s.audioUri));
}

export function deleteUserSessions(ids: Set<string> | string[]) {
  const set = ids instanceof Set ? ids : new Set(ids);
  const removed = userSessions.filter((s) => set.has(s.id));
  userSessions = userSessions.filter((s) => !set.has(s.id));
  persistUserSessions();
  notify();
  void deleteSessionFiles(removed.map((s) => s.audioUri));
}

export function useRecordingSessions() {
  const [, setTick] = useState(0);
  useEffect(() => {
    ensureUserSessionsLoaded();
    const listener = () => setTick((t) => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    isRecording: recordingState.isRecording,
    source: recordingState.source,
    startedAt: recordingState.startedAt,
    presetLabel: recordingState.presetLabel,
    presetColor: recordingState.presetColor,
    sessions: userSessions,
    startRecording: useCallback(
      (source: string, label?: string, color?: string) => startRecording(source, label, color),
      []
    ),
    stopRecording: useCallback((audioUri?: string) => stopRecording(audioUri), []),
    deleteSession: useCallback((id: string) => deleteUserSession(id), []),
    deleteSessions: useCallback((ids: Set<string>) => deleteUserSessions(ids), []),
  };
}
