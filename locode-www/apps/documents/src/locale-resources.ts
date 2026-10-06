import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const documentsResources = { 'zh-CN': zhCN, 'en-US': enUS };
export type DocumentsLocale = keyof typeof documentsResources;
export type DocumentsTextKey = keyof typeof zhCN;

export function documentsResource(key: DocumentsTextKey, locale: DocumentsLocale): string {
  return documentsResources[locale][key];
}
