import { Button, Modal } from 'antd';
import { useRef, useState } from 'react';
import { FormulaContent } from './FormulaContent';
import type { FormulaContentHandle, FormulaDialogProps } from './types';

export function FormulaDialog({
  open,
  value,
  topUnit,
  unitCode,
  apiPrefix,
  service,
  readonly,
  readOnly,
  referenceKinds,
  onCancel,
  onConfirm,
}: FormulaDialogProps) {
  const [confirming, setConfirming] = useState(false);
  const contentRef = useRef<FormulaContentHandle>(null);
  const resolvedReadOnly = readOnly ?? readonly ?? false;

  const confirmDraft = async () => {
    const draft = contentRef.current?.getDraft();
    if (!draft) {
      return;
    }
    setConfirming(true);
    try {
      await onConfirm(draft);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      width={1240}
      centered
      className="formula-tools-expression-modal"
      title={
        <div className="formula-tools-expression__title">
          <strong>修改权限表达式</strong>
          <span>通过表达式组合组织、角色、岗位等条件，定义权限范围</span>
        </div>
      }
      open={open}
      onCancel={onCancel}
      footer={[
        <Button key="cancel" onClick={onCancel}>
          取消
        </Button>,
        <Button
          key="confirm"
          type="primary"
          loading={confirming}
          disabled={resolvedReadOnly}
          onClick={() => void confirmDraft()}
        >
          确定
        </Button>,
      ]}
    >
      <FormulaContent
        ref={contentRef}
        open={open}
        value={value}
        topUnit={topUnit}
        unitCode={unitCode}
        apiPrefix={apiPrefix}
        service={service}
        readonly={readonly}
        readOnly={readOnly}
        referenceKinds={referenceKinds}
      />
    </Modal>
  );
}

