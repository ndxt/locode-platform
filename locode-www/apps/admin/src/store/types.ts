export type DictOption = {
  dataCode: string | number;
  dataValue: string;
  dataOrder?: string | number;
  disabled?: boolean;
  color?: string;
};

export type UserInfo = {
  loginName?: string;
  topUnit?: string;
  tenantRole?: string;
  appSet?: {
    locode?: {
      topUnit?: string;
    };
  };
  [key: string]: unknown;
};

export type AppConfig = {
  catchCodes: number[];
  auth: string[];
  noAuth: string[];
  uploadSize: number;
  uploadImageSuffix: string;
  uploadImageType: string[];
  db: {
    name: string;
    version: number;
    store: string;
  };
};

export type ApiPayload<T = unknown> = {
  code?: number;
  message?: string;
  data?: T;
};

export type ReloadUserMode = 'info' | 'appSet' | 'tenants';

export type AppState = {
  config: AppConfig;
  dict: Record<string, DictOption[]>;
  userInfo: UserInfo | null;
  appInfo: Record<string, unknown>;
  loadedAppId: string;
  accessToken: string;
  themeDark: boolean;
  setAccessToken: (token: string) => void;
  setUserInfo: (userInfo: UserInfo | null) => void;
  setAppInfo: (applicationId: string, appInfo: Record<string, unknown>) => void;
  setThemeDark: (themeDark: boolean) => void;
  setDict: (catalogCode: string, options: DictOption[]) => void;
  reloadUser: (mode?: ReloadUserMode) => Promise<UserInfo>;
  reloadApp: (applicationId: string) => Promise<Record<string, unknown>>;
  logout: () => Promise<void>;
  clearSession: () => void;
};
