import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { MonacoContent } from './MonacoContent';
import type { MonacoDialogProps, MonacoDialogTriggerRenderProps } from './types';

function renderTrigger(
  trigger: MonacoDialogProps['trigger'],
  props: MonacoDialogTriggerRenderProps,
): ReactNode {
  if (typeof trigger === 'function') {
    return trigger(props);
  }
  return trigger ?? (
    <textarea
      className="monaco-dialog-trigger-textarea"
      value={props.value}
      readOnly
      disabled={props.disabled}
      rows={3}
      placeholder="点击打开编辑器"
      onClick={props.openDialog}
    />
  );
}

export function MonacoDialog({
  value,
  defaultValue = '',
  height = 260,
  open,
  defaultOpen = false,
  disabled = false,
  trigger,
  showTrigger = true,
  title = 'Monaco 编辑器',
  description,
  confirmText = '确定',
  cancelText = '取消',
  readonly,
  readOnly,
  language = 'javascript',
  className,
  style,
  theme,
  onOpenChange,
  onChange,
  onConfirm,
  onCancel,
}: MonacoDialogProps) {
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const controlledValue = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlledValue ? value ?? '' : internalValue;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const visible = open ?? internalOpen;
  const [draftValue, setDraftValue] = useState(currentValue);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setDraftValue(currentValue);
  }, [currentValue, visible]);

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
    onCancel?.();
    setVisible(false);
  };

  const handleConfirm = async () => {
    if (!controlledValue) {
      setInternalValue(draftValue);
    }
    onChange?.(draftValue);
    await onConfirm?.(draftValue);
    setVisible(false);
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
      {visible ? (
        <div
          role="dialog"
          aria-modal="true"
          className="monaco-dialog"
          onClick={handleCancel}
        >
          <div
            className="monaco-dialog__panel"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="monaco-dialog__header">
              <div className="monaco-dialog__title">
                <strong>{title}</strong>
                {description ? <span>{description}</span> : null}
              </div>
              <button
                type="button"
                aria-label="关闭"
                className="monaco-dialog__close"
                onClick={handleCancel}
              >
                ×
              </button>
            </div>
            <div className="monaco-dialog__body">
              <MonacoContent
                value={draftValue}
                onChange={(nextValue) => {
                  setDraftValue(nextValue);
                  onChange?.(nextValue);
                }}
                language={language}
                height={height}
                readOnly={resolvedReadOnly}
                className={className}
                style={style}
                theme={theme}
              />
            </div>
            <div className="monaco-dialog__footer">
              <button
                type="button"
                className="monaco-dialog__button monaco-dialog__button--cancel"
                onClick={handleCancel}
              >
                {cancelText}
              </button>
              <button
                type="button"
                className="monaco-dialog__button monaco-dialog__button--confirm"
                disabled={resolvedReadOnly}
                onClick={() => void handleConfirm()}
              >
                {confirmText}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
