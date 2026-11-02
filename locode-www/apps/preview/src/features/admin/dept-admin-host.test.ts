import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import {
  LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS,
  createLocodeDeptUnitAdminHostAdapter,
} from './dept-admin-host';

describe('dept-admin-host', () => {
  it('filters the full organization membership response by name', async () => {
    const pageModule = getAdminPageModule('admin.dept.unit');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async () => [
      { userUnitId: 'rel-1', userCode: 'u-1', userName: '张三' },
      { userUnitId: 'rel-2', userCode: 'u-2', userName: '李四' },
    ]);
    const adapter = createLocodeDeptUnitAdminHostAdapter({ executeCommand });
    const runtimeContext = {
      topUnit: 'tenant-a',
      authorizationScope: 'admin' as const,
      businessDomain: 'system' as const,
      viewId: 'admin.dept.unit' as const,
      hostNamespace: 'admin.dept.unit',
    };

    const result = await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.dept.unit',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          scope: 'unitUsers',
          record: { unitCode: 'UNIT_A' },
          query: { userName: '张' },
          page: { pageNo: 1, pageSize: 10 },
        },
      },
      runtimeContext,
    });

    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.listUnitUsers, {
      topUnit: 'tenant-a',
      unitCode: 'UNIT_A',
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        total: 1,
        rows: [{ userCode: 'u-1', userName: '张三' }],
      },
    });
  });
});
