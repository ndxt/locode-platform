import { forwardRef, useImperativeHandle } from 'react';

export interface ValidationExpressionMonacoContentHandle {
  insertText: (text: string, cursorOffset?: number) => void;
  focus: () => void;
}

interface ValidationExpressionMonacoContentProps {
  value: string;
  onChange: (value: string) => void;
  height?: number;
  readonly?: boolean;
  className?: string;
}

export const ValidationExpressionMonacoContent = forwardRef<
  ValidationExpressionMonacoContentHandle,
  ValidationExpressionMonacoContentProps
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

ValidationExpressionMonacoContent.displayName = 'ValidationExpressionMonacoContentMock';
