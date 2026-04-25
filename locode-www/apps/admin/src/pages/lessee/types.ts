export type LesseeRow = Record<string, unknown> & {
  topUnit?: string;
  tenantName?: string;
  tenantStatus?: string;
  logoFileId?: string;
};

export type LesseeAdminRow = Record<string, unknown> & {
  userCode?: string;
  userName?: string;
  roleCode?: string;
  authParams?: string | string[];
};

export type RemoveTenantProps = {
  row: LesseeRow;
};

export type SetAdminProps = {
  tenant: LesseeRow;
  row?: LesseeAdminRow;
  admins: LesseeAdminRow[];
  onOk: () => void;
};

export type TransferTenantProps = {
  row: LesseeRow;
  onOk: () => void;
};

export type AdminRoleProps = {
  value?: unknown;
  roleName: (value: unknown) => string;
};

export type AdminOperationProps = {
  row?: LesseeAdminRow;
  tenant: LesseeRow;
  admins: LesseeAdminRow[];
  onReload: () => Promise<void>;
  onRemove: (row: LesseeAdminRow) => Promise<void>;
};
