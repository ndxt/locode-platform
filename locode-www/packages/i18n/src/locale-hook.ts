import { useSyncExternalStore } from 'react';
import i18n from './instance';
import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from './types';

function subscribe(onChange: () => void): () => void {
  i18n.on('languageChanged', onChange);
  return () => i18n.off('languageChanged', onChange);
}

function getSnapshot(): SupportedLocale {
  return isSupportedLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
}

export function useCurrentLocale(): SupportedLocale {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_LOCALE);
}
