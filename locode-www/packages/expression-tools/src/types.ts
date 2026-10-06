import type { ReactNode } from 'react';

export interface ExpressionFunctionItem {
  key: string;
  title: string;
  label: string;
  info?: string | undefined;
}

export interface ExpressionFunctionGroup {
  key: string;
  title: string;
  children: ExpressionFunctionItem[];
}

export interface ExpressionCustomFunctionGroup {
  /** Stable UI identity when the display title changes with locale. */
  key?: string | undefined;
  title: string;
  items: ExpressionFunctionItem[];
}

export interface ExpressionVariable {
  id?: string | undefined;
  key?: string | undefined;
  name?: string | undefined;
  label?: string | undefined;
  type?: string | undefined;
  value?: string | undefined;
  insertText?: string | undefined;
}

export interface ExpressionDialogTriggerRenderProps {
  value: string;
  disabled: boolean;
  readOnly: boolean;
  openDialog: () => void;
}

export interface ExpressionDialogCalculatePayload {
  value: string;
  variables: ExpressionVariable[];
}

export type ExpressionDialogCalculateResult = ReactNode | null | undefined | void;

export interface ExpressionContentProps {
  value?: string | undefined;
  defaultValue?: string | undefined;
  variables?: ExpressionVariable[] | undefined;
  params?: ExpressionVariable[] | undefined;
  customFunctionGroups?: ExpressionCustomFunctionGroup[] | undefined;
  variableValueEditable?: boolean | undefined;
  variableValuePlaceholder?: string | undefined;
  readOnly?: boolean | undefined;
  readonly?: boolean | undefined;
  includeDefaultCheckValue?: boolean | undefined;
  onDraftChange?: ((value: string) => void) | undefined;
  onVariablesChange?: ((variables: ExpressionVariable[]) => void) | undefined;
}

export interface ExpressionDialogProps extends ExpressionContentProps {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  disabled?: boolean | undefined;
  trigger?: ReactNode | ((props: ExpressionDialogTriggerRenderProps) => ReactNode);
  showTrigger?: boolean | undefined;
  onOpenChange?: (open: boolean) => void;
  onChange?: (value: string) => void;
  onConfirm?: (value: string) => void | Promise<void>;
  onCancel?: () => void;
  onCalculate?: (
    payload: ExpressionDialogCalculatePayload,
  ) => ExpressionDialogCalculateResult | Promise<ExpressionDialogCalculateResult>;
}

export interface ExpressionContentHandle {
  getDraftValue: () => string;
  getDraftVariables: () => ExpressionVariable[];
  commitDraft: (value?: string, variables?: ExpressionVariable[]) => void;
}
