import { describe, expect, it, vi } from 'vitest';
import {
  createLocodeAuthorizationAdminHostAdapter,
  LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS,
} from './authorization-admin-host';

describe('createLocodeAuthorizationAdminHostAdapter', () => {
  it('filters the complete tenant role list by name and application, and restores it on reset', async () => {
    const rows = [
      { roleCode: 'public', roleName: '公共角色', roleType: 'F' },
      { roleCode: 'tenant', roleName: '财务租户角色', roleType: 'D', applicationId: 'contract' },
      {
        roleCode: 'contract-finance',
        roleName: '合同财务 Finance',
        roleType: 'S',
        applicationId: 'contract',
      },
      {
        roleCode: 'contract-reader',
        roleName: '合同查询',
        roleType: 'S',
        applicationId: 'contract',
      },
      { roleCode: 'crm-finance', roleName: 'CRM财务', roleType: 'S', applicationId: 'crm' },
    ];
    const executeCommand = vi.fn(async () => rows);
    const adapter = createLocodeAuthorizationAdminHostAdapter({ executeCommand });
    const list = async (query: Record<string, string>) => {
      const result = await adapter.invoke({
        request: {
          viewId: 'admin.application.authorization',
          action: 'list',
          authorizationScope: 'application',
          params: { query, page: { pageNo: 1, pageSize: -1 } },
        },
        pageModule: {
          viewId: 'admin.application.authorization',
          label: '授权管理',
          hostNamespace: 'admin.application.authorization',
          layout: { columns: [], primaryKey: 'roleCode' },
        } as never,
        runtimeContext: { topUnit: 'tenant-1' } as never,
      });
      expect(result.ok).toBe(true);
      const data = result.data as { rows: Array<{ roleCode: string }>; total: number };
      return { codes: data.rows.map((row) => row.roleCode), total: data.total };
    };

    expect(await list({ roleName: ' 财务 ' })).toEqual({
      codes: ['tenant', 'contract-finance', 'crm-finance'],
      total: 3,
    });
    expect(await list({ applicationId: 'contract' })).toEqual({
      codes: ['contract-finance', 'contract-reader'],
      total: 2,
    });
    expect(await list({ roleName: 'FINANCE', applicationId: 'contract' })).toEqual({
      codes: ['contract-finance'],
      total: 1,
    });
    expect(await list({ roleName: '不存在' })).toEqual({ codes: [], total: 0 });
    expect(await list({ roleName: '', applicationId: '' })).toEqual({
      codes: rows.map((row) => row.roleCode),
      total: 5,
    });
    expect(executeCommand).toHaveBeenLastCalledWith(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.list, {
      topUnit: 'tenant-1',
    });
  });

  it('injects runtime topUnit when adding role power', async () => {
    const executeCommand = vi.fn(async () => ({}));
    const adapter = createLocodeAuthorizationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      request: {
        viewId: 'admin.application.authorization',
        action: 'addRolePower',
        authorizationScope: 'application',
        params: {
          record: {
            roleCode: 'anonymous',
            optApiId: 'api-1',
            topUnit: '',
          },
        },
      },
      pageModule: {
        viewId: 'admin.application.authorization',
        label: '授权管理',
        hostNamespace: 'admin.application.authorization',
        layout: {
          columns: [],
          primaryKey: 'roleCode',
        },
      } as never,
      runtimeContext: {
        topUnit: 'Txuy9xgj',
      } as never,
    });

    expect(result.ok).toBe(true);
    expect(executeCommand).toHaveBeenCalledWith(
      LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.addRolePower,
      {
        roleCode: 'anonymous',
        optApiId: 'api-1',
        topUnit: 'Txuy9xgj',
      },
    );
  });
});
