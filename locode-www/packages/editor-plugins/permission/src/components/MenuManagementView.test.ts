import { describe, expect, it, vi } from 'vitest';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: () => null,
}));

import {
  buildPageFileOptions,
  getMenuPageBindingError,
  calculateBackendMenuRoleGrantDiff,
  calculateBackendMenuRoleCodeGrantDiff,
  collectPageFileOptionValues,
  loadGeneratedPermissionMenuSyncContext,
  mergeBackendPermissionRoles,
  moduleInfosToPermissionMenus,
  normalizeBackendRoles,
  normalizeGeneratedMenuSyncPayload,
  normalizeMenuFileDocument,
  queryPermissionPageFileOptions,
  resolveRequestedMenuFocusId,
  syncGeneratedPermissionMenus,
  setPermissionMenuSubtreeVisibility,
  type BackendAccess,
} from './MenuManagementView';
import type { PermissionMenuItem } from '../types';

describe('setPermissionMenuSubtreeVisibility', () => {
  it('cascades visibility to all descendants without mutating the original tree', () => {
    const { menus } = normalizeMenuFileDocument(
      {
        menus: [
          {
            id: 'parent',
            name: 'Parent',
            children: [
              {
                id: 'child',
                name: 'Child',
                children: [{ id: 'grandchild', name: 'Grandchild' }],
              },
            ],
          },
        ],
      },
      undefined,
    );
    const parent = menus[0]!;
    const hidden = setPermissionMenuSubtreeVisibility(parent, false);
    for (const item of [hidden, hidden.children![0]!, hidden.children![0]!.children![0]!]) {
      expect(item.visible).toBe(false);
      expect(item.status).toBe('hidden');
    }
    expect(parent.visible).toBe(true);
    expect(setPermissionMenuSubtreeVisibility(hidden, true)).toEqual(parent);
  });
});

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
    expect(queryFileOptions.mock.calls).toEqual([['page'], ['mobile'], ['react-page']]);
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
  it('accepts only confirmed artifact IDs, never editor aliases', () => {
    const files = [
      {
        label: 'Page',
        rawValue: 'node-page',
        remoteId: 'artifact-page',
        filePath: '/Page.page.json',
      },
    ];
    const options = buildPageFileOptions(files);
    expect(options[0]).toMatchObject({ value: 'artifact-page', nodeId: 'node-page' });
    expect(collectPageFileOptionValues(files)).toEqual(['artifact-page']);
    for (const value of ['node-page', '/Page.page.json', 'Page']) {
      expect(getMenuPageBindingError(value, options)).toContain('重新选择');
    }
    expect(getMenuPageBindingError('artifact-page', options)).toBeUndefined();
    expect(getMenuPageBindingError('', options)).toBeUndefined();
  });
  it('omits unsynced files and preserves confirmed equal IDs and local runtime IDs', () => {
    expect(
      buildPageFileOptions([{ label: 'Unsynced', rawValue: 'node', filePath: '/Page.page.json' }]),
    ).toEqual([]);
    expect(
      collectPageFileOptionValues([
        { label: 'Equal', rawValue: 'same', remoteId: 'same' },
        { label: 'Local', rawValue: 'local', runtimeId: 'local' },
      ]),
    ).toEqual(['same', 'local']);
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
  const taskPayload = () => ({
    openAfterSync: false,
    menuRoleGrants: [],
    menus: ['first', 'second'].map(
      (id, index): PermissionMenuItem => ({
        id,
        parentId: null,
        name: id,
        order: index + 1,
        status: 'enabled',
        route: `/${id}`,
        component: `page-${id}`,
        permission: `${id}:list`,
        icon: 'icon-menu',
        visible: true,
        cache: false,
        external: false,
        externalUrl: '',
        openMode: 'internal',
        remark: '',
      }),
    ),
  });

  it('captures before the initial read and sends no write if its generation changes while reading', async () => {
    let generation = '9007199254740993';
    let complete!: (value: unknown) => void;
    const request = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          complete = resolve;
        }),
    );
    const task = syncGeneratedPermissionMenus(
      {
        applicationId: 'app',
        topUnit: 'tenant',
        captureProjectGeneration: () => generation,
        canRequest: () => true,
        request: request as BackendAccess['request'],
      },
      taskPayload(),
    );
    generation = '9007199254740994';
    complete([]);
    await expect(task).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('stops a batch after its first write if the project epoch changes', async () => {
    let generation = '9007199254740993';
    const request = vi.fn(async (_path: string, options?: { method?: string; body?: unknown }) => {
      if (options?.method === 'POST') {
        generation = '9007199254740994';
        return options.body;
      }
      return [];
    });
    await expect(
      syncGeneratedPermissionMenus(
        {
          applicationId: 'app',
          topUnit: 'tenant',
          captureProjectGeneration: () => generation,
          canRequest: () => true,
          request: request as BackendAccess['request'],
        },
        taskPayload(),
      ),
    ).rejects.toThrow();
    expect(request.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
    expect(request.mock.calls.find(([, options]) => options?.method === 'POST')?.[1]).toMatchObject(
      { headers: { 'X-Project-Generation': '9007199254740993' } },
    );
  });

  it('stops a delayed task after switching project even with the same generation', async () => {
    let current = true;
    let complete!: (value: unknown) => void;
    const request = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          complete = resolve;
        }),
    );
    const task = syncGeneratedPermissionMenus(
      {
        applicationId: 'app',
        topUnit: 'tenant',
        captureProjectGeneration: () => '1',
        assertCurrent: () => {
          if (!current) throw new DOMException('Workspace changed', 'AbortError');
        },
        canRequest: () => true,
        request: request as BackendAccess['request'],
      },
      taskPayload(),
    );
    current = false;
    complete([]);
    await expect(task).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('upserts modules without placeholder APIs and syncs typed module grants', async () => {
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
      if (path === '/sys/power/rolePower/target/M/existing-menu') {
        return [
          { roleCode: 'admin', optApiId: 'existing-menushow', optScopeCodes: '' },
          {
            roleCode: 'legacy-role',
            optApiId: 'existing-menushow',
            optScopeCodes: 'legacy',
          },
        ];
      }
      if (path === '/sys/power/rolePower/admin/M/existing-menu') {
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
      captureProjectGeneration: () => '9007199254740993',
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
      headers: { 'X-Project-Generation': '9007199254740993' },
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
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: expect.objectContaining({
        moduleId: 'new-menu',
        preModuleId: 'existing-menu',
        pageCode: 'page-new',
      }),
    });
    expect(calls.some((call) => call.path.startsWith('/dde/'))).toBe(false);
    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/admin/M/existing-menu', {
      method: 'DELETE',
      headers: { 'X-Project-Generation': '9007199254740993' },
      query: { topUnit: 'tenant-1' },
    });
    expect(request).toHaveBeenCalledWith('/sys/power/rolePower', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      query: { topUnit: 'tenant-1' },
      body: {
        roleCode: 'auditor',
        optApiId: 'existing-menu',
        powerType: 'M',
        optScopeCodes: null,
      },
    });
    expect(calls.map((call) => call.path)).not.toContain(
      '/sys/power/rolePower/legacy-role/M/existing-menu',
    );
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
      captureProjectGeneration: () => '9007199254740993',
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
      captureProjectGeneration: () => '9007199254740993',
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
      if (path === '/sys/power/rolePower/target/M/existing-menu') {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const backendAccess: BackendAccess = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      captureProjectGeneration: () => '9007199254740993',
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
      captureProjectGeneration: () => '9007199254740993',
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
