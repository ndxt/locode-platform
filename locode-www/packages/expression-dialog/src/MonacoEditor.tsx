import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { monaco, setupMonacoWorkers } from './monaco-environment';
import type { MonacoEditorHandle, MonacoEditorProps } from './types';

export const MonacoEditor = forwardRef<MonacoEditorHandle, MonacoEditorProps>(function MonacoEditor(
  {
    value = '',
    language = 'javascript',
    readonly = false,
    readOnly,
    height = 260,
    className = '',
    style,
    theme = 'vs',
    onChange,
  },
  ref,
) {
  const resolvedReadOnly = readOnly ?? readonly;
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);

  const editorStyle = useMemo(
    () => ({
      height,
      ...style,
    }),
    [height, style],
  );

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    setupMonacoWorkers();
    if (!containerRef.current || editorRef.current) {
      return undefined;
    }

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language,
      readOnly: resolvedReadOnly,
      theme,
      automaticLayout: true,
      fontSize: 13,
      lineNumbers: 'on',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 2,
    });

    editorRef.current = editor;
    const subscription = editor.onDidChangeModelContent(() => {
      onChangeRef.current?.(editor.getValue());
    });

    return () => {
      subscription.dispose();
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || value === editor.getValue()) {
      return;
    }
    editor.setValue(value);
  }, [value]);

  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (!model) {
      return;
    }
    monaco.editor.setModelLanguage(model, language);
  }, [language]);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly: resolvedReadOnly });
  }, [resolvedReadOnly]);

  useEffect(() => {
    monaco.editor.setTheme(theme);
  }, [theme]);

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
    }),
    [],
  );

  return (
    <div
      ref={containerRef}
      className={`expression-dialog-monaco-code monaco_editor ${className}`.trim()}
      style={editorStyle}
    />
  );
});
