import type {
  PermissionApiResource,
  PermissionMenuItem,
  PermissionMenuRoleGrant,
  PermissionRole,
  PermissionRoleApiGrant,
} from '../../types';
import { collectMenuIds } from '../role/role-utils';

export type GrantMatrixResourceKind = 'menu' | 'api-group' | 'api';

export interface GrantMatrixResourceRow {
  id: string;
  label: string;
  description: string;
  depth: number;
  kind: GrantMatrixResourceKind;
  targetIds: string[];
  method?: PermissionApiResource['method'] | undefined;
}

export interface GrantCellState {
  checked: boolean;
  indeterminate: boolean;
}

export type ResourceRoleGrantMap = Map<string, Set<string>>;

export function flattenMenuGrantRows(
  menus: PermissionMenuItem[],
  depth = 0,
): GrantMatrixResourceRow[] {
  return menus.flatMap((menu) => {
    const targetIds = [menu.id, ...collectMenuIds(menu.children ?? [])];
    return [
      {
        id: menu.id,
        label: menu.name,
        description: [menu.route, menu.permission].filter(Boolean).join(' · ') || '-',
        depth,
        kind: 'menu' as const,
        targetIds,
      },
      ...(menu.children ? flattenMenuGrantRows(menu.children, depth + 1) : []),
    ];
  });
}

export function buildApiGrantRows(apiResources: PermissionApiResource[]): GrantMatrixResourceRow[] {
  const groups = new Map<string, PermissionApiResource[]>();
  for (const resource of apiResources) {
    groups.set(resource.group, [...(groups.get(resource.group) ?? []), resource]);
  }

  return [...groups.entries()].flatMap(([group, resources]) => [
    {
      id: `api-group:${group}`,
      label: group,
      description: `${resources.length} 个接口`,
      depth: 0,
      kind: 'api-group' as const,
      targetIds: resources.map((resource) => resource.id),
    },
    ...resources.map((resource) => ({
      id: resource.id,
      label: resource.name,
      description: [resource.path, resource.permission].filter(Boolean).join(' · '),
      depth: 1,
      kind: 'api' as const,
      targetIds: [resource.id],
      method: resource.method,
    })),
  ]);
}

export function menuGrantsToResourceRoleMap(
  grants: PermissionMenuRoleGrant[],
): ResourceRoleGrantMap {
  return new Map(grants.map((grant) => [grant.menuId, new Set(grant.roleIds)]));
}

export function apiGrantsToResourceRoleMap(grants: PermissionRoleApiGrant[]): ResourceRoleGrantMap {
  const map: ResourceRoleGrantMap = new Map();
  for (const grant of grants) {
    for (const apiId of grant.apiIds) {
      const roleIds = map.get(apiId) ?? new Set<string>();
      roleIds.add(grant.roleId);
      map.set(apiId, roleIds);
    }
  }
  return map;
}

export function getGrantCellState(
  grantMap: ResourceRoleGrantMap,
  targetIds: string[],
  roleId: string,
): GrantCellState {
  const checkedCount = targetIds.filter((targetId) => grantMap.get(targetId)?.has(roleId)).length;
  return {
    checked: targetIds.length > 0 && checkedCount === targetIds.length,
    indeterminate: checkedCount > 0 && checkedCount < targetIds.length,
  };
}

export function toggleResourceRoleGrant(
  grantMap: ResourceRoleGrantMap,
  targetIds: string[],
  roleId: string,
): ResourceRoleGrantMap {
  const nextMap = new Map([...grantMap.entries()].map(([id, roles]) => [id, new Set(roles)]));
  const { checked } = getGrantCellState(nextMap, targetIds, roleId);

  for (const targetId of targetIds) {
    const roleIds = nextMap.get(targetId) ?? new Set<string>();
    if (checked) {
      roleIds.delete(roleId);
    } else {
      roleIds.add(roleId);
    }
    if (roleIds.size > 0) {
      nextMap.set(targetId, roleIds);
    } else {
      nextMap.delete(targetId);
    }
  }

  return nextMap;
}

export function resourceRoleMapToMenuGrants(
  grantMap: ResourceRoleGrantMap,
  previousGrants: PermissionMenuRoleGrant[],
  normalRoles: PermissionRole[],
): PermissionMenuRoleGrant[] {
  const normalRoleIds = new Set(normalRoles.map((role) => role.id));
  const fixedRolesByMenuId = new Map(
    previousGrants.map((grant) => [
      grant.menuId,
      grant.roleIds.filter((roleId) => !normalRoleIds.has(roleId)),
    ]),
  );
  const menuIds = new Set([...grantMap.keys(), ...fixedRolesByMenuId.keys()]);

  return [...menuIds]
    .map((menuId) => {
      const normalGrantRoleIds = [...(grantMap.get(menuId) ?? [])].filter((roleId) =>
        normalRoleIds.has(roleId),
      );
      const roleIds = [...(fixedRolesByMenuId.get(menuId) ?? []), ...normalGrantRoleIds];
      return { menuId, roleIds };
    })
    .filter((grant) => grant.roleIds.length > 0);
}

export function resourceRoleMapToApiGrants(
  grantMap: ResourceRoleGrantMap,
  normalRoles: PermissionRole[],
): PermissionRoleApiGrant[] {
  return normalRoles
    .map((role) => ({
      roleId: role.id,
      apiIds: [...grantMap.entries()]
        .filter(([, roleIds]) => roleIds.has(role.id))
        .map(([apiId]) => apiId),
    }))
    .filter((grant) => grant.apiIds.length > 0);
}
