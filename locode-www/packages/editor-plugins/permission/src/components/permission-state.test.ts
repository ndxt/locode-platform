import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPermissionStateSnapshot, permissionStateTestSupport } from './permission-state';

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

  it('normalizes scope codes into the three data scope modes', () => {
    const state = permissionStateTestSupport.normalizeRoleApiPowerState(
      {
        roleCode: 'reader',
        fingerprint: 'fp-1',
        powers: [
          { optApiId: 'api-all', optScopeCodes: 'all' },
          { optApiId: 'api-filtered', optScopeCodes: 'scope-a, scope-b' },
          { optApiId: 'api-single', optScopeCodes: 'scope-a' },
          { optApiId: 'api-empty', optScopeCodes: '' },
          { optApiId: 'api-null', optScopeCodes: null },
        ],
      },
      'fallback',
    );

    expect(state).toEqual({
      roleCode: 'reader',
      fingerprint: 'fp-1',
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
            { optApiId: 'api-1', optScopeCodes: 'all' },
            { optApiId: 'api-not-in-workspace', optScopeCodes: 'scope-old' },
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
});
