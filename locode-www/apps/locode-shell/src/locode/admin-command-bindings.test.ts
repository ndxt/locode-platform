import { describe, expect, it, vi } from 'vitest';
import { LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS } from '../../../preview/src/features/admin/authorization-admin-host';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from '../../../preview/src/features/admin/application-admin-host';
import { createLocodeAdminCommandBindings } from './admin-command-bindings';

describe('createLocodeAdminCommandBindings', () => {
  it('requests the permission tree from /dde/info/apiTree/{topUnit}', async () => {
    const request = vi.fn(async () => []);
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const listPermissionTree = bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.listPermissionTree]!;

    await listPermissionTree({
      topUnit: 'Txuy9xgj',
    });

    expect(request).toHaveBeenCalledWith('/dde/info/apiTree/Txuy9xgj');
  });

  it('passes topUnit as a query parameter when adding role power', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        topUnit: 'Txuy9xgj',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const addRolePower = bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.addRolePower]!;

    await addRolePower({
      roleCode: 'anonymous',
      optApiId: 'api-1',
    });

    expect(request).toHaveBeenCalledWith('/sys/power/rolePower', {
      method: 'POST',
      query: { topUnit: 'Txuy9xgj' },
      body: {
        roleCode: 'anonymous',
        optApiId: 'api-1',
        topUnit: 'Txuy9xgj',
      },
    });
  });

  it('passes topUnit as a query parameter when removing role power', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        topUnit: 'Txuy9xgj',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const removeRolePower = bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.removeRolePower]!;

    await removeRolePower({
      roleCode: 'anonymous',
      optApiId: 'api-1',
    });

    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/anonymous/api-1', {
      method: 'DELETE',
      query: { topUnit: 'Txuy9xgj' },
    });
  });

  it('updates application settings through PUT /app/info', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const setApplication = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.set]!;
    const payload = {
      applicationId: 'app-1',
      appName: 'Demo',
      appSetUp: { applicationId: 'app-1', appName: 'Demo' },
      gitConfig: { logLevel: '0' },
    };

    await setApplication(payload);

    expect(request).toHaveBeenCalledWith('/app/info', {
      method: 'PUT',
      body: payload,
    });
  });

  it('reads application detail from /app/info/detail/{applicationId} and merges manager info', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/detail/app-1') {
        return {
          applicationId: 'app-1',
          appName: 'Demo App',
        };
      }
      if (path === '/app/info/manager/app-1') {
        return {
          userCode: 'manager-1',
        };
      }
      return {};
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const detailApplication = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.detail]!;

    const result = await detailApplication({
      applicationId: 'app-1',
    });

    expect(request).toHaveBeenCalledWith('/app/info/detail/app-1');
    expect(request).toHaveBeenCalledWith('/app/info/manager/app-1');
    expect(result).toEqual({
      applicationId: 'app-1',
      appName: 'Demo App',
      logoPreviewUrl: '',
      userCode: 'manager-1',
    });
  });

  it('removes an application through DELETE /app/info/{applicationId}', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const removeApplication = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.remove]!;

    await removeApplication({
      applicationId: 'app-1',
    });

    expect(request).toHaveBeenCalledWith('/app/info/app-1', {
      method: 'DELETE',
    });
  });
});
