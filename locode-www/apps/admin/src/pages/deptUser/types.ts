export type UserTreeRow = Record<string, unknown> & {
  key?: string;
  title?: string;
  children?: UserTreeRow[];
  userCode?: string;
  userName?: string;
  loginName?: string;
};

export type UserRow = Record<string, unknown> & {
  userCode?: string;
  userName?: string;
  loginName?: string;
};
