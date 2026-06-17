import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS } from '../../../preview/src/features/admin/authorization-admin-host';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from '../../../preview/src/features/admin/application-admin-host';
import { createLocodeAdminCommandBindings } from './admin-command-bindings';

describe('createLocodeAdminCommandBindings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it('opens the application runtime entry under /applications/#/app/{applicationId}', async () => {
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const preview = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.preview]!;

    const result = await preview({
      applicationId: 'app-1',
    });

    expect(result).toEqual({
      url: '/applications/#/app/app-1',
    });
  });

  it('opens the local IDE entry with only the application id on localhost', async () => {
    vi.stubGlobal('window', {
      location: {
        href: 'http://localhost:3000/admin',
        origin: 'http://localhost:3000',
        hostname: 'localhost',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const openIde = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.openIde]!;

    const result = await openIde({
      applicationId: 'P0dqwjri',
      topUnit: 'tenant-a',
    });

    expect(result).toEqual({
      url: 'http://localhost:5174/?id=P0dqwjri',
    });
  });

  it('opens the production IDE entry with only the application id online', async () => {
    vi.stubGlobal('window', {
      location: {
        href: 'https://cloud.centit.com/locode/admin',
        origin: 'https://cloud.centit.com',
        hostname: 'cloud.centit.com',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const openIde = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.openIde]!;

    const result = await openIde({
      applicationId: 'P0dqwjri',
      topUnit: 'tenant-a',
    });

    expect(result).toEqual({
      url: 'https://cloud.centit.com/locode/shenbi/?id=P0dqwjri',
    });
  });
});
