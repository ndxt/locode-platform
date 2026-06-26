import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import {
  LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS,
  createLocodeDeptUnitAdminHostAdapter,
} from './dept-admin-host';

describe('dept-admin-host', () => {
  it('flattens scoped unit user filters and pagination', async () => {
    const pageModule = getAdminPageModule('admin.dept.unit');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async () => ({
      objList: [{ userUnitId: 'rel-1', userCode: 'u-1', userName: '张三' }],
      pageDesc: { totalRows: 1 },
    }));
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
          page: { pageNo: 2, pageSize: 10 },
        },
      },
      runtimeContext,
    });

    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.listUnitUsers, {
      topUnit: 'tenant-a',
      unitCode: 'UNIT_A',
      '(like)userName_lk': '张',
      pageNo: 2,
      pageSize: 10,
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
