export interface FormulaExpressionValue {
  id: string;
  name: string;
  expression: string;
  description: string;
  topUnit?: string | undefined;
}

export type FormulaReferenceKind = 'user' | 'organization' | 'role' | 'job';

export interface FormulaReferenceItem {
  id: string;
  code: string;
  name: string;
  kind: FormulaReferenceKind;
  description?: string | undefined;
  meta?: Record<string, string | number> | undefined;
}

export interface FormulaPreviewHit {
  id: string;
  userCode: string;
  userName: string;
  loginName: string;
  organization: string;
  source: string;
}

export type FormulaPreviewUser = FormulaPreviewHit;

export interface FormulaDialogServiceOptions {
  topUnit?: string | undefined;
  unitCode?: string | undefined;
  apiPrefix?: string | undefined;
}

export interface FormulaDialogLoadReferencesPayload extends FormulaDialogServiceOptions {
  kind: FormulaReferenceKind;
  keyword?: string | undefined;
}

export interface FormulaDialogService {
  listFormulas?: (
    options: FormulaDialogServiceOptions & { keyword?: string | undefined },
  ) => Promise<FormulaExpressionValue[]>;
  createFormula?: (
    value: FormulaExpressionValue,
    options: FormulaDialogServiceOptions,
  ) => Promise<FormulaExpressionValue>;
  updateFormula?: (
    value: FormulaExpressionValue,
    options: FormulaDialogServiceOptions,
  ) => Promise<FormulaExpressionValue>;
  deleteFormula?: (formulaCode: string, options: FormulaDialogServiceOptions) => Promise<void>;
  previewUsers?: (
    payload: FormulaDialogServiceOptions & { formula: string; formulaCode?: string | undefined },
  ) => Promise<FormulaPreviewHit[]>;
  loadReferences?: (
    payload: FormulaDialogLoadReferencesPayload,
  ) => Promise<FormulaReferenceItem[]>;
}

export type FormulaDialogHostCommandExecutor = (
  commandId: string,
  payload?: unknown,
) => unknown | Promise<unknown>;

export interface FormulaContentProps {
  value: FormulaExpressionValue | null;
  topUnit?: string | undefined;
  unitCode?: string | undefined;
  apiPrefix?: string | undefined;
  service?: FormulaDialogService | undefined;
  readonly?: boolean | undefined;
  readOnly?: boolean | undefined;
  referenceKinds?: FormulaReferenceKind[] | undefined;
  open?: boolean | undefined;
  onDraftChange?: ((value: FormulaExpressionValue) => void) | undefined;
}

export interface FormulaContentHandle {
  getDraft: () => FormulaExpressionValue;
}

export interface FormulaDialogProps {
  open: boolean;
  value: FormulaExpressionValue | null;
  topUnit?: string | undefined;
  unitCode?: string | undefined;
  apiPrefix?: string | undefined;
  service?: FormulaDialogService | undefined;
  readonly?: boolean | undefined;
  readOnly?: boolean | undefined;
  referenceKinds?: FormulaReferenceKind[] | undefined;
  onCancel: () => void;
  onConfirm: (value: FormulaExpressionValue) => void | Promise<void>;
}
