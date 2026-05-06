import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';

const EXPRESSION_LANGUAGE_ID = 'validation-expression';

interface MonacoWorkerEnvironment {
  getWorker(_: unknown, label: string): Worker;
}

export interface ValidationExpressionMonacoEditorHandle {
  insertText: (text: string, cursorOffset?: number) => void;
  focus: () => void;
}

interface ValidationExpressionMonacoEditorProps {
  value: string;
  onChange: (value: string) => void;
  height?: number;
  readonly?: boolean;
  className?: string;
}

let monacoWorkersReady = false;
let expressionLanguageReady = false;

function setupMonacoWorkers(): void {
  if (monacoWorkersReady) {
    return;
  }

  const target = globalThis as unknown as { MonacoEnvironment?: MonacoWorkerEnvironment };
  target.MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    },
  };
  monacoWorkersReady = true;
}

function setupExpressionLanguage(): void {
  if (expressionLanguageReady) {
    return;
  }

  if (!monaco.languages.getLanguages().some((language) => language.id === EXPRESSION_LANGUAGE_ID)) {
    monaco.languages.register({ id: EXPRESSION_LANGUAGE_ID });
  }

  monaco.languages.setMonarchTokensProvider(EXPRESSION_LANGUAGE_ID, {
    tokenizer: {
      root: [
        [/\b(?:and|or|not|true|false)\b/, 'keyword'],
        [/[a-zA-Z_$][\w$]*(?=\s*\()/, 'function'],
        [/[a-zA-Z_$][\w$]*/, 'variable'],
        [/\d+(?:\.\d+)?/, 'number'],
        [/".*?"/, 'string'],
        [/'.*?'/, 'string'],
        [/[+\-*/=<>!]+/, 'operator'],
      ],
    },
  });
  monaco.languages.setLanguageConfiguration(EXPRESSION_LANGUAGE_ID, {
    brackets: [
      ['(', ')'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
  });
  expressionLanguageReady = true;
}

export const ValidationExpressionMonacoEditor = forwardRef<
  ValidationExpressionMonacoEditorHandle,
  ValidationExpressionMonacoEditorProps
>(function ValidationExpressionMonacoEditor(
  { value, onChange, height = 220, readonly = false, className = '' },
  ref,
) {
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
      return;
    }

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language: EXPRESSION_LANGUAGE_ID,
      readOnly: readonly,
      theme: 'vs',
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
    editorRef.current?.updateOptions({ readOnly: readonly });
  }, [readonly]);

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

        editor.executeEdits('validation-expression-editor', [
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
      className={`dictionary-expression-monaco ${className}`.trim()}
      style={editorStyle}
    />
  );
});
