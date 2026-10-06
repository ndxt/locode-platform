import { formulaToolsText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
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
  useCurrentLocale();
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
          <strong>{formulaToolsText('editPermissionExpression')}</strong>
          <span>{formulaToolsText('definePermissionsByCombiningOrganizationsRolesPositions')}</span>
        </div>
      }
      open={open}
      onCancel={onCancel}
      footer={[
        <Button key="cancel" onClick={onCancel}>
          {formulaToolsText('cancel')}
        </Button>,
        <Button
          key="confirm"
          type="primary"
          loading={confirming}
          disabled={resolvedReadOnly}
          onClick={() => void confirmDraft()}
        >
          {formulaToolsText('oK')}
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
