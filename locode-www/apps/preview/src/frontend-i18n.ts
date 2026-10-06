import { i18n, registerTranslationNamespace, useCurrentLocale } from '@shenbi/i18n/core';
import zh from './locales/zh-CN.json';
import en from './locales/en-US.json';
const NAMESPACE = 'previewFrontend';
const sharedKeys = {
  'common.refresh': 'refresh',
  'common.close': 'close',
  'common.name': 'name',
  'common.type': 'type',
  'common.cancel': 'cancel',
} as const;
registerTranslationNamespace(NAMESPACE, { 'zh-CN': zh, 'en-US': en });
export function previewText(
  key: keyof typeof zh | keyof typeof sharedKeys,
  values?: Record<string, unknown>,
): string {
  if (key in sharedKeys)
    return i18n.t(sharedKeys[key as keyof typeof sharedKeys], { ns: 'common', ...values });
  return i18n.t(key, { ns: NAMESPACE, ...values });
}
export const usePreviewLocale = useCurrentLocale;
