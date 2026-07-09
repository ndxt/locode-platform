/**
 * Admin plugin permission model.
 *
 * The current admin UI uses several different permission layers. They are
 * intentionally split here so page routing, navigation visibility, and in-page
 * readonly behavior all read from the same source of truth.
 *
 * 1. View access guard (`canAccessAdminView`)
 *    Hard-block pages that should not be opened at all.
 *    - `admin.dept.unit`, `admin.dept.user`
 *      only `orgAdmin`
 *    - `admin.application.authorization`, `admin.application.apk`,
 *      `admin.tenant.current`
 *      only `tenantOwner | tenantAdmin`
 *    - Views not listed in `PERMISSION_REQUIRED_VIEWS`
 *      are allowed to open, but may still become readonly inside the page.
 *
 * 2. Application detail visibility (`canViewAdminApplicationDetail`)
 *    Controls whether "我的应用列表" shows the right-side application detail
 *    area and whether its related initialization requests should be sent.
 *    - visible: `tenantOwner | tenantAdmin | orgAdmin | resourceAdmin`
 *    - hidden: all other tenant roles
 *
 * 3. Resource/system edit capability (`canEditAdminSystemResources`)
 *    Controls whether resource-management and system-management pages run in
 *    editable mode or readonly mode.
 *    - editable: `tenantOwner | tenantAdmin | resourceAdmin`
 *    - readonly: `orgAdmin` and all other tenant roles
 *
 *    Current readonly pages include:
 *    - 系统管理: 机构维护、用户管理
 *    - 资源管理: 数据与服务、数据字典、校验规则、权限表达式
 *
 *    In readonly mode, editing actions are hidden/disabled and edit-only
 *    initialization requests should be skipped to avoid backend permission
 *    errors.
 *
 * 4. Navigation visibility
 *    Controls which left navigation groups are shown.
 *    - 部门管理: only `orgAdmin`
 *    - 应用管理 / 租户管理: only `tenantOwner | tenantAdmin`
 *    - Other groups: visible to authenticated users who can enter admin
 *
 * Keep all role-set changes in this file so component-level permission checks
 * stay consistent and future role adjustments only need one edit.
 */

import type { AdminNavigationGroup, AdminViewPermissionLevel } from './types';

export const ADMIN_APP_DETAIL_VISIBLE_ROLES = new Set([
  'tenantOwner',
  'tenantAdmin',
  'orgAdmin',
  'resourceAdmin',
]);

export const ADMIN_EDITABLE_ROLES = new Set([
  'tenantOwner',
  'tenantAdmin',
  'resourceAdmin',
]);

export const ADMIN_NAVIGATION_ADMIN_ROLES = new Set(['tenantOwner', 'tenantAdmin']);

const PERMISSION_REQUIRED_VIEWS: Record<string, AdminViewPermissionLevel> = {
  'admin.dept.unit': 'orgAdmin',
  'admin.dept.user': 'orgAdmin',
  'admin.application.authorization': 'admin',
  'admin.application.apk': 'admin',
  'admin.tenant.current': 'admin',
};

export function canViewAdminApplicationDetail(tenantRole: string | undefined): boolean {
  return ADMIN_APP_DETAIL_VISIBLE_ROLES.has(tenantRole?.trim() ?? '');
}

export function canEditAdminSystemResources(tenantRole: string | undefined): boolean {
  return ADMIN_EDITABLE_ROLES.has(tenantRole?.trim() ?? '');
}

export function isTenantAdminRole(tenantRole: string | undefined): boolean {
  return ADMIN_NAVIGATION_ADMIN_ROLES.has(tenantRole?.trim() ?? '');
}

export function isOrgAdminRole(tenantRole: string | undefined): boolean {
  return (tenantRole?.trim() ?? '') === 'orgAdmin';
}

export function getVisibleAdminNavigationGroups(
  groups: readonly AdminNavigationGroup[],
  tenantRole: string | undefined,
): AdminNavigationGroup[] {
  const role = tenantRole?.trim() ?? '';
  return groups.filter((group) => {
    if (group.id === 'department') {
      return isOrgAdminRole(role);
    }
    if (group.id === 'application' || group.id === 'tenant') {
      return isTenantAdminRole(role);
    }
    return true;
  });
}

/**
 * Check if the user can access a given admin viewId based on their role.
 *
 * @param viewId - The admin view ID to check.
 * @param topUnit - The user's top unit (from runtime context).
 * @param tenantRole - The user's tenant role (from runtime context).
 * @returns `true` if the user has permission, `false` otherwise.
 */
export function canAccessAdminView(
  viewId: string,
  topUnit: string | undefined,
  tenantRole: string | undefined,
): boolean {
  const required = PERMISSION_REQUIRED_VIEWS[viewId];
  if (!required) return true;

  const role = tenantRole ?? '';
  const isSystem = topUnit === 'system';
  const isAdmin = isTenantAdminRole(role);
  const isOrgAdmin = isOrgAdminRole(role);

  switch (required) {
    case 'orgAdmin':
      return isOrgAdmin;
    case 'admin':
      return isAdmin;
    case 'system+admin':
      return isSystem && isAdmin;
    default:
      return true;
  }
}

/**
 * Build a user-facing denial reason for display.
 */
export function getAdminViewPermissionDenialReason(
  viewId: string,
): string | undefined {
  const required = PERMISSION_REQUIRED_VIEWS[viewId];
  if (!required) return undefined;

  switch (required) {
    case 'orgAdmin':
      return '该页面需要组织管理员（orgAdmin）权限';
    case 'admin':
      return '该页面需要租户管理员或拥有者权限';
    case 'system+admin':
      return '该页面需要系统租户下的管理员权限';
    default:
      return undefined;
  }
}
