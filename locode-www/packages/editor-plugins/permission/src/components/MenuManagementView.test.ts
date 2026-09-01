import { describe, expect, it, vi } from 'vitest';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: () => null,
}));

import {
  buildPageFileOptions,
  calculateBackendMenuRoleGrantDiff,
  calculateBackendMenuRoleCodeGrantDiff,
  buildHiddenMenuPermissionRouteUrl,
  collectPageFileOptionValues,
  getMenuPermissionApiId,
  loadGeneratedPermissionMenuSyncContext,
  mergeBackendPermissionRoles,
  normalizeBackendApiDraftIds,
  normalizeBackendPageDraftIds,
  moduleInfosToPermissionMenus,
  normalizeBackendRoles,
  normalizeGeneratedMenuSyncPayload,
  normalizeHiddenMenuPermissionApiDrafts,
  normalizeMenuFileDocument,
  queryPermissionPageFileOptions,
  recycleBackendMenuPhysicalResources,
  resolveRequestedMenuFocusId,
  syncGeneratedPermissionMenus,
  type BackendAccess,
} from './MenuManagementView';
import type { PermissionMenuItem } from '../types';

describe('queryPermissionPageFileOptions', () => {
  it('combines PageSchema and React Page options without widening the page query', () => {
    const queryFileOptions = vi.fn((type: string) =>
      type === 'page'
        ? [{ label: '普通页面', rawValue: 'page-1', fileType: 'page' }]
        : type === 'react-page'
          ? [{ label: '收入试算', rawValue: 'react-page-1', fileType: 'react-page' }]
          : [],
    );

    expect(
      queryPermissionPageFileOptions({
        queryFileOptions,
      }),
    ).toEqual([
      expect.objectContaining({ rawValue: 'page-1', label: '普通页面' }),
      expect.objectContaining({ rawValue: 'react-page-1', label: '收入试算' }),
    ]);
    expect(queryFileOptions.mock.calls).toEqual([['page'], ['react-page']]);
  });
});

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

describe('normalizeGeneratedMenuSyncPayload', () => {
  it('accepts the legacy menu document shape for live backend sync', () => {
    const payload = normalizeGeneratedMenuSyncPayload({
      menus: [
        {
          id: 'contract',
          name: '合同管理',
          route: '/contract',
          component: 'page-contract',
          permission: 'contract:list',
          children: [{ id: 'contract-list', name: '合同列表' }],
        },
      ],
      menuRoleGrants: [{ menuId: 'contract-list', roleCodes: [' admin ', 'admin', ''] }],
    });

    expect(payload.openAfterSync).toBe(true);
    expect(payload.menus[0]).toMatchObject({
      id: 'contract',
      parentId: null,
      component: 'page-contract',
    });
    expect(payload.menus[0]?.children?.[0]).toMatchObject({
      id: 'contract-list',
      parentId: 'contract',
      status: 'enabled',
      visible: true,
    });
    expect(payload.menuRoleGrants).toEqual([{ menuId: 'contract-list', roleCodes: ['admin'] }]);
  });
});

describe('page file options', () => {
  it('uses page rawValue as the menu component value while retaining path aliases', () => {
    const options = buildPageFileOptions([
      {
        label: '合同列表',
        rawValue: 'page-contract-list',
        filePath: '/pages/contract-list.page.json',
      },
    ]);

    expect(options[0]).toMatchObject({
      label: '合同列表',
      value: 'page-contract-list',
      filePath: '/pages/contract-list.page.json',
    });
    expect(
      collectPageFileOptionValues([
        {
          label: '合同列表',
          rawValue: 'page-contract-list',
          filePath: '/pages/contract-list.page.json',
        },
      ]),
    ).toEqual(
      expect.arrayContaining(['page-contract-list', '/pages/contract-list.page.json', '合同列表']),
    );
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

  it('uses the short hidden menu permission API suffix', () => {
    expect(getMenuPermissionApiId('menu-1')).toBe('menu-1show');
  });

  it('builds hidden permission route urls from page ids before module ids', () => {
    expect(buildHiddenMenuPermissionRouteUrl('menu-1', 'page-1')).toBe(
      '/__menu_permission/page/page-1',
    );
    expect(buildHiddenMenuPermissionRouteUrl('menu-1', '')).toBe('/__menu_permission/menu/menu-1');
  });
});

describe('resolveRequestedMenuFocusId', () => {
  const menus: PermissionMenuItem[] = [
    {
      id: 'parent',
      name: '父菜单',
      parentId: null,
      route: '',
      component: '',
      permission: '',
      icon: '',
      order: 1,
      status: 'enabled',
      visible: true,
      cache: false,
      external: false,
      externalUrl: '',
      openMode: 'internal',
      remark: '',
      children: [
        {
          id: 'child',
          name: '子菜单',
          parentId: 'parent',
          route: '',
          component: '',
          permission: '',
          icon: '',
          order: 1,
          status: 'enabled',
          visible: true,
          cache: false,
          external: false,
          externalUrl: '',
          openMode: 'internal',
          remark: '',
        },
      ],
    },
  ];

  it('selects the changed menu when it still exists', () => {
    expect(resolveRequestedMenuFocusId(menus, 'child', 'parent')).toBe('child');
  });

  it('falls back to the parent after a menu was deleted', () => {
    expect(resolveRequestedMenuFocusId(menus, 'deleted', 'parent')).toBe('parent');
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

  it('sorts backend app roles without injecting local mock roles', () => {
    const roles = mergeBackendPermissionRoles(
      normalizeBackendRoles([
        { roleCode: 'app-admin', roleName: '应用管理员' },
        { roleCode: 'public', roleName: '后端公共' },
      ]),
    );

    expect(roles.map((role) => role.id)).toEqual(['app-admin', 'public']);
    expect(roles.find((role) => role.code === 'public')).toMatchObject({
      id: 'public',
      kind: 'public',
    });
  });
});

describe('normalizeHiddenMenuPermissionApiDrafts', () => {
  it('finds only the fixed hidden permission API for a menu module', () => {
    const drafts = normalizeHiddenMenuPermissionApiDrafts(
      {
        data: [
          { optApiId: 'menu-1show' },
          { optApiId: 'menu-1_regular_api' },
          { optApiId: 'menu-2show' },
        ],
      },
      'menu-1',
    );

    expect(drafts).toEqual([{ optApiId: 'menu-1show' }]);
  });
});

describe('backend physical resources', () => {
  it('normalizes backend page and api draft ids from list responses', () => {
    expect(
      normalizeBackendPageDraftIds({ objList: [{ pageId: 'page-1' }, { id: 'page-2' }] }),
    ).toEqual(['page-1', 'page-2']);
    expect(normalizeBackendApiDraftIds({ data: [{ optApiId: 'api-1' }, { id: 'api-2' }] })).toEqual(
      ['api-1', 'api-2'],
    );
  });

  it('recycles only pages and APIs physically mounted under deleted menu modules', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/page/info/draft/module/menu-1') {
        return { objList: [{ pageId: 'page-1' }] };
      }
      if (path === '/dde/info/draft/module/menu-1') {
        return {
          objList: [{ optApiId: 'api-1' }, { optApiId: 'menu-1show' }],
        };
      }
      if (path === '/page/info/draft/module/menu-1-1') {
        return [{ pageId: 'page-child' }];
      }
      if (path === '/dde/info/draft/module/menu-1-1') {
        return [{ optApiId: 'api-child' }, { optApiId: 'menu-1-1show' }];
      }
      if (path === '/sys/power/rolePower/api/api-1') {
        return [{ roleCode: 'admin', optApiId: 'api-1', optScopeCodes: '' }];
      }
      if (path === '/sys/power/rolePower/api/api-child') {
        return [];
      }
      return {};
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      canRequest: () => true,
      request,
    };
    const removedItems: PermissionMenuItem[] = [
      {
        id: 'menu-1',
        parentId: null,
        name: '菜单',
        order: 1,
        status: 'enabled',
        route: '/menu',
        component: 'referenced-page',
        permission: '',
        icon: 'icon-menu',
        visible: true,
        cache: true,
        external: false,
        externalUrl: '',
        openMode: 'internal',
        remark: '',
      },
      {
        id: 'menu-1-1',
        parentId: 'menu-1',
        name: '子菜单',
        order: 1,
        status: 'enabled',
        route: '/menu/child',
        component: '',
        permission: '',
        icon: 'icon-menu',
        visible: true,
        cache: true,
        external: false,
        externalUrl: '',
        openMode: 'internal',
        remark: '',
      },
    ];

    const result = await recycleBackendMenuPhysicalResources(backendAccess, removedItems);

    expect(result).toEqual({
      pageIds: ['page-1', 'page-child'],
      apiIds: ['api-1', 'api-child'],
    });
    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/admin/api-1', {
      method: 'DELETE',
      query: { topUnit: 'tenant-1' },
    });
    expect(request).toHaveBeenCalledWith('/dde/info/recycle/api-1', { method: 'POST' });
    expect(request).toHaveBeenCalledWith('/dde/info/recycle/api-child', { method: 'POST' });
    expect(request).toHaveBeenCalledWith('/page/info/recycle/page-1', { method: 'POST' });
    expect(request).toHaveBeenCalledWith('/page/info/recycle/page-child', { method: 'POST' });
    expect(request).not.toHaveBeenCalledWith('/page/info/recycle/referenced-page', {
      method: 'POST',
    });
    expect(request).not.toHaveBeenCalledWith('/dde/info/recycle/menu-1show', {
      method: 'POST',
    });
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
          id: 'public',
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
      ['public'],
      [
        { roleCode: 'admin', optApiId: 'menu-1show', optScopeCodes: '' },
        { roleCode: 'tenant-reader', optApiId: 'menu-1show', optScopeCodes: '' },
      ],
    );

    expect(diff).toEqual({
      addRoleCodes: ['public'],
      deleteRoleCodes: ['admin'],
      savedRoleCodes: ['public'],
    });
  });

  it('diffs roleCode grants while preserving powers outside manageable roles', () => {
    const diff = calculateBackendMenuRoleCodeGrantDiff(
      ['admin', 'auditor'],
      ['auditor'],
      [
        { roleCode: 'admin', optApiId: 'menu-1show', optScopeCodes: '' },
        { roleCode: 'legacy-role', optApiId: 'menu-1show', optScopeCodes: '' },
      ],
    );

    expect(diff).toEqual({
      addRoleCodes: ['auditor'],
      deleteRoleCodes: ['admin'],
      savedRoleCodes: ['auditor'],
    });
  });
});

describe('syncGeneratedPermissionMenus', () => {
  it('upserts ModuleInfo, creates hidden permission APIs for new menus, and syncs grants by diff', async () => {
    const calls: Array<{ path: string; options: unknown }> = [];
    const request = vi.fn(async (path: string, options?: unknown) => {
      calls.push({ path, options });
      if (path === '/app/module/list/app-1') {
        return [
          {
            moduleId: 'existing-menu',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '已有菜单',
            orderInd: 1,
            isInToolbar: 'T',
          },
        ];
      }
      if (path === '/app/module' && (options as { method?: string })?.method === 'POST') {
        return (options as { body: unknown }).body;
      }
      if (path === '/app/module' && (options as { method?: string })?.method === 'PUT') {
        return {};
      }
      if (path === '/dde/info/draft/module/new-menu') {
        return [];
      }
      if (path === '/dde/info/draft/module/existing-menu') {
        return [{ optApiId: 'existing-menushow' }];
      }
      if (path === '/dde/info/draft') {
        return {};
      }
      if (path === '/dde/info/publish/new-menushow') {
        return {};
      }
      if (path === '/dde/info/publish/existing-menushow') {
        return {};
      }
      if (path === '/sys/power/appRole/app-1') {
        return [
          { roleCode: 'admin', roleName: '管理员' },
          { roleCode: 'auditor', roleName: '审计员' },
        ];
      }
      if (path === '/sys/power/rolePower/api/existing-menushow') {
        return [
          { roleCode: 'admin', optApiId: 'existing-menushow', optScopeCodes: '' },
          {
            roleCode: 'legacy-role',
            optApiId: 'existing-menushow',
            optScopeCodes: 'legacy',
          },
        ];
      }
      if (path === '/sys/power/rolePower/admin/existing-menushow') {
        return {};
      }
      if (path === '/sys/power/rolePower') {
        return {};
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      userCode: 'tester',
      canRequest: () => true,
      request,
    };

    const result = await syncGeneratedPermissionMenus(backendAccess, {
      openAfterSync: true,
      menuRoleGrants: [{ menuId: 'existing-menu', roleCodes: ['auditor'] }],
      menus: [
        {
          id: 'existing-menu',
          parentId: null,
          name: '已有菜单',
          order: 1,
          status: 'enabled',
          route: '/existing',
          component: 'page-existing',
          permission: 'existing:list',
          icon: 'icon-folder',
          visible: true,
          cache: true,
          external: false,
          externalUrl: '',
          openMode: 'internal',
          remark: '',
          children: [
            {
              id: 'new-menu',
              parentId: 'existing-menu',
              name: '新菜单',
              order: 1,
              status: 'enabled',
              route: '/existing/new',
              component: 'page-new',
              permission: 'existing:new:list',
              icon: 'icon-menu',
              visible: true,
              cache: true,
              external: false,
              externalUrl: '',
              openMode: 'internal',
              remark: '',
            },
          ],
        },
      ],
    });

    expect(result).toMatchObject({
      syncedMenuIds: ['existing-menu', 'new-menu'],
      createdMenuIds: ['new-menu'],
      updatedMenuIds: ['existing-menu'],
      grantedMenuIds: ['existing-menu'],
    });
    expect(request).toHaveBeenCalledWith('/app/module', {
      method: 'PUT',
      body: expect.objectContaining({
        moduleId: 'existing-menu',
        applicationId: 'app-1',
        preModuleId: 'app-1',
        moduleName: '已有菜单',
        pageCode: 'page-existing',
        topUnit: 'tenant-1',
      }),
    });
    expect(request).toHaveBeenCalledWith('/app/module', {
      method: 'POST',
      body: expect.objectContaining({
        moduleId: 'new-menu',
        preModuleId: 'existing-menu',
        pageCode: 'page-new',
      }),
    });
    expect(request).toHaveBeenCalledWith('/dde/info/draft', {
      method: 'POST',
      body: expect.objectContaining({
        optApiId: 'new-menushow',
        moduleId: 'new-menu',
        routeUrl: '/__menu_permission/page/page-new',
        extProps: expect.objectContaining({ params: [] }),
      }),
    });
    expect(request).toHaveBeenCalledWith('/dde/info/draft', {
      method: 'PUT',
      body: expect.objectContaining({
        optApiId: 'existing-menushow',
        moduleId: 'existing-menu',
        routeUrl: '/__menu_permission/page/page-existing',
      }),
    });
    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/admin/existing-menushow', {
      method: 'DELETE',
      query: { topUnit: 'tenant-1' },
    });
    expect(request).toHaveBeenCalledWith('/sys/power/rolePower', {
      method: 'POST',
      query: { topUnit: 'tenant-1' },
      body: {
        roleCode: 'auditor',
        optApiId: 'existing-menushow',
        optScopeCodes: '',
      },
    });
    expect(calls.map((call) => call.path)).not.toContain(
      '/sys/power/rolePower/legacy-role/existing-menushow',
    );
  });

  it('continues publishing hidden permission API when draft create response fails after persistence', async () => {
    let draftLookupCount = 0;
    const request = vi.fn(async (path: string, options?: unknown) => {
      if (path === '/app/module/list/app-1') {
        return [];
      }
      if (path === '/app/module' && (options as { method?: string })?.method === 'POST') {
        return (options as { body: unknown }).body;
      }
      if (path === '/dde/info/draft/module/new-menu') {
        draftLookupCount += 1;
        return draftLookupCount === 1
          ? []
          : [
              {
                optApiId: 'new-menushow',
                optName: '新菜单菜单权限',
                moduleId: 'new-menu',
                routeUrl: '/__menu_permission/page/page-new',
              },
            ];
      }
      if (path === '/dde/info/draft' && (options as { method?: string })?.method === 'POST') {
        throw new Error('内部错误，请联系管理员；开发人员请查看后台日志。');
      }
      if (path === '/dde/info/publish/new-menushow') {
        return {};
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      userCode: 'tester',
      canRequest: () => true,
      request,
    };

    const result = await syncGeneratedPermissionMenus(backendAccess, {
      openAfterSync: true,
      menuRoleGrants: [],
      menus: [
        {
          id: 'new-menu',
          parentId: null,
          name: '新菜单',
          order: 1,
          status: 'enabled',
          route: '/new',
          component: 'page-new',
          permission: 'new:list',
          icon: 'icon-menu',
          visible: true,
          cache: true,
          external: false,
          externalUrl: '',
          openMode: 'internal',
          remark: '',
        },
      ],
    });

    expect(result).toMatchObject({
      syncedMenuIds: ['new-menu'],
      createdMenuIds: ['new-menu'],
    });
    expect(draftLookupCount).toBe(2);
    expect(request).toHaveBeenCalledWith('/dde/info/publish/new-menushow', {
      method: 'POST',
    });
  });

  it('rejects visible leaf menus without a page binding before writing modules', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      canRequest: () => true,
      request,
    };

    await expect(
      syncGeneratedPermissionMenus(backendAccess, {
        openAfterSync: true,
        menuRoleGrants: [],
        menus: [
          {
            id: 'missing-page',
            parentId: null,
            name: '缺少页面',
            order: 1,
            status: 'enabled',
            route: '/missing',
            component: '',
            permission: 'missing:list',
            icon: 'icon-menu',
            visible: true,
            cache: true,
            external: false,
            externalUrl: '',
            openMode: 'internal',
            remark: '',
          },
        ],
      }),
    ).rejects.toThrow('可见叶子菜单必须绑定页面');
    expect(request).not.toHaveBeenCalledWith('/app/module', expect.anything());
  });

  it('rejects page bindings that are not in available page options', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      canRequest: () => true,
      request,
    };

    await expect(
      syncGeneratedPermissionMenus(
        backendAccess,
        {
          openAfterSync: true,
          menuRoleGrants: [],
          menus: [
            {
              id: 'unknown-page',
              parentId: null,
              name: '未知页面',
              order: 1,
              status: 'enabled',
              route: '/unknown',
              component: 'page-unknown',
              permission: 'unknown:list',
              icon: 'icon-menu',
              visible: true,
              cache: true,
              external: false,
              externalUrl: '',
              openMode: 'internal',
              remark: '',
            },
          ],
        },
        { pageComponentValues: ['page-known'] },
      ),
    ).rejects.toThrow('菜单绑定的页面不存在');
    expect(request).not.toHaveBeenCalledWith('/app/module', expect.anything());
  });

  it('rejects role grants for role codes outside the current app roles', async () => {
    const request = vi.fn(async (path: string, options?: unknown) => {
      if (path === '/app/module/list/app-1') {
        return [
          {
            moduleId: 'existing-menu',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '已有菜单',
            pageCode: 'page-existing',
            orderInd: 1,
            isInToolbar: 'T',
          },
        ];
      }
      if (path === '/app/module' && (options as { method?: string })?.method === 'PUT') {
        return {};
      }
      if (path === '/dde/info/draft/module/existing-menu') {
        return [{ optApiId: 'existing-menushow' }];
      }
      if (path === '/dde/info/draft') {
        return {};
      }
      if (path === '/dde/info/publish/existing-menushow') {
        return {};
      }
      if (path === '/sys/power/appRole/app-1') {
        return [{ roleCode: 'admin', roleName: '管理员' }];
      }
      if (path === '/sys/power/rolePower/api/existing-menushow') {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      canRequest: () => true,
      request,
    };

    await expect(
      syncGeneratedPermissionMenus(backendAccess, {
        openAfterSync: true,
        menuRoleGrants: [{ menuId: 'existing-menu', roleCodes: ['missing-role'] }],
        menus: [
          {
            id: 'existing-menu',
            parentId: null,
            name: '已有菜单',
            order: 1,
            status: 'enabled',
            route: '/existing',
            component: 'page-existing',
            permission: 'existing:list',
            icon: 'icon-menu',
            visible: true,
            cache: true,
            external: false,
            externalUrl: '',
            openMode: 'internal',
            remark: '',
          },
        ],
      }),
    ).rejects.toThrow('菜单授权包含不存在的角色编码');
    expect(request).not.toHaveBeenCalledWith('/sys/power/rolePower', expect.anything());
  });

  it('loads backend menu sync context for AI tools', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return [
          {
            moduleId: 'menu-1',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '菜单一',
            pageCode: 'page-1',
            orderInd: 1,
            isInToolbar: 'T',
          },
        ];
      }
      if (path === '/sys/power/appRole/app-1') {
        return [{ roleCode: 'admin', roleName: '管理员' }];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      canRequest: () => true,
      request,
    };

    const context = await loadGeneratedPermissionMenuSyncContext(backendAccess, {
      pageOptions: [
        { label: '页面一', value: 'page-1', filePath: '/page-1.page.json', searchText: '' },
      ],
    });

    expect(context).toMatchObject({
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      menus: [expect.objectContaining({ id: 'menu-1', component: 'page-1' })],
      roles: expect.arrayContaining([expect.objectContaining({ code: 'admin' })]),
      pageOptions: [expect.objectContaining({ value: 'page-1' })],
    });
  });
});
