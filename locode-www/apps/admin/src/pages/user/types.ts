export type UserTab = 'O' | 'U' | 'T';

export type UserRow = {
  key?: string;
  userCode?: string;
  userName?: string;
  loginName?: string;
  roleCode?: string;
  roleName?: string;
  phoneNumber?: string;
  emailId?: string;
  userType?: string;
  userStatus?: string;
  jobNumber?: string;
  userOrder?: number | string;
  userTag?: string;
  userWord?: string;
  unitName?: string;
  unitCode?: string;
  unitPathName?: string;
  userUnitId?: string;
  applyState?: string;
  [key: string]: unknown;
};

export type UserListParams = {
  topUnit?: string;
  userName?: string;
  phoneNumber?: string;
  unitCode?: string;
  userStation?: string;
  userRank?: string;
  userTag?: string;
  subUnit?: boolean;
  [key: string]: unknown;
};

export type UserOperationProps = {
  row?: UserRow;
  activeLeft: UserTab;
  isSA: boolean;
  onReload: () => Promise<void>;
  onRemove: (row: UserRow) => Promise<void>;
  onRevoke: (row: UserRow) => Promise<void>;
};

export type UnitNameProps = {
  value?: unknown;
  row?: UserRow;
};

export type UnitOperationProps = {
  row?: UserRow;
  user: UserRow;
  unitCount: number;
  onReload: () => Promise<void>;
  onRemove: (row: UserRow) => Promise<void>;
};

export type RoleOperationProps = {
  row?: UserRow;
  user: UserRow;
  onRemove: (row: UserRow) => Promise<void>;
};

export type CheckUserProps = {
  row: Record<string, unknown>;
  onOk?: () => void;
};

export type CheckUserData = Record<string, unknown> & {
  isAccept?: boolean;
};

export type SetPasswordProps = {
  row: Record<string, unknown>;
  onOk?: () => void;
};

export type SetUserProps = {
  row?: Record<string, unknown>;
  onOk?: () => void;
};

export type SetUserRoleProps = {
  user: Record<string, unknown>;
  onOk?: () => void;
};

export type SetUserUnitProps = {
  user?: Record<string, unknown>;
  row?: Record<string, unknown>;
  disabledUnit?: Array<Record<string, unknown>>;
  onOk?: () => void;
};
