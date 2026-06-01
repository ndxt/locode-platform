import React from 'react';

interface I18nLike {
  t: (key: string, options?: Record<string, unknown>) => string;
}

let activeI18n: I18nLike | null = null;

export const initReactI18next = {
  type: '3rdParty' as const,
  init: (i18n: I18nLike) => {
    activeI18n = i18n;
  },
};

export function useTranslation(namespace?: string | string[]) {
  const defaultNamespace = Array.isArray(namespace) ? namespace[0] : namespace;
  const t = React.useCallback(
    (key: string, options?: Record<string, unknown>) =>
      activeI18n?.t(key, {
        ns: options?.ns ?? defaultNamespace,
        ...options,
      }) ?? key,
    [defaultNamespace],
  );
  return React.useMemo(
    () => ({
      t,
      i18n: activeI18n,
      ready: true,
    }),
    [t],
  );
}

export function Trans({
  children,
  i18nKey,
}: {
  children?: React.ReactNode;
  i18nKey?: string;
}) {
  return <>{children ?? (i18nKey ? (activeI18n?.t(i18nKey) ?? i18nKey) : null)}</>;
}
