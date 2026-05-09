export type TenantRow = Record<string, unknown> & {
  key?: string;
  label?: string;
  topUnit?: string;
  tenantName?: string;
  tenantStatus?: string;
  logoFileId?: string;
};

export type TenantSearch = {
  tenantName?: string;
};

export type SetQuotaProps = {
  row: TenantRow;
  onOk: () => void;
};

export type SetTenantProps = {
  row?: TenantRow;
  onOk: () => void;
};
