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