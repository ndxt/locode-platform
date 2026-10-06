import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const monacoToolsResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('monacoTools', monacoToolsResources);

const commonKeys = {
  cancel: 'cancel',
} as const;

export function monacoToolsText(
  key: keyof typeof zhCN | keyof typeof commonKeys,
  values: Record<string, unknown> = {},
): string {
  return String(
    i18n.t(Object.hasOwn(commonKeys, key) ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: Object.hasOwn(commonKeys, key) ? 'common' : 'monacoTools',
      ...values,
    }),
  );
}
