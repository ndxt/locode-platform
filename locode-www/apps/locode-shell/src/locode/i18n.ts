import { createDisplayError, i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const shellFrontendLocaleResources = { 'zh-CN': zhCN, 'en-US': enUS } as const;
registerTranslationNamespace('shellFrontend', shellFrontendLocaleResources);

/** Resolve only explicit frontend-owned keys. Backend strings are passed through unchanged. */
export function shellText(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'shellFrontend', ...options });
}

/** Keep the Error protocol while resolving its local caption in the current display locale. */
export function shellError(message: () => string, options?: ErrorOptions): Error {
  const error = createDisplayError(message);
  if (options && Object.hasOwn(options, 'cause')) {
    Object.defineProperty(error, 'cause', {
      configurable: true,
      writable: true,
      value: options.cause,
    });
  }
  return error;
}
