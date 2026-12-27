import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Автообновление SpectrAI: каждая сборка GitHub Actions публикуется как релиз
// build-<номер>, приложение сверяет номер со своей сборкой и предлагает APK.

const REPO = 'vitaliiman63-collab/onspace-9b0d8m-32687';
const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${REPO}/releases`;
const STORE_KEY = '@spectrai_update_state';

export interface UpdateInfo {
  status: 'up-to-date' | 'available' | 'no-build-info' | 'unknown';
  installedBuild: number | null;
  latestBuild: number | null;
  apkUrl: string | null;
  releaseUrl: string;
  notes: string | null;
}

export interface StoredUpdateState {
  checkedAt: number;
  result: UpdateInfo;
}

export function getInstalledBuild(): number | null {
  const raw = typeof process !== 'undefined' && process.env ? process.env.EXPO_PUBLIC_BUILD_NUMBER : undefined;
  const n = typeof raw === 'string' ? parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? n : null;
}

export async function readStoredUpdate(): Promise<StoredUpdateState | null> {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.checkedAt === 'number' && parsed.result) return parsed;
    return null;
  } catch {
    return null;
  }
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const installedBuild = getInstalledBuild();
  if (installedBuild === null) {
    return { status: 'no-build-info', installedBuild: null, latestBuild: null, apkUrl: null, releaseUrl: RELEASES_PAGE, notes: null };
  }
  if (Platform.OS === 'web') {
    return { status: 'up-to-date', installedBuild, latestBuild: installedBuild, apkUrl: null, releaseUrl: RELEASES_PAGE, notes: null };
  }
  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) {
      return { status: 'unknown', installedBuild, latestBuild: null, apkUrl: null, releaseUrl: RELEASES_PAGE, notes: null };
    }
    const data: any = await res.json();
    const tag = String(data.tag_name || '');
    const m = /^build-(\d+)$/.exec(tag);
    if (!m) {
      return { status: 'unknown', installedBuild, latestBuild: null, apkUrl: null, releaseUrl: RELEASES_PAGE, notes: null };
    }
    const latestBuild = parseInt(m[1], 10);
    const releaseUrl = typeof data.html_url === 'string' && data.html_url ? data.html_url : RELEASES_PAGE;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apk = assets.find(
      (a: any) => a && typeof a.browser_download_url === 'string' && /\.apk$/i.test(String(a.name || ''))
    );
    const apkUrl = apk ? String(apk.browser_download_url) : null;
    if (latestBuild > installedBuild && apkUrl) {
      return {
        status: 'available',
        installedBuild,
        latestBuild,
        apkUrl,
        releaseUrl,
        notes: typeof data.body === 'string' ? data.body : null,
      };
    }
    return { status: 'up-to-date', installedBuild, latestBuild, apkUrl, releaseUrl, notes: null };
  } catch {
    return { status: 'unknown', installedBuild, latestBuild: null, apkUrl: null, releaseUrl: RELEASES_PAGE, notes: null };
  }
}

export async function fetchAndStoreUpdate(): Promise<UpdateInfo> {
  const result = await checkForUpdate();
  const state: StoredUpdateState = { checkedAt: Date.now(), result };
  try {
    await AsyncStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // кэш проверки не критичен
  }
  return result;
}

// Тихая автопроверка: возвращает результат только если кэш устарел (не чаще maxAgeMs)
export async function autoCheckUpdate(maxAgeMs: number): Promise<UpdateInfo | null> {
  const stored = await readStoredUpdate();
  if (stored && Date.now() - stored.checkedAt < maxAgeMs) return null;
  return fetchAndStoreUpdate();
}

export async function openUpdateApk(apkUrl: string): Promise<boolean> {
  try {
    await Linking.openURL(apkUrl);
    return true;
  } catch {
    return false;
  }
}

export async function openReleasePage(url?: string): Promise<boolean> {
  try {
    await Linking.openURL(url || RELEASES_PAGE);
    return true;
  } catch {
    return false;
  }
}
