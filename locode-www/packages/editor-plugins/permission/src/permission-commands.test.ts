import type { PluginContext } from '@shenbi/editor-plugin-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPermissionStateSnapshot } from './components/permission-state';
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
  snapshot.setApiGrants([]);
  snapshot.setDataScopes([]);
}

describe('permission role commands', () => {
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
      params: { record: { roleCode: 'admin' } },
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
            effectiveAt: '2026-01-01',
            expireAt: '',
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
        { userId: 'u1', effectiveAt: '2026-01-01', expireAt: '', description: 'new' },
        { userId: 'u2', effectiveAt: '', expireAt: '', description: '' },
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
        params: { record: { roleCode: 'admin', optApiId: 'menu-ashow' } },
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'addRolePower',
        params: { record: { roleCode: 'admin', optApiId: 'menu-bshow', optScopeCodes: '' } },
      }),
    );
  });

  it('diffs API data permission saves into role-power host actions', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true });
    const context = createContext(execute);
    getPermissionStateSnapshot().setRoles([createRole()]);
    getPermissionStateSnapshot().setApiGrants([
      { roleId: 'admin', apiIds: ['api-old', 'api-changed'] },
    ]);
    getPermissionStateSnapshot().setDataScopes([
      { roleId: 'admin', apiId: 'api-changed', mode: 'org', orgIds: [] },
    ]);

    await getCommand(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions).execute(context, {
      roleId: 'admin',
      apiIds: ['api-new', 'api-changed'],
      dataScopes: [
        { roleId: 'admin', apiId: 'api-new', mode: 'all', orgIds: [] },
        { roleId: 'admin', apiId: 'api-changed', mode: 'self', orgIds: [] },
      ],
    });

    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'removeRolePower',
        params: { record: { roleCode: 'admin', optApiId: 'api-old' } },
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'removeRolePower',
        params: { record: { roleCode: 'admin', optApiId: 'api-changed' } },
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'addRolePower',
        params: { record: { roleCode: 'admin', optApiId: 'api-new', optScopeCodes: '' } },
      }),
    );
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'addRolePower',
        params: { record: { roleCode: 'admin', optApiId: 'api-changed', optScopeCodes: 'self' } },
      }),
    );
  });
});
