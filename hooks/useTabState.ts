import { useEffect, useState, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_PREFIX = '@spectrai_tab_state_v1_';

export interface PersistedTabState {
  regions: any[];
  zoomLevel: number;
  scrollOffset: number;
  playheadTime: number | null;
  regionEffectChains: Record<string, any>;
  activeRegionId: string | null;
  savedAt: number;
}

const EMPTY_STATE: PersistedTabState = {
  regions: [],
  zoomLevel: 1,
  scrollOffset: 0,
  playheadTime: null,
  regionEffectChains: {},
  activeRegionId: null,
  savedAt: 0,
};

export function useTabState(tabId: string | null) {
  const [state, setState] = useState<PersistedTabState | null>(null);
  const [isRestored, setIsRestored] = useState(false);
  const currentIdRef = useRef<string | null>(null);

  useEffect(() => {
    currentIdRef.current = tabId;
    setIsRestored(false);
    if (!tabId) {
      setState(null);
      return;
    }
    AsyncStorage.getItem(STORAGE_PREFIX + tabId)
      .then((data) => {
        if (currentIdRef.current !== tabId) return;
        if (!data) {
          setState({ ...EMPTY_STATE });
        } else {
          try {
            const parsed = JSON.parse(data) as PersistedTabState;
            setState({ ...EMPTY_STATE, ...parsed });
          } catch {
            setState({ ...EMPTY_STATE });
          }
        }
        setIsRestored(true);
      })
      .catch(() => {
        if (currentIdRef.current === tabId) {
          setState({ ...EMPTY_STATE });
          setIsRestored(true);
        }
      });
  }, [tabId]);

  const persist = useCallback(
    async (partial: Partial<PersistedTabState>) => {
      if (!tabId) return;
      const next: PersistedTabState = {
        ...EMPTY_STATE,
        ...(state ?? {}),
        ...partial,
        savedAt: Date.now(),
      };
      setState(next);
      try {
        await AsyncStorage.setItem(STORAGE_PREFIX + tabId, JSON.stringify(next));
      } catch {}
    },
    [tabId, state]
  );

  const clear = useCallback(async () => {
    if (!tabId) return;
    try {
      await AsyncStorage.removeItem(STORAGE_PREFIX + tabId);
    } catch {}
    setState({ ...EMPTY_STATE });
  }, [tabId]);

  return { state, isRestored, persist, clear };
}

export async function listPersistedTabs(): Promise<string[]> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    return keys
      .filter((k) => k.startsWith(STORAGE_PREFIX))
      .map((k) => k.slice(STORAGE_PREFIX.length));
  } catch {
    return [];
  }
}

export async function deletePersistedTab(tabId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_PREFIX + tabId);
  } catch {}
}
