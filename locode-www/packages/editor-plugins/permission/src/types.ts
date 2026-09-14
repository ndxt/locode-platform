export type PermissionViewId =
  | 'permission.menu'
  | 'permission.role'
  | 'permission.grant'
  | 'permission.dataScope';

export type PermissionMenuStatus = 'enabled' | 'hidden';

export type PermissionMenuOpenMode = 'internal' | 'new-tab';

export type PermissionRoleKind = 'normal' | 'public' | 'anonymous';

export type PermissionRoleStatus = 'enabled' | 'disabled';

export type PermissionUserStatus = 'active' | 'disabled';

export type PermissionApiMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/**
 * 接口数据范围三态：
 * - all：显式全量放开（保存为 'all'）
 * - scopes：启用应用内已定义的数据范围（保存为逗号分隔的 scope code）
 * - none：不启用数据范围（保存为空，放开）
 */
export type PermissionDataScopeMode = 'all' | 'scopes' | 'none';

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
  description: string;
}

export interface PermissionMenuRoleGrant {
  menuId: string;
  roleIds: string[];
}

export interface PermissionApiResource {
  moduleId?: string;
  draftDeleted?: boolean;
  publishedModuleId?: string;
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
  fingerprint?: string;
}

/** 应用内已定义的数据范围（F_OPT_DATA_SCOPE 记录），供授权界面多选 */
export interface PermissionDataScopeOption {
  code: string;
  name: string;
  memo?: string;
  moduleId?: string;
  /** 过滤表达式，编辑数据范围时需要 */
  filterCondition?: string;
}

/** 数据范围定义记录（F_OPT_DATA_SCOPE 一行），数据范围管理视图的编辑对象 */
export interface PermissionDataScopeRecord {
  optScopeCode: string;
  scopeName: string;
  moduleId: string;
  filterCondition: string;
  scopeMemo: string;
}

export interface PermissionRoleDataScope {
  roleId: string;
  apiId: string;
  mode: PermissionDataScopeMode;
  /** mode 为 scopes 时选中的 scope code 列表 */
  scopeCodes: string[];
  /** 后台原始值，仅用于展示 */
  rawScopeCodes?: string | null;
}
