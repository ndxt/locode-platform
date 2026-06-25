import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import Vditor from 'vditor';
import type { VditorContentHandle, VditorContentProps } from './types';
import { createLocodeVditorUpload } from './upload';
import { useVditorTheme } from './useVditorTheme';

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
    const suppressChangeRef = useRef(false);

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

      const editor = new Vditor(containerRef.current, {
        value: initialValueRef.current,
        mode,
        theme: resolvedTheme,
        height,
        minHeight,
        placeholder,
        cache: { enable: false },
        preview: {
          theme: { current: resolvedTheme },
          hljs: { style: resolvedTheme === 'dark' ? 'native' : 'github' },
        },
        upload: createLocodeVditorUpload(upload),
        input: (nextValue: string) => {
          if (suppressChangeRef.current) {
            return;
          }
          onChangeRef.current?.(nextValue);
        },
        after: () => {
          if (resolvedReadOnly) {
            editor.disabled();
          }
          onReadyRef.current?.(editor);
        },
        ...options,
      });

      editorRef.current = editor;

      return () => {
        editor.destroy();
        editorRef.current = null;
      };
    }, []);

    useEffect(() => {
      const editor = editorRef.current;
      if (!editor || !controlledValue || value === editor.getValue()) {
        return;
      }

      suppressChangeRef.current = true;
      editor.setValue(value ?? '');
      suppressChangeRef.current = false;
    }, [controlledValue, value]);

    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) {
        return;
      }
      if (resolvedReadOnly) {
        editor.disabled();
      } else {
        editor.enable();
      }
    }, [resolvedReadOnly]);

    useEffect(() => {
      const editor = editorRef.current as
        | (Vditor & { setTheme?: (...args: unknown[]) => void })
        | null;
      editor?.setTheme?.(
        resolvedTheme,
        resolvedTheme,
        resolvedTheme === 'dark' ? 'native' : 'github',
      );
    }, [resolvedTheme]);

    useImperativeHandle(
      ref,
      () => ({
        focus() {
          editorRef.current?.focus();
        },
        getValue() {
          return editorRef.current?.getValue() ?? '';
        },
        setValue(nextValue: string) {
          editorRef.current?.setValue(nextValue);
        },
        insertText(text: string) {
          editorRef.current?.insertValue(text);
          editorRef.current?.focus();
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
