import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPermissionStateSnapshot,
  invalidateDataScopeOptions,
  permissionStateTestSupport,
  refreshDataScopeOptions,
  refreshPermissionMenus,
  refreshRoleApiPowerGrant,
  refreshPermissionRoleEditor,
} from './permission-state';

function resetState() {
  const state = getPermissionStateSnapshot();
  state.setRoles([]);
  state.setUsers([]);
  state.setMenuRoleGrants([]);
  state.setApiResources([]);
  state.setApiGrants([]);
  state.setDataScopes([]);
  state.setDataScopeOptions([]);
}

describe('permission backend state', () => {
  beforeEach(resetState);

  it('loads shared and current application roles without requesting other application grants', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/power/topUnitRole/tenant-scope')
        return [
          { roleCode: 'anonymous' },
          { roleCode: 'public' },
          { roleCode: 'shared', roleType: 'D', applicationId: '' },
          { roleCode: 'current', roleType: 'S', applicationId: 'app-scope' },
          { roleCode: 'other', roleType: 'S', applicationId: 'other-app' },
        ];
      return [];
    });
    await permissionStateTestSupport.reloadBackend({
      backend: { applicationId: 'app-scope', topUnit: 'tenant-scope', request },
    } as unknown as PluginContext);
    expect(getPermissionStateSnapshot().roles.map((role) => role.id)).toEqual([
      'public',
      'anonymous',
      'shared',
      'current',
    ]);
    expect(request.mock.calls.some(([path]) => path.includes('/other/'))).toBe(false);
  });

  it('rereads the role fingerprint and inventory after business changes despite a cached bootstrap', async () => {
    let revision = 'before';
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/power/topUnitRole/tenant-editor')
        return [{ roleCode: 'reader', roleName: '读者' }];
      if (path === '/app/module/list/app-editor')
        return [{ moduleId: revision, moduleName: revision }];
      if (path === '/dde/info/application/app-editor/permissions')
        return [{ optApiId: 'api-1', moduleId: revision }];
      if (path === '/app/workspace/app-editor/snapshot') return { fileTree: { nodes: [] } };
      if (path === '/sys/power/rolePower/reader/application/app-editor')
        return {
          fingerprint: revision,
          powers: [
            { powerType: 'M', optApiId: revision },
            { powerType: 'A', optApiId: 'api-1', optScopeCodes: 'own-unit' },
          ],
        };
      return [];
    });
    const context = {
      backend: { applicationId: 'app-editor', topUnit: 'tenant-editor', request },
    } as unknown as PluginContext;
    await permissionStateTestSupport.reloadBackend(context);
    expect(getPermissionStateSnapshot().apiGrants[0]?.fingerprint).toBe('before');
    revision = 'after';
    await refreshPermissionRoleEditor(context, 'reader');
    const snapshot = getPermissionStateSnapshot();
    expect(snapshot.apiGrants).toEqual([
      { roleId: 'reader', apiIds: ['api-1'], fingerprint: 'after' },
    ]);
    expect(snapshot.menus[0]?.id).toBe('after');
    expect(snapshot.apiResources[0]?.moduleId).toBe('after');
    expect(snapshot.menuRoleGrants).toEqual([{ menuId: 'after', roleIds: ['reader'] }]);
    expect(snapshot.dataScopes[0]?.scopeCodes).toEqual(['own-unit']);
  });

  it('refreshes M and A grants together while preserving other roles', async () => {
    const context = {
      backend: { applicationId: 'app-refresh', topUnit: 'tenant-refresh', request: async () => [] },
    } as unknown as PluginContext;
    await permissionStateTestSupport.reloadBackend(context);
    const state = getPermissionStateSnapshot();
    state.setMenuRoleGrants([{ menuId: 'old', roleIds: ['reader', 'other'] }]);
    state.setApiResources([
      {
        id: 'api-1',
        group: '',
        name: 'API',
        method: 'GET',
        path: '/',
        permission: '',
        description: '',
      },
    ]);
    const request = vi.fn(async () => ({
      roleCode: 'reader',
      fingerprint: 'new-fp',
      powers: [
        { powerType: 'M', optApiId: 'new' },
        { powerType: 'A', optApiId: 'api-1', optScopeCodes: 'own-unit' },
      ],
    }));
    await refreshRoleApiPowerGrant(
      { backend: { ...context.backend, request } } as unknown as PluginContext,
      'reader',
    );
    expect(getPermissionStateSnapshot().menuRoleGrants).toEqual([
      { menuId: 'old', roleIds: ['other'] },
      { menuId: 'new', roleIds: ['reader'] },
    ]);
    expect(getPermissionStateSnapshot().apiGrants).toEqual([
      { roleId: 'reader', apiIds: ['api-1'], fingerprint: 'new-fp' },
    ]);
    expect(getPermissionStateSnapshot().dataScopes[0]).toMatchObject({
      mode: 'scopes',
      scopeCodes: ['own-unit'],
    });
  });

  it('refreshes saved menu changes without replacing role grants or non-toolbar modules', async () => {
    let moduleRows = [
      { moduleId: 'files', moduleName: '文件目录', isInToolbar: 'F' },
      { moduleId: 'existing', moduleName: '原菜单', isInToolbar: 'T' },
    ];
    const request = vi.fn(async (path: string) =>
      path === '/app/module/list/app-menu' ? moduleRows : [],
    );
    const backend = { applicationId: 'app-menu', topUnit: 'tenant-menu', request };
    await permissionStateTestSupport.reloadBackend({ backend } as unknown as PluginContext);
    const state = getPermissionStateSnapshot();
    const grants = [{ roleId: 'reader', apiIds: ['api-1'], fingerprint: 'fp' }];
    state.setApiGrants(grants);
    state.setMenuRoleGrants([{ menuId: 'existing', roleIds: ['reader'] }]);

    moduleRows = [
      moduleRows[0]!,
      { moduleId: 'created', moduleName: '新增菜单', isInToolbar: 'T' },
    ];
    await refreshPermissionMenus(backend);

    expect(getPermissionStateSnapshot().menus.map((menu) => menu.id)).toEqual(['files', 'created']);
    expect(getPermissionStateSnapshot().menus[0]?.visible).toBe(false);
    expect(getPermissionStateSnapshot().apiGrants).toBe(grants);
    expect(getPermissionStateSnapshot().menuRoleGrants).toEqual([
      { menuId: 'existing', roleIds: ['reader'] },
    ]);
  });

  it('keeps newly refreshed menus when an earlier permission bootstrap completes later', async () => {
    let finishUsers!: (rows: unknown[]) => void;
    let moduleRows: unknown[] = [];
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/user')
        return new Promise<unknown[]>((resolve) => {
          finishUsers = resolve;
        });
      if (path === '/app/module/list/app-pending') return moduleRows;
      return [];
    });
    const backend = { applicationId: 'app-pending', topUnit: 'tenant-pending', request };
    const loading = permissionStateTestSupport.reloadBackend({
      backend,
    } as unknown as PluginContext);
    moduleRows = [{ moduleId: 'created', moduleName: '新增菜单', isInToolbar: 'T' }];
    await refreshPermissionMenus(backend);
    finishUsers([]);
    await loading;

    expect(getPermissionStateSnapshot().menus.map((menu) => menu.id)).toEqual(['created']);
  });

  it('ignores older menu refreshes and responses from a previous tenant', async () => {
    const backend = {
      applicationId: 'app-race',
      topUnit: 'tenant-old',
      request: vi.fn(async () => []),
    };
    await permissionStateTestSupport.reloadBackend({ backend } as unknown as PluginContext);
    let finishOld!: (rows: unknown[]) => void;
    const oldRequest = {
      ...backend,
      request: () =>
        new Promise<unknown[]>((resolve) => {
          finishOld = resolve;
        }),
    };
    const oldRefresh = refreshPermissionMenus(oldRequest);
    await refreshPermissionMenus({ ...backend, request: async () => [{ moduleId: 'latest' }] });
    finishOld([{ moduleId: 'outdated' }]);
    await oldRefresh;
    expect(getPermissionStateSnapshot().menus.map((menu) => menu.id)).toEqual(['latest']);

    const previousTenantRefresh = refreshPermissionMenus(oldRequest);
    const nextBackend = { ...backend, topUnit: 'tenant-next', request: async () => [] };
    await permissionStateTestSupport.reloadBackend({
      backend: nextBackend,
    } as unknown as PluginContext);
    finishOld([{ moduleId: 'previous-tenant' }]);
    await previousTenantRefresh;
    await refreshPermissionMenus({
      ...backend,
      request: async () => [{ moduleId: 'previous-tenant' }],
    });
    expect(getPermissionStateSnapshot().menus).toEqual([]);
  });

  it('normalizes scope codes into the three data scope modes', () => {
    const state = permissionStateTestSupport.normalizeRoleApiPowerState(
      {
        roleCode: 'reader',
        fingerprint: 'fp-1',
        powers: [
          { powerType: 'A', optApiId: 'api-all', optScopeCodes: 'all' },
          { powerType: 'A', optApiId: 'api-filtered', optScopeCodes: 'scope-a, scope-b' },
          { powerType: 'A', optApiId: 'api-single', optScopeCodes: 'scope-a' },
          { powerType: 'A', optApiId: 'api-empty', optScopeCodes: '' },
          { powerType: 'A', optApiId: 'api-null', optScopeCodes: null },
        ],
      },
      'fallback',
    );

    expect(state).toEqual({
      roleCode: 'reader',
      fingerprint: 'fp-1',
      menuIds: [],
      apiIds: ['api-all', 'api-filtered', 'api-single', 'api-empty', 'api-null'],
      scopes: [
        { roleId: 'reader', apiId: 'api-all', mode: 'all', scopeCodes: [], rawScopeCodes: 'all' },
        {
          roleId: 'reader',
          apiId: 'api-filtered',
          mode: 'scopes',
          scopeCodes: ['scope-a', 'scope-b'],
          rawScopeCodes: 'scope-a, scope-b',
        },
        {
          roleId: 'reader',
          apiId: 'api-single',
          mode: 'scopes',
          scopeCodes: ['scope-a'],
          rawScopeCodes: 'scope-a',
        },
        { roleId: 'reader', apiId: 'api-empty', mode: 'none', scopeCodes: [], rawScopeCodes: '' },
        { roleId: 'reader', apiId: 'api-null', mode: 'none', scopeCodes: [], rawScopeCodes: null },
      ],
    });
  });

  it('loads role API grants and scopes from the application-scoped backend endpoint', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/power/topUnitRole/tenant-1') {
        return [{ roleCode: 'reader', roleName: '只读角色', applicationId: 'app-1' }];
      }
      if (path === '/app/module/list/app-1') return [];
      if (path === '/sys/user') return [];
      if (path === '/dde/optScope/application/app-1') {
        return [
          {
            optScopeCode: 'scope-a',
            scopeName: '本部门数据',
            scopeMemo: '仅本部门',
            moduleId: 'module-1',
          },
        ];
      }
      if (path === '/sys/power/roleUser/reader') return [];
      if (path === '/sys/power/rolePower/reader/application/app-1') {
        return {
          roleCode: 'reader',
          fingerprint: 'fp-current',
          powers: [
            { powerType: 'A', optApiId: 'api-1', optScopeCodes: 'all' },
            { powerType: 'A', optApiId: 'api-not-in-workspace', optScopeCodes: 'scope-old' },
          ],
        };
      }
      throw new Error(`unexpected request: ${path}`);
    });
    const filesystem = {
      queryFileOptions: vi.fn(() => []),
    } as unknown as PluginFileSystemService;
    getPermissionStateSnapshot().setApiResources([
      {
        id: 'api-1',
        group: '',
        name: 'API 1',
        method: 'GET',
        path: '/api-1',
        permission: '',
        description: '',
      },
    ]);
    const context = {
      backend: { applicationId: 'app-1', topUnit: 'tenant-1', request },
      filesystem,
    } as unknown as PluginContext;

    await permissionStateTestSupport.reloadBackend(context);

    expect(getPermissionStateSnapshot().apiGrants).toEqual([
      { roleId: 'reader', apiIds: ['api-1'], fingerprint: 'fp-current' },
    ]);
    expect(getPermissionStateSnapshot().dataScopes).toEqual([
      {
        roleId: 'reader',
        apiId: 'api-1',
        mode: 'all',
        scopeCodes: [],
        rawScopeCodes: 'all',
      },
    ]);
    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([
      {
        code: 'scope-a',
        name: '本部门数据',
        memo: '仅本部门',
        moduleId: 'module-1',
      },
    ]);
  });

  it('tolerates a missing data scope endpoint and keeps options empty', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/power/topUnitRole/tenant-1') {
        return [{ roleCode: 'reader', roleName: '只读角色', applicationId: 'app-1' }];
      }
      if (path === '/app/module/list/app-1') return [];
      if (path === '/sys/user') return [];
      if (path === '/dde/optScope/application/app-1') {
        throw new Error('endpoint unavailable');
      }
      if (path === '/sys/power/roleUser/reader') return [];
      if (path === '/sys/power/rolePower/reader/application/app-1') {
        return { roleCode: 'reader', fingerprint: 'fp', powers: [] };
      }
      throw new Error(`unexpected request: ${path}`);
    });
    const filesystem = {
      queryFileOptions: vi.fn(() => []),
    } as unknown as PluginFileSystemService;
    const context = {
      backend: { applicationId: 'app-1', topUnit: 'tenant-1', request },
      filesystem,
    } as unknown as PluginContext;

    await permissionStateTestSupport.reloadBackend(context);

    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([]);
  });

  it('picks up newly defined data scopes on force refresh (definition page linkage)', async () => {
    let scopeRows: unknown[] = [];
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/optScope/application/app-1') {
        return scopeRows;
      }
      throw new Error(`unexpected request: ${path}`);
    });
    const context = {
      backend: { applicationId: 'app-1', topUnit: 'tenant-1', request },
    } as unknown as PluginContext;

    await refreshDataScopeOptions(context);
    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([]);

    // 模拟数据范围定义页新建了一条记录后强制刷新共享选项
    scopeRows = [{ optScopeCode: 'scope-test', scopeName: 'test', moduleId: 'module-dashboard' }];
    await refreshDataScopeOptions(context);
    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([]);

    await refreshDataScopeOptions(context, true);
    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([
      { code: 'scope-test', name: 'test', moduleId: 'module-dashboard' },
    ]);
    expect(getPermissionStateSnapshot().dataScopeOptionsError).toBe('');
  });

  it('records load errors and recovers after invalidate + retry', async () => {
    let shouldFail = true;
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/optScope/application/app-1') {
        if (shouldFail) {
          throw new Error('endpoint unavailable');
        }
        return [{ optScopeCode: 'scope-a', scopeName: '本部门数据' }];
      }
      throw new Error(`unexpected request: ${path}`);
    });
    const context = {
      backend: { applicationId: 'app-1', topUnit: 'tenant-1', request },
    } as unknown as PluginContext;

    await expect(refreshDataScopeOptions(context, true)).rejects.toThrow('endpoint unavailable');
    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([]);
    expect(getPermissionStateSnapshot().dataScopeOptionsError).toBe('endpoint unavailable');

    shouldFail = false;
    invalidateDataScopeOptions();
    await refreshDataScopeOptions(context);
    expect(getPermissionStateSnapshot().dataScopeOptions).toEqual([
      { code: 'scope-a', name: '本部门数据' },
    ]);
    expect(getPermissionStateSnapshot().dataScopeOptionsError).toBe('');
  });
});
