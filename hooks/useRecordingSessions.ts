import { useEffect, useState, useCallback } from 'react';

export interface UserSession {
  id: string;
  title: string;
  date: string;
  duration: number;
  detections: number;
  maxConfidence: number;
  preset: string;
  presetColor: string;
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
}

let recordingState: RecordingState = {
  isRecording: false,
  source: null,
  startedAt: null,
  presetLabel: null,
  presetColor: null,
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

export function startRecording(source: string, presetLabel: string = 'Recording', presetColor: string = '#58A6FF') {
  if (recordingState.isRecording) return;
  recordingState = {
    isRecording: true,
    source,
    startedAt: Date.now(),
    presetLabel,
    presetColor,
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
    source: src,
    createdAt: Date.now(),
    audioUri,
  };
  userSessions = [session, ...userSessions];
  recordingState = { isRecording: false, source: null, startedAt: null, presetLabel: null, presetColor: null };
  notify();
  return session;
}

export function deleteUserSession(id: string) {
  userSessions = userSessions.filter((s) => s.id !== id);
  notify();
}

export function deleteUserSessions(ids: Set<string>) {
  userSessions = userSessions.filter((s) => !ids.has(s.id));
  notify();
}

export function useRecordingSessions() {
  const [, setTick] = useState(0);
  useEffect(() => {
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
