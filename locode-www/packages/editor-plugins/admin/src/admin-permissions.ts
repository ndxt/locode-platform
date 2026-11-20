import { adminText } from './i18n';
/**
 * Admin 插件权限模型说明。
 *
 * 当前管理端 UI 使用了多层权限控制。这里将它们集中拆分定义，是为了让
 * 页面路由、导航显示以及页面内只读行为都基于同一份权限来源。
 *
 * 1. 页面访问控制（`canAccessAdminView`）
 *    用于直接拦截完全不允许打开的页面。
 *    - `admin.dept.unit`、`admin.dept.user`
 *      仅 `orgAdmin` 可访问
 *    - `admin.application.authorization`、`admin.application.apk`、
 *      `admin.tenant.current`
 *      仅 `tenantOwner | tenantAdmin` 可访问
 *    - 未在 `PERMISSION_REQUIRED_VIEWS` 中列出的页面
 *      默认允许打开，但页面内部仍可能进入只读模式。
 *
 * 2. 应用详情区可见性（`canViewAdminApplicationDetail`）
 *    控制“我的应用列表”是否显示右侧应用详情区域，以及是否发送相关初始化请求。
 *    - 可见：`tenantOwner | tenantAdmin | resourceAdmin | systemAdmin`
 *    - 隐藏：其他所有租户角色
 *
 * 3. 资源/系统编辑能力（`canEditAdminSystemResources`）
 *    控制资源管理与系统管理页面是以可编辑模式运行，还是以只读模式运行。
 *    - 可编辑：`tenantOwner | tenantAdmin | resourceAdmin`
 *    - 只读：`orgAdmin` 以及其他所有租户角色
 *
 *    当前只读页面包括：
 *    - 系统管理：机构维护、用户管理
 *    - 资源管理：数据与服务、数据字典、校验规则、权限表达式
 *
 *    在只读模式下，编辑相关操作应隐藏或禁用，且只用于编辑态的初始化请求
 *    也应跳过，避免触发后端权限错误。
 *
 * 4. 导航显示控制
 *    控制左侧导航中哪些分组可以展示。
 *    - 部门管理：仅 `orgAdmin`
 *    - 应用管理：仅 `tenantOwner | tenantAdmin`
 *    - 租户管理：仅 `system` 下的 `tenantOwner | tenantAdmin`
 *    - 其他分组：所有已登录且可进入 admin 的用户可见
 *
 * 所有角色集合的调整都应集中在本文件中处理，这样组件级权限判断才能保持一致，
 * 后续角色策略变更也只需要修改一个地方。
 */

import type {
  AdminHostRuntimeContext,
  AdminNavigationGroup,
  AdminViewPermissionLevel,
} from './types';

export const ADMIN_APP_DETAIL_VISIBLE_ROLES = new Set([
  'tenantOwner',
  'tenantAdmin',
  'resourceAdmin',
]);

export const ADMIN_EDITABLE_ROLES = new Set(['tenantOwner', 'tenantAdmin', 'resourceAdmin']);

export const ADMIN_NAVIGATION_ADMIN_ROLES = new Set(['tenantOwner', 'tenantAdmin']);

export function isPlatformModelSettings(context?: AdminHostRuntimeContext): boolean {
  return context?.topUnit === 'system' && context.isSystemAdmin === true;
}

const PERMISSION_REQUIRED_VIEWS: Record<string, AdminViewPermissionLevel> = {
  'admin.dept.unit': 'orgAdmin',
  'admin.dept.user': 'orgAdmin',
  'admin.application.authorization': 'admin',
  'admin.application.apk': 'admin',
  'admin.tenant.current': 'admin',
  'admin.tenant.models': 'admin',
};

export function canViewAdminApplicationDetail(
  tenantRole: string | undefined,
  isSystemAdmin = false,
): boolean {
  return isSystemAdmin || ADMIN_APP_DETAIL_VISIBLE_ROLES.has(tenantRole?.trim() ?? '');
}

export function canDeleteAdminApplication(
  tenantRole: string | undefined,
  isSystemAdmin = false,
): boolean {
  return isSystemAdmin || ADMIN_NAVIGATION_ADMIN_ROLES.has(tenantRole?.trim() ?? '');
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
  topUnit: string | undefined,
  tenantRole: string | undefined,
): AdminNavigationGroup[] {
  const role = tenantRole?.trim() ?? '';
  const isSystem = (topUnit?.trim() ?? '') === 'system';
  return groups.flatMap((group) => {
    if (group.id === 'department') {
      return isOrgAdminRole(role) ? [group] : [];
    }
    if (group.id === 'application') {
      return isTenantAdminRole(role) ? [group] : [];
    }
    if (group.id === 'tenant') {
      if (!isTenantAdminRole(role)) {
        return [];
      }
      return [
        {
          ...group,
          get label() {
            return group.label;
          },
          items: group.items.filter((item) => item.id !== 'admin.tenant' || isSystem),
        },
      ];
    }
    return [group];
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
export function getAdminViewPermissionDenialReason(viewId: string): string | undefined {
  const required = PERMISSION_REQUIRED_VIEWS[viewId];
  if (!required) return undefined;

  switch (required) {
    case 'orgAdmin':
      return adminText('orgAdminRequired');
    case 'admin':
      return adminText('tenantAdminRequired');
    case 'system+admin':
      return adminText('systemAdminRequired');
    default:
      return undefined;
  }
}
