export type PersonalRow = Record<string, unknown>;

export type TenantRow = PersonalRow & {
  topUnit?: string;
  tenantName?: string;
  applied?: boolean;
};

export type JoinTenantProps = {
  onOk?: () => void;
};

export type AutoLoginProps = {
  value?: unknown;
};

export type LoginOperationProps = {
  row?: PersonalRow;
  onCancelAutoLogin: (row: PersonalRow) => Promise<void>;
  onDelete: (row: PersonalRow) => Promise<void>;
};

export type PersonalUserProps = {
  userInfo: Record<string, unknown>;
  onOk?: () => void;
};

export type PersonalPasswordProps = {
  userInfo: Record<string, unknown>;
};

export type SetInfoItemsOptions = {
  disabledDate?: (date: unknown) => boolean;
};

export type OrgOperateProps = {
  item: PersonalRow;
  active: string;
  onQuit: (topUnit: string) => Promise<void>;
  onRevoke: (topUnit: string) => Promise<void>;
  onReply: (topUnit: string, accept: boolean) => Promise<void>;
};

export type TenantOperationProps = {
  row?: TenantRow;
  onApply: (row: TenantRow) => Promise<void>;
};
