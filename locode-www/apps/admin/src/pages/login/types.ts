import type { ReactNode } from 'react';

export type LastRoute = { pathname?: string };

export type LoginMode = 'password' | 'enterprise';

export type LoginForm = {
  directoryId?: string;
  username?: string;
  password?: string;
  checkCode?: string;
  autoLogin?: boolean;
};

export type LoginSetPasswordForm = {
  username?: string;
  password?: string;
  newPassword?: string;
  password2?: string;
};

export type DirectoryOption = { label: string; value: string };

export type LoginInfo = {
  userCode?: string;
  loginSource?: string;
};

export type LoginPayload = {
  code?: number;
  message?: string;
  data?: {
    accessToken?: string;
    lastAccessToken?: string;
  };
};

export type SaveMeRow = {
  username?: string;
  userCode?: string;
  loginSource?: string;
  pwd?: string;
};

export type SaveMeMap = Record<string, SaveMeRow>;

export type LdapDirectoryRow = Record<string, unknown>;
export type LdapDirectoryListPayload = {
  code?: number;
  data?: LdapDirectoryRow[];
};

export type LoginItemsArgs = {
  loading: boolean;
  onChangeName: (event: { target?: { value?: string } }) => void;
  captchaNode: ReactNode;
};

export type EnterpriseLoginItemsArgs = LoginItemsArgs & {
  directoryOptions: DirectoryOption[];
};

export type FormItemConfig = Record<string, unknown>;

export type LoginSetPasswordProps = {
  username?: string;
};
