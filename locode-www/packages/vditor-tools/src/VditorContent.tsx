import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import Vditor from 'vditor';
import type { VditorContentHandle, VditorContentProps, VditorTheme } from './types';
import { createLocodeVditorUpload } from './upload';
import { useVditorTheme } from './useVditorTheme';

type VditorRuntime = Vditor & {
  vditor?: {
    currentMode?: string;
    element?: HTMLElement;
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
  { name: 'emoji', tip: '插入表情' },
  { name: 'headings', tip: '标题' },
  { name: 'bold', tip: '加粗' },
  { name: 'italic', tip: '斜体' },
  { name: 'strike', tip: '删除线' },
  { name: 'link', tip: '链接' },
  '|',
  { name: 'list', tip: '无序列表' },
  { name: 'ordered-list', tip: '有序列表' },
  { name: 'check', tip: '任务列表' },
  { name: 'outdent', tip: '减少缩进' },
  { name: 'indent', tip: '增加缩进' },
  '|',
  { name: 'quote', tip: '引用' },
  { name: 'line', tip: '分割线' },
  { name: 'code', tip: '代码块' },
  { name: 'inline-code', tip: '行内代码' },
  { name: 'insert-before', tip: '上方插入' },
  { name: 'insert-after', tip: '下方插入' },
  '|',
  { name: 'upload', tip: '上传文件' },
  { name: 'record', tip: '录音' },
  { name: 'table', tip: '表格' },
  '|',
  { name: 'undo', tip: '撤销' },
  { name: 'redo', tip: '重做' },
  '|',
  { name: 'fullscreen', tip: '全屏' },
  { name: 'edit-mode', tip: '编辑模式' },
  {
    name: 'more',
    tip: '更多',
    toolbar: [
      { name: 'both', tip: '双栏预览' },
      { name: 'code-theme', tip: '代码主题' },
      { name: 'content-theme', tip: '内容主题' },
      { name: 'export', tip: '导出' },
      { name: 'outline', tip: '大纲' },
      { name: 'preview', tip: '预览' },
      { name: 'help', tip: '帮助' },
    ],
  },
];

function isVditorReady(editor: Vditor | null): editor is Vditor {
  const runtime = editor as VditorRuntime | null;
  return Boolean(runtime?.vditor?.currentMode && runtime.vditor.element);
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

  editor.setTheme(theme, theme, theme === 'dark' ? 'native' : 'github');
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
      placeholder = '请输入 Markdown 内容',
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
      loadingTextElement.textContent = '编辑器加载中...';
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
        applyReadOnly(currentEditor, readOnlyRef.current);
        applyTheme(currentEditor, themeRef.current);
        setReadyVersion((version) => version + 1);
        onReadyRef.current?.(currentEditor);
        if (typeof rawAfter === 'function') {
          rawAfter();
        }
      };

      editor = new Vditor(mountElement, {
        ...options,
        value: initialValueRef.current,
        mode,
        theme: resolvedTheme,
        toolbar,
        height,
        minHeight,
        placeholder,
        cache: { enable: false },
        preview: {
          theme: { current: resolvedTheme },
          hljs: { style: resolvedTheme === 'dark' ? 'native' : 'github' },
        },
        upload: createLocodeVditorUpload(upload, (markdown) => {
          if (!editor) {
            return;
          }
          editor.insertValue(markdown);
          editor.focus();
        }),
        input: (nextValue: string) => {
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
        className={`vditor-tools-content ${className}`.trim()}
        style={editorStyle}
      />
    );
  },
);
