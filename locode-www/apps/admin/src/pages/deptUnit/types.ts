export type UnitRow = Record<string, unknown> & {
  key?: string;
  title?: string;
  unitCode?: string;
  unitName?: string;
  children?: UnitRow[];
};

export type UnitUserRow = Record<string, unknown> & {
  userUnitId?: string;
  userCode?: string;
  userName?: string;
};
