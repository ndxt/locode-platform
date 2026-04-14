import { describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import {
  createAndBindLocodeDatabaseResourceWorkflow,
  listLocodeDatabaseResources,
  readLocodeDatabasePhysicalSchema,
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
});

describe('createAndBindLocodeDatabaseResourceWorkflow', () => {
  function createApi(overrides: Partial<LocodeDatabaseResourceApi> = {}): LocodeDatabaseResourceApi {
    return {
      listResources: vi.fn(async () => []),
      testConnection: vi.fn(async () => undefined),
      createResource: vi.fn(async () => ({
        serviceId: 'svc-1',
        serviceName: '本地 PostgreSQL',
        dbtype: 'postgresql' as const,
      })),
      bindResource: vi.fn(async () => undefined),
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
});
