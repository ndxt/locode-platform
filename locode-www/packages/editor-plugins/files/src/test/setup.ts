import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

type TranslationTree = Record<string, unknown>;

const i18nMockState = vi.hoisted(() => ({
  namespaces: new Map<string, TranslationTree>(),
}));

vi.mock('@shenbi/i18n', () => {
  function readTranslation(source: unknown, key: string): unknown {
    if (!source || typeof source !== 'object') {
      return undefined;
    }
    return key.split('.').reduce<unknown>((current, part) => {
      if (!current || typeof current !== 'object') {
        return undefined;
      }
      return (current as Record<string, unknown>)[part];
    }, source);
  }

  function interpolate(value: string, options?: Record<string, unknown>): string {
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, name: string) => {
      const nextValue = options?.[name];
      return nextValue === undefined || nextValue === null ? '' : String(nextValue);
    });
  }

  function translate(namespace: string, key: string, options?: Record<string, unknown>): string {
    const resources = i18nMockState.namespaces.get(namespace);
    const value = readTranslation(resources ? readTranslation(resources, 'zh-CN') : undefined, key);
    return typeof value === 'string' ? interpolate(value, options) : key;
  }

  return {
    registerTranslationNamespace(namespace: string, resources: TranslationTree) {
      i18nMockState.namespaces.set(namespace, resources);
    },
    i18n: {
      t(key: string, options?: Record<string, unknown>) {
        const namespace = typeof options?.ns === 'string' ? options.ns : '';
        return namespace ? translate(namespace, key, options) : key;
      },
    },
    useCurrentLocale() {
      return 'zh-CN';
    },
    useTranslation(namespace: string) {
      return {
        t(key: string, options?: Record<string, unknown>) {
          return translate(namespace, key, options);
        },
      };
    },
  };
});
