import AsyncStorage from '@react-native-async-storage/async-storage';

// ---- План проекта: единый список шагов для блока «План проекта» в Настройках ----
// Свежая версия живёт в репо: plan.json. Приложение подтягивает её с GitHub
// (кэш-бастинг ?t= чтобы CDN не отдавал устаревшую копию) и хранит последнюю
// удачную загрузку в AsyncStorage. Если сети нет — показываем кэш, а без кэша —
// вшитую версию ниже (синхронизируется с планом при каждой сборке).

export type PlanStatus = 'done' | 'current' | 'queued';

export interface PlanStep {
  ru: string;
  en: string;
  status: PlanStatus;
}

export interface PlanSection {
  id: string;
  ru: string;
  en: string;
  steps: PlanStep[];
}

export interface PlanData {
  version: number;
  updated: string;
  sections: PlanSection[];
}

export const PLAN_FALLBACK: PlanData = {
  version: 1,
  updated: '2027-01-01T22:35:00Z',
  sections: [
    {
      id: 'photo',
      ru: 'Фото AI',
      en: 'Photo AI',
      steps: [
        { ru: 'Модели подобраны и скачаны', en: 'Models picked and downloaded', status: 'done' },
        { ru: 'Детекция лиц — UltraFace RFB-320', en: 'Face detection — UltraFace RFB-320', status: 'current' },
        { ru: 'Кнопка «Осветлить» (SCI)', en: 'Brighten button (SCI)', status: 'queued' },
        { ru: 'Убрать шум с фото (SCUNet)', en: 'Photo denoise (SCUNet)', status: 'queued' },
        { ru: 'Финальная сборка с моделями', en: 'Final build with models', status: 'queued' },
        { ru: 'Повышение чёткости (обсудим размер)', en: 'Sharpness boost (size to discuss)', status: 'queued' },
      ],
    },
    {
      id: 'audio',
      ru: 'Аудио',
      en: 'Audio',
      steps: [
        { ru: 'Тест «Нейро»-очистки звука', en: 'Test the AI audio cleanup', status: 'current' },
        { ru: 'Честный питч (сдвиг тона)', en: 'Real pitch shift', status: 'queued' },
        { ru: 'Честный 5-полосный EQ', en: 'Real 5-band equalizer', status: 'queued' },
        { ru: 'Реверб и компрессор', en: 'Reverb and compressor', status: 'queued' },
        { ru: 'Обрезка тишины', en: 'Silence trimming', status: 'queued' },
        { ru: 'Подключить частоту к записи', en: 'Wire sample rate into recording', status: 'queued' },
      ],
    },
    {
      id: 'core',
      ru: 'Общее',
      en: 'General',
      steps: [
        { ru: 'Честная волна и спектр', en: 'Honest waveform and spectrum', status: 'done' },
        { ru: 'Блок «AI движок фото» честный', en: 'Honest photo engine info', status: 'done' },
        { ru: 'План проекта в Настройках', en: 'Project plan in Settings', status: 'current' },
        { ru: 'Чистка старых сборок', en: 'Clean up old builds', status: 'queued' },
      ],
    },
  ],
};

const PLAN_CACHE_KEY = '@spectrai_plan_cache_v1';
const PLAN_URL = 'https://raw.githubusercontent.com/vitaliiman63-collab/Spectr-AI/main/plan.json';

export type PlanSource = 'fresh' | 'cache' | 'embedded';

export interface PlanLoadResult {
  plan: PlanData;
  source: PlanSource;
  ok: boolean;
}

function isValidPlan(p: any): p is PlanData {
  return (
    !!p &&
    typeof p.updated === 'string' &&
    Array.isArray(p.sections) &&
    p.sections.every(
      (s: any) =>
        typeof s?.ru === 'string' &&
        Array.isArray(s?.steps) &&
        s.steps.every(
          (st: any) =>
            typeof st?.ru === 'string' &&
            (st?.status === 'done' || st?.status === 'current' || st?.status === 'queued')
        )
    )
  );
}

// Загрузка при открытии: сначала кэш (мгновенный показ), потом тихая попытка свежего.
export async function loadCachedPlan(): Promise<{ plan: PlanData; source: PlanSource }> {
  try {
    const raw = await AsyncStorage.getItem(PLAN_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidPlan(parsed)) {
        return { plan: parsed, source: 'cache' };
      }
    }
  } catch {
    // нет кэша — вшитая версия
  }
  return { plan: PLAN_FALLBACK, source: 'embedded' };
}

export async function fetchFreshPlan(): Promise<PlanLoadResult> {
  try {
    const res = await fetch(`${PLAN_URL}?t=${Date.now()}`);
    if (!res.ok) {
      return { plan: (await loadCachedPlan()).plan, source: 'cache', ok: false };
    }
    const data = await res.json();
    if (isValidPlan(data)) {
      await AsyncStorage.setItem(PLAN_CACHE_KEY, JSON.stringify(data));
      return { plan: data, source: 'fresh', ok: true };
    }
    return { plan: (await loadCachedPlan()).plan, source: 'cache', ok: false };
  } catch {
    return { plan: (await loadCachedPlan()).plan, source: 'cache', ok: false };
  }
}
