import { useContext, useCallback } from 'react';
import { LanguageContext } from '@/contexts/LanguageContext';
import { translate, Language } from '@/services/i18n';

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      return translate(ctx.language, key, params);
    },
    [ctx.language]
  );

  return {
    language: ctx.language,
    setLanguage: ctx.setLanguage,
    loaded: ctx.loaded,
    t,
  };
}

export type { Language };
