import React from 'react';
import zhCNCommon from '../../../../i18n/locales/zh-CN/common.json';
import zhCNEditorUi from '../../../../i18n/locales/zh-CN/editorUi.json';
import zhCNPluginSetter from '../locales/zh-CN.json';

const resources: Record<string, unknown> = {
  common: zhCNCommon,
  editorUi: zhCNEditorUi,
  pluginSetter: zhCNPluginSetter,
};

function readPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, segment) => {
    if (!current || typeof current !== 'object') {
      return undefined;
    }
    return (current as Record<string, unknown>)[segment];
  }, source);
}

function interpolate(value: string, options: Record<string, unknown>): string {
  return value.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, key: string) => String(options[key] ?? ''));
}

function translate(
  namespace: string | string[] | undefined,
  key: string,
  options?: string | Record<string, unknown>,
): string {
  const namespaces = Array.isArray(namespace) ? namespace : namespace ? [namespace] : ['common'];
  const defaultValue =
    typeof options === 'string'
      ? options
      : typeof options?.defaultValue === 'string'
        ? options.defaultValue
        : key;
  const normalizedOptions =
    typeof options === 'object' && options ? (options as Record<string, unknown>) : {};
  for (const currentNamespace of namespaces) {
    const result = readPath(resources[currentNamespace], key);
    if (typeof result === 'string') {
      return interpolate(result, normalizedOptions);
    }
  }
  return defaultValue;
}

export function useTranslation(namespace?: string | string[]) {
  const namespaceKey = Array.isArray(namespace) ? namespace.join('\u0000') : (namespace ?? '');
  const namespaces = React.useMemo(
    () => (Array.isArray(namespace) ? [...namespace] : namespace ? [namespace] : undefined),
    [namespaceKey],
  );
  const t = React.useCallback(
    (key: string, options?: string | Record<string, unknown>) =>
      translate(namespaces, key, options),
    [namespaces],
  );
  const i18n = React.useMemo(
    () => ({
      language: 'zh-CN',
      t,
      changeLanguage: () => Promise.resolve(),
    }),
    [t],
  );

  return {
    t,
    i18n,
    ready: true,
  };
}

export function Trans({
  children,
  defaults,
  i18nKey,
}: {
  children?: React.ReactNode;
  defaults?: React.ReactNode;
  i18nKey?: React.ReactNode;
}) {
  return <>{children ?? defaults ?? i18nKey ?? null}</>;
}

export const initReactI18next = {
  type: '3rdParty',
  init: () => undefined,
};

export function I18nextProvider({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}
