import { describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import {
  bindExistingLocodeDatabaseResourceWorkflow,
  createLocodeDatabaseResource,
  createAndBindLocodeDatabaseResourceWorkflow,
  getLocodeDatabaseResourceDetail,
  listLocodeAllDatabaseResources,
  listLocodeDatabaseResources,
  readLocodeDatabasePhysicalSchema,
  testLocodeDatabaseConnection,
  updateLocodeDatabaseResource,
  updateLocodeDatabaseResourceWorkflow,
  type LocodeDatabaseResourceApi,
} from './database-resources';

describe('database resources adapters', () => {
  it('maps bound application resources into database resource summaries', async () => {
    const client = {
      request: vi.fn(async () => ({
        list: [
          {
            serviceId: 'svc-1',
            serviceName: '本地 PostgreSQL',
            dbtype: 'postgresql',
            serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
            serviceDesc: 'demo',
            asDefault: 'T',
          },
        ],
      })),
    } as unknown as LocodeApiClient;

    await expect(
      listLocodeDatabaseResources(client, { applicationId: 'app-1' }),
    ).resolves.toEqual([
      {
        serviceId: 'svc-1',
        serviceName: '本地 PostgreSQL',
        dbtype: 'postgresql',
        serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
        serviceDesc: 'demo',
        asDefault: 'T',
      },
    ]);
  });

  it('maps the global resource catalog into database resource summaries', async () => {
    const client = {
      request: vi.fn(async () => ({
        records: [
          {
            serviceId: 'svc-2',
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
            serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
          },
        ],
      })),
    } as unknown as LocodeApiClient;

    await expect(listLocodeAllDatabaseResources(client, { topUnit: 'unit-1' })).resolves.toEqual([
      {
        serviceId: 'svc-2',
        serviceName: '共享 MySQL',
        dbtype: 'mysql',
        serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
      },
    ]);

    expect((client.request as ReturnType<typeof vi.fn>).mock.calls[0]).toEqual([
      '/res/service',
      {
        query: {
          topUnit: 'unit-1',
          pageNo: 1,
          pageSize: 500,
          serviceType: 'D',
        },
      },
    ]);
  });

  it('maps resource detail responses with credentials when available', async () => {
    const client = {
      request: vi.fn(async () => ({
        serviceId: 'svc-3',
        serviceName: '编辑资源',
        dbtype: 'mysql',
        serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
        serviceDesc: '联调',
        username: 'root',
        password: 'secret',
      })),
    } as unknown as LocodeApiClient;

    await expect(
      getLocodeDatabaseResourceDetail(client, { resourceId: 'svc-3' }),
    ).resolves.toEqual({
      serviceId: 'svc-3',
      serviceName: '编辑资源',
      dbtype: 'mysql',
      serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
      serviceDesc: '联调',
      username: 'root',
      password: 'secret',
    });
  });

  it('maps physical table metadata into a normalized remote snapshot', async () => {
    const client = {
      request: vi.fn(async () => [
        {
          tableName: 'CUSTOMER',
          columns: [
            {
              columnName: 'CUSTOMER_ID',
              columnType: 'DECIMAL',
              maxLength: 10,
              scale: 0,
              primaryKey: 'true',
              mandatory: 'Y',
              columnComment: '客户主键',
            },
            {
              columnName: 'CUSTOMER_NAME',
              fieldType: 'VARCHAR',
              maxLength: 100,
              mandatory: 1,
            },
          ],
        },
      ]),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabasePhysicalSchema(client, {
        serviceId: 'svc-1',
        serviceName: '客户库',
        dbtype: 'mysql',
      }),
    ).resolves.toEqual({
      id: 'svc-1',
      name: '客户库',
      databaseType: 'mysql',
      tables: [
        {
          id: 'svc-1:CUSTOMER',
          tableName: 'CUSTOMER',
          position: { x: 80, y: 80 },
          columns: [
            {
              name: 'CUSTOMER_ID',
              type: 'DECIMAL(10)',
              isPrimaryKey: true,
              notNull: true,
              comment: '客户主键',
            },
            {
              name: 'CUSTOMER_NAME',
              type: 'VARCHAR(100)',
              notNull: true,
            },
          ],
        },
      ],
    });
  });

  it('encodes resource passwords before testing the connection', async () => {
    const client = {
      request: vi.fn(async () => undefined),
    } as unknown as LocodeApiClient;

    await testLocodeDatabaseConnection(client, {
      serviceName: '测试资源',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
      username: 'root',
      password: 'secret',
      dbtype: 'mysql',
    });

    expect((client.request as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body).toMatchObject({
      serviceName: '测试资源',
      password: 'encode:c2VjcmV0',
      serviceType: 'D',
    });
  });

  it('does not double-encode resource passwords that already use a security prefix', async () => {
    const client = {
      request: vi.fn(async () => ({
        serviceId: 'svc-9',
        serviceName: '测试资源',
        dbtype: 'mysql',
      })),
    } as unknown as LocodeApiClient;

    await updateLocodeDatabaseResource(client, {
      serviceId: 'svc-9',
      serviceName: '测试资源',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
      username: 'root',
      password: 'cipher:gwCHZmD+XZckUyzNjGDjAg==',
      dbtype: 'mysql',
    });

    expect((client.request as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body).toMatchObject({
      serviceId: 'svc-9',
      password: 'cipher:gwCHZmD+XZckUyzNjGDjAg==',
    });
  });

  it('creates resources with the same encoded password contract as test/update', async () => {
    const client = {
      request: vi.fn(async () => ({
        serviceId: 'svc-10',
        serviceName: '测试资源',
        dbtype: 'mysql',
      })),
    } as unknown as LocodeApiClient;

    await createLocodeDatabaseResource(client, {
      serviceName: '测试资源',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
      username: 'root',
      password: 'secret',
      dbtype: 'mysql',
    });

    expect((client.request as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body).toMatchObject({
      password: 'encode:c2VjcmV0',
      serviceType: 'D',
    });
  });
});

describe('createAndBindLocodeDatabaseResourceWorkflow', () => {
  function createApi(overrides: Partial<LocodeDatabaseResourceApi> = {}): LocodeDatabaseResourceApi {
    return {
      listResources: vi.fn(async () => []),
      listAllResources: vi.fn(async (_input: { topUnit: string }) => []),
      getResourceDetail: vi.fn(async () => ({
        serviceId: 'svc-1',
        serviceName: '本地 PostgreSQL',
        dbtype: 'postgresql' as const,
      })),
      testConnection: vi.fn(async () => undefined),
      createResource: vi.fn(async () => ({
        serviceId: 'svc-1',
        serviceName: '本地 PostgreSQL',
        dbtype: 'postgresql' as const,
      })),
      updateResource: vi.fn(async () => ({
        serviceId: 'svc-1',
        serviceName: '本地 PostgreSQL',
        dbtype: 'postgresql' as const,
      })),
      bindResource: vi.fn(async () => undefined),
      unbindResource: vi.fn(async () => undefined),
      deleteResource: vi.fn(async () => undefined),
      readPhysicalSchema: vi.fn(async () => ({
        id: 'svc-1',
        name: '本地 PostgreSQL',
        databaseType: 'postgresql' as const,
        tables: [],
      })),
      ...overrides,
    };
  }

  const workflowInput = {
    applicationId: 'app-1',
    topUnit: 'unit-1',
    resource: {
      serviceName: '本地 PostgreSQL',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
      username: 'postgres',
      password: 'secret',
      dbtype: 'postgresql' as const,
    },
  };

  it('executes the create flow strictly as list -> test -> create -> bind -> scan', async () => {
    const calls: string[] = [];
    const api = createApi({
      listResources: vi.fn(async () => {
        calls.push('list');
        return [];
      }),
      testConnection: vi.fn(async () => {
        calls.push('test');
      }),
      createResource: vi.fn(async () => {
        calls.push('create');
        return {
          serviceId: 'svc-1',
          serviceName: '本地 PostgreSQL',
          dbtype: 'postgresql' as const,
        };
      }),
      bindResource: vi.fn(async () => {
        calls.push('bind');
      }),
      readPhysicalSchema: vi.fn(async () => {
        calls.push('scan');
        return {
          id: 'svc-1',
          name: '本地 PostgreSQL',
          databaseType: 'postgresql' as const,
          tables: [],
        };
      }),
    });

    const result = await createAndBindLocodeDatabaseResourceWorkflow(api, workflowInput);

    expect(calls).toEqual(['list', 'test', 'create', 'bind', 'scan']);
    expect(result.resource.asDefault).toBe('T');
    expect(result.remoteSnapshot?.id).toBe('svc-1');
  });

  it('rolls back the created resource when bind fails', async () => {
    const calls: string[] = [];
    const api = createApi({
      listResources: vi.fn(async () => {
        calls.push('list');
        return [];
      }),
      testConnection: vi.fn(async () => {
        calls.push('test');
      }),
      createResource: vi.fn(async () => {
        calls.push('create');
        return {
          serviceId: 'svc-1',
          serviceName: '本地 PostgreSQL',
          dbtype: 'postgresql' as const,
        };
      }),
      bindResource: vi.fn(async () => {
        calls.push('bind');
        throw new Error('bind failed');
      }),
      deleteResource: vi.fn(async () => {
        calls.push('delete');
      }),
    });

    await expect(
      createAndBindLocodeDatabaseResourceWorkflow(api, workflowInput),
    ).rejects.toThrow('资源绑定失败，已回滚创建：bind failed');
    expect(calls).toEqual(['list', 'test', 'create', 'bind', 'delete']);
  });

  it('keeps the bound resource when the initial physical scan fails', async () => {
    const api = createApi({
      readPhysicalSchema: vi.fn(async () => {
        throw new Error('scan failed');
      }),
    });

    const result = await createAndBindLocodeDatabaseResourceWorkflow(api, workflowInput);

    expect(result.resource.serviceId).toBe('svc-1');
    expect(result.remoteSnapshot).toBeUndefined();
    expect(result.scanError).toBe('scan failed');
    expect(api.deleteResource).not.toHaveBeenCalled();
  });

  it('binds an existing resource without deleting it', async () => {
    const calls: string[] = [];
    const api = createApi({
      listResources: vi.fn(async () => {
        calls.push('list');
        return [];
      }),
      bindResource: vi.fn(async () => {
        calls.push('bind');
      }),
      readPhysicalSchema: vi.fn(async () => {
        calls.push('scan');
        return {
          id: 'svc-9',
          name: '共享库',
          databaseType: 'mysql' as const,
          tables: [],
        };
      }),
    });

    const result = await bindExistingLocodeDatabaseResourceWorkflow(api, {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      resource: {
        serviceId: 'svc-9',
        serviceName: '共享库',
        dbtype: 'mysql',
      },
    });

    expect(calls).toEqual(['list', 'bind', 'scan']);
    expect(result.resource.serviceId).toBe('svc-9');
    expect(api.deleteResource).not.toHaveBeenCalled();
  });

  it('updates a resource only after testConnect succeeds', async () => {
    const calls: string[] = [];
    const api = createApi({
      testConnection: vi.fn(async () => {
        calls.push('test');
      }),
      updateResource: vi.fn(async () => {
        calls.push('update');
        return {
          serviceId: 'svc-1',
          serviceName: '更新后 PostgreSQL',
          dbtype: 'postgresql' as const,
        };
      }),
    });

    const result = await updateLocodeDatabaseResourceWorkflow(api, {
      topUnit: 'unit-1',
      resource: {
        serviceId: 'svc-1',
        serviceName: '更新后 PostgreSQL',
        serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
        username: 'postgres',
        password: 'secret',
        dbtype: 'postgresql',
      },
    });

    expect(calls).toEqual(['test', 'update']);
    expect(result.serviceName).toBe('更新后 PostgreSQL');
  });
});
