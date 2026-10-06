import { useCurrentLocale } from '@shenbi/i18n';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { monaco, setupMonacoWorkers, setupSimpleMonacoLanguage } from './monaco-environment';
import type { MonacoContentHandle, MonacoContentProps } from './types';
import { useMonacoTheme } from './useMonacoTheme';

export const MonacoContent = forwardRef<MonacoContentHandle, MonacoContentProps>(
  function MonacoContent(
    {
      value = '',
      language = 'javascript',
      readonly = false,
      readOnly,
      height = 260,
      fontSize = 13,
      wordWrap = 'off',
      className = '',
      style,
      theme,
      modelUri,
      onChange,
    },
    ref,
  ) {
    useCurrentLocale();
    const resolvedReadOnly = readOnly ?? readonly;
    const resolvedTheme = useMonacoTheme(theme);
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
      if (language.endsWith('expression')) {
        setupSimpleMonacoLanguage(language);
      }
    }, [language]);

    useEffect(() => {
      setupMonacoWorkers();
      if (!containerRef.current || editorRef.current) {
        return undefined;
      }

      const uri = modelUri ? monaco.Uri.parse(modelUri) : undefined;
      let ownsModel = false;
      let model = uri ? (monaco.editor.getModel(uri) ?? undefined) : undefined;
      if (!model && uri) {
        model = monaco.editor.createModel(value, language, uri);
        ownsModel = true;
      }
      if (model) {
        if (model.getValue() !== value) {
          model.setValue(value);
        }
        monaco.editor.setModelLanguage(model, language);
      }
      const editor = monaco.editor.create(containerRef.current, {
        ...(model ? { model } : { value, language }),
        readOnly: resolvedReadOnly,
        theme: resolvedTheme,
        automaticLayout: true,
        fontSize,
        lineNumbers: 'on',
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        scrollBeyondLastColumn: 4,
        tabSize: 2,
        wordWrap,
        wrappingIndent: 'same',
      });

      editorRef.current = editor;
      const subscription = editor.onDidChangeModelContent(() => {
        onChangeRef.current?.(editor.getValue());
      });

      return () => {
        subscription.dispose();
        editor.dispose();
        if (ownsModel) {
          model?.dispose();
        }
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
      editorRef.current?.updateOptions({ fontSize, wordWrap });
    }, [fontSize, wordWrap]);

    useEffect(() => {
      monaco.editor.setTheme(resolvedTheme);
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
        revealPosition(lineNumber: number, column = 1) {
          const editor = editorRef.current;
          if (!editor) {
            return;
          }
          const position = { lineNumber, column };
          editor.setPosition(position);
          editor.revealPositionInCenter(position);
          editor.focus();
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

          editor.executeEdits('monaco-content', [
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
        className={`monaco-content monaco_editor ${className}`.trim()}
        style={editorStyle}
      />
    );
  },
);
