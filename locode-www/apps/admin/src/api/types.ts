export type ApiParams = Record<string, unknown>;

export type OrgUnitParams = {
  topUnit: string;
  unitCode: string;
  [key: string]: unknown;
};

export type LdapSyncData = {
  id: string | number;
};

export type CoreResponsePayload = {
  code?: number;
  message?: string;
  data?: {
    originMessage?: string;
  };
};

export type AutoLoginCacheRow = {
  userCode?: string;
  username?: string;
  loginSource?: string;
};

export type AutoLoginCacheMap = Record<string, AutoLoginCacheRow | undefined>;

export type FileUploadProgress = (progress: { percent: number }) => void;
