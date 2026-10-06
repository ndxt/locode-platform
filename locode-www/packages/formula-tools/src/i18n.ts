import { i18n, registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const formulaToolsResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('formulaTools', formulaToolsResources);

const commonKeys = {
  cancel: 'cancel',
  close: 'close',
} as const;

export function formulaToolsText(
  key: keyof typeof zhCN | keyof typeof commonKeys,
  values: Record<string, unknown> = {},
): string {
  return String(
    i18n.t(Object.hasOwn(commonKeys, key) ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: Object.hasOwn(commonKeys, key) ? 'common' : 'formulaTools',
      ...values,
    }),
  );
}
