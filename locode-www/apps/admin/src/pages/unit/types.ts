export type UnitRow = Record<string, unknown> & {
  unitCode?: string;
  unitName?: string;
  children?: UnitRow[];
};

export type UnitUserRow = {
  key: string;
  userUnitId?: string;
  userCode?: string;
  userName?: string;
  loginName?: string;
  userStationText?: string;
  userRankText?: string;
  userPostText?: string;
  relTypeText?: string;
  [key: string]: unknown;
};

export type UserWaitRow = {
  key: string;
  userCode?: string;
  userName?: string;
  loginName?: string;
  unitName?: string;
  applyState?: string;
  [key: string]: unknown;
};

export type UnitTitleProps = {
  node: UnitRow;
  topUnit: string;
  isSA: boolean;
  onReload: () => void;
  onRemove: (unitCode: string) => Promise<void>;
};

export type UnitUserOperationProps = {
  row?: UnitUserRow;
  topUnit: string;
  unit: UnitRow;
  disabledUserCodes: string[];
  isSA: boolean;
  onReload: () => Promise<void>;
  onRemove: (userUnitId: string) => Promise<void>;
};

export type UserWaitOperationProps = {
  row?: UserWaitRow;
  onRevoke: (userCode: string) => Promise<void>;
};

export type SyncLdapOperationProps = {
  row?: LdapRow;
  topUnit: string;
  syncingId: string;
  onReload: () => Promise<void>;
  onSync: (row: LdapRow) => Promise<void>;
  onRemove: (directoryId: string) => Promise<void>;
};

export type SetUnitProps = {
  topUnit: string;
  parent?: Record<string, unknown>;
  row?: Record<string, unknown>;
  onOk?: () => void;
};

export type SetUnitUserProps = {
  topUnit: string;
  unit: Record<string, unknown>;
  row?: Record<string, unknown>;
  disabledUserCodes?: string[];
  onOk?: () => void;
};

export type SetSyncLdapProps = {
  topUnit: string;
  row?: Record<string, unknown>;
  onOk?: () => void;
};

export type SyncLdapProps = {
  topUnit: string;
};

export type LdapRow = {
  key: string;
  directoryId?: string;
  directoryName?: string;
  directoryUrl?: string;
  [key: string]: unknown;
};

export type QueryUserProps = {
  topUnit: string;
  unitCode: string;
  unitName: string;
};

export type QueryUserOperationProps = {
  row?: QueryRow;
  topUnit: string;
  unitCode: string;
  unitName: string;
  onInvited: () => void;
};

export type QueryRow = {
  key: string;
  userCode?: string;
  userName?: string;
  loginName?: string;
  phoneNumber?: string;
  emailId?: string;
  invited?: boolean;
  [key: string]: unknown;
};

export type QueryParams = {
  userName?: string;
  loginName?: string;
  phoneNumber?: string;
  emailId?: string;
};

export type InviteUserProps = {
  topUnit: string;
  unitCode: string;
  unitName: string;
  row: Record<string, unknown>;
  onOk?: () => void;
};
