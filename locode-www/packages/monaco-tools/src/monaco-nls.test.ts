import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n/core';
import { transformMonacoLocale, monacoLocalePlugin } from '../vite-locale-plugin.mjs';
import {
  bindMonacoProperty, localize, monacoLocalizedObject, monacoLocalizedValue,
} from './monaco-nls';

afterEach(() => changeLanguage('zh-CN'));

describe('Monaco scoped locale integration', () => {
  it('updates already bound UI properties without translating editor content', async () => {
    const raw = '业务数据 source English';
    const control = { title: '', value: raw };
    bindMonacoProperty(control, 'title', () => localize('builtin:vs/editor/contrib/find/browser/findWidget#label.find', 'Find'));
    expect(control.title).toBe('查找');
    await changeLanguage('en-US');
    expect(control.title).toBe('Find');
    expect(control.value).toBe(raw);
  });

  it('retains lexical context for lazy labels and supports caller label overrides', async () => {
    const context = { shortcut: () => ' (Ctrl+F)' };
    const options = monacoLocalizedObject({
      label: monacoLocalizedValue(() => localize('builtin:vs/editor/contrib/find/browser/findWidget#label.find', 'Find') + context.shortcut()),
    }) as unknown as { label: string };
    expect(options.label).toBe('查找 (Ctrl+F)');
    await changeLanguage('en-US');
    expect(options.label).toBe('Find (Ctrl+F)');
    options.label = '用户设置的名称';
    await changeLanguage('zh-CN');
    expect(options.label).toBe('用户设置的名称');
  });

  it('rejects upstream message drift instead of matching arbitrary English at runtime', () => {
    expect(() => transformMonacoLocale(`nls.localize('label.find', 'Unexpected changed English');`, '/monaco-editor/esm/vs/editor/contrib/find/browser/findWidget.js')).toThrow('Ambiguous Monaco NLS resource');
    expect(transformMonacoLocale(`nls.localize('label.find', 'Find');`, '/business/editor.js')).toBeUndefined();
  });

  it('covers every installed Monaco ESM NLS key at the reviewed version', () => {
    expect(monacoLocalePlugin().name).toBe('locode-monaco-locale');
    const require = createRequire(import.meta.url);
    const root = path.join(path.dirname(require.resolve('monaco-editor/package.json')), 'esm');
    let modules = 0;
    const walk = (folder: string) => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (file.endsWith('.js')) {
          expect(() => transformMonacoLocale(fs.readFileSync(file, 'utf8'), file)).not.toThrow();
          modules++;
        }
      }
    };
    walk(root);
    expect(modules).toBeGreaterThan(800);
  }, 20_000);
});
