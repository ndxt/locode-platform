import { i18n, registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const runtimeComponentsResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('runtimeComponents', runtimeComponentsResources);

export function runtimeComponentText(
  key: keyof typeof zhCN,
  values: Record<string, unknown> = {},
): string {
  return String(i18n.t(key, { ns: 'runtimeComponents', ...values }));
}
