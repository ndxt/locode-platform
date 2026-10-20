import { useCurrentLocale, useTranslation } from '@shenbi/i18n';
import { vditorMessages, vditorText } from './i18n';
import { updateVditorLocale } from './vditor-locale';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import Vditor from 'vditor';
import type { VditorContentHandle, VditorContentProps, VditorTheme } from './types';
import { createLocodeVditorUpload } from './upload';
import { useVditorTheme } from './useVditorTheme';
import { getVditorContentTheme } from './vditor-theme';
import { getVditorAssetBase } from './vditor-assets';

type VditorRuntime = Vditor & {
  vditor?: {
    currentMode?: string;
    element?: HTMLElement;
    lute?: unknown;
    preview?: unknown;
  };
};

type VditorToolbarItem =
  | string
  | {
      name: string;
      tip?: string;
      tipPosition?: string;
      toolbar?: VditorToolbarItem[];
      [key: string]: unknown;
    };

const DEFAULT_VDITOR_TOOLBAR: VditorToolbarItem[] = [
  { name: 'emoji' },
  { name: 'headings' },
  { name: 'bold' },
  { name: 'italic' },
  { name: 'strike' },
  { name: 'link' },
  '|',
  { name: 'list' },
  { name: 'ordered-list' },
  { name: 'check' },
  { name: 'outdent' },
  { name: 'indent' },
  '|',
  { name: 'quote' },
  { name: 'line' },
  { name: 'code' },
  { name: 'inline-code' },
  { name: 'insert-before' },
  { name: 'insert-after' },
  '|',
  { name: 'upload' },
  { name: 'record' },
  { name: 'table' },
  '|',
  { name: 'undo' },
  { name: 'redo' },
  '|',
  { name: 'fullscreen' },
  { name: 'edit-mode' },
  {
    name: 'more',
    toolbar: [
      { name: 'both' },
      { name: 'code-theme' },
      { name: 'content-theme' },
      { name: 'export' },
      { name: 'outline' },
      { name: 'preview' },
      { name: 'help' },
    ],
  },
];

function isVditorReady(editor: Vditor | null): editor is Vditor {
  const runtime = editor as VditorRuntime | null;
  // With a supplied i18n dictionary Vditor creates its runtime synchronously, then loads
  // Lute/preview asynchronously. currentMode and element alone do not mean it can be used.
  return Boolean(
    runtime?.vditor?.currentMode &&
    runtime.vditor.element &&
    runtime.vditor.lute &&
    runtime.vditor.preview,
  );
}

function safeGetValue(editor: Vditor | null, fallbackValue: string): string {
  return isVditorReady(editor) ? editor.getValue() : fallbackValue;
}

function safeDestroy(editor: Vditor | null): void {
  if (!isVditorReady(editor)) {
    return;
  }

  editor.destroy();
}

function applyReadOnly(editor: Vditor | null, readOnly: boolean): void {
  if (!isVditorReady(editor)) {
    return;
  }

  if (readOnly) {
    editor.disabled();
  } else {
    editor.enable();
  }
}

function applyTheme(editor: Vditor | null, theme: VditorTheme): void {
  if (!isVditorReady(editor)) {
    return;
  }

  editor.setTheme(theme, getVditorContentTheme(theme), theme === 'dark' ? 'native' : 'github');
}

export const VditorContent = forwardRef<VditorContentHandle, VditorContentProps>(
  function VditorContent(
    {
      value,
      defaultValue = '',
      readonly = false,
      readOnly,
      height = 360,
      minHeight = 220,
      placeholder,
      mode = 'ir',
      className = '',
      style,
      theme,
      upload,
      options,
      onChange,
      onReady,
    },
    ref,
  ) {
    const locale = useCurrentLocale();
    const { t } = useTranslation('vditorTools');
    const resolvedPlaceholder = placeholder ?? t('editor.placeholder');
    const localeRef = useRef(locale);
    const placeholderRef = useRef(resolvedPlaceholder);
    localeRef.current = locale;
    placeholderRef.current = resolvedPlaceholder;
    const resolvedReadOnly = readOnly ?? readonly;
    const resolvedTheme = useVditorTheme(theme);
    const controlledValue = value !== undefined;
    const initialValueRef = useRef(value ?? defaultValue);
    const containerRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<Vditor | null>(null);
    const onChangeRef = useRef(onChange);
    const onReadyRef = useRef(onReady);
    const latestValueRef = useRef(value ?? defaultValue);
    const readOnlyRef = useRef(resolvedReadOnly);
    const themeRef = useRef(resolvedTheme);
    const controlledValueRef = useRef(controlledValue);
    const readyRef = useRef(false);
    const suppressChangeRef = useRef(false);
    const [readyVersion, setReadyVersion] = useState(0);

    if (controlledValue) {
      latestValueRef.current = value ?? '';
    }
    readOnlyRef.current = resolvedReadOnly;
    themeRef.current = resolvedTheme;
    controlledValueRef.current = controlledValue;

    const editorStyle = useMemo(
      () => ({
        height,
        ...style,
      }),
      [height, style],
    );

    useEffect(() => {
      onChangeRef.current = onChange;
      onReadyRef.current = onReady;
    }, [onChange, onReady]);

    useEffect(() => {
      if (!containerRef.current || editorRef.current) {
        return undefined;
      }

      const hostElement = containerRef.current;
      const mountElement = document.createElement('div');
      const loadingElement = document.createElement('div');
      const loadingDotElement = document.createElement('span');
      const loadingTextElement = document.createElement('span');

      mountElement.className = 'vditor-tools-content__mount';
      loadingElement.className = 'vditor-tools-content__loading';
      loadingElement.setAttribute('role', 'status');
      loadingElement.setAttribute('aria-live', 'polite');
      loadingDotElement.className = 'vditor-tools-content__loading-dot';
      loadingTextElement.textContent = vditorText('editor.loading');
      loadingElement.append(loadingDotElement, loadingTextElement);
      hostElement.replaceChildren(mountElement, loadingElement);

      let disposed = false;
      let editor: Vditor | null = null;
      const hideLoading = () => {
        if (loadingElement.parentNode === hostElement) {
          hostElement.removeChild(loadingElement);
        }
      };
      const rawAfter = options?.after;
      const rawInput = options?.input;
      const toolbar = Array.isArray(options?.toolbar)
        ? (options.toolbar as VditorToolbarItem[])
        : DEFAULT_VDITOR_TOOLBAR;
      const handleAfter = () => {
        const currentEditor = editor;
        if (!currentEditor) {
          window.setTimeout(handleAfter, 0);
          return;
        }

        if (disposed) {
          safeDestroy(currentEditor);
          return;
        }

        readyRef.current = true;
        hideLoading();
        if (controlledValueRef.current) {
          const nextValue = latestValueRef.current;
          if (nextValue !== safeGetValue(currentEditor, nextValue)) {
            suppressChangeRef.current = true;
            currentEditor.setValue(nextValue);
            suppressChangeRef.current = false;
          }
        }
        updateVditorLocale(currentEditor, localeRef.current, placeholderRef.current);
        applyReadOnly(currentEditor, readOnlyRef.current);
        applyTheme(currentEditor, themeRef.current);
        setReadyVersion((version) => version + 1);
        onReadyRef.current?.(currentEditor);
        if (typeof rawAfter === 'function') {
          rawAfter();
        }
      };

      editor = new Vditor(mountElement, {
        cdn: getVditorAssetBase(),
        ...options,
        i18n: vditorMessages(localeRef.current),
        lang: localeRef.current === 'zh-CN' ? 'zh_CN' : 'en_US',
        value: initialValueRef.current,
        mode,
        theme: resolvedTheme,
        toolbar,
        height,
        minHeight,
        placeholder: resolvedPlaceholder,
        cache: { enable: false },
        preview: {
          theme: { current: getVditorContentTheme(resolvedTheme) },
          hljs: { style: resolvedTheme === 'dark' ? 'native' : 'github' },
        },
        upload: createLocodeVditorUpload(upload, (markdown) => {
          if (disposed || !editor || !isVditorReady(editor)) {
            return;
          }
          editor.insertMD(markdown);
          editor.focus();
        }),
        input: (nextValue: string) => {
          if (disposed) return;
          latestValueRef.current = nextValue;
          if (suppressChangeRef.current) {
            return;
          }
          if (typeof rawInput === 'function') {
            rawInput(nextValue);
          }
          onChangeRef.current?.(nextValue);
        },
        after: handleAfter,
      });

      editorRef.current = editor;

      return () => {
        disposed = true;
        readyRef.current = false;
        safeDestroy(editor);
        hideLoading();
        if (mountElement.parentNode === hostElement) {
          hostElement.removeChild(mountElement);
        }
        editorRef.current = null;
      };
    }, []);

    useEffect(() => {
      const editor = editorRef.current;
      if (!isVditorReady(editor) || !controlledValue) {
        return;
      }

      const nextValue = value ?? '';
      if (nextValue === editor.getValue()) {
        return;
      }

      suppressChangeRef.current = true;
      editor.setValue(nextValue);
      suppressChangeRef.current = false;
    }, [controlledValue, readyVersion, value]);

    useEffect(() => {
      applyReadOnly(editorRef.current, resolvedReadOnly);
    }, [readyVersion, resolvedReadOnly]);

    useEffect(() => {
      applyTheme(editorRef.current, resolvedTheme);
    }, [readyVersion, resolvedTheme]);

    useEffect(() => {
      const editor = editorRef.current;
      if (isVditorReady(editor)) {
        updateVditorLocale(editor, locale, resolvedPlaceholder);
      }
      const loadingText = containerRef.current?.querySelector('.vditor-tools-content__loading');
      if (loadingText?.lastChild) loadingText.lastChild.textContent = t('editor.loading');
    }, [locale, readyVersion, resolvedPlaceholder, t]);

    useImperativeHandle(
      ref,
      () => ({
        focus() {
          if (isVditorReady(editorRef.current)) {
            editorRef.current.focus();
          }
        },
        getValue() {
          return safeGetValue(editorRef.current, latestValueRef.current);
        },
        setValue(nextValue: string) {
          latestValueRef.current = nextValue;
          if (isVditorReady(editorRef.current)) {
            editorRef.current.setValue(nextValue);
          }
        },
        insertText(text: string) {
          if (!isVditorReady(editorRef.current)) {
            return;
          }
          editorRef.current.insertValue(text);
          editorRef.current.focus();
        },
      }),
      [],
    );

    return (
      <div
        ref={containerRef}
        data-vditor-theme={theme}
        className={`vditor-tools-content ${className}`.trim()}
        style={editorStyle}
      />
    );
  },
);
