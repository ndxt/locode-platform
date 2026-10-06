import { monacoToolsText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from 'antd';
import { MonacoContent } from './MonacoContent';
import type {
  MonacoContentHandle,
  MonacoDialogProps,
  MonacoDialogTriggerRenderProps,
} from './types';

function renderTrigger(
  trigger: MonacoDialogProps['trigger'],
  props: MonacoDialogTriggerRenderProps,
): ReactNode {
  if (typeof trigger === 'function') {
    return trigger(props);
  }
  return (
    trigger ?? (
      <textarea
        className="monaco-dialog-trigger-textarea"
        value={props.value}
        readOnly
        disabled={props.disabled}
        rows={3}
        placeholder={monacoToolsText('clickToOpenTheEditor')}
        onClick={props.openDialog}
      />
    )
  );
}

export function MonacoDialog({
  value,
  defaultValue = '',
  width = 800,
  height = 300,
  open,
  defaultOpen = false,
  disabled = false,
  trigger,
  showTrigger = true,
  title = monacoToolsText('monacoEditor'),
  readonly,
  readOnly,
  language = 'javascript',
  className,
  style,
  theme,
  autoFocusEditor = false,
  formatCode,
  onOpenChange,
  onChange,
  onConfirm,
  onCancel,
}: MonacoDialogProps) {
  useCurrentLocale();
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const controlledValue = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlledValue ? (value ?? '') : internalValue;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const visible = open ?? internalOpen;
  const [draftValue, setDraftValue] = useState(currentValue);
  const [confirming, setConfirming] = useState(false);
  const [formatting, setFormatting] = useState(false);
  const [formatError, setFormatError] = useState<string | undefined>();
  const editorRef = useRef<MonacoContentHandle | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setDraftValue(currentValue);
    setFormatError(undefined);
  }, [currentValue, visible]);

  useEffect(() => {
    if (!visible || !autoFocusEditor) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      editorRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoFocusEditor, visible]);

  const setVisible = (nextOpen: boolean) => {
    if (open === undefined) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  const handleOpen = () => {
    if (disabled) {
      return;
    }
    setVisible(true);
  };

  const handleCancel = () => {
    setVisible(false);
    onCancel?.();
  };

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      if (!controlledValue) {
        setInternalValue(draftValue);
      }
      onChange?.(draftValue);
      await onConfirm?.(draftValue);
      setVisible(false);
    } finally {
      setConfirming(false);
    }
  };

  const handleFormat = async () => {
    if (!formatCode || resolvedReadOnly) {
      return;
    }
    setFormatting(true);
    setFormatError(undefined);
    try {
      const nextValue = await formatCode(editorRef.current?.getValue() ?? draftValue, language);
      setDraftValue(nextValue);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => editorRef.current?.focus(), 0);
      }
    } catch (reason: unknown) {
      setFormatError(
        reason instanceof Error && reason.message
          ? reason.message
          : monacoToolsText('formattingFailedCheckTheContent'),
      );
    } finally {
      setFormatting(false);
    }
  };

  const triggerNode = showTrigger
    ? renderTrigger(trigger, {
        value: currentValue,
        disabled,
        readOnly: resolvedReadOnly,
        openDialog: handleOpen,
      })
    : null;

  return (
    <>
      {triggerNode}
      <Modal
        mask={{ blur: true, closable: false }}
        width={width}
        centered
        title={title}
        open={visible}
        confirmLoading={confirming}
        onOk={() => void handleConfirm()}
        onCancel={handleCancel}
        focusable={{ focusTriggerAfterClose: false }}
        footer={
          formatCode ? (
            <div className="monaco-dialog-footer">
              <div className="monaco-dialog-footer-left">
                <Button
                  type="default"
                  disabled={resolvedReadOnly || confirming}
                  loading={formatting}
                  onClick={() => void handleFormat()}
                >
                  {monacoToolsText('format')}
                </Button>
                {formatError ? (
                  <span role="alert" className="monaco-dialog-format-error">
                    {formatError}
                  </span>
                ) : null}
              </div>
              <div className="monaco-dialog-footer-actions">
                <Button disabled={confirming || formatting} onClick={handleCancel}>
                  {monacoToolsText('cancel')}
                </Button>
                <Button
                  type="primary"
                  disabled={formatting}
                  loading={confirming}
                  onClick={() => void handleConfirm()}
                >
                  {monacoToolsText('oK')}
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        <MonacoContent
          ref={editorRef}
          value={draftValue}
          onChange={(nextValue) => {
            setDraftValue(nextValue);
            setFormatError(undefined);
            onChange?.(nextValue);
          }}
          language={language}
          height={height}
          fontSize={14}
          wordWrap="on"
          readOnly={resolvedReadOnly}
          className={className}
          style={style}
          theme={theme}
        />
      </Modal>
    </>
  );
}
