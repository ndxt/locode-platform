export type PermissionViewId =
  | 'permission.menu'
  | 'permission.role'
  | 'permission.grant'
  | 'permission.org'
  | 'permission.user';

export type PermissionMenuStatus = 'enabled' | 'hidden';

export type PermissionMenuOpenMode = 'internal' | 'new-tab';

export type PermissionRoleKind = 'normal' | 'public' | 'anonymous';

export type PermissionRoleStatus = 'enabled' | 'disabled';

export type PermissionUserStatus = 'active' | 'disabled';

export type PermissionUserType = 'normal' | 'admin' | 'external';

export type PermissionApiMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type PermissionDataScopeMode = 'all' | 'org' | 'org-and-children' | 'self' | 'custom';

export type PermissionOrgStatus = 'enabled' | 'disabled';

export type PermissionOrgCategory = 'company' | 'department' | 'team' | 'virtual';

export interface PermissionMenuItem {
  id: string;
  parentId: string | null;
  name: string;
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
  children?: PermissionMenuItem[];
}

export interface PermissionUser {
  id: string;
  name: string;
  account: string;
  org: string;
  status: PermissionUserStatus;
  phone?: string;
  email?: string;
  userType?: PermissionUserType;
  employeeNo?: string;
  order?: number;
  tags?: string[];
  primaryOrgId?: string;
}

export interface PermissionRole {
  id: string;
  name: string;
  code: string;
  kind: PermissionRoleKind;
  status: PermissionRoleStatus;
  description: string;
  remark: string;
  order: number;
  userIds: string[];
  memberGrants?: PermissionRoleUserGrant[];
}

export interface PermissionRoleUserGrant {
  userId: string;
  effectiveAt: string;
  expireAt: string;
}

export interface PermissionMenuRoleGrant {
  menuId: string;
  roleIds: string[];
}

export interface PermissionApiResource {
  id: string;
  group: string;
  name: string;
  method: PermissionApiMethod;
  path: string;
  permission: string;
  description: string;
}

export interface PermissionRoleApiGrant {
  roleId: string;
  apiIds: string[];
}

export interface PermissionOrgOption {
  id: string;
  name: string;
  parentId: string | null;
}

export interface PermissionRoleDataScope {
  roleId: string;
  apiId: string;
  mode: PermissionDataScopeMode;
  orgIds: string[];
}

export interface PermissionOrgUnit {
  id: string;
  parentId: string | null;
  name: string;
  code: string;
  shortName: string;
  category: PermissionOrgCategory;
  status: PermissionOrgStatus;
  order: number;
  tags: string[];
  description: string;
  children?: PermissionOrgUnit[];
}

export interface PermissionOrgMember {
  id: string;
  orgId: string;
  userId: string;
  duty: string;
  position: string;
  relation: string;
  rank: string;
  order: number;
  description: string;
}
