import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from 'antd';
import { VditorContent } from './VditorContent';
import type {
  VditorContentHandle,
  VditorDialogProps,
  VditorDialogTriggerRenderProps,
} from './types';

function renderTrigger(
  trigger: VditorDialogProps['trigger'],
  props: VditorDialogTriggerRenderProps,
): ReactNode {
  if (typeof trigger === 'function') {
    return trigger(props);
  }
  return (
    trigger ?? (
      <textarea
        className="vditor-tools-dialog-trigger-textarea"
        value={props.value}
        readOnly
        disabled={props.disabled}
        rows={3}
        placeholder="点击打开 Markdown 编辑器"
        onClick={props.openDialog}
      />
    )
  );
}

export function VditorDialog({
  value,
  defaultValue = '',
  width = 960,
  height = 560,
  open,
  defaultOpen = false,
  disabled = false,
  trigger,
  showTrigger = true,
  title = 'Markdown 编辑器',
  readonly,
  readOnly,
  className,
  style,
  theme,
  mode = 'ir',
  placeholder,
  upload,
  options,
  autoFocusEditor = false,
  onOpenChange,
  onChange,
  onConfirm,
  onCancel,
}: VditorDialogProps) {
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const controlledValue = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlledValue ? (value ?? '') : internalValue;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const visible = open ?? internalOpen;
  const [draftValue, setDraftValue] = useState(currentValue);
  const [confirming, setConfirming] = useState(false);
  const editorRef = useRef<VditorContentHandle | null>(null);

  useEffect(() => {
    if (visible) {
      setDraftValue(currentValue);
    }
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
    if (!disabled) {
      setVisible(true);
    }
  };

  const handleCancel = () => {
    setVisible(false);
    onCancel?.();
  };

  const handleConfirm = async () => {
    const nextValue = editorRef.current?.getValue() ?? draftValue;
    setConfirming(true);
    try {
      if (!controlledValue) {
        setInternalValue(nextValue);
      }
      onChange?.(nextValue);
      await onConfirm?.(nextValue);
      setVisible(false);
    } finally {
      setConfirming(false);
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
          <div className="vditor-tools-dialog-footer">
            <Button disabled={confirming} onClick={handleCancel}>
              取消
            </Button>
            <Button
              type="primary"
              disabled={resolvedReadOnly}
              loading={confirming}
              onClick={() => void handleConfirm()}
            >
              确定
            </Button>
          </div>
        }
      >
        <VditorContent
          ref={editorRef}
          value={draftValue}
          onChange={(nextValue) => {
            setDraftValue(nextValue);
            onChange?.(nextValue);
          }}
          height={height}
          minHeight={360}
          readOnly={resolvedReadOnly}
          className={className}
          style={style}
          theme={theme}
          mode={mode}
          placeholder={placeholder}
          upload={upload}
          options={options}
        />
      </Modal>
    </>
  );
}
