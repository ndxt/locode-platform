import { i18n, registerTranslationNamespace, type SupportedLocale } from '@shenbi/i18n/core';
import { documentsResources, type DocumentsTextKey } from './locale-resources';

export { documentsResources } from './locale-resources';
registerTranslationNamespace('documents', documentsResources);

export function documentsText(key: DocumentsTextKey, locale?: SupportedLocale, values: Record<string, unknown> = {}): string {
  return String(i18n.t(key, { ns: 'documents', ...(locale ? { lng: locale } : {}), ...values }));
}
