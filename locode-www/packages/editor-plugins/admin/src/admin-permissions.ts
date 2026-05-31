/**
 * Permission guard logic migrated from old admin `router/Guard.tsx`.
 *
 * Old route → permission mapping:
 *   deptUnit, deptUser       → tenantRole === 'orgAdmin'
 *   role (authorization)     → isAdminUser (tenantOwner | tenantAdmin)
 *   mobile (apk)             → isAdminUser
 *   lessee (current tenant)  → isAdminUser
 *   tenant (tenant mgmt)     → isSystemUser AND isAdminUser
 *
 * New viewId mapping:
 *   admin.system.deptUnit        → 'orgAdmin'
 *   admin.system.deptUser        → 'orgAdmin'
 *   admin.application.authorization → 'admin'
 *   admin.application.apk        → 'admin'
 *   admin.tenant.current         → 'admin'
 *   admin.tenant                 → 'system+admin'
 *
 * All other views are accessible to any authenticated user.
 */

export type AdminViewPermissionLevel = 'orgAdmin' | 'admin' | 'system+admin';

const PERMISSION_REQUIRED_VIEWS: Record<string, AdminViewPermissionLevel> = {
  'admin.system.deptUnit': 'orgAdmin',
  'admin.system.deptUser': 'orgAdmin',
  'admin.application.authorization': 'admin',
  'admin.application.apk': 'admin',
  'admin.tenant.current': 'admin',
  'admin.tenant': 'system+admin',
};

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
  const isAdmin = role === 'tenantOwner' || role === 'tenantAdmin';
  const isOrgAdmin = role === 'orgAdmin';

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
