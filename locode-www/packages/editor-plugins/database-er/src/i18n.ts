import { useState, useCallback } from 'react';
import { i18n, registerTranslationNamespace, useCurrentLocale } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const databaseErLocaleResources = { 'zh-CN': zhCN, 'en-US': enUS } as const;
registerTranslationNamespace('pluginDatabaseEr', databaseErLocaleResources);

export function erText(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'pluginDatabaseEr', ...options });
}

export const useErLocale = useCurrentLocale;

export interface ErDisplayMessage {
  readonly kind: 'database-er-message';
  readonly key: string;
  readonly options?: Record<string, unknown>;
}
export const erMessage = (key: string, options?: Record<string, unknown>): ErDisplayMessage => ({
  kind: 'database-er-message',
  key,
  ...(options ? { options } : {}),
});
export function resolveErMessage(value: ErDisplayMessage | string | undefined): string | undefined {
  return typeof value === 'object' ? erText(value.key, value.options) : value;
}
/** Only explicitly keyed frontend messages are translated; external strings remain verbatim. */
export function useErMessageState(
  initial?: string,
): [string | undefined, (value: ErDisplayMessage | string | undefined) => void] {
  useErLocale();
  const [message, setMessage] = useState<ErDisplayMessage | string | undefined>(initial);
  const update = useCallback(
    (value: ErDisplayMessage | string | undefined) => setMessage(value),
    [],
  );
  return [resolveErMessage(message), update];
}

export function erFieldTypeLabel(value: string): string | undefined {
  const key = Object.keys(zhCN.fieldTypes).find(
    (type) => type.toLowerCase() === value.toLowerCase(),
  );
  return key ? erText('fieldTypes.' + key) : undefined;
}

export class ErDisplayError extends Error {
  constructor(readonly displayMessage: ErDisplayMessage) {
    super();
    this.name = 'ErDisplayError';
    Object.defineProperty(this, 'message', {
      configurable: true,
      get: () => resolveErMessage(displayMessage) ?? '',
    });
  }
}
