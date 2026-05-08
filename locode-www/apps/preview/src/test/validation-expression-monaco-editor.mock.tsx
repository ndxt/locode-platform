import { forwardRef, useImperativeHandle } from 'react';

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

export const ValidationExpressionMonacoEditor = forwardRef<
  ValidationExpressionMonacoEditorHandle,
  ValidationExpressionMonacoEditorProps
>(({ value, onChange, readonly, className }, ref) => {
  useImperativeHandle(ref, () => ({
    insertText() {
      // The preview test suite does not exercise Monaco editing behavior.
    },
    focus() {
      // The preview test suite does not exercise Monaco editing behavior.
    },
  }));

  return (
    <textarea
      aria-label="Validation expression editor"
      className={className}
      readOnly={readonly}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
});

ValidationExpressionMonacoEditor.displayName = 'ValidationExpressionMonacoEditorMock';
