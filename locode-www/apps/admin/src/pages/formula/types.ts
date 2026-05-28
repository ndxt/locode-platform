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
