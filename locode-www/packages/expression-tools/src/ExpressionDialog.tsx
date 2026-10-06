import { expressionToolsText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { Alert, Button, Modal } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { defaultExpressionCalculate, getExpressionCalculateService } from './calculate-service';
import { ExpressionContent } from './ExpressionContent';
import type {
  ExpressionContentHandle,
  ExpressionDialogCalculateResult,
  ExpressionDialogProps,
} from './types';

function renderCalculateResult(result: ExpressionDialogCalculateResult) {
  if (typeof result === 'string' || typeof result === 'number') {
    return <Alert type="info" title={result} />;
  }
  return result ?? null;
}

export function ExpressionDialog({
  value,
  defaultValue = '',
  variables,
  params,
  customFunctionGroups,
  variableValueEditable,
  variableValuePlaceholder,
  open,
  defaultOpen = false,
  disabled = false,
  readOnly,
  readonly,
  trigger,
  showTrigger = true,
  includeDefaultCheckValue = true,
  onOpenChange,
  onChange,
  onConfirm,
  onCancel,
  onCalculate,
}: ExpressionDialogProps) {
  useCurrentLocale();
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const controlledValue = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlledValue ? value : internalValue;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const visible = open ?? internalOpen;
  const customVariables = variables ?? params;
  const [confirming, setConfirming] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [calculateResult, setCalculateResult] = useState<ExpressionDialogCalculateResult>();
  const contentRef = useRef<ExpressionContentHandle>(null);

  const setVisible = (nextOpen: boolean) => {
    if (open === undefined) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  useEffect(() => {
    if (!visible) {
      return;
    }
    setCalculateResult(undefined);
  }, [visible, currentValue, customVariables, includeDefaultCheckValue]);

  const handleOpen = () => {
    if (disabled || resolvedReadOnly) {
      return;
    }
    setVisible(true);
  };

  const handleCancel = () => {
    onCancel?.();
    setVisible(false);
  };

  const handleConfirm = async () => {
    const draftValue = contentRef.current?.getDraftValue() ?? '';
    const draftVariables = contentRef.current?.getDraftVariables() ?? [];
    setConfirming(true);
    try {
      if (!controlledValue) {
        setInternalValue(draftValue);
      }
      contentRef.current?.commitDraft(draftValue, draftVariables);
      onChange?.(draftValue);
      await onConfirm?.(draftValue);
      setVisible(false);
    } finally {
      setConfirming(false);
    }
  };

  const handleCalculate = async () => {
    const calculateFn =
      onCalculate ?? getExpressionCalculateService() ?? defaultExpressionCalculate;
    const draftValue = contentRef.current?.getDraftValue() ?? '';
    const draftVariables = contentRef.current?.getDraftVariables() ?? [];
    setCalculating(true);
    try {
      setCalculateResult(await calculateFn({ value: draftValue, variables: draftVariables }));
    } finally {
      setCalculating(false);
    }
  };

  const triggerNode = (() => {
    if (!showTrigger) {
      return null;
    }
    if (typeof trigger === 'function') {
      return trigger({
        value: currentValue ?? '',
        disabled,
        readOnly: resolvedReadOnly,
        openDialog: handleOpen,
      });
    }
    if (trigger) {
      return (
        <span className="expression-tools-trigger" onClick={handleOpen}>
          {trigger}
        </span>
      );
    }
    return (
      <textarea
        value={currentValue ?? ''}
        readOnly
        disabled={disabled}
        rows={3}
        placeholder={expressionToolsText('enterExpression')}
        className="expression-tools-trigger-textarea"
        onClick={handleOpen}
      />
    );
  })();

  return (
    <>
      {triggerNode}
      <Modal
        mask={{ blur: true, closable: false }}
        width={1160}
        centered
        className="expression-tools-modal"
        title={
          <div className="expression-tools__title">
            <strong>{expressionToolsText('ruleExpression')}</strong>
            <span>
              {expressionToolsText('buildConditionalExpressionsUsingFunctionsVariablesAnd')}
            </span>
          </div>
        }
        open={visible}
        confirmLoading={confirming}
        onCancel={handleCancel}
        footer={
          <div className="expression-tools-modal-footer">
            {calculateResult !== undefined ? (
              <div className="expression-tools-calculate-result">
                {renderCalculateResult(calculateResult)}
              </div>
            ) : null}
            <div className="expression-tools-modal-footer__buttons">
              <Button onClick={handleCancel}>{expressionToolsText('cancel')}</Button>
              <Button
                className="expression-tools-footer-calculate"
                title={expressionToolsText('calculationPreviewIsNotAvailableInThis')}
                loading={calculating}
                onClick={() => void handleCalculate()}
              >
                {expressionToolsText('calculate')}
              </Button>
              <Button type="primary" loading={confirming} onClick={() => void handleConfirm()}>
                {expressionToolsText('oK')}
              </Button>
            </div>
          </div>
        }
      >
        <ExpressionContent
          ref={contentRef}
          value={currentValue ?? ''}
          defaultValue={defaultValue}
          variables={variables}
          params={params}
          customFunctionGroups={customFunctionGroups}
          variableValueEditable={variableValueEditable}
          variableValuePlaceholder={variableValuePlaceholder}
          readOnly={resolvedReadOnly}
          includeDefaultCheckValue={includeDefaultCheckValue}
        />
      </Modal>
    </>
  );
}
