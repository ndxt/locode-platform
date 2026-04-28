export type UnitRow = Record<string, unknown> & {
  key?: string;
  title?: string;
  unitCode?: string;
  unitName?: string;
  subUnits?: UnitRow[];
  children?: UnitRow[];
};

export type UnitUserRow = Record<string, unknown> & {
  userUnitId?: string;
  userCode?: string;
  userName?: string;
};

export type UnitTitleProps = {
  node: UnitRow;
  topUnit: string;
  onReload: () => Promise<void>;
  onRemove: (row: UnitRow) => Promise<void>;
};

export type UnitUserOperationProps = {
  row?: UnitUserRow;
  topUnit: string;
  unit: UnitRow;
  disabledUserCodes: string[];
  onReload: () => Promise<void>;
  onRemove: (row: UnitUserRow) => Promise<void>;
};
