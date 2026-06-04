import { describe, expect, it } from 'vitest';
import {
  calculateBackendMenuRoleGrantDiff,
  buildHiddenMenuPermissionRouteUrl,
  getMenuPermissionApiId,
  mergeBackendPermissionRoles,
  moduleInfosToPermissionMenus,
  normalizeBackendRoles,
  normalizeHiddenMenuPermissionApiDrafts,
  normalizeMenuFileDocument,
} from './MenuManagementView';
import { ANONYMOUS_ROLE_ID, PUBLIC_ROLE_ID } from '../mock-data';

describe('normalizeMenuFileDocument', () => {
  it('fills missing menu fields so legacy menu files do not crash rendering', () => {
    const normalized = normalizeMenuFileDocument(
      {
        name: '菜单配置',
        menus: [
          {
            id: 'menu-1',
            name: '菜单一',
            children: [
              {
                id: 'menu-1-1',
                name: '子菜单',
                permission: 'system:user',
              },
            ],
          },
        ],
      },
      undefined,
    );

    expect(normalized.menus[0]).toMatchObject({
      id: 'menu-1',
      name: '菜单一',
      route: '',
      component: '',
      permission: '',
      icon: 'icon-menu',
      status: 'enabled',
      visible: true,
      cache: true,
      external: false,
      externalUrl: '',
      openMode: 'internal',
      remark: '',
    });
    expect(normalized.menus[0]?.children?.[0]).toMatchObject({
      id: 'menu-1-1',
      parentId: 'menu-1',
      permission: 'system:user',
      route: '',
      component: '',
    });
  });

  it('drops non-object menu rows and preserves hidden status defaults', () => {
    const normalized = normalizeMenuFileDocument(
      {
        menus: [
          null,
          {
            id: 'hidden-menu',
            name: '隐藏菜单',
            status: 'hidden',
          },
        ],
      },
      '菜单',
    );

    expect(normalized.menus).toHaveLength(1);
    expect(normalized.menus[0]).toMatchObject({
      id: 'hidden-menu',
      status: 'hidden',
      visible: false,
    });
  });
});

describe('moduleInfosToPermissionMenus', () => {
  it('maps ModuleInfo fields into permission menu tree items', () => {
    const menus = moduleInfosToPermissionMenus(
      [
        {
          moduleId: 'root-menu',
          applicationId: 'app-1',
          preModuleId: 'app-1',
          moduleName: '根菜单',
          orderInd: 2,
          iconUri: 'AppstoreOutlined',
          isInToolbar: 'T',
        },
        {
          moduleId: 'child-menu',
          applicationId: 'app-1',
          preModuleId: 'root-menu',
          moduleName: '子菜单',
          orderInd: 1,
          iconUri: 'FileOutlined',
          isInToolbar: 'F',
          pageCode: 'page-1',
        },
      ],
      'app-1',
    );

    expect(menus).toHaveLength(1);
    expect(menus[0]).toMatchObject({
      id: 'root-menu',
      parentId: null,
      name: '根菜单',
      order: 2,
      icon: 'AppstoreOutlined',
      visible: true,
    });
    expect(menus[0]?.children?.[0]).toMatchObject({
      id: 'child-menu',
      parentId: 'root-menu',
      name: '子菜单',
      order: 1,
      icon: 'FileOutlined',
      visible: false,
      status: 'hidden',
      component: 'page-1',
    });
  });

  it('uses the fixed hidden menu permission API suffix', () => {
    expect(getMenuPermissionApiId('menu-1')).toBe('menu-1__menu_permission');
  });

  it('builds hidden permission route urls from page ids before module ids', () => {
    expect(buildHiddenMenuPermissionRouteUrl('menu-1', 'page-1')).toBe(
      '/__menu_permission/page/page-1',
    );
    expect(buildHiddenMenuPermissionRouteUrl('menu-1', '')).toBe('/__menu_permission/menu/menu-1');
  });
});

describe('normalizeBackendRoles', () => {
  it('normalizes appRole records without treating roleType F as public visibility', () => {
    const roles = normalizeBackendRoles([
      { roleCode: 'admin', roleName: '管理员', roleType: 'F' },
      { roleCode: 'public', roleName: '公共' },
    ]);

    expect(roles[0]).toMatchObject({
      id: 'admin',
      code: 'admin',
      name: '管理员',
      kind: 'normal',
    });
    expect(roles[1]).toMatchObject({
      id: 'public',
      kind: 'public',
    });
  });

  it('merges backend app roles with fixed public and anonymous roles', () => {
    const roles = mergeBackendPermissionRoles(
      normalizeBackendRoles([
        { roleCode: 'app-admin', roleName: '应用管理员' },
        { roleCode: 'public', roleName: '后端公共' },
      ]),
    );

    expect(roles.map((role) => role.id)).toEqual([PUBLIC_ROLE_ID, ANONYMOUS_ROLE_ID, 'app-admin']);
    expect(roles.find((role) => role.code === 'public')).toMatchObject({
      id: PUBLIC_ROLE_ID,
      kind: 'public',
    });
  });
});

describe('normalizeHiddenMenuPermissionApiDrafts', () => {
  it('finds only the fixed hidden permission API for a menu module', () => {
    const drafts = normalizeHiddenMenuPermissionApiDrafts(
      {
        data: [
          { optApiId: 'menu-1__menu_permission' },
          { optApiId: 'menu-1_regular_api' },
          { optApiId: 'menu-2__menu_permission' },
        ],
      },
      'menu-1',
    );

    expect(drafts).toEqual([{ optApiId: 'menu-1__menu_permission' }]);
  });
});

describe('calculateBackendMenuRoleGrantDiff', () => {
  it('adds and deletes only roles visible in the menu permission UI', () => {
    const diff = calculateBackendMenuRoleGrantDiff(
      [
        {
          id: 'role-admin',
          code: 'admin',
          name: '管理员',
          kind: 'normal',
          status: 'enabled',
          description: '',
          remark: '',
          order: 1,
          userIds: [],
        },
        {
          id: PUBLIC_ROLE_ID,
          code: 'public',
          name: '公共',
          kind: 'public',
          status: 'enabled',
          description: '',
          remark: '',
          order: 0,
          userIds: [],
        },
      ],
      [PUBLIC_ROLE_ID],
      [
        { roleCode: 'admin', optApiId: 'menu-1__menu_permission', optScopeCodes: '' },
        { roleCode: 'tenant-reader', optApiId: 'menu-1__menu_permission', optScopeCodes: '' },
      ],
    );

    expect(diff).toEqual({
      addRoleCodes: ['public'],
      deleteRoleCodes: ['admin'],
      savedRoleCodes: ['public'],
    });
  });
});
