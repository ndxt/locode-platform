import React, { useEffect, useState } from 'react';

export async function formatCode(value: string, language: string) {
  if (language === 'python' || language === 'plaintext') {
    throw new Error(`${language} 暂不支持格式化`);
  }
  return `formatted:${language}:${value}`;
}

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
  formatCode?: (value: string, language: string) => string | Promise<string>;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: (value: string) => void | Promise<void>;
  onCancel?: () => void;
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
  formatCode,
  onOpenChange,
  onConfirm,
  onCancel,
}: MonacoDialogMockProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [draftValue, setDraftValue] = useState(value);
  const [formatError, setFormatError] = useState<string | undefined>();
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
      setFormatError(undefined);
    }
  }, [value, visible]);

  const closeDialog = () => {
    setVisible(false);
    onCancel?.();
  };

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
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              closeDialog();
            }
          }}
        >
          <button type="button" aria-label="Close" onClick={closeDialog}>
            x
          </button>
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
          {formatCode ? (
            <button
              type="button"
              disabled={resolvedReadOnly}
              onClick={() => {
                void Promise.resolve(formatCode(draftValue, language))
                  .then((nextValue) => {
                    setDraftValue(nextValue);
                    setFormatError(undefined);
                  })
                  .catch((reason: unknown) => {
                    setFormatError(
                      reason instanceof Error && reason.message ? reason.message : '格式化失败',
                    );
                  });
              }}
            >
              格式化
            </button>
          ) : null}
          {formatError ? <div role="alert">{formatError}</div> : null}
          <button type="button" onClick={closeDialog}>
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
