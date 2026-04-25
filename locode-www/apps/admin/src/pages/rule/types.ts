export type RuleSearchParams = {
  ruleName?: string;
  ruleType?: string;
};

export type RuleParamRow = {
  key: string;
  name?: string;
  type?: string;
  value?: string;
};

export type RuleRow = {
  ruleId?: string;
  ruleName?: string;
  ruleType?: string;
  ruleFormula?: string;
  faultMessage?: string;
  ruleDesc?: string;
  ruleParamDesc?: string | Record<string, { name?: string; type?: string }>;
  ruleParamSum?: number;
  topUnit?: string;
  paramsTemp?: RuleParamRow[];
  [key: string]: unknown;
};

export type SetRuleProps = {
  row?: RuleRow;
  readonly?: boolean;
  onOk?: (row?: RuleRow) => void;
};

export type RuleFormOptions = {
  readonly?: boolean;
};

export type RuleTypeProps = {
  value?: unknown;
};

export type RuleOperationProps = {
  row?: RuleRow;
  topUnit: string;
  onReload: () => Promise<void>;
  onRemove: (row: RuleRow) => Promise<void>;
};

export type RuleParamsProps = {
  params: RuleParamRow[];
  readonly?: boolean;
  onAdd: () => void;
  onChange: (index: number, patch: Partial<RuleParamRow>) => void;
  onRemove: (index: number) => void;
};

export type RuleSetExpressionProps = {
  value?: string;
  readonly?: boolean;
  params?: RuleParamRow[];
  onChange?: (value: string) => void;
};
