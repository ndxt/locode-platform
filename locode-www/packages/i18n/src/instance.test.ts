import { afterEach, describe, expect, it } from 'vitest';
import { changeLanguage, i18n, registerTranslationNamespace } from './core';

afterEach(async () => {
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
});
