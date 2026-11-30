import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const imResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('im', imResources);

export function imText(key: keyof typeof zhCN, values: Record<string, unknown> = {}): string {
  return String(i18n.t(key, { ns: 'im', ...values }));
}
