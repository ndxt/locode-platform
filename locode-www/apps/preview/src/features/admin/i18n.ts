import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
export { adminText } from '@shenbi/editor-plugin-admin';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';
registerTranslationNamespace('previewAdminHost', { 'zh-CN': zhCN, 'en-US': enUS });
export function adminHostText(key: keyof typeof zhCN, values?: Record<string, unknown>): string {
  return String(i18n.t(key, { ns: 'previewAdminHost', ...values }));
}
