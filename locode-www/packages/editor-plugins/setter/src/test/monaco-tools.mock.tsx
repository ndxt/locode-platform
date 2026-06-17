import React, { useEffect, useState } from 'react';

interface MonacoDialogTriggerRenderProps {
  value: string;
  disabled: boolean;
  readOnly: boolean;
  openDialog: () => void;
}

interface MonacoDialogMockProps {
  value?: string;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  trigger?: React.ReactNode | ((props: MonacoDialogTriggerRenderProps) => React.ReactNode);
  title?: React.ReactNode;
  language?: string;
  readOnly?: boolean;
  readonly?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: (value: string) => void | Promise<void>;
}

export function MonacoDialog({
  value = '',
  open,
  defaultOpen = false,
  disabled = false,
  trigger,
  title,
  language = 'plaintext',
  readOnly,
  readonly,
  onOpenChange,
  onConfirm,
}: MonacoDialogMockProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [draftValue, setDraftValue] = useState(value);
  const visible = open ?? internalOpen;
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const setVisible = (nextOpen: boolean) => {
    if (open === undefined) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  useEffect(() => {
    if (visible) {
      setDraftValue(value);
    }
  }, [value, visible]);

  const triggerNode =
    typeof trigger === 'function'
      ? trigger({
          value,
          disabled,
          readOnly: resolvedReadOnly,
          openDialog: () => setVisible(true),
        })
      : trigger;

  return (
    <>
      {triggerNode}
      {visible ? (
        <div
          role="dialog"
          aria-label={typeof title === 'string' ? title : 'code-dialog'}
          data-testid="monaco-dialog"
          data-language={language}
        >
          <textarea
            aria-label="monaco-editor"
            value={draftValue}
            readOnly={resolvedReadOnly}
            onChange={(event) => {
              if (!resolvedReadOnly) {
                setDraftValue(event.target.value);
              }
            }}
          />
          <button type="button" onClick={() => setVisible(false)}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              void Promise.resolve(onConfirm?.(draftValue)).then(() => setVisible(false));
            }}
          >
            OK
          </button>
        </div>
      ) : null}
    </>
  );
}

export function MonacoContent() {
  return <div data-testid="monaco-content" />;
}

export function useMonacoTheme(theme?: string) {
  return theme ?? 'vs';
}

export const monaco = {};

export function setupMonacoWorkers() {
  return undefined;
}

export function setupSimpleMonacoLanguage() {
  return undefined;
}
