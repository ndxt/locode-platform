import { i18n, registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const gatewayLocaleResources = { 'zh-CN': zhCN, 'en-US': enUS } as const;
registerTranslationNamespace('pluginGateway', gatewayLocaleResources);

export function gatewayText(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'pluginGateway', ...options });
}
