import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import { createLocodeUserAdminHostAdapter, LOCODE_ADMIN_USER_COMMAND_IDS } from './user-admin-host';

describe('user management search', () => {
  it.each([
    ['userName', ' 高 ', '高'],
    ['loginName', ' gao ', 'gao'],
    ['phoneNumber', ' 158 ', '158'],
  ])(
    'uses a contains filter for %s while keeping department and pagination',
    async (field, value, expected) => {
      const executeCommand = vi.fn(async () => ({ objList: [], pageDesc: { totalRows: 0 } }));
      const adapter = createLocodeUserAdminHostAdapter({ executeCommand });
      await adapter.invoke({
        pageModule: getAdminPageModule('admin.system.user')!,
        runtimeContext: {
          topUnit: 'tenant',
          authorizationScope: 'admin',
          businessDomain: 'system',
          viewId: 'admin.system.user',
          hostNamespace: 'admin.system.user',
        },
        request: {
          viewId: 'admin.system.user',
          action: 'list',
          authorizationScope: 'admin',
          params: {
            query: { [field]: value, unitCode: 'unit-a' },
            page: { pageNo: 2, pageSize: 20 },
          },
        },
      });
      expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
        topUnit: 'tenant',
        [`(like)${field}_lk`]: expected,
        unitCode: 'unit-a',
        pageNo: 2,
        pageSize: 20,
      });
    },
  );

  it('keeps explicit account lookup exact', async () => {
    const executeCommand = vi.fn(async () => []);
    await createLocodeUserAdminHostAdapter({ executeCommand }).invoke({
      pageModule: getAdminPageModule('admin.system.user')!,
      runtimeContext: {
        topUnit: 'tenant',
        authorizationScope: 'admin',
        businessDomain: 'system',
        viewId: 'admin.system.user',
        hostNamespace: 'admin.system.user',
      },
      request: {
        viewId: 'admin.system.user',
        action: 'exactQueryUser',
        authorizationScope: 'admin',
        params: { query: { loginName: 'gao', phoneNumber: '158' } },
      },
    });
    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_USER_COMMAND_IDS.exactQueryUser, {
      topUnit: 'tenant',
      loginName: 'gao',
      phoneNumber: '158',
    });
  });
});
