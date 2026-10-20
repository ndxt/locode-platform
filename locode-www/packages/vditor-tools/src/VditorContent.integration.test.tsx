// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import Vditor from 'vditor';
import { changeLanguage } from '@shenbi/i18n';
import { VditorContent } from './VditorContent';
import type { VditorTheme } from './types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('installed Vditor React integration', () => {
  it('applies readable classic and dark themes to the real editor without replacing its content or history', async () => {
    await changeLanguage('zh-CN');
    Object.assign(document, { execCommand: vi.fn(() => true) });
    Object.assign(Range.prototype, {
      getBoundingClientRect: () => new DOMRect(),
      getClientRects: () => [],
    });
    const vendorDirectory = dirname(createRequire(import.meta.url).resolve('vditor'));
    // Load the exact installed Markdown engine locally; the library sees its normal loaded tag.
    Function(readFileSync(join(vendorDirectory, 'js', 'lute', 'lute.min.js'), 'utf8'))();
    const script = document.createElement('script');
    script.id = 'vditorLuteScript';
    document.head.append(script);
    const host = document.createElement('div');
    document.body.append(host);
    const paletteStyle = document.createElement('style');
    paletteStyle.textContent = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), 'theme.css'),
      'utf8',
    );
    document.head.append(paletteStyle);
    const previousRootStyle = document.documentElement.getAttribute('style');
    document.documentElement.style.setProperty('--color-bg-panel', '#09090b');
    document.documentElement.style.setProperty('--color-bg-editor', '#0c0c0e');
    document.documentElement.style.setProperty('--color-text-primary', '#f4f4f5');
    const root = createRoot(host);
    let editor: Vditor | undefined;
    const onChange = vi.fn();
    const renderEditor = (theme?: VditorTheme) =>
      root.render(
        <div data-testid="react-container">
          <VditorContent
            value={'# 标题\n业务正文\n'}
            theme={theme}
            options={{ icon: '' }}
            onChange={onChange}
            onReady={(instance) => {
              editor = instance;
            }}
          />
        </div>,
      );
    try {
      await act(async () => renderEditor('classic'));
      expect(editor).toBeDefined();
      const runtime = editor!.vditor;
      expect(runtime.options.cdn).toBe('/vendor/vditor');
      expect(runtime.options.hint.emojiPath).toBe('/vendor/vditor/dist/images/emoji');
      expect(runtime.options.preview.theme.path).toBe('/vendor/vditor/dist/css/content-theme');
      const history = runtime.undo;
      const markdown = editor!.getValue();
      const reactContainer = host.firstElementChild!;
      const wrapper = host.querySelector<HTMLElement>('.vditor-tools-content')!;
      expect(runtime.element.parentElement?.parentElement).toBe(reactContainer);
      const expectTheme = (theme: VditorTheme, background: string, color: string) => {
        expect(wrapper.dataset.vditorTheme).toBe(theme);
        expect(runtime.options.theme).toBe(theme);
        expect(runtime.options.preview.theme.current).toBe(theme === 'dark' ? 'dark' : 'light');
        expect(runtime.element.classList.contains('vditor--dark')).toBe(theme === 'dark');
        expect(document.getElementById('vditorContentTheme')?.getAttribute('href')).toMatch(
          theme === 'dark' ? /\/dark\.css$/ : /\/light\.css$/,
        );
        const styles = window.getComputedStyle(wrapper);
        expect(styles.getPropertyValue('--vditor-tools-bg-panel').replace(/\s+/g, '')).toBe(
          `var(--ide-bg,${background})`,
        );
        expect(styles.getPropertyValue('--vditor-tools-bg-editor').replace(/\s+/g, '')).toBe(
          `var(--ide-bg,${background})`,
        );
        expect(styles.getPropertyValue('--vditor-tools-text').replace(/\s+/g, '')).toBe(
          `var(--ide-text,${color})`,
        );
      };
      expectTheme('classic', '#ffffff', '#24292e');
      await act(async () => renderEditor('dark'));
      expectTheme('dark', '#1f1f1f', '#d1d5da');
      await act(async () => renderEditor('classic'));
      expectTheme('classic', '#ffffff', '#24292e');
      expect(editor!.vditor).toBe(runtime);
      expect(editor!.getValue()).toBe(markdown);
      expect(runtime.undo).toBe(history);
      expect(onChange).not.toHaveBeenCalled();
      await act(async () => renderEditor());
      expect(wrapper.hasAttribute('data-vditor-theme')).toBe(false);
      expect(editor!.vditor).toBe(runtime);
      expect(editor!.getValue()).toBe(markdown);
      await act(async () => changeLanguage('en-US'));
      expect(host.firstElementChild).toBe(reactContainer);
      expect(runtime.element.parentElement?.parentElement).toBe(reactContainer);
      expect(
        runtime.toolbar?.element.querySelector('[data-type="bold"]')?.getAttribute('aria-label'),
      ).toContain('Bold');
      expect(
        runtime.toolbar?.element
          .querySelector('[data-type="headings"]')
          ?.getAttribute('aria-label'),
      ).toContain('Headings');
      expect(editor!.getValue()).toBe(markdown);
      expect(runtime.undo).toBe(history);
      expect(onChange).not.toHaveBeenCalled();
      await act(async () => changeLanguage('zh-CN'));
      expect(
        runtime.toolbar?.element.querySelector('[data-type="bold"]')?.getAttribute('aria-label'),
      ).toContain('粗体');
    } finally {
      await act(async () => root.unmount());
      expect(host.childNodes).toHaveLength(0);
      host.remove();
      script.remove();
      paletteStyle.remove();
      if (previousRootStyle === null) document.documentElement.removeAttribute('style');
      else document.documentElement.setAttribute('style', previousRootStyle);
      await changeLanguage('zh-CN');
    }
  });
});
