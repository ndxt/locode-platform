import { describe, expect, it } from 'vitest';
import type { PermissionApiResource, PermissionMenuItem, PermissionRole } from '../../types';
import {
  apiGrantsToResourceRoleMap,
  buildApiGrantRows,
  flattenMenuGrantRows,
  getGrantCellState,
  menuGrantsToResourceRoleMap,
  resourceRoleMapToApiGrants,
  resourceRoleMapToMenuGrants,
  toggleResourceRoleGrant,
} from './grant-matrix-utils';

const roles: PermissionRole[] = [
  {
    id: 'role-a',
    name: '角色A',
    code: 'role-a',
    kind: 'normal',
    status: 'enabled',
    description: '',
    remark: '',
    order: 1,
    userIds: [],
  },
  {
    id: 'role-b',
    name: '角色B',
    code: 'role-b',
    kind: 'normal',
    status: 'enabled',
    description: '',
    remark: '',
    order: 2,
    userIds: [],
  },
];

const menus: PermissionMenuItem[] = [
  {
    id: 'system',
    parentId: null,
    name: '系统管理',
    order: 1,
    status: 'enabled',
    route: '/system',
    component: '',
    permission: 'system',
    icon: '',
    visible: true,
    cache: true,
    external: false,
    externalUrl: '',
    openMode: 'internal',
    remark: '',
    children: [
      {
        id: 'system-menu',
        parentId: 'system',
        name: '菜单配置',
        order: 1,
        status: 'enabled',
        route: '/system/menu',
        component: 'views/system/menu/index.vue',
        permission: 'system:menu:list',
        icon: '',
        visible: true,
        cache: true,
        external: false,
        externalUrl: '',
        openMode: 'internal',
        remark: '',
      },
    ],
  },
];

const apiResources: PermissionApiResource[] = [
  {
    id: 'api-a',
    group: '系统接口',
    name: '查询菜单',
    method: 'GET',
    path: '/apis/system/menu/list',
    permission: 'system:menu:list',
    description: '',
  },
  {
    id: 'api-b',
    group: '系统接口',
    name: '保存菜单',
    method: 'POST',
    path: '/apis/system/menu/save',
    permission: 'system:menu:save',
    description: '',
  },
];

describe('grant matrix utils', () => {
  it('flattens menu tree and lets parent cells cascade to children', () => {
    const rows = flattenMenuGrantRows(menus);
    const parent = rows[0];
    let grantMap = menuGrantsToResourceRoleMap([]);

    expect(parent?.targetIds).toEqual(['system', 'system-menu']);
    expect(getGrantCellState(grantMap, parent.targetIds, 'role-a')).toEqual({
      checked: false,
      indeterminate: false,
    });

    grantMap = toggleResourceRoleGrant(grantMap, parent.targetIds, 'role-a');

    expect(getGrantCellState(grantMap, parent.targetIds, 'role-a')).toEqual({
      checked: true,
      indeterminate: false,
    });
    expect(grantMap.get('system-menu')?.has('role-a')).toBe(true);
  });

  it('calculates indeterminate parent state when only part of children are granted', () => {
    const rows = flattenMenuGrantRows(menus);
    const parent = rows[0];
    const grantMap = menuGrantsToResourceRoleMap([{ menuId: 'system-menu', roleIds: ['role-a'] }]);

    expect(getGrantCellState(grantMap, parent.targetIds, 'role-a')).toEqual({
      checked: false,
      indeterminate: true,
    });
  });

  it('builds api group rows and cascades group grants', () => {
    const rows = buildApiGrantRows(apiResources);
    const group = rows[0];
    let grantMap = apiGrantsToResourceRoleMap([]);

    expect(group).toMatchObject({
      id: 'api-group:系统接口',
      targetIds: ['api-a', 'api-b'],
    });

    grantMap = toggleResourceRoleGrant(grantMap, group.targetIds, 'role-b');

    expect(resourceRoleMapToApiGrants(grantMap, roles)).toEqual([
      { roleId: 'role-b', apiIds: ['api-a', 'api-b'] },
    ]);
  });

  it('saves menu grants for normal roles without dropping fixed role grants', () => {
    const grantMap = menuGrantsToResourceRoleMap([{ menuId: 'system', roleIds: ['role-a'] }]);

    expect(
      resourceRoleMapToMenuGrants(
        grantMap,
        [{ menuId: 'system-menu', roleIds: ['role-public'] }],
        roles,
      ),
    ).toEqual([
      { menuId: 'system', roleIds: ['role-a'] },
      { menuId: 'system-menu', roleIds: ['role-public'] },
    ]);
  });
});
