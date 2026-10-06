import React from 'react';
import { i18n } from '@shenbi/i18n';

function subscribe(listener: () => void) {
  i18n.on('languageChanged', listener);
  return () => i18n.off('languageChanged', listener);
}

function currentLocale() {
  return i18n.resolvedLanguage ?? i18n.language;
}

// Use real registered resources and locale so the test wrapper cannot conceal stale text.
export function useTranslation(namespace?: string | string[]) {
  const locale = React.useSyncExternalStore(subscribe, currentLocale, currentLocale);
  const namespaceKey = Array.isArray(namespace) ? namespace.join('\u0000') : (namespace ?? '');
  const t = React.useCallback(
    (key: string, options?: string | Record<string, unknown>) =>
      i18n.t(key, {
        ...(namespace ? { ns: namespace } : {}),
        ...(typeof options === 'string' ? { defaultValue: options } : options),
      }),
    [namespaceKey, locale],
  );
  return { t, i18n, ready: true };
}

export function Trans({
  children,
  defaults,
  i18nKey,
}: {
  children?: React.ReactNode;
  defaults?: React.ReactNode;
  i18nKey?: React.ReactNode;
}) {
  return <>{children ?? defaults ?? i18nKey ?? null}</>;
}

export const initReactI18next = { type: '3rdParty', init: () => undefined };

export function I18nextProvider({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}
