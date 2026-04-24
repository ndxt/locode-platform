export type UserTab = 'O' | 'U' | 'T';

export type UserRow = {
  key?: string;
  userCode?: string;
  userName?: string;
  loginName?: string;
  phoneNumber?: string;
  emailId?: string;
  userType?: string;
  userStatus?: string;
  jobNumber?: string;
  userOrder?: number | string;
  userTag?: string;
  userWord?: string;
  unitName?: string;
  applyState?: string;
  [key: string]: unknown;
};

export type UserListParams = {
  userName: string;
  phoneNumber: string;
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
