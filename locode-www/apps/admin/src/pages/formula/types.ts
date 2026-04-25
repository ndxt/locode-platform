export type FormulaSearchParams = {
  formulaName?: string;
};

export type FormulaRow = {
  formulaCode?: string;
  formulaName?: string;
  roleFormula?: string;
  formulaDesc?: string;
  topUnit?: string;
  lastUpdateTime?: string;
  [key: string]: unknown;
};

export type FormulaUserRow = {
  userCode?: string;
  userName?: string;
  loginName?: string;
  [key: string]: unknown;
};

export type FormulaAppointType = 'U' | 'D' | 'RO' | 'XZ';

export type FormulaAppointMap = Record<FormulaAppointType, string[]>;

export type FormulaAppointPayload = {
  type: FormulaAppointType;
  value: string[];
};

export type FormulaOperationProps = {
  row?: FormulaRow;
  topUnit: string;
  onReload: () => Promise<void>;
  onRemove: (row: FormulaRow) => Promise<void>;
};

export type SetFormulaProps = {
  row?: FormulaRow;
  onOk?: () => void;
};

export type SetAppointProps = {
  type: FormulaAppointType;
  value?: string[];
  onOk?: (payload: FormulaAppointPayload) => void;
};
