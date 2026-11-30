import type { PluginContext } from '@shenbi/editor-plugin-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPermissionStateSnapshot,
  refreshPermissionApiResources,
} from './components/permission-state';
import { PERMISSION_ROLE_COMMAND_IDS } from './components/role/role-host-commands';
import { permissionCommands } from './permission-commands';
import type { PermissionRole } from './types';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: () => null,
}));

function getCommand(commandId: string) {
  const command = permissionCommands.find((item) => item.id === commandId);
  if (!command) {
    throw new Error(`Missing command ${commandId}`);
  }
  return command;
}

function createContext(execute = vi.fn().mockResolvedValue({ ok: true })): PluginContext {
  return {
    backend: {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      request: vi.fn(),
      captureProjectGeneration: () => '9007199254740993',
    },
    commands: { execute },
  };
}

function createRole(patch: Partial<PermissionRole> = {}): PermissionRole {
  return {
    id: 'admin',
    code: 'admin',
    name: '管理员',
    kind: 'normal',
    status: 'enabled',
    description: '',
    remark: '',
    order: 1,
    userIds: [],
    memberGrants: [],
    ...patch,
  };
}

function resetPermissionState() {
  const snapshot = getPermissionStateSnapshot();
  snapshot.setRoles([]);
  snapshot.setUsers([]);
  snapshot.setMenuRoleGrants([]);
  snapshot.setApiResources([]);
  snapshot.setApiGrants([]);
  snapshot.setDataScopes([]);
  snapshot.setDataScopeOptions([]);
}

describe('permission role commands', () => {
  it('creates a role without a code and uses the server-generated identity', async () => {
    resetPermissionState();
    const execute = vi.fn().mockResolvedValue({ ok: true, data: { roleCode: 'server-role' } });
    const result = await getCommand(PERMISSION_ROLE_COMMAND_IDS.create).execute(
      createContext(execute),
      { name: '新角色', code: '', description: '' },
    );
    const record = execute.mock.calls[0][1].params.record;
    expect(record).not.toHaveProperty('roleCode');
    expect(result).toMatchObject({ id: 'server-role', code: 'server-role', name: '新角色' });
    expect(getPermissionStateSnapshot().roles[0]?.id).toBe('server-role');
  });
  it.each([false, true])(
    'waits for an in-flight API catalog before saving grants (failure=%s)',
    async (fail) => {
      resetPermissionState();
      let resolveCatalog!: (value: unknown) => void;
      let rejectCatalog!: (reason: Error) => void;
      const pending = new Promise((resolve, reject) => {
        resolveCatalog = resolve;
        rejectCatalog = reject;
      });
      const execute = vi
        .fn()
        .mockResolvedValue({ ok: true, data: { powers: [], fingerprint: 'next' } });
      const context = createContext(execute);
      let editGeneration = '9007199254740993';
      context.backend!.captureProjectGeneration = () => editGeneration;
      context.backend!.request = vi.fn((path: string) =>
        path.includes('/permissions') ? pending : Promise.resolve({ fileTree: { nodes: [] } }),
      ) as NonNullable<PluginContext['backend']>['request'];
      const state = getPermissionStateSnapshot();
      state.setRoles([createRole()]);
      state.setApiGrants([{ roleId: 'admin', apiIds: [], fingerprint: 'current' }]);
      const loading = refreshPermissionApiResources(context);
      expect(refreshPermissionApiResources(context)).toBe(loading);
      const saving = getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(
        context,
        {
          roleId: 'admin',
          apiIds: [],
          menuIds: [],
          dataScopes: [],
        },
      );
      expect(execute).not.toHaveBeenCalled();
      editGeneration = '9007199254740994';
      if (fail) {
        const rejected = expect(saving).rejects.toThrow('接口清单尚未完整加载');
        rejectCatalog(new Error('catalog unavailable'));
        await rejected;
        expect(execute).not.toHaveBeenCalled();
      } else {
        resolveCatalog([{ optApiId: 'api-loaded', optName: '接口' }]);
        await saving;
        expect(execute).toHaveBeenCalledWith(
          'admin.invoke',
          expect.objectContaining({
            params: {
              record: expect.objectContaining({
                managedApiIds: ['api-loaded'],
                expectedGeneration: '9007199254740993',
              }),
            },
          }),
        );
      }
      await loading;
      expect(context.backend!.request).toHaveBeenCalledTimes(2);
    },
  );

  beforeEach(() => {
    resetPermissionState();
  });

  it('creates roles through the admin host command before updating local state', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);

    const result = (await getCommand(PERMISSION_ROLE_COMMAND_IDS.create).execute(context, {
      code: 'role_reader',
      name: '只读角色',
      description: '只读',
    })) as PermissionRole;

    expect(execute).toHaveBeenCalledWith('admin.invoke', {
      viewId: 'admin.application.authorization',
      action: 'create',
      authorizationScope: 'application',
      params: {
        record: {
          roleCode: 'role_reader',
          roleName: '只读角色',
          applicationId: 'app-1',
          roleDesc: '只读',
          roleType: 'S',
          expectedGeneration: '9007199254740993',
        },
      },
    });
    expect(result.id).toBe('role_reader');
    expect(getPermissionStateSnapshot().roles.some((role) => role.id === 'role_reader')).toBe(true);
  });

  it('deletes roles through the admin host command', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.delete).execute(context, { roleId: 'admin' });

    expect(execute).toHaveBeenCalledWith('admin.invoke', {
      viewId: 'admin.application.authorization',
      action: 'delete',
      authorizationScope: 'application',
      params: {
        record: { roleCode: 'admin', roleType: 'S', expectedGeneration: '9007199254740993' },
      },
    });
    expect(getPermissionStateSnapshot().roles).toEqual([]);
  });

  it('diffs member saves into add and remove role-user host actions', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([
      createRole({
        userIds: ['u1'],
        memberGrants: [
          {
            userId: 'u1',
            description: 'old',
          },
        ],
      }),
    ]);
    getPermissionStateSnapshot().setUsers([
      { id: 'u1', name: '张三', account: 'zhangsan', org: '研发部', status: 'active' },
      { id: 'u2', name: '李四', account: 'lisi', org: '研发部', status: 'active' },
    ]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveMembers).execute(context, {
      roleId: 'admin',
      memberGrants: [
        { userId: 'u1', description: 'new' },
        { userId: 'u2', description: '' },
      ],
    });

    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'removeRoleUser',
        params: { record: { roleCode: 'admin', userCode: 'u1' } },
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'addRoleUser',
        params: expect.objectContaining({
          record: expect.objectContaining({ roleCode: 'admin', userCode: 'u2' }),
        }),
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'addRoleUser',
        params: expect.objectContaining({
          record: expect.objectContaining({
            roleCode: 'admin',
            userCode: 'u1',
            changeDesc: 'new',
          }),
        }),
      }),
    );
    expect(
      execute.mock.calls.map(([, request]) => [request.action, request.params.record]),
    ).toEqual([
      ['removeRoleUser', { roleCode: 'admin', userCode: 'u1' }],
      [
        'addRoleUser',
        {
          roleCode: 'admin',
          roleName: '管理员',
          userCode: 'u2',
          userName: '李四',
          loginName: 'lisi',
          changeDesc: '',
        },
      ],
      [
        'addRoleUser',
        {
          roleCode: 'admin',
          roleName: '管理员',
          userCode: 'u1',
          userName: '张三',
          loginName: 'zhangsan',
          changeDesc: 'new',
        },
      ],
    ]);
    expect(getPermissionStateSnapshot().roles[0]?.memberGrants).toEqual([
      { userId: 'u1', description: 'new' },
      { userId: 'u2', description: '' },
    ]);
  });

  it('keeps an unchanged member association without host writes', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    getPermissionStateSnapshot().setRoles([
      createRole({ userIds: ['u1'], memberGrants: [{ userId: 'u1', description: 'unchanged' }] }),
    ]);
    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveMembers).execute(createContext(execute), {
      roleId: 'admin',
      memberGrants: [{ userId: 'u1', description: 'unchanged' }],
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('diffs menu permission saves into role-power host actions', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);
    getPermissionStateSnapshot().setMenuRoleGrants([{ menuId: 'menu-a', roleIds: ['admin'] }]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveMenuPermissions).execute(context, {
      roleId: 'admin',
      menuIds: ['menu-b'],
    });

    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'removeRolePower',
        params: {
          record: {
            roleCode: 'admin',
            powerType: 'M',
            optApiId: 'menu-a',
            expectedGeneration: '9007199254740993',
          },
        },
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'addRolePower',
        params: {
          record: {
            roleCode: 'admin',
            powerType: 'M',
            optApiId: 'menu-b',
            optScopeCodes: null,
            expectedGeneration: '9007199254740993',
          },
        },
      }),
    );
  });

  it('saves API data permissions through one atomic host action and trusts the reread result', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        roleCode: 'admin',
        applicationId: 'app-1',
        fingerprint: 'fingerprint-next',
        powers: [
          { powerType: 'A', optApiId: 'api-new', optScopeCodes: 'all' },
          { powerType: 'A', optApiId: 'api-changed', optScopeCodes: 'all' },
          { powerType: 'M', optApiId: 'menu-b', optScopeCodes: null },
        ],
      },
    });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);
    getPermissionStateSnapshot().setApiResources([
      {
        id: 'api-old',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
      {
        id: 'api-changed',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
      {
        id: 'api-new',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
    ]);
    getPermissionStateSnapshot().setApiGrants([
      {
        roleId: 'admin',
        apiIds: ['api-old', 'api-changed'],
        fingerprint: 'fingerprint-current',
      },
    ]);
    getPermissionStateSnapshot().setDataScopes([
      { roleId: 'admin', apiId: 'api-changed', mode: 'none', scopeCodes: [] },
    ]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
      roleId: 'admin',
      apiIds: ['api-new', 'api-changed'],
      menuIds: ['menu-b'],
      dataScopes: [
        { roleId: 'admin', apiId: 'api-new', mode: 'all', scopeCodes: [] },
        { roleId: 'admin', apiId: 'api-changed', mode: 'all', scopeCodes: [] },
      ],
    });

    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'syncRoleApiPowers',
        params: {
          record: expect.objectContaining({
            roleCode: 'admin',
            applicationId: 'app-1',
            expectedFingerprint: 'fingerprint-current',
            powers: [
              { powerType: 'A', optApiId: 'api-new', optScopeCodes: 'all' },
              { powerType: 'A', optApiId: 'api-changed', optScopeCodes: 'all' },
              { powerType: 'M', optApiId: 'menu-b', optScopeCodes: null },
            ],
          }),
        },
      }),
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(getPermissionStateSnapshot().apiGrants).toEqual([
      {
        roleId: 'admin',
        apiIds: ['api-new', 'api-changed'],
        fingerprint: 'fingerprint-next',
      },
    ]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
      roleId: 'admin',
      apiIds: ['api-new', 'api-changed'],
      menuIds: ['menu-b'],
      dataScopes: getPermissionStateSnapshot().dataScopes,
    });
    expect(execute).toHaveBeenNthCalledWith(
      2,
      'admin.invoke',
      expect.objectContaining({
        params: {
          record: expect.objectContaining({ expectedFingerprint: 'fingerprint-next' }),
        },
      }),
    );
  });

  it('encodes selected scope codes as a comma separated value and decodes the reread result', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        fingerprint: 'next',
        powers: [
          { powerType: 'A', optApiId: 'api-scopes', optScopeCodes: 'scope-a,scope-b' },
          { powerType: 'A', optApiId: 'api-none', optScopeCodes: null },
        ],
      },
    });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);
    getPermissionStateSnapshot().setApiResources([
      {
        id: 'api-scopes',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
      {
        id: 'api-none',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
    ]);
    getPermissionStateSnapshot().setApiGrants([
      { roleId: 'admin', apiIds: ['api-scopes', 'api-none'], fingerprint: 'current' },
    ]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
      roleId: 'admin',
      apiIds: ['api-scopes', 'api-none'],
      dataScopes: [
        {
          roleId: 'admin',
          apiId: 'api-scopes',
          mode: 'scopes',
          scopeCodes: ['scope-a', 'scope-b'],
        },
        { roleId: 'admin', apiId: 'api-none', mode: 'none', scopeCodes: [] },
      ],
    });

    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'syncRoleApiPowers',
        params: {
          record: expect.objectContaining({
            powers: [
              { powerType: 'A', optApiId: 'api-scopes', optScopeCodes: 'scope-a,scope-b' },
              { powerType: 'A', optApiId: 'api-none', optScopeCodes: '' },
            ],
          }),
        },
      }),
    );
    expect(getPermissionStateSnapshot().dataScopes).toEqual([
      {
        roleId: 'admin',
        apiId: 'api-scopes',
        mode: 'scopes',
        scopeCodes: ['scope-a', 'scope-b'],
        rawScopeCodes: 'scope-a,scope-b',
      },
      {
        roleId: 'admin',
        apiId: 'api-none',
        mode: 'none',
        scopeCodes: [],
        rawScopeCodes: null,
      },
    ]);
  });

  it('rejects a scopes mode without any selected scope code before calling the backend', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);

    await expect(
      getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
        roleId: 'admin',
        apiIds: ['api-1'],
        dataScopes: [{ roleId: 'admin', apiId: 'api-1', mode: 'scopes', scopeCodes: [] }],
      }),
    ).rejects.toThrow('未勾选任何数据范围');
    expect(execute).not.toHaveBeenCalled();
  });

  it('preserves the local draft snapshot and never retries a real version conflict with a new fingerprint', async () => {
    const execute = vi
      .fn()
      .mockRejectedValue(new Error('角色接口权限已被其他会话修改，请刷新后重试'));
    const context = createContext(execute);
    const snapshot = getPermissionStateSnapshot();
    snapshot.setRoles([createRole()]);
    snapshot.setApiResources([
      {
        id: 'api-1',
        group: '',
        name: '接口',
        method: 'GET',
        path: '/',
        permission: '',
        description: '',
      },
    ]);
    snapshot.setApiGrants([{ roleId: 'admin', apiIds: ['api-1'], fingerprint: 'old-version' }]);
    snapshot.setDataScopes([{ roleId: 'admin', apiId: 'api-1', mode: 'all', scopeCodes: [] }]);
    await expect(
      getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
        roleId: 'admin',
        apiIds: ['api-1'],
        dataScopes: [{ roleId: 'admin', apiId: 'api-1', mode: 'scopes', scopeCodes: ['own-unit'] }],
      }),
    ).rejects.toThrow('其他会话修改');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(context.backend?.request).not.toHaveBeenCalled();
    expect(getPermissionStateSnapshot().apiGrants[0]?.fingerprint).toBe('old-version');
    expect(getPermissionStateSnapshot().dataScopes[0]?.mode).toBe('all');
  });

  it('requires one explicit scope for every authorized API', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);

    await expect(
      getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
        roleId: 'admin',
        apiIds: ['api-1'],
        dataScopes: [],
      }),
    ).rejects.toThrow('缺少明确数据范围配置');
    expect(execute).not.toHaveBeenCalled();
  });

  it('recovers a missing role api grant by rereading the backend before save', async () => {
    const request = vi.fn().mockResolvedValue({
      roleCode: 'admin',
      fingerprint: 'fingerprint-recovered',
      powers: [{ powerType: 'A', optApiId: 'api-1', optScopeCodes: '' }],
    });
    const execute = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        fingerprint: 'fingerprint-next',
        powers: [{ powerType: 'A', optApiId: 'api-1', optScopeCodes: 'all' }],
      },
    });
    const context = {
      backend: { applicationId: 'app-1', topUnit: 'tenant-1', request },
      commands: { execute },
    } as unknown as PluginContext;
    getPermissionStateSnapshot().setRoles([createRole()]);
    getPermissionStateSnapshot().setApiResources([
      {
        id: 'api-1',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
    ]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
      roleId: 'admin',
      apiIds: ['api-1'],
      dataScopes: [{ roleId: 'admin', apiId: 'api-1', mode: 'all', scopeCodes: [] }],
    });

    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/admin/application/app-1', undefined);
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'syncRoleApiPowers',
        params: {
          record: expect.objectContaining({
            expectedFingerprint: 'fingerprint-recovered',
            powers: [{ powerType: 'A', optApiId: 'api-1', optScopeCodes: 'all' }],
          }),
        },
      }),
    );
    expect(getPermissionStateSnapshot().apiGrants).toEqual([
      { roleId: 'admin', apiIds: ['api-1'], fingerprint: 'fingerprint-next' },
    ]);
  });

  it('surfaces the recovery failure reason when the reread also fails', async () => {
    const request = vi.fn().mockRejectedValue(new Error('角色不存在'));
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = {
      backend: { applicationId: 'app-1', topUnit: 'tenant-1', request },
      commands: { execute },
    } as unknown as PluginContext;
    getPermissionStateSnapshot().setRoles([createRole()]);
    getPermissionStateSnapshot().setApiResources([
      {
        id: 'api-1',
        group: '',
        name: '',
        method: 'GET',
        path: '',
        permission: '',
        description: '',
      },
    ]);

    await expect(
      getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
        roleId: 'admin',
        apiIds: ['api-1'],
        dataScopes: [{ roleId: 'admin', apiId: 'api-1', mode: 'all', scopeCodes: [] }],
      }),
    ).rejects.toThrow('接口权限回读失败：角色不存在');
    expect(execute).not.toHaveBeenCalled();
  });
});
