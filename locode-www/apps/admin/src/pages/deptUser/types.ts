export type UserTreeRow = Record<string, unknown> & {
  key?: string;
  title?: string;
  children?: UserTreeRow[];
  userCode?: string;
  userUnitId?: string;
  userName?: string;
  loginName?: string;
};

export type UserRow = Record<string, unknown> & {
  userCode?: string;
  userName?: string;
  loginName?: string;
};

export type UserTitleProps = {
  node: UserTreeRow;
  onReload: () => Promise<void>;
  onRemove: (row: UserRow) => Promise<void>;
};

export type UnitNameProps = {
  value?: unknown;
  row?: UserRow;
};

export type UnitOperationProps = {
  row?: UserRow;
  user: UserRow;
  onReload: () => Promise<void>;
  onRemove: (row: UserRow) => Promise<void>;
};

export type RoleOperationProps = {
  row?: UserRow;
  user: UserRow;
  onRemove: (row: UserRow) => Promise<void>;
};
