import { permissionText } from '../../i18n';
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
  grantDisabled?: boolean;
  apiCount?: number;
  ancestorIds?: string[];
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

export function buildBusinessGrantRows(
  menus: PermissionMenuItem[],
  apiResources: PermissionApiResource[],
  expandedModuleIds: Set<string>,
  depth = 0,
): GrantMatrixResourceRow[] {
  return menus.flatMap((menu) => {
    const apis = apiResources.filter((api) => api.moduleId === menu.id);
    const hidden = !menu.visible && apis.length === 0;
    const children = buildBusinessGrantRows(
      menu.children ?? [],
      apiResources,
      expandedModuleIds,
      hidden ? depth : depth + 1,
    );
    // 只隐藏当前业务行，仍保留符合条件的后代业务。
    if (hidden) return children;
    return [
      {
        ...flattenMenuGrantRows([menu], depth)[0]!,
        apiCount: apis.length,
        grantDisabled: !menu.visible,
        // 父级批量授权同样跳过不可授权的业务，保留其已有权限。
        targetIds: menu.visible
          ? [
              menu.id,
              ...children
                .filter((row) => row.kind === 'menu' && !row.grantDisabled)
                .map((row) => row.id),
            ]
          : [menu.id],
      },
      ...(expandedModuleIds.has(menu.id) ? apis.map((api) => apiGrantRow(api, depth + 1)) : []),
      ...children,
    ];
  });
}

function apiGrantRow(resource: PermissionApiResource, depth: number): GrantMatrixResourceRow {
  return {
    id: resource.id,
    label: resource.name,
    description: [resource.path, resource.permission].filter(Boolean).join(' · '),
    depth,
    kind: 'api',
    targetIds: [resource.id],
    method: resource.method,
  };
}

/** 只从接口路径构造目录，空目录和仅含其他文档的目录自然不会出现。 */
export function buildApiGrantRows(apiResources: PermissionApiResource[]): GrantMatrixResourceRow[] {
  interface Directory {
    path: string;
    name: string;
    directories: Map<string, Directory>;
    apis: PermissionApiResource[];
  }
  const root: Directory = { path: '', name: '', directories: new Map(), apis: [] };
  for (const resource of apiResources) {
    let current = root;
    for (const name of resource.group.split('/').filter(Boolean)) {
      let child = current.directories.get(name);
      if (!child) {
        const path = [current.path, name].filter(Boolean).join('/');
        child = { path, name, directories: new Map(), apis: [] };
        current.directories.set(name, child);
      }
      current = child;
    }
    current.apis.push(resource);
  }
  const targetIds = (directory: Directory): string[] => [
    ...directory.apis.map((api) => api.id),
    ...[...directory.directories.values()].flatMap(targetIds),
  ];
  const flatten = (
    directory: Directory,
    depth: number,
    ancestorIds: string[],
  ): GrantMatrixResourceRow[] => [
    ...[...directory.directories.values()].flatMap((child) => {
      const id = `api-group:${child.path}`;
      const ids = targetIds(child);
      return [
        {
          id,
          label: child.name,
          get description() {
            return permissionText('apiCountDescription', { count: ids.length });
          },
          depth,
          kind: 'api-group' as const,
          targetIds: ids,
          ancestorIds,
        },
        ...flatten(child, depth + 1, [...ancestorIds, id]),
      ];
    }),
    ...directory.apis.map((api) => ({ ...apiGrantRow(api, depth), ancestorIds })),
  ];
  return flatten(root, 0, []);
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
