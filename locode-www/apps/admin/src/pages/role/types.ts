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
  appName?: string;
  applicationId?: string;
  moduleId?: string;
  moduleName?: string;
  optApiId?: string;
  optName?: string;
  modules?: RolePowerNode[];
  optApis?: RolePowerNode[];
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

export type RoleMenuLabelProps = {
  row: RoleRow;
  onReload: () => Promise<void>;
  onRemove: (row: RoleRow) => Promise<void>;
};

export type RoleUserOperationProps = {
  row?: RoleUserRow;
  role: RoleRow;
  onRemove: (row: RoleUserRow) => Promise<void>;
};
