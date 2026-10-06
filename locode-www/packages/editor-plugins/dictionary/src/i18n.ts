import { i18n, registerTranslationNamespace, useCurrentLocale } from '@shenbi/i18n';
import { adminText } from '@shenbi/editor-plugin-admin/i18n';
import { permissionText } from '@shenbi/editor-plugin-permission/i18n';
import zh from './locales/zh-CN.json';
import en from './locales/en-US.json';

const NAMESPACE = 'pluginDictionary';
registerTranslationNamespace(NAMESPACE, { 'zh-CN': zh, 'en-US': en });

export function dictionaryText(
  key:
    | keyof typeof zh
    | 'dictionary'
    | 'validationRule'
    | 'permissionExpression'
    | 'businessModules'
    | 'roleManagement'
    | 'permissionManagement',
  values?: Record<string, unknown>,
): string {
  switch (key) {
    case 'dictionary':
      return adminText('dictionary', values);
    case 'validationRule':
      return adminText('validationRule', values);
    case 'permissionExpression':
      return adminText('permissionExpression', values);
    case 'businessModules':
      return permissionText('businessModules', values);
    case 'roleManagement':
      return permissionText('roleManagement', values);
    case 'permissionManagement':
      return permissionText('permissionManagement', values);
    default:
      return i18n.t(key, { ns: NAMESPACE, ...values });
  }
}
export const useDictionaryLocale = useCurrentLocale;
