// @vitest-environment jsdom
import React, { act } from 'react';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { VditorContent } from './VditorContent';
import { vditorLocaleResources } from './i18n';
import type { LocodeVditorUploadOptions } from './types';

const capture = vi.hoisted(() => ({ instances: [] as MockEditor[], deferReady: false }));

interface MockEditor {
  markdown: string;
  options: {
    value: string;
    i18n: Record<string, string>;
    after: () => void;
    input: (value: string) => void;
    upload: { handler: (files: File[]) => Promise<null> };
  };
  vditor: {
    options: Record<string, unknown>;
    currentMode: string;
    lute?: object;
    preview?: object;
    element: HTMLElement;
    toolbar: { element: HTMLElement };
    wysiwyg: { element: HTMLElement; popover: HTMLElement; selectPopover: HTMLElement };
    ir: { element: HTMLElement };
    sv: { element: HTMLElement };
    undo: { stacks: string[]; index: number };
  };
  destroy: ReturnType<typeof vi.fn>;
  setValue: ReturnType<typeof vi.fn>;
  insertMD: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
}

vi.mock('vditor', () => ({
  default: class {
    markdown: string;
    vditor: MockEditor['vditor'];
    destroy = vi.fn();
    insertMD = vi.fn();
    focus = vi.fn();
    setValue = vi.fn((value: string) => {
      this.markdown = value;
    });
    setTheme = vi.fn(() => {
      if (!this.vditor.preview) throw new Error('preview is not ready');
    });
    disabled = vi.fn();
    enable = vi.fn();
    getValue() {
      if (!this.vditor.lute) throw new Error('Lute is not ready');
      return this.markdown;
    }
    constructor(
      element: HTMLElement,
      public options: MockEditor['options'],
    ) {
      this.markdown = options.value;
      const messages = options.i18n;
      element.innerHTML = `<div class="toolbar"><button aria-label="${messages.bold} &lt;Ctrl+B&gt;"></button><button>${messages.heading1} &lt;Ctrl+1&gt;</button><button>${messages.wysiwyg} &lt;Ctrl+7&gt;</button></div><pre class="wysiwyg" contenteditable="true"></pre><pre class="ir" contenteditable="true"></pre><pre class="sv" contenteditable="true"></pre><div class="popover"><input placeholder="${messages.title}" value="标题"><button aria-label="${messages.alignCenter}"></button></div><div class="select-popover"><button aria-label="${messages.comment}"></button></div><div class="vditor-outline__title">${messages.outline}</div><div class="vditor-outline__content">标题</div><div class="vditor-hint">标题</div>`;
      const find = (selector: string) => element.querySelector<HTMLElement>(selector)!;
      this.vditor = {
        options,
        // Real Vditor sets currentMode/element before its Lute/preview are ready.
        currentMode: 'ir',
        ...(!capture.deferReady ? { lute: {}, preview: {} } : {}),
        element,
        toolbar: { element: find('.toolbar') },
        wysiwyg: {
          element: find('.wysiwyg'),
          popover: find('.popover'),
          selectPopover: find('.select-popover'),
        },
        ir: { element: find('.ir') },
        sv: { element: find('.sv') },
        undo: { stacks: [options.value], index: 0 },
      };
      for (const editable of [
        this.vditor.wysiwyg.element,
        this.vditor.ir.element,
        this.vditor.sv.element,
      ]) {
        editable.textContent = options.value;
      }
      capture.instances.push(this);
      if (!capture.deferReady) queueMicrotask(() => options.after());
    }
  },
}));

let root: Root | undefined;
let host: HTMLDivElement | undefined;
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
  capture.instances = [];
  capture.deferReady = false;
  await changeLanguage('zh-CN');
});

async function mount(controlled = false, upload?: LocodeVditorUploadOptions) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const onChange = vi.fn();
  await act(async () =>
    root!.render(
      <VditorContent
        {...(controlled ? { value: '# 标题\nOpen 原始业务正文' } : {})}
        defaultValue={'# 标题\nOpen 原始业务正文'}
        theme="classic"
        upload={upload}
        onChange={onChange}
      />,
    ),
  );
  return { editor: capture.instances[0]!, onChange };
}

describe('Vditor platform locale', () => {
  it('ignores upload completion and input callbacks after the editor is unmounted', async () => {
    let completeUpload: ((result: { files: { fileId: string }[] }) => void) | undefined;
    const uploadHandler = vi.fn(
      () =>
        new Promise<{ files: { fileId: string }[] }>((resolve) => {
          completeUpload = resolve;
        }),
    );
    const { editor, onChange } = await mount(true, { uploadHandler });
    const pendingUpload = editor.options.upload.handler([
      new File(['image'], 'shot.png', { type: 'image/png' }),
    ]);
    expect(uploadHandler).toHaveBeenCalledTimes(1);
    await act(async () => root!.unmount());
    root = undefined;
    expect(editor.destroy).toHaveBeenCalledTimes(1);
    editor.options.input('late input');
    completeUpload!({ files: [{ fileId: 'image-1' }] });
    await pendingUpload;
    expect(editor.insertMD).not.toHaveBeenCalled();
    expect(editor.focus).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(host?.childNodes).toHaveLength(0);
  });

  it('updates existing chrome in both directions without replacing the instance, draft, selection or history', async () => {
    await changeLanguage('zh-CN');
    const { editor, onChange } = await mount();
    const runtime = editor.vditor;
    const history = runtime.undo;
    history.stacks.push('用户继续编辑');
    history.index = 1;
    const button = runtime.toolbar.element.firstElementChild;
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(runtime.ir.element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    const anchor = selection.anchorNode;
    const offset = selection.anchorOffset;
    await act(async () => changeLanguage('en-US'));
    expect(capture.instances).toHaveLength(1);
    expect(runtime.toolbar.element.firstElementChild).toBe(button);
    expect(button?.getAttribute('aria-label')).toBe('Bold <Ctrl+B>');
    expect(runtime.toolbar.element.textContent).toContain('Heading 1 <Ctrl+1>');
    expect(runtime.toolbar.element.textContent).toContain('WYSIWYG <Ctrl+7>');
    expect(runtime.wysiwyg.popover.querySelector('input')?.placeholder).toBe('Title');
    expect(runtime.wysiwyg.popover.querySelector('input')?.value).toBe('标题');
    expect(runtime.element.querySelector('.vditor-outline__title')?.textContent).toBe('Outline');
    expect(runtime.element.querySelector('.vditor-outline__content')?.textContent).toBe('标题');
    expect(runtime.element.querySelector('.vditor-hint')?.textContent).toBe('标题');
    expect(runtime.ir.element.getAttribute('placeholder')).toBe('Enter Markdown content');
    expect(runtime.ir.element.textContent).toBe('# 标题\nOpen 原始业务正文');
    expect(editor.markdown).toBe('# 标题\nOpen 原始业务正文');
    expect(runtime.undo).toBe(history);
    expect(history).toEqual({ stacks: ['# 标题\nOpen 原始业务正文', '用户继续编辑'], index: 1 });
    expect(selection.anchorNode).toBe(anchor);
    expect(selection.anchorOffset).toBe(offset);
    expect(editor.destroy).not.toHaveBeenCalled();
    expect(editor.setValue).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => changeLanguage('zh-CN'));
    expect(button?.getAttribute('aria-label')).toBe('粗体 <Ctrl+B>');
    expect(runtime.wysiwyg.popover.querySelector('input')?.placeholder).toBe('标题');
    expect(runtime.undo).toBe(history);
    expect(capture.instances).toHaveLength(1);
  });

  it('applies the latest locale when initialization finishes after a switch', async () => {
    await changeLanguage('zh-CN');
    capture.deferReady = true;
    const { editor } = await mount(true);
    expect(host?.querySelector('[role="status"]')?.textContent).toContain('编辑器加载中');
    await act(async () => changeLanguage('en-US'));
    expect(host?.querySelector('[role="status"]')?.textContent).toContain('Loading editor');
    editor.vditor.lute = {};
    editor.vditor.preview = {};
    await act(async () => editor.options.after());
    expect(editor.vditor.toolbar.element.firstElementChild?.getAttribute('aria-label')).toBe(
      'Bold <Ctrl+B>',
    );
    expect(editor.vditor.options.lang).toBe('en_US');
    expect(host?.querySelector('[role="status"]')).toBeNull();
    expect(capture.instances).toHaveLength(1);
  });

  it('contains the same complete vendor catalog for both locales', () => {
    expect(Object.keys(vditorLocaleResources['zh-CN'].library).sort()).toEqual(
      Object.keys(vditorLocaleResources['en-US'].library).sort(),
    );
    expect(Object.values(vditorLocaleResources['en-US'].library).every(Boolean)).toBe(true);
    const vendorDirectory = dirname(createRequire(import.meta.url).resolve('vditor'));
    for (const [locale, fileName] of [
      ['zh-CN', 'zh_CN'],
      ['en-US', 'en_US'],
    ] as const) {
      const vendor: { VditorI18n?: Record<string, string> } = {};
      Function(
        'window',
        readFileSync(join(vendorDirectory, 'js', 'i18n', `${fileName}.js`), 'utf8'),
      )(vendor);
      expect(vditorLocaleResources[locale].library).toEqual(vendor.VditorI18n);
    }
  });
});
