import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import { LOCODE_ADMIN_UNIT_COMMAND_IDS, createLocodeUnitAdminHostAdapter } from './unit-admin-host';

describe('unit-admin-host', () => {
  it('flattens list filters for managed unit queries', async () => {
    const pageModule = getAdminPageModule('admin.system.unit');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async () => ({
      objList: [{ unitCode: 'UNIT_A', unitName: '机构A' }],
      pageDesc: { totalRows: 1 },
    }));
    const adapter = createLocodeUnitAdminHostAdapter({ executeCommand });
    const runtimeContext = {
      topUnit: 'tenant-a',
      authorizationScope: 'admin' as const,
      businessDomain: 'system' as const,
      viewId: 'admin.system.unit' as const,
      hostNamespace: 'admin.system.unit',
    };

    const result = await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.system.unit',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          query: { unitName: '研发', unitCode: 'DEV' },
          page: { pageNo: 3, pageSize: 15 },
        },
      },
      runtimeContext,
    });

    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_UNIT_COMMAND_IDS.list, {
      topUnit: 'tenant-a',
      '(like)unitName_lk': '研发',
      '(like)unitCode_lk': 'DEV',
      pageNo: 3,
      pageSize: 15,
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        total: 1,
        rows: [{ unitCode: 'UNIT_A', unitName: '机构A' }],
      },
    });
  });

  it('maps scoped list actions for unit users and pending users', async () => {
    const pageModule = getAdminPageModule('admin.system.unit');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async (commandId: string) => {
      if (commandId === LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitUsers) {
        return {
          objList: [{ userUnitId: 'rel-1', userCode: 'u-1', userName: '张三' }],
          pageDesc: { totalRows: 1 },
        };
      }
      if (commandId === LOCODE_ADMIN_UNIT_COMMAND_IDS.listPendingUsers) {
        return {
          objList: [{ applyId: 'apply-1', userCode: 'u-2', userName: '李四', applyState: 'A' }],
          pageDesc: { totalRows: 1 },
        };
      }
      return { objList: [], pageDesc: { totalRows: 0 } };
    });
    const adapter = createLocodeUnitAdminHostAdapter({ executeCommand });
    const runtimeContext = {
      topUnit: 'tenant-a',
      authorizationScope: 'admin' as const,
      businessDomain: 'system' as const,
      viewId: 'admin.system.unit' as const,
      hostNamespace: 'admin.system.unit',
    };

    const unitUsersResult = await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.system.unit',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          scope: 'unitUsers',
          record: { unitCode: 'UNIT_A' },
          query: { userName: '张' },
          page: { pageNo: 2, pageSize: 10 },
        },
      },
      runtimeContext,
    });

    expect(executeCommand).toHaveBeenNthCalledWith(1, LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitUsers, {
      topUnit: 'tenant-a',
      unitCode: 'UNIT_A',
      '(like)userName_lk': '张',
      pageNo: 2,
      pageSize: 10,
    });
    expect(unitUsersResult).toMatchObject({
      ok: true,
      data: {
        total: 1,
        rows: [{ userCode: 'u-1', userName: '张三' }],
      },
    });

    const pendingResult = await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.system.unit',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          scope: 'pendingUsers',
          query: { userName: '李', unitCode: 'UNIT_A' },
          page: { pageNo: 1, pageSize: 20 },
        },
      },
      runtimeContext,
    });

    expect(executeCommand).toHaveBeenNthCalledWith(
      2,
      LOCODE_ADMIN_UNIT_COMMAND_IDS.listPendingUsers,
      {
        topUnit: 'tenant-a',
        applyType: 'T',
        applyStates: ['A', 'R'],
        unitCode: 'UNIT_A',
        '(like)userName_lk': '李',
        pageNo: 1,
        pageSize: 20,
      },
    );
    expect(pendingResult).toMatchObject({
      ok: true,
      data: {
        total: 1,
        rows: [{ userCode: 'u-2', userName: '李四', applyState: 'A' }],
      },
    });
  });

  it('maps scoped mutation actions for relations and invitations', async () => {
    const pageModule = getAdminPageModule('admin.system.unit');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async (_commandId: string, payload: unknown) => ({ payload }));
    const adapter = createLocodeUnitAdminHostAdapter({ executeCommand });
    const runtimeContext = {
      topUnit: 'tenant-b',
      authorizationScope: 'admin' as const,
      businessDomain: 'system' as const,
      viewId: 'admin.system.unit' as const,
      hostNamespace: 'admin.system.unit',
    };

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.system.unit',
        action: 'create',
        authorizationScope: 'admin',
        params: {
          scope: 'unitUsers',
          record: { unitCode: 'UNIT_B', userCode: 'u-3' },
        },
      },
      runtimeContext,
    });
    expect(executeCommand).toHaveBeenNthCalledWith(1, LOCODE_ADMIN_UNIT_COMMAND_IDS.addUnitUser, {
      topUnit: 'tenant-b',
      unitCode: 'UNIT_B',
      userCode: 'u-3',
    });

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.system.unit',
        action: 'create',
        authorizationScope: 'admin',
        params: {
          scope: 'pendingUsers',
          record: { unitCode: 'UNIT_B', userCode: 'u-4', applyType: 'T' },
        },
      },
      runtimeContext,
    });
    expect(executeCommand).toHaveBeenNthCalledWith(2, LOCODE_ADMIN_UNIT_COMMAND_IDS.inviteUser, {
      topUnit: 'tenant-b',
      unitCode: 'UNIT_B',
      userCode: 'u-4',
      applyType: 'T',
    });

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.system.unit',
        action: 'delete',
        authorizationScope: 'admin',
        params: {
          scope: 'pendingUsers',
          record: { userCode: 'u-4', unitCode: 'UNIT_B' },
        },
      },
      runtimeContext,
    });
    expect(executeCommand).toHaveBeenNthCalledWith(3, LOCODE_ADMIN_UNIT_COMMAND_IDS.cancelInvite, {
      topUnit: 'tenant-b',
      userCode: 'u-4',
      unitCode: 'UNIT_B',
    });
  });
});
