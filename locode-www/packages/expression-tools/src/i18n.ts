import { i18n, registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const expressionToolsResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('expressionTools', expressionToolsResources);

const commonKeys = {
  cancel: 'cancel',
} as const;

export function expressionToolsText(
  key: keyof typeof zhCN | keyof typeof commonKeys,
  values: Record<string, unknown> = {},
): string {
  return String(
    i18n.t(Object.hasOwn(commonKeys, key) ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: Object.hasOwn(commonKeys, key) ? 'common' : 'expressionTools',
      ...values,
    }),
  );
}
