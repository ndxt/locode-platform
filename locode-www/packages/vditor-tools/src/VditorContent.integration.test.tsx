// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import Vditor from 'vditor';
import { changeLanguage } from '@shenbi/i18n';
import { VditorContent } from './VditorContent';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('installed Vditor React integration', () => {
  it('mounts and relabels the real editor without taking ownership of React containers', async () => {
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
    const root = createRoot(host);
    let editor: Vditor | undefined;
    const onChange = vi.fn();
    try {
      await act(async () => {
        root.render(
          <div data-testid="react-container">
            <VditorContent
              value={'# 标题\n业务正文\n'}
              theme="classic"
              options={{ icon: '' }}
              onChange={onChange}
              onReady={(instance) => {
                editor = instance;
              }}
            />
          </div>,
        );
      });
      expect(editor).toBeDefined();
      const runtime = editor!.vditor;
      const history = runtime.undo;
      const markdown = editor!.getValue();
      const reactContainer = host.firstElementChild!;
      expect(runtime.element.parentElement?.parentElement).toBe(reactContainer);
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
      await changeLanguage('zh-CN');
    }
  });
});
