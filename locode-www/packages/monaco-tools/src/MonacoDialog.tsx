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
        placeholder="点击打开编辑器"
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
  title = 'Monaco 编辑器',
  readonly,
  readOnly,
  language = 'javascript',
  className,
  style,
  theme,
  autoFocusEditor = false,
  onOpenChange,
  onChange,
  onConfirm,
  onCancel,
}: MonacoDialogProps) {
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const controlledValue = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlledValue ? (value ?? '') : internalValue;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const visible = open ?? internalOpen;
  const [draftValue, setDraftValue] = useState(currentValue);
  const [confirming, setConfirming] = useState(false);
  const editorRef = useRef<MonacoContentHandle | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setDraftValue(currentValue);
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
    onCancel?.();
    setVisible(false);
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
      >
        <MonacoContent
          ref={editorRef}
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
      </Modal>
    </>
  );
}
