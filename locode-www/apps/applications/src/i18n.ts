import { i18n, registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const applicationsResources = { 'zh-CN': zhCN, 'en-US': enUS };

registerTranslationNamespace('applications', applicationsResources);

export type ApplicationsTextKey = keyof typeof zhCN | keyof typeof commonKeys;

const commonKeys = {
  cancel: 'cancel',
  close: 'close',
} as const;

export function applicationsText(
  key: ApplicationsTextKey,
  values: Record<string, unknown> = {},
): string {
  return String(
    i18n.t(Object.hasOwn(commonKeys, key) ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: Object.hasOwn(commonKeys, key) ? 'common' : 'applications',
      ...values,
    }),
  );
}
