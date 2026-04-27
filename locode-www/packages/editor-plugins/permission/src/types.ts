export type PermissionViewId =
  | 'permission.menu'
  | 'permission.role'
  | 'permission.org'
  | 'permission.user';

export type PermissionMenuType = 'directory' | 'menu' | 'button';

export type PermissionMenuStatus = 'enabled' | 'hidden';

export type PermissionMenuOpenMode = 'internal' | 'new-tab';

export interface PermissionMenuItem {
  id: string;
  parentId: string | null;
  name: string;
  type: PermissionMenuType;
  order: number;
  status: PermissionMenuStatus;
  route: string;
  component: string;
  permission: string;
  icon: string;
  visible: boolean;
  cache: boolean;
  external: boolean;
  externalUrl: string;
  openMode: PermissionMenuOpenMode;
  remark: string;
  buttonCount: number;
  children?: PermissionMenuItem[];
}

export interface PermissionMenuSummary {
  total: number;
  enabled: number;
  hidden: number;
  buttons: number;
}
