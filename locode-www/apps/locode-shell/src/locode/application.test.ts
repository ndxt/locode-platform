import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLocodeModuleListCache,
  clearLocodeTenantDetailCache,
  ensureLocodeResourceModule,
  getLocodeApplicationDetail,
  getLocodeResourceModuleId,
  getLocodePersonalAppSet,
  listLocodeApplications,
  listLocodeModules,
  listLocodeUserTenants,
  saveLocodePersonalAppSet,
} from './application';
import type { LocodeApiClient } from './client';

function createClient(handler: LocodeApiClient['request']): LocodeApiClient {
  return {
    request: handler,
  } as LocodeApiClient;
}

describe('locode application tenant metadata', () => {
  beforeEach(() => {
    clearLocodeModuleListCache();
    clearLocodeTenantDetailCache();
  });

  it('hydrates application detail tenantName from the application topUnit', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/app-1') {
        return {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'tenant-1',
        };
      }
      if (path === '/sys/person/userDetails') {
        return {
          tenant: {
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
          },
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    await expect(
      getLocodeApplicationDetail(createClient(request as LocodeApiClient['request']), 'app-1'),
    ).resolves.toMatchObject({
      applicationId: 'app-1',
      appName: '考勤管理系统',
      topUnit: 'tenant-1',
      tenantName: '乐扣平台',
    });
    expect(request).toHaveBeenCalledWith('/sys/person/userDetails', {
      query: { details: ['tenant'], topUnit: 'tenant-1' },
    });
  });

  it('skips tenantName hydration when application detail is loaded for the public runtime', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/app-runtime') {
        return {
          applicationId: 'app-runtime',
          appName: '公开运行应用',
          topUnit: 'tenant-1',
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    await expect(
      getLocodeApplicationDetail(
        createClient(request as LocodeApiClient['request']),
        'app-runtime',
        { hydrateTenantName: false },
      ),
    ).resolves.toMatchObject({
      applicationId: 'app-runtime',
      appName: '公开运行应用',
      topUnit: 'tenant-1',
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/app/info/app-runtime');
  });

  it('hydrates application list tenantName once per missing topUnit', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info') {
        return {
          objList: [
            {
              applicationId: 'app-1',
              appName: '考勤管理系统',
              topUnit: 'tenant-1',
            },
            {
              applicationId: 'app-2',
              appName: '乐扣平台应用',
              topUnit: 'tenant-1',
            },
            {
              applicationId: 'app-3',
              appName: '已有租户名应用',
              topUnit: 'tenant-2',
              tenantName: '已有租户',
            },
          ],
        };
      }
      if (path === '/sys/person/userDetails') {
        return {
          tenant: {
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
          },
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const applications = await listLocodeApplications(
      createClient(request as LocodeApiClient['request']),
      { topUnit: 'tenant-1' },
    );

    expect(applications).toEqual([
      expect.objectContaining({ applicationId: 'app-1', tenantName: '乐扣平台' }),
      expect.objectContaining({ applicationId: 'app-2', tenantName: '乐扣平台' }),
      expect.objectContaining({ applicationId: 'app-3', tenantName: '已有租户' }),
    ]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('passes the involved filter when listing locode applications', async () => {
    const request = vi.fn(async () => ({ objList: [] }));
    const client = createClient(request as LocodeApiClient['request']);

    await listLocodeApplications(client, { topUnit: 'tenant-1', involved: true });

    expect(request).toHaveBeenCalledWith('/app/info', {
      query: { topUnit: 'tenant-1', involved: true },
    });
  });

  it('loads user appSet and tenant list for locode shell startup', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/person/appSet/locode') {
        return {
          topUnit: 'tenant-1',
        };
      }
      if (path === '/sys/user/listTenant') {
        return [
          {
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
            ownerName: '张三',
            ownUser: 'U0000001',
          },
          {
            topUnit: 'tenant-2',
            tenantName: '测试租户',
            createUserName: '李四',
            createUserCode: 'U0000002',
          },
        ];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = createClient(request as LocodeApiClient['request']);

    await expect(getLocodePersonalAppSet(client)).resolves.toMatchObject({
      topUnit: 'tenant-1',
    });
    await expect(listLocodeUserTenants(client)).resolves.toEqual([
      expect.objectContaining({
        topUnit: 'tenant-1',
        tenantName: '乐扣平台',
        creatorName: '张三',
        creatorCode: 'U0000001',
      }),
      expect.objectContaining({
        topUnit: 'tenant-2',
        tenantName: '测试租户',
        creatorName: '李四',
        creatorCode: 'U0000002',
      }),
    ]);
  });

  it('deduplicates tenant detail requests across application detail and list hydration', async () => {
    let resolveTenantDetail: ((value: unknown) => void) | undefined;
    const tenantDetailPromise = new Promise((resolve) => {
      resolveTenantDetail = resolve;
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/app-1') {
        return {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'tenant-1',
        };
      }
      if (path === '/app/info') {
        return {
          objList: [
            {
              applicationId: 'app-1',
              appName: '考勤管理系统',
              topUnit: 'tenant-1',
            },
          ],
        };
      }
      if (path === '/sys/person/userDetails') {
        return tenantDetailPromise;
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = createClient(request as LocodeApiClient['request']);

    const detailPromise = getLocodeApplicationDetail(client, 'app-1');
    const listPromise = listLocodeApplications(client, { topUnit: 'tenant-1' });
    await Promise.resolve();
    resolveTenantDetail?.({
      tenant: {
        topUnit: 'tenant-1',
        tenantName: '乐扣平台',
      },
    });

    await expect(detailPromise).resolves.toMatchObject({ tenantName: '乐扣平台' });
    await expect(listPromise).resolves.toEqual([
      expect.objectContaining({ tenantName: '乐扣平台' }),
    ]);
    expect(request.mock.calls.filter(([path]) => path === '/sys/person/userDetails')).toHaveLength(
      1,
    );
  });

  it('reuses tenant list metadata when hydrating application detail tenantName', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/user/listTenant') {
        return [
          {
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
          },
        ];
      }
      if (path === '/app/info/app-1') {
        return {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'tenant-1',
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = createClient(request as LocodeApiClient['request']);

    await listLocodeUserTenants(client);
    await expect(getLocodeApplicationDetail(client, 'app-1')).resolves.toMatchObject({
      tenantName: '乐扣平台',
    });
    expect(request).not.toHaveBeenCalledWith('/sys/person/userDetails', expect.anything());
  });

  it('saves the selected locode tenant into user appSet', async () => {
    const request = vi.fn(async () => undefined);
    const client = createClient(request as LocodeApiClient['request']);

    await saveLocodePersonalAppSet(client, { topUnit: 'tenant-2' });

    expect(request).toHaveBeenCalledWith('/sys/person/appSet/locode', {
      method: 'POST',
      body: { topUnit: 'tenant-2' },
    });
  });

  it('deduplicates and caches module list requests per application', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-cache-1') {
        return [
          {
            moduleId: 'module-1',
            applicationId: 'app-cache-1',
            moduleName: '模块一',
          },
        ];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = createClient(request as LocodeApiClient['request']);

    const [first, second] = await Promise.all([
      listLocodeModules(client, { applicationId: 'app-cache-1' }),
      listLocodeModules(client, { applicationId: 'app-cache-1' }),
    ]);
    first[0]!.moduleName = '已修改本地副本';
    const third = await listLocodeModules(client, { applicationId: 'app-cache-1' });

    expect(request).toHaveBeenCalledTimes(1);
    expect(second[0]).toMatchObject({ moduleId: 'module-1', moduleName: '模块一' });
    expect(third[0]).toMatchObject({ moduleId: 'module-1', moduleName: '模块一' });

    clearLocodeModuleListCache('app-cache-1');
    await listLocodeModules(client, { applicationId: 'app-cache-1' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('creates the hidden internal resource module when it is missing', async () => {
    let created = false;
    const request = vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === '/app/module/list/app-1') {
        return created
          ? [
              {
                moduleId: 'app-1_db',
                applicationId: 'app-1',
                moduleName: '内部资源模块（勿删）',
              },
            ]
          : [];
      }
      if (path === '/app/module' && options?.method === 'POST') {
        created = true;
        return undefined;
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = createClient(request as LocodeApiClient['request']);

    await expect(
      ensureLocodeResourceModule(client, {
        applicationId: 'app-1',
        topUnit: 'tenant-1',
        creator: 'user-1',
        createTime: '2026-05-21T00:00:00.000Z',
      }),
    ).resolves.toMatchObject({
      moduleId: 'app-1_db',
      moduleName: '内部资源模块（勿删）',
    });
    expect(getLocodeResourceModuleId('app-1')).toBe('app-1_db');
    expect(request).toHaveBeenCalledWith('/app/module', {
      method: 'POST',
      body: {
        moduleId: 'app-1_db',
        applicationId: 'app-1',
        preModuleId: '',
        moduleName: '内部资源模块（勿删）',
        moduleType: 'C',
        isInToolbar: 'F',
        topUnit: 'tenant-1',
        creator: 'user-1',
        createTime: '2026-05-21T00:00:00.000Z',
      },
    });
  });
});
