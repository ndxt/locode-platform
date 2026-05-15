import type { CSSProperties, ReactNode } from 'react';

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
  placeholder: string;
  disabled: boolean;
  readOnly: boolean;
  openDialog: () => void;
}

export interface ExpressionDialogCalculatePayload {
  value: string;
  variables: ExpressionVariable[];
}

export type ExpressionDialogCalculateResult = ReactNode | null | undefined | void;

export interface ExpressionDialogProps {
  value?: string | undefined;
  defaultValue?: string | undefined;
  variables?: ExpressionVariable[] | undefined;
  params?: ExpressionVariable[] | undefined;
  functionGroups?: ExpressionFunctionGroup[] | undefined;
  customFunctionGroups?: ExpressionCustomFunctionGroup[] | undefined;
  operators?: string[] | undefined;
  variableValueEditable?: boolean | undefined;
  variableValuePlaceholder?: string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  readonly?: boolean | undefined;
  placeholder?: string | undefined;
  rows?: number | undefined;
  title?: ReactNode | undefined;
  description?: ReactNode | undefined;
  modalWidth?: number | undefined;
  modalClassName?: string | undefined;
  editorHeight?: number | undefined;
  trigger?: ReactNode | ((props: ExpressionDialogTriggerRenderProps) => ReactNode);
  showTrigger?: boolean | undefined;
  triggerClassName?: string | undefined;
  triggerStyle?: CSSProperties | undefined;
  confirmText?: string | undefined;
  cancelText?: string | undefined;
  calculateText?: string | undefined;
  showCalculate?: boolean | undefined;
  calculateTitle?: string | undefined;
  functionTabLabel?: string | undefined;
  variableTabLabel?: string | undefined;
  includeDefaultCheckValue?: boolean | undefined;
  emptyVariablesText?: ReactNode | undefined;
  emptyFunctionTitle?: ReactNode | undefined;
  emptyFunctionDescription?: ReactNode | undefined;
  onOpenChange?: (open: boolean) => void;
  onDraftChange?: (value: string) => void;
  onVariablesChange?: (variables: ExpressionVariable[]) => void;
  onChange?: (value: string) => void;
  onConfirm?: (value: string) => void | Promise<void>;
  onCancel?: () => void;
  onCalculate?: (
    payload: ExpressionDialogCalculatePayload,
  ) => ExpressionDialogCalculateResult | Promise<ExpressionDialogCalculateResult>;
}

export interface MonacoEditorHandle {
  focus: () => void;
  getValue: () => string;
  setValue: (value: string) => void;
}

export interface MonacoEditorProps {
  value?: string | undefined;
  language?: string | undefined;
  readonly?: boolean | undefined;
  readOnly?: boolean | undefined;
  height?: number | string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  theme?: string | undefined;
  onChange?: (value: string) => void;
}

export interface ExpressionMonacoEditorHandle {
  insertText: (text: string, cursorOffset?: number) => void;
  focus: () => void;
}

export interface ExpressionMonacoEditorProps {
  value: string;
  onChange: (value: string) => void;
  height?: number | string | undefined;
  readonly?: boolean | undefined;
  readOnly?: boolean | undefined;
  className?: string | undefined;
}
