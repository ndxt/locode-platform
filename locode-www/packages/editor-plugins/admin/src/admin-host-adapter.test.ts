import { describe, expect, it } from 'vitest';
import { createAdminHostAdapterRegistry, type AdminHostAdapter } from './admin-host-adapter';
import { getAdminPageModule } from './admin-page-modules';

const pageModule = getAdminPageModule('admin.resource.dictionary');

function createRequest() {
  return {
    viewId: 'admin.resource.dictionary' as const,
    action: 'list' as const,
    authorizationScope: 'admin' as const,
  };
}

describe('admin-host-adapter', () => {
  it('dispatches admin host requests to the first supported adapter by order', async () => {
    expect(pageModule).toBeDefined();
    const lowPriorityAdapter: AdminHostAdapter = {
      id: 'low',
      order: 200,
      supports: () => true,
      invoke: () => ({ ok: true, data: { adapter: 'low' } }),
    };
    const highPriorityAdapter: AdminHostAdapter = {
      id: 'high',
      order: 10,
      supports: () => true,
      invoke: () => ({ ok: true, data: { adapter: 'high' } }),
    };

    const registry = createAdminHostAdapterRegistry({
      adapters: [lowPriorityAdapter, highPriorityAdapter],
    });

    await expect(registry.invoke(createRequest(), pageModule!)).resolves.toEqual({
      ok: true,
      reason: undefined,
      data: { adapter: 'high' },
    });
  });

  it('enriches adapter context with runtime and page boundary metadata', async () => {
    expect(pageModule).toBeDefined();
    const registry = createAdminHostAdapterRegistry({
      runtimeContext: {
        projectId: 'project-1',
        applicationId: 'app-1',
        topUnit: 'tenant-a',
        userCode: 'u001',
        source: 'test-host',
      },
      adapters: [
        {
          id: 'runtime-aware',
          supports: ({ runtimeContext }) => runtimeContext.authorizationScope === 'admin',
          invoke: ({ runtimeContext }) => ({ ok: true, data: runtimeContext }),
        },
      ],
    });

    await expect(registry.invoke(createRequest(), pageModule!)).resolves.toMatchObject({
      ok: true,
      data: {
        projectId: 'project-1',
        applicationId: 'app-1',
        topUnit: 'tenant-a',
        userCode: 'u001',
        authorizationScope: 'admin',
        businessDomain: 'resource',
        viewId: 'admin.resource.dictionary',
        hostNamespace: 'admin.resource.dictionary',
        source: 'test-host',
      },
    });
  });
  it('returns an explicit boundary error when no adapter supports the request', async () => {
    expect(pageModule).toBeDefined();
    const registry = createAdminHostAdapterRegistry({
      adapters: [
        {
          id: 'unsupported',
          supports: () => false,
          invoke: () => ({ ok: true }),
        },
      ],
    });

    await expect(registry.invoke(createRequest(), pageModule!)).resolves.toMatchObject({
      ok: false,
      reason: '未注册可处理当前 admin 页面和动作的 host adapter',
      data: {
        viewId: 'admin.resource.dictionary',
        action: 'list',
        hostNamespace: 'admin.resource.dictionary',
      },
    });
  });

  it('captures adapter execution errors without throwing through admin.invoke', async () => {
    expect(pageModule).toBeDefined();
    const registry = createAdminHostAdapterRegistry({
      adapters: [
        {
          id: 'boom',
          supports: () => true,
          invoke: () => {
            throw new Error('adapter failed');
          },
        },
      ],
    });

    await expect(registry.invoke(createRequest(), pageModule!)).resolves.toMatchObject({
      ok: false,
      reason: 'adapter failed',
      data: {
        adapterId: 'boom',
        viewId: 'admin.resource.dictionary',
      },
    });
  });
});
