import { describe, expect, it, vi } from 'vitest';
import {
  createLocodeAuthorizationAdminHostAdapter,
  LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS,
} from './authorization-admin-host';

describe('createLocodeAuthorizationAdminHostAdapter', () => {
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
    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.addRolePower, {
      roleCode: 'anonymous',
      optApiId: 'api-1',
      topUnit: 'Txuy9xgj',
    });
  });
});
