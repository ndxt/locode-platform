export type UnitRow = Record<string, unknown>;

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

export type TreeNodeProps = {
  node: any;
  selectedCode: string;
  onSelect: (code: string) => void;
  onRemove: (code: string) => void;
  onReload: () => void;
  isSA: boolean;
  topUnit: string;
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
