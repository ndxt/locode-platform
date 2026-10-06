import { i18n, registerTranslationNamespace, useCurrentLocale } from '@shenbi/i18n';
import zh from './locales/zh-CN.json';
import en from './locales/en-US.json';

export const ADMIN_NAMESPACE = 'pluginAdmin';
registerTranslationNamespace(ADMIN_NAMESPACE, { 'zh-CN': zh, 'en-US': en });

export function adminText(key: keyof typeof zh, values?: Record<string, unknown>): string {
  return i18n.t(key, { ns: ADMIN_NAMESPACE, ...values });
}

export const useAdminLocale = useCurrentLocale;
