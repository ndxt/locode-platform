export type RoleRow = Record<string, unknown> & {
  roleCode?: string;
  roleName?: string;
  roleType?: string;
  roleDesc?: string;
  applicationId?: string;
};

export type RoleUserRow = Record<string, unknown> & {
  userCode?: string;
  userName?: string;
};

export type RoleUserData = Record<string, unknown> & {
  roleCode?: string;
  roleName?: string;
  userCode?: string;
  date?: unknown[];
};

export type RolePowerNode = Record<string, unknown> & {
  key?: string;
  title?: string;
  optApiId?: string;
  children?: RolePowerNode[];
  isBlue?: boolean;
};

export type SetRoleProps = {
  row?: RoleRow;
  app?: Record<string, unknown>;
  onOk: (row?: RoleRow) => void;
};

export type SetRoleUserProps = {
  role: RoleRow;
  disabledUser: Array<Record<string, unknown>>;
  onOk: () => void;
};
