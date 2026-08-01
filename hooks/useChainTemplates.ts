import { useEffect, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BuiltinChainTemplate, BUILTIN_CHAIN_TEMPLATES, ChainCategory } from './useTimeline';

const USER_TEMPLATES_KEY = '@spectrai_user_chain_templates';

let currentUserTemplates: BuiltinChainTemplate[] = [];
let hasInitialized = false;
const listeners = new Set<(templates: BuiltinChainTemplate[]) => void>();

const notifyListeners = () => {
  listeners.forEach((fn) => fn([...currentUserTemplates]));
};

const persist = () => {
  AsyncStorage.setItem(USER_TEMPLATES_KEY, JSON.stringify(currentUserTemplates)).catch(() => {});
};

const initializeOnce = () => {
  if (hasInitialized) return;
  hasInitialized = true;
  AsyncStorage.getItem(USER_TEMPLATES_KEY)
    .then((data) => {
      if (!data) return;
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          currentUserTemplates = parsed.filter(
            (t: any) => t && t.id && t.nameKey && Array.isArray(t.effects)
          );
          notifyListeners();
        }
      } catch {}
    })
    .catch(() => {});
};

initializeOnce();

export interface UserChainTemplate extends BuiltinChainTemplate {
  isUser?: boolean;
  customName?: string;
}

export function useChainTemplates() {
  const [userTemplates, setUserTemplates] = useState<BuiltinChainTemplate[]>(currentUserTemplates);

  useEffect(() => {
    const listener = (t: BuiltinChainTemplate[]) => setUserTemplates(t);
    listeners.add(listener);
    initializeOnce();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const saveTemplate = useCallback((template: BuiltinChainTemplate) => {
    const existing = currentUserTemplates.findIndex((t) => t.id === template.id);
    if (existing >= 0) {
      currentUserTemplates = currentUserTemplates.map((t, i) => (i === existing ? template : t));
    } else {
      currentUserTemplates = [template, ...currentUserTemplates];
    }
    persist();
    notifyListeners();
  }, []);

  const deleteTemplate = useCallback((id: string) => {
    currentUserTemplates = currentUserTemplates.filter((t) => t.id !== id);
    persist();
    notifyListeners();
  }, []);

  const getTemplate = useCallback((id: string): BuiltinChainTemplate | undefined => {
    return (
      BUILTIN_CHAIN_TEMPLATES.find((t) => t.id === id) || currentUserTemplates.find((t) => t.id === id)
    );
  }, []);

  const duplicateTemplate = useCallback((id: string): BuiltinChainTemplate | null => {
    const src =
      BUILTIN_CHAIN_TEMPLATES.find((t) => t.id === id) ||
      currentUserTemplates.find((t) => t.id === id);
    if (!src) return null;
    const isBuiltin = BUILTIN_CHAIN_TEMPLATES.some((t) => t.id === id);
    const displayName = isBuiltin
      ? `${src.nameKey.split('.').pop() || 'Template'} (copy)`
      : `${src.nameKey} (copy)`;
    const copy: BuiltinChainTemplate = {
      id: `user_tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      nameKey: displayName,
      descKey: `Copy · ${src.effects.length} effects`,
      category: src.category,
      icon: src.icon,
      effects: src.effects.map((e) => ({ ...e })),
    };
    currentUserTemplates = [copy, ...currentUserTemplates];
    persist();
    notifyListeners();
    return copy;
  }, []);

  const allTemplates: BuiltinChainTemplate[] = [...BUILTIN_CHAIN_TEMPLATES, ...userTemplates];

  return {
    userTemplates,
    allTemplates,
    saveTemplate,
    deleteTemplate,
    getTemplate,
    duplicateTemplate,
  };
}

export function createUserTemplate(
  name: string,
  category: ChainCategory,
  effects: Array<{ effectId: string; intensity: number }>,
  icon: string = 'auto-awesome'
): BuiltinChainTemplate {
  const id = `user_tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    nameKey: name,
    descKey: `User template · ${effects.length} effects`,
    category,
    icon,
    effects,
  };
}
