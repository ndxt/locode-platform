import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';
export const ontologyResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('ontology', ontologyResources);
const commonKeys = {
  cancel: 'cancel',
  close: 'close',
  delete: 'delete',
  refresh: 'refresh',
  confirm: 'confirm',
  search: 'search',
} as const;
export type OntologyTextKey = keyof typeof zhCN | keyof typeof commonKeys;
export function ontologyText(key: OntologyTextKey, values: Record<string, unknown> = {}): string {
  const common = Object.hasOwn(commonKeys, key);
  const displayValues = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      value instanceof Error ? ontologyErrorText(value) : value,
    ]),
  );
  return String(
    i18n.t(common ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: common ? 'common' : 'ontology',
      ...displayValues,
    }),
  );
}
export class OntologyUiError extends Error {
  constructor(
    readonly key: OntologyTextKey,
    readonly values: Record<string, unknown> = {},
  ) {
    super(ontologyText(key, values));
    this.name = 'OntologyUiError';
  }
}
export function ontologyErrorText(value: Error | string): string {
  return value instanceof OntologyUiError
    ? ontologyText(value.key, value.values)
    : value instanceof Error
      ? value.message
      : value;
}
