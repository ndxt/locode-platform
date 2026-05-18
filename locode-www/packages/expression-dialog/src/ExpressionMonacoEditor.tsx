import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import {
  EXPRESSION_LANGUAGE_ID,
  monaco,
  setupExpressionLanguage,
  setupMonacoWorkers,
} from './monaco-environment';
import type { ExpressionMonacoEditorHandle, ExpressionMonacoEditorProps } from './types';
import { useMonacoTheme } from './useMonacoTheme';

export const ExpressionMonacoEditor = forwardRef<
  ExpressionMonacoEditorHandle,
  ExpressionMonacoEditorProps
>(function ExpressionMonacoEditor(
  { value, onChange, height = 220, readonly = false, readOnly, className = '' },
  ref,
) {
  const resolvedReadOnly = readOnly ?? readonly;
  const resolvedTheme = useMonacoTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);

  const editorStyle = useMemo(() => ({ height }), [height]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    setupMonacoWorkers();
    setupExpressionLanguage();
    if (!containerRef.current || editorRef.current) {
      return undefined;
    }

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language: EXPRESSION_LANGUAGE_ID,
      readOnly: resolvedReadOnly,
      theme: resolvedTheme,
      automaticLayout: true,
      fontSize: 14,
      lineHeight: 22,
      lineNumbers: 'on',
      minimap: { enabled: false },
      padding: { top: 12, bottom: 12 },
      scrollBeyondLastLine: false,
      tabSize: 2,
      wordWrap: 'on',
    });

    editorRef.current = editor;
    const subscription = editor.onDidChangeModelContent(() => {
      onChangeRef.current(editor.getValue());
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
    editorRef.current?.updateOptions({ readOnly: resolvedReadOnly });
  }, [resolvedReadOnly]);

  useEffect(() => {
    monaco.editor.setTheme(resolvedTheme);
  }, [resolvedTheme]);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        editorRef.current?.focus();
      },
      insertText(text: string, cursorOffset = text.length) {
        const editor = editorRef.current;
        const model = editor?.getModel();
        if (!editor || !model) {
          return;
        }
        const selection = editor.getSelection();
        const position = editor.getPosition() ?? { lineNumber: 1, column: 1 };
        const range =
          selection ??
          new monaco.Range(
            position.lineNumber,
            position.column,
            position.lineNumber,
            position.column,
          );
        const startOffset = model.getOffsetAt({
          lineNumber: range.startLineNumber,
          column: range.startColumn,
        });

        editor.executeEdits('expression-dialog-editor', [
          {
            range,
            text,
            forceMoveMarkers: true,
          },
        ]);
        const targetPosition = model.getPositionAt(startOffset + cursorOffset);
        editor.setPosition(targetPosition);
        editor.focus();
      },
    }),
    [],
  );

  return (
    <div
      ref={containerRef}
      className={`expression-dialog-monaco ${className}`.trim()}
      style={editorStyle}
    />
  );
});
