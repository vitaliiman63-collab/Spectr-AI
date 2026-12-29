import AsyncStorage from '@react-native-async-storage/async-storage';

// Кольцевой журнал диагностики: помогает видеть, что и как работает в приложении,
// без сборок с выводом на экран. Всё локально, ничего не отправляется.
const KEY = '@spectrai_diag_log';
const MAX_LINES = 200;

type DiagLevel = 'info' | 'error';
interface DiagEntry {
  t: number;
  mod: string;
  lvl: DiagLevel;
  msg: string;
}

let buffer: DiagEntry[] = [];
let loadPromise: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function load(): Promise<void> {
  if (!loadPromise) {
    loadPromise = AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) {
          try {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) buffer = arr.slice(-MAX_LINES);
          } catch {
            // повреждённый журнал не должен ломать приложение
          }
        }
      })
      .catch(() => {});
  }
  return loadPromise;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    AsyncStorage.setItem(KEY, JSON.stringify(buffer)).catch(() => {});
  }, 2000);
}

export function diagLog(module: string, msg: string, level: DiagLevel = 'info') {
  void load();
  buffer.push({ t: Date.now(), mod: module, lvl: level, msg });
  if (buffer.length > MAX_LINES) buffer = buffer.slice(-MAX_LINES);
  scheduleSave();
}

export async function getDiagLines(count = 40): Promise<string[]> {
  await load();
  return buffer.slice(-count).map((e) => {
    const d = new Date(e.t);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss} [${e.mod}] ${e.msg}`;
  });
}

export async function clearDiagLog(): Promise<void> {
  await load();
  buffer = [];
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
