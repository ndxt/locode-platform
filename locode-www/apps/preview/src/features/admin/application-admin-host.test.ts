import { describe, expect, it, vi } from 'vitest';
import {
  getAdminPageModule,
  parseAdminHostInvokeRequest,
  type AdminHostAction,
} from '@shenbi/editor-plugin-admin';
import { createLocodeApplicationAdminHostAdapter } from './application-admin-host';

function getApplicationPageModule() {
  const pageModule = getAdminPageModule('admin.myApplications');
  expect(pageModule).toBeDefined();
  return pageModule!;
}

describe('application-admin-host', () => {
  it('accepts the application deletion preview action', () => {
    const result = parseAdminHostInvokeRequest({
      viewId: 'admin.myApplications',
      action: 'deletePreview',
      authorizationScope: 'application',
      params: { applicationId: 'app-1' },
    });

    expect(result).toMatchObject({
      ok: true,
      request: {
        viewId: 'admin.myApplications',
        action: 'deletePreview',
        params: { applicationId: 'app-1' },
      },
    });
  });

  it('creates an application local database without an extra binding call', async () => {
    const executeCommand = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.admin.application.createLocalDatabase') {
        return { message: 'created' };
      }
      return {};
    });
    const adapter = createLocodeApplicationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: getApplicationPageModule(),
      request: {
        viewId: 'admin.myApplications',
        action: 'createLocalDatabase' as AdminHostAction,
        authorizationScope: 'application',
        params: {
          applicationId: 'app-1',
        },
      },
      runtimeContext: {
        topUnit: 'tenant-a',
      },
    });

    expect(result).toMatchObject({ ok: true, reason: '应用本地数据库创建成功' });
    expect(executeCommand).toHaveBeenCalledTimes(1);
    expect(executeCommand).toHaveBeenCalledWith('locode.admin.application.createLocalDatabase', {
      applicationId: 'app-1',
      topUnit: 'tenant-a',
    });
  });

  it('rejects local database creation without an application id', async () => {
    const executeCommand = vi.fn(async () => ({}));
    const adapter = createLocodeApplicationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: getApplicationPageModule(),
      request: {
        viewId: 'admin.myApplications',
        action: 'createLocalDatabase' as AdminHostAction,
        authorizationScope: 'application',
      },
      runtimeContext: {
        topUnit: 'tenant-a',
      },
    });

    expect(result).toMatchObject({ ok: false, reason: '缺少应用 ID' });
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it('requires topUnit before creating a local database', async () => {
    const executeCommand = vi.fn(async () => ({}));
    const adapter = createLocodeApplicationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: getApplicationPageModule(),
      request: {
        viewId: 'admin.myApplications',
        action: 'createLocalDatabase' as AdminHostAction,
        authorizationScope: 'application',
        params: {
          applicationId: 'app-1',
        },
      },
      runtimeContext: {},
    });

    expect(result).toMatchObject({ ok: false, reason: '需要 topUnit 后才能查询' });
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty object', {}],
    ['null', null],
    ['a payload without resource id fields', { serviceName: 'Local DB' }],
  ])('treats local database creation returning %s as success', async (_, createdPayload) => {
    const executeCommand = vi.fn(async () => createdPayload);
    const adapter = createLocodeApplicationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: getApplicationPageModule(),
      request: {
        viewId: 'admin.myApplications',
        action: 'createLocalDatabase' as AdminHostAction,
        authorizationScope: 'application',
        params: {
          applicationId: 'app-1',
        },
      },
      runtimeContext: {
        topUnit: 'tenant-a',
      },
    });

    expect(result).toMatchObject({
      ok: true,
      reason: '应用本地数据库创建成功',
      data: createdPayload,
    });
    expect(executeCommand).toHaveBeenCalledTimes(1);
  });

  it('读取应用删除前的影响摘要', async () => {
    const preview = { applicationId: 'app-1', appName: 'Demo App', pageCount: 2 };
    const executeCommand = vi.fn(async () => preview);
    const adapter = createLocodeApplicationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: getApplicationPageModule(),
      request: {
        viewId: 'admin.myApplications',
        action: 'deletePreview',
        authorizationScope: 'application',
        params: { applicationId: 'app-1' },
      },
      runtimeContext: { topUnit: 'tenant-a' },
    });

    expect(result).toEqual({ ok: true, data: preview });
    expect(executeCommand).toHaveBeenCalledWith('locode.admin.application.deletePreview', {
      applicationId: 'app-1',
    });
  });

  it('仅在确认信息完整时转发应用删除请求', async () => {
    const executeCommand = vi.fn(async () => ({}));
    const adapter = createLocodeApplicationAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: getApplicationPageModule(),
      request: {
        viewId: 'admin.myApplications',
        action: 'delete',
        authorizationScope: 'application',
        params: {
          applicationId: 'app-1',
          confirmApplicationId: 'app-1',
          confirmAppName: 'Demo App',
        },
      },
      runtimeContext: { topUnit: 'tenant-a' },
    });

    expect(result).toMatchObject({ ok: true, reason: '应用已删除' });
    expect(executeCommand).toHaveBeenCalledWith('locode.admin.application.remove', {
      applicationId: 'app-1',
      confirmApplicationId: 'app-1',
      confirmAppName: 'Demo App',
    });
  });
});
