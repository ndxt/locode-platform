import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage, i18n, registerTranslationNamespace } from './core';

afterEach(async () => {
  vi.doUnmock('../locales/zh-CN/common.json');
  vi.resetModules();
  await import('./instance');
  await changeLanguage('zh-CN');
  i18n.removeResourceBundle('zh-CN', 'languageEventTest');
  i18n.removeResourceBundle('en-US', 'languageEventTest');
});

describe('shared platform locale', () => {
  it('resolves namespaces registered after startup and notifies language subscribers', async () => {
    registerTranslationNamespace('languageEventTest', {
      'zh-CN': { selected: '已选择 {{count}} 项' },
      'en-US': { selected: '{{count}} selected' },
    });
    const seen: string[] = [];
    const listener = (locale: string) => seen.push(locale);
    i18n.on('languageChanged', listener);
    try {
      expect(i18n.t('selected', { ns: 'languageEventTest', count: 2 })).toBe('已选择 2 项');
      await changeLanguage('en-US');
      expect(i18n.t('selected', { ns: 'languageEventTest', count: 2 })).toBe('2 selected');
      await changeLanguage('zh-CN');
      expect(seen).toEqual(['en-US', 'zh-CN']);
    } finally {
      i18n.off('languageChanged', listener);
    }
  });

  it('keeps external message text unchanged when interpolating platform UI', async () => {
    registerTranslationNamespace('languageEventTest', {
      'zh-CN': { failure: '加载失败：{{message}}' },
      'en-US': { failure: 'Loading failed: {{message}}' },
    });
    await changeLanguage('en-US');
    const message = '后台原始消息 <raw> & 用户内容';
    expect(i18n.t('failure', { ns: 'languageEventTest', message })).toBe(
      `Loading failed: ${message}`,
    );
  });

  it('preserves plugin translations, language and subscriptions when the module reloads', async () => {
    registerTranslationNamespace('languageEventTest', {
      'zh-CN': { title: '插件标题' },
      'en-US': { title: 'Plugin title' },
    });
    await changeLanguage('en-US');
    const store = i18n.store;
    const listener = vi.fn();
    i18n.on('languageChanged', listener);
    try {
      vi.resetModules();
      const reloaded = await import('./instance');

      expect(reloaded.default).toBe(i18n);
      expect(i18n.store).toBe(store);
      expect(i18n.language).toBe('en-US');
      expect(i18n.t('title', { ns: 'languageEventTest' })).toBe('Plugin title');
      expect(i18n.t('title', { ns: 'languageEventTest', lng: 'zh-CN' })).toBe('插件标题');
      expect(listener).not.toHaveBeenCalled();
      await reloaded.changeLanguage('zh-CN');
      expect(listener).toHaveBeenCalledExactlyOnceWith('zh-CN');
    } finally {
      i18n.off('languageChanged', listener);
    }
  });

  it('refreshes public translations and removes deleted keys across consecutive reloads', async () => {
    registerTranslationNamespace('languageEventTest', {
      'zh-CN': { title: '插件标题' },
      'en-US': { title: 'Plugin title' },
    });
    vi.doMock('../locales/zh-CN/common.json', () => ({
      default: { title: '旧公共标题', removed: '待删除' },
    }));
    vi.resetModules();
    await import('./instance');
    expect(i18n.t('title', { ns: 'common' })).toBe('旧公共标题');
    expect(i18n.t('removed', { ns: 'common' })).toBe('待删除');

    vi.doMock('../locales/zh-CN/common.json', () => ({ default: { title: '新公共标题' } }));
    vi.resetModules();
    await import('./instance');
    expect(i18n.t('title', { ns: 'common' })).toBe('新公共标题');
    expect(i18n.getResource('zh-CN', 'common', 'removed')).toBeUndefined();
    expect(i18n.t('title', { ns: 'languageEventTest' })).toBe('插件标题');
  });
});
