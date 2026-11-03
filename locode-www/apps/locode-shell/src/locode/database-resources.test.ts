import {
  normalizeDatabaseDocument,
  aggregateResourceBundles,
} from '@shenbi/editor-plugin-database-er';
import {
  compareDatabaseSchemas,
  computePhysicalDrift,
} from '../../../../packages/editor-plugins/database-er/src/compare';
import { createEmptyDatabaseDocument } from '../../../../packages/editor-plugins/database-er/src/document';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocodeModuleListCache } from './application';
import type { LocodeApiClient } from './client';
import {
  parseLocodeDatabaseModuleTableDesignContent,
  createLocodeDatabaseAiContextContent,
  createLocodeDatabaseAiTableContextContents,
  createLocodeDatabaseDraftTable,
  createLocodeDatabaseResource,
  createLocodeDatabaseResourceApi,
  createLocodeDatabaseModuleTableDesignContent,
  getLocodeDatabaseResourceDetail,
  listLocodeFieldTypeLabels,
  listLocodeDatabaseMetadataTableOptions,
  listLocodeDatabaseResources,
  readLocodeDatabaseMetadataTableSchema,
  readLocodeDatabaseTableData,
  calculateLocodeExpression,
  readLocodeDatabaseDraftSchema,
  readLocodeDatabaseDraftTableSchema,
  readLocodeDatabaseDraftTableById,
  readLocodeDatabaseMetadataSchema,
  readLocodeDatabaseMetadataTableSnapshot,
  readLocodeDatabasePhysicalSchema,
  readLocodeDatabasePhysicalTableSchema,
  readLocodeDatabaseSingleTableSchema,
  scanLocodeDatabaseSchemaBundle,
  previewLocodeDatabasePublishTableSql,
  publishLocodeDatabaseTable,
  saveLocodeDatabaseDraftTableColumns,
  syncLocodeDatabaseMetadataTables,
  testLocodeDatabaseConnection,
  updateLocodeDatabaseResource,
  updateLocodeDatabaseMetadataColumn,
  updateLocodeDatabaseResourceWorkflow,
  type LocodeDatabaseResourceApi,
} from './database-resources';

type ModuleTableDesignTableForTest = Record<string, unknown> & {
  id?: string;
  sources: {
    physical: Record<string, unknown> & { columns: Record<string, unknown>[] };
    metadata: Record<string, unknown> & { columns: Record<string, unknown>[] };
    draft: Record<string, unknown> & { columns: Record<string, unknown>[] };
  };
};
type ModuleTableDesignBodyForTest = Record<string, unknown> & {
  graph?: {
    relations?: Array<Record<string, unknown>>;
  };
  tables: ModuleTableDesignTableForTest[];
};

describe('database resources adapters', () => {
  it('reuses the verified draft from the same file-open read instead of fetching it twice', async () => {
    const verifiedDraft = {
      id: 'already-read-draft',
      tableName: 'ORDERS',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    const request = vi.fn(async (url: string) => {
      if (url === '/res/meta/database/reuse-db/ORDERS')
        return { tableName: 'ORDERS', columns: [{ columnName: 'ID', columnType: 'BIGINT' }] };
      if (url === '/res/meta/tables/reuse-db') return { objList: [] };
      throw new Error(`unexpected request: ${url}`);
    });
    const table = await readLocodeDatabaseSingleTableSchema(
      { request } as unknown as LocodeApiClient,
      { serviceId: 'reuse-db', serviceName: 'Reusable draft DB' },
      { tableName: 'ORDERS', verifiedDraft },
    );
    expect(table.draft).toBe(verifiedDraft);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      '/res/meta/database/reuse-db/ORDERS',
      '/res/meta/tables/reuse-db',
    ]);
  });

  it('does not reuse a verified draft belonging to a different table', async () => {
    const request = vi.fn(async (url: string) => {
      if (url === '/res/meta/database/reuse-mismatch-db/ORDERS') return null;
      if (url === '/res/meta/tables/reuse-mismatch-db') return { objList: [] };
      if (url === '/res/table/list/reuse-mismatch-db') return { objList: [] };
      throw new Error(`unexpected request: ${url}`);
    });
    const table = await readLocodeDatabaseSingleTableSchema(
      { request } as unknown as LocodeApiClient,
      { serviceId: 'reuse-mismatch-db', serviceName: 'Reusable draft DB' },
      {
        tableName: 'ORDERS',
        verifiedDraft: {
          id: 'other-draft',
          tableName: 'DETAIL',
          position: { x: 0, y: 0 },
          columns: [],
        },
      },
    );
    expect(table.draft).toBeUndefined();
    expect(request).toHaveBeenCalledWith('/res/table/list/reuse-mismatch-db', {
      captureDatabaseGeneration: 'reuse-mismatch-db',
      query: { tableName: 'ORDERS', pageNo: 1, pageSize: 10 },
    });
  });

  it('preserves draft money semantics and native PostgreSQL MONEY facts in the current DTO bundle', async () => {
    const request = vi.fn(async (url: string) => {
      const native = {
        columnName: 'AMOUNT',
        fieldType: 'money',
        columnType: 'money',
        maxLength: 19,
        scale: 2,
      };
      if (url === '/res/meta/database/db/T') return { tableName: 'T', columns: [native] };
      if (url === '/res/meta/tables/db') return { objList: [{ tableId: 'meta', tableName: 'T' }] };
      if (url === '/res/meta/table/meta') return { tableId: 'meta', tableName: 'T' };
      if (url === '/res/meta/columns/meta') return { objList: [native] };
      if (url === '/res/table/list/db') return { objList: [{ tableId: 'draft', tableName: 'T' }] };
      if (url === '/res/table/draft')
        return {
          tableId: 'draft',
          tableName: 'T',
          metadataJson: {
            columns: [{ columnName: 'AMOUNT', fieldType: 'money', maxLength: 24, scale: 4 }],
          },
        };
      throw new Error(`unexpected request: ${url}`);
    });
    const bundle = await readLocodeDatabaseSingleTableSchema(
      { request } as unknown as LocodeApiClient,
      { serviceId: 'db', serviceName: 'db', dbtype: 'postgresql' },
      { tableName: 'T' },
    );
    expect(bundle.draft?.columns[0]).toMatchObject({
      type: 'money',
      fieldType: 'money',
      length: 24,
      scale: 4,
    });
    expect(bundle.metadata?.columns[0]).toMatchObject({ type: 'MONEY', fieldType: 'money' });
    expect(bundle.physical?.columns[0]).toMatchObject({
      type: 'MONEY',
      fieldType: 'money',
      columnType: 'money',
    });
    const metadata = {
      id: 'db',
      name: 'db',
      databaseType: 'postgresql' as const,
      tables: [bundle.metadata!],
    };
    const document = {
      ...createEmptyDatabaseDocument('money', 'postgresql'),
      nodes: [
        {
          id: 'T',
          type: 'table' as const,
          position: { x: 0, y: 0 },
          data: { tableName: 'T', columns: bundle.draft!.columns },
        },
      ],
    };
    expect(compareDatabaseSchemas(document, metadata).tables[0]?.compareKind).toBe('different');
    expect(
      computePhysicalDrift(metadata, { databaseType: 'postgresql', tables: [bundle.physical!] }),
    ).toMatchObject({ driftedTableCount: 0 });
    const publishedMetadata = {
      ...metadata,
      tables: [
        {
          ...bundle.metadata!,
          columns: [{ name: 'AMOUNT', type: 'NUMERIC', fieldType: 'money', length: 24, scale: 4 }],
        },
      ],
    };
    expect(compareDatabaseSchemas(document, publishedMetadata).tables[0]?.compareKind).toBe(
      'synced',
    );
    expect(
      computePhysicalDrift(publishedMetadata, {
        databaseType: 'postgresql',
        tables: [bundle.physical!],
      }),
    ).toMatchObject({ driftedTableCount: 1, driftedColumnCount: 1 });
  });
  it('reads current shared draft identity directly by stable table ID', async () => {
    const request = vi.fn(async () => ({
      tableId: 'stable-draft-id',
      serviceId: 'new-db',
      tableName: 'NEW_ORDERS',
      tableLabelName: '新订单',
      publishStatus: 'N',
      metadataJson: { columns: [{ columnName: 'ID', columnType: 'BIGINT' }] },
    }));
    const identity = await readLocodeDatabaseDraftTableById(
      { request } as unknown as LocodeApiClient,
      { tableId: 'stable-draft-id' },
    );
    expect(identity).toMatchObject({
      resourceId: 'new-db',
      draft: {
        id: 'stable-draft-id',
        tableName: 'NEW_ORDERS',
        publishStatus: 'N',
      },
    });
    expect(request).toHaveBeenCalledExactlyOnceWith('/res/table/stable-draft-id', {
      captureDatabaseGeneration: 'table-owner',
    });
  });
  it('offers only shared design drafts when adding existing tables to a group', async () => {
    const request = vi.fn(async () => ({
      objList: [
        { tableId: 'draft-orders', tableName: 'ORDERS', tableLabelName: '订单' },
        { tableId: 'draft-users', tableName: 'USERS' },
      ],
    }));
    const api = createLocodeDatabaseResourceApi({ request } as unknown as LocodeApiClient);
    expect(await api.listDesignTables!({ serviceId: 'bound-db', serviceName: '业务库' })).toEqual([
      { tableName: 'ORDERS', label: '订单' },
      { tableName: 'USERS' },
    ]);
    expect(request).toHaveBeenCalledExactlyOnceWith('/res/table/list/bound-db', {
      captureDatabaseGeneration: 'bound-db',
      query: { pageSize: -1 },
    });
  });
  beforeEach(() => {
    clearLocodeModuleListCache();
  });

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

    await expect(listLocodeDatabaseResources(client, { applicationId: 'app-1' })).resolves.toEqual([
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

  it('reuses the bound resource list cache for repeated reads in the same application', async () => {
    const client = {
      request: vi.fn(async () => ({
        list: [
          {
            serviceId: 'svc-cache-1',
            serviceName: '缓存 PostgreSQL',
            dbtype: 'postgresql',
            serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/cache_demo',
          },
        ],
      })),
    } as unknown as LocodeApiClient;

    const first = await listLocodeDatabaseResources(client, { applicationId: 'app-cache-1' });
    const second = await listLocodeDatabaseResources(client, { applicationId: 'app-cache-1' });

    expect(first).toEqual(second);
    expect(client.request).toHaveBeenCalledTimes(1);
  });

  it('loads and caches fieldType dictionary labels by topUnit', async () => {
    const client = {
      request: vi.fn(async () => ({
        data: [
          { dataCode: 'string', dataValue: '字符串' },
          { dataCode: 'long', dataValue: '长整型' },
        ],
      })),
    } as unknown as LocodeApiClient;

    const first = await listLocodeFieldTypeLabels(client, { topUnit: 'Tudaelci-test' });
    const second = await listLocodeFieldTypeLabels(client, { topUnit: 'Tudaelci-test' });

    expect(first).toMatchObject({
      string: '字符串',
      STRING: '字符串',
      long: '长整型',
      LONG: '长整型',
    });
    expect(second).toEqual(first);
    expect(client.request).toHaveBeenCalledTimes(1);
    expect(client.request).toHaveBeenCalledWith('/res/dict/details/fieldType', {
      query: {
        topUnit: 'Tudaelci-test',
        catalogCode: 'fieldType',
      },
    });
  });

  it('reads lightweight metadata table options without loading table details and reuses the cache', async () => {
    const client = {
      request: vi.fn(async () => ({
        objList: [
          {
            tableId: 'meta-opt-1',
            tableName: 'CUSTOMER',
            tableLabelName: '客户',
          },
        ],
      })),
    } as unknown as LocodeApiClient;
    const resource = {
      serviceId: 'svc-meta-opt-1',
      serviceName: '元数据资源',
      dbtype: 'postgresql' as const,
    };

    const first = await listLocodeDatabaseMetadataTableOptions(client, resource);
    const second = await listLocodeDatabaseMetadataTableOptions(client, resource);

    expect(first).toEqual([
      {
        tableId: 'meta-opt-1',
        tableName: 'CUSTOMER',
        tableLabelName: '客户',
      },
    ]);
    expect(second).toEqual(first);
    expect(client.request).toHaveBeenCalledTimes(1);
    expect((client.request as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toBe(
      '/res/meta/tables/svc-meta-opt-1',
    );
  });

  it('refreshes only the target resource metadata cache during an authoritative scan', async () => {
    let targetTableListReads = 0;
    let otherTableListReads = 0;
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/res/meta/tables/app-refresh:H2') {
          targetTableListReads += 1;
          return targetTableListReads === 1
            ? { objList: [{ tableId: 'meta-old', tableName: 'OLD_TABLE' }] }
            : { objList: [{ tableId: 'meta-new', tableName: 'NEW_TABLE' }] };
        }
        if (path === '/res/meta/tables/app-other:H2') {
          otherTableListReads += 1;
          return { objList: [{ tableId: 'meta-other', tableName: 'OTHER_TABLE' }] };
        }
        if (path === '/res/meta/database/app-refresh:H2') {
          return [];
        }
        if (path === '/res/table/list/app-refresh:H2') {
          return { objList: [] };
        }
        if (path === '/res/meta/table/meta-new') {
          return { tableId: 'meta-new', tableName: 'NEW_TABLE' };
        }
        if (path === '/res/meta/columns/meta-new') {
          return { objList: [] };
        }
        throw new Error(`Unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const targetResource = {
      serviceId: 'app-refresh:H2',
      serviceName: '刷新目标库',
      dbtype: 'h2' as const,
    };
    const otherResource = {
      serviceId: 'app-other:H2',
      serviceName: '其它库',
      dbtype: 'h2' as const,
    };

    await expect(listLocodeDatabaseMetadataTableOptions(client, targetResource)).resolves.toEqual([
      { tableId: 'meta-old', tableName: 'OLD_TABLE' },
    ]);
    await listLocodeDatabaseMetadataTableOptions(client, otherResource);

    const bundle = await scanLocodeDatabaseSchemaBundle(client, targetResource, {
      concurrency: 1,
      refreshMetadata: true,
    });

    expect(bundle.metadata.tables.map((table) => table.tableName)).toEqual(['NEW_TABLE']);
    await expect(listLocodeDatabaseMetadataTableOptions(client, targetResource)).resolves.toEqual([
      { tableId: 'meta-new', tableName: 'NEW_TABLE' },
    ]);
    await listLocodeDatabaseMetadataTableOptions(client, otherResource);
    expect(targetTableListReads).toBe(2);
    expect(otherTableListReads).toBe(1);
  });

  it('does not let an invalidated inflight metadata read overwrite refreshed data', async () => {
    let resolveStaleRead:
      | ((value: { objList: Array<{ tableId: string; tableName: string }> }) => void)
      | undefined;
    let tableListReads = 0;
    const client = {
      request: vi.fn(async () => {
        tableListReads += 1;
        if (tableListReads === 1) {
          return await new Promise<{ objList: Array<{ tableId: string; tableName: string }> }>(
            (resolve) => {
              resolveStaleRead = resolve;
            },
          );
        }
        return { objList: [{ tableId: 'meta-new', tableName: 'NEW_TABLE' }] };
      }),
    } as unknown as LocodeApiClient;
    const resource = {
      serviceId: 'app-inflight:H2',
      serviceName: '并发刷新库',
      dbtype: 'h2' as const,
    };

    const staleRequest = listLocodeDatabaseMetadataTableOptions(client, resource);
    const refreshed = await listLocodeDatabaseMetadataTableOptions(client, resource, {
      forceRefresh: true,
    });
    resolveStaleRead?.({ objList: [{ tableId: 'meta-old', tableName: 'OLD_TABLE' }] });
    await staleRequest;
    const cached = await listLocodeDatabaseMetadataTableOptions(client, resource);

    expect(refreshed.map((table) => table.tableName)).toEqual(['NEW_TABLE']);
    expect(cached.map((table) => table.tableName)).toEqual(['NEW_TABLE']);
    expect(tableListReads).toBe(2);
  });

  it('clears cached metadata table options after resource update', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          objList: [
            {
              tableId: 'meta-before',
              tableName: 'CUSTOMER',
            },
          ],
        })
        .mockResolvedValueOnce({
          serviceId: 'svc-meta-cache',
          serviceName: '更新后资源',
          dbtype: 'postgresql',
        })
        .mockResolvedValueOnce({
          objList: [
            {
              tableId: 'meta-after',
              tableName: 'ORDER',
            },
          ],
        }),
    } as unknown as LocodeApiClient;
    const resource = {
      serviceId: 'svc-meta-cache',
      serviceName: '更新前资源',
      dbtype: 'postgresql' as const,
    };

    await listLocodeDatabaseMetadataTableOptions(client, resource);
    await updateLocodeDatabaseResource(client, {
      serviceId: 'svc-meta-cache',
      serviceName: '更新后资源',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
      username: 'postgres',
      password: 'secret',
      dbtype: 'postgresql',
    });
    const refreshed = await listLocodeDatabaseMetadataTableOptions(client, resource);

    expect(refreshed).toEqual([
      {
        tableId: 'meta-after',
        tableName: 'ORDER',
      },
    ]);
    expect(client.request).toHaveBeenCalledTimes(3);
  });

  it('syncs selected tables into metadata through the reverse-engineering endpoint', async () => {
    const client = {
      request: vi.fn(async () => ({
        databaseId: 'svc-sync-meta-1',
        tables: [
          {
            databaseId: 'svc-sync-meta-1',
            tableName: 'users',
            metadataTableId: 'meta-users',
            draftTableId: 'draft-users',
            syncStatus: 'synced',
            physical: {
              tableName: 'users',
              tableLabelName: '用户表',
              columns: [{ columnName: 'id', columnType: 'BIGINT', primaryKey: true }],
            },
            metadata: {
              tableId: 'meta-users',
              tableName: 'users',
              tableLabelName: '用户表',
              columns: [{ columnName: 'id', columnType: 'BIGINT', primaryKey: true }],
            },
            draft: {
              tableId: 'draft-users',
              tableName: 'users',
              publishStatus: 'S',
              metadataJson: {
                columns: [{ columnName: 'id', columnType: 'BIGINT', primaryKey: true }],
              },
            },
          },
        ],
      })),
    } as unknown as LocodeApiClient;

    const result = await syncLocodeDatabaseMetadataTables(client, {
      databaseId: 'svc-sync-meta-1',
      tableNames: ['users', 'users', ' orders '],
    });

    expect(client.request).toHaveBeenCalledWith('/res/meta/syncTables', {
      method: 'POST',
      body: {
        databaseId: 'svc-sync-meta-1',
        tableNames: ['users', 'orders'],
      },
    });
    expect(result.tables).toEqual([
      expect.objectContaining({
        databaseId: 'svc-sync-meta-1',
        tableName: 'users',
        metadataTableId: 'meta-users',
        draftTableId: 'draft-users',
        syncStatus: 'synced',
        physical: expect.objectContaining({
          tableName: 'users',
          columns: [expect.objectContaining({ name: 'id', type: 'BIGINT' })],
        }),
        metadata: expect.objectContaining({
          id: 'meta-users',
          columns: [expect.objectContaining({ name: 'id', type: 'BIGINT' })],
        }),
        draft: expect.objectContaining({
          id: 'draft-users',
          publishStatus: 'S',
          columns: [expect.objectContaining({ name: 'id', type: 'BIGINT' })],
        }),
      }),
    ]);
  });

  it('publishes only a reviewed fingerprint and accepts verified ORM-only success', async () => {
    const client = {
      request: vi.fn(async () => ({ status: 'published', executed: [] })),
    } as unknown as LocodeApiClient;
    await publishLocodeDatabaseTable(client, {
      databaseId: 'db',
      tableId: 'draft',
      fingerprint: 'review',
    });
    expect(client.request).toHaveBeenCalledWith('/res/table/publish/draft', {
      method: 'POST',
      timeoutMs: 180_000,
      body: { fingerprint: 'review' },
    });
  });

  it('rejects unreviewed publication before IO', async () => {
    const client = { request: vi.fn() } as unknown as LocodeApiClient;
    await expect(publishLocodeDatabaseTable(client, { tableId: 'draft' })).rejects.toThrow('预览');
    expect(client.request).not.toHaveBeenCalled();
  });

  it.each(['failed', 'unknown', 'unverified'])(
    'does not report %s publication as success',
    async (status) => {
      const client = { request: vi.fn(async () => ({ status })) } as unknown as LocodeApiClient;
      await expect(
        publishLocodeDatabaseTable(client, { tableId: 'draft', fingerprint: 'review' }),
      ).rejects.toThrow(status);
      expect(client.request).toHaveBeenCalledTimes(1);
    },
  );

  it('previews SQL and metadata with the fingerprint', async () => {
    const preview = {
      fingerprint: 'review',
      sql: ['alter table users add column work_age DOUBLE default 0'],
      metadataBefore: {},
      metadataAfter: { objectTitle: 'NAME' },
    };
    const client = { request: vi.fn(async () => preview) } as unknown as LocodeApiClient;
    await expect(
      previewLocodeDatabasePublishTableSql(client, { tableId: 'draft' }),
    ).resolves.toEqual(preview);
    expect(client.request).toHaveBeenCalledWith('/res/table/publish/sql/draft');
  });

  it('creates a draft table through the table struct endpoint', async () => {
    let saved: Record<string, unknown>;
    const client = {
      request: vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
        if (path === '/res/table/draft-users') return saved;
        expect(path).toBe('/res/table');
        expect(options?.method).toBe('POST');
        const body = options?.body as Record<string, unknown>;
        saved = {
          ...body,
          tableId: 'draft-users',
          tableName: body.tableName,
          tableLabelName: body.tableLabelName,
          tableComment: body.tableComment,
          publishStatus: 'N',
          metadataJson: body.metadataJson,
        };
        return saved;
      }),
    } as unknown as LocodeApiClient;

    const result = await createLocodeDatabaseDraftTable(client, {
      databaseId: ' svc-create-1 ',
      tableName: ' users ',
      tableLabelName: ' 用户表 ',
      tableComment: ' 新建用户表 ',
      position: { x: 320, y: 240 },
      indexes: [{ indexName: 'uq_users_id', indexType: 'UNIQUE', indexFields: ['id'] }],
      columns: [
        {
          name: 'id',
          type: 'long',
          fieldType: 'long',
          label: 'ID',
          comment: 'ID',
          isPrimaryKey: true,
          notNull: true,
          autoIncrement: false,
        },
      ],
    });

    expect(client.request).toHaveBeenCalledWith('/res/table', {
      method: 'POST',
      body: expect.objectContaining({
        serviceId: 'svc-create-1',
        tableName: 'USERS',
        tableLabelName: '用户表',
        tableComment: '新建用户表',
        tableType: 'T',
        metadataJson: {
          indexes: [{ indexName: 'uq_users_id', indexType: 'UNIQUE', indexFields: ['id'] }],
          columns: [
            expect.objectContaining({
              columnName: 'ID',
              fieldLabelName: 'ID',
              fieldType: 'long',
              primaryKey: true,
              mandatory: true,
              columnComment: 'ID',
              index: 1,
            }),
          ],
        },
      }),
    });
    expect(result).toEqual(
      expect.objectContaining({
        id: 'draft-users',
        tableName: 'USERS',
        tableLabelName: '用户表',
        tableComment: '新建用户表',
        publishStatus: 'N',
        position: { x: 320, y: 240 },
        columns: [
          expect.objectContaining({
            name: 'ID',
            fieldType: 'long',
            isPrimaryKey: true,
            notNull: true,
          }),
        ],
      }),
    );
  });

  it('preserves orphan-reference ORM and column behavior when explicitly creating a draft', async () => {
    let saved: Record<string, unknown>;
    const request = vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === '/res/table/new-orphan-draft') return saved;
      expect(path).toBe('/res/table');
      expect(options?.method).toBe('POST');
      saved = {
        ...(options?.body as Record<string, unknown>),
        tableId: 'new-orphan-draft',
        draftFingerprint: 'created-fingerprint',
        publishStatus: 'N',
      };
      return saved;
    });
    const businessProperties = {
      deleteTagField: 'DELETED',
      checkVersionField: '',
      fulltextSearch: 'F',
      writeOptLog: 'T',
    };
    const behavior = {
      fieldConfig: { lazyFetch: true },
      referenceData: 'departments',
      propertyName: 'departmentCode',
    };
    const result = await createLocodeDatabaseDraftTable({ request } as unknown as LocodeApiClient, {
      databaseId: 'owner-db',
      tableName: 'refresh',
      tableLabelName: '原文件引用',
      ...businessProperties,
      columns: [{ name: 'DEPARTMENT', type: 'string', fieldType: 'string', raw: behavior }],
    });
    expect(request).toHaveBeenNthCalledWith(1, '/res/table', {
      method: 'POST',
      body: expect.objectContaining({
        serviceId: 'owner-db',
        tableName: 'REFRESH',
        tableType: 'T',
        metadataJson: {
          orm: businessProperties,
          columns: [expect.objectContaining({ columnName: 'DEPARTMENT', ...behavior })],
        },
      }),
    });
    expect(request).toHaveBeenNthCalledWith(2, '/res/table/new-orphan-draft');
    expect(request).toHaveBeenCalledTimes(2);
    expect(result).toEqual(
      expect.objectContaining({
        id: 'new-orphan-draft',
        draftFingerprint: 'created-fingerprint',
        ...businessProperties,
        columns: [expect.objectContaining({ raw: expect.objectContaining(behavior) })],
      }),
    );
  });

  it.each(['create', 'save'] as const)(
    'normalizes identity non-null intent before %s and independent readback',
    async (operation) => {
      let stored: Record<string, unknown> = {
        tableId: 'identity-draft',
        serviceId: 'db',
        tableName: 'IDENTITY_TEST',
        draftFingerprint: 'opened',
        metadataJson: { columns: [] },
      };
      const request = vi.fn(
        async (_path: string, options?: { method?: string; body?: unknown }) => {
          if (options?.method === 'POST' || options?.method === 'PUT') {
            const body = options.body as Record<string, unknown>;
            const definition = body.metadataJson as { columns: Record<string, unknown>[] };
            stored = {
              ...body,
              tableId: 'identity-draft',
              publishStatus: 'N',
              metadataJson: {
                ...definition,
                columns: definition.columns.map((column) =>
                  column.fieldType === 'identity' ? { ...column, mandatory: true } : column,
                ),
              },
            };
          }
          return structuredClone(stored);
        },
      );
      const client = { request } as unknown as LocodeApiClient;
      const columns = [
        { name: 'SEQUENCE', type: 'identity', fieldType: 'identity', notNull: false },
        { name: 'CODE', type: 'string', fieldType: 'string', notNull: false },
      ];
      const result =
        operation === 'create'
          ? await createLocodeDatabaseDraftTable(client, {
              databaseId: 'db',
              tableName: 'IDENTITY_TEST',
              tableLabelName: 'Identity test',
              columns,
            })
          : await saveLocodeDatabaseDraftTableColumns(client, {
              tableId: 'identity-draft',
              expectedFingerprint: 'opened',
              columns,
            });
      expect(result?.columns).toEqual([
        expect.objectContaining({ name: 'SEQUENCE', fieldType: 'identity', notNull: true }),
        expect.objectContaining({ name: 'CODE', fieldType: 'string' }),
      ]);
      const write = request.mock.calls.find(([, options]) => options?.method);
      expect(write?.[1]?.body).toMatchObject({
        metadataJson: {
          columns: [
            expect.objectContaining({ fieldType: 'identity', mandatory: true, primaryKey: false }),
            expect.objectContaining({ fieldType: 'string', mandatory: false, primaryKey: false }),
          ],
        },
      });
    },
  );

  it.each(['create', 'save'] as const)(
    'rejects stale %s index readback without replay',
    async (operation) => {
      const current = {
        tableId: 'draft',
        serviceId: 'db',
        tableName: 'sample',
        metadataJson: { columns: [], indexes: [] },
      };
      const request = vi.fn(async (_path: string, options?: { method?: string; body?: unknown }) =>
        options?.method === 'POST' ? { ...(options.body as object), tableId: 'draft' } : current,
      );
      const client = { request } as unknown as LocodeApiClient;
      const columns = [
        {
          name: 'code',
          type: 'string',
          fieldType: 'string',
          label: 'Code',
          notNull: true,
          isPrimaryKey: false,
          autoIncrement: false,
        },
      ];
      const indexes = [
        { indexName: 'uq_code', indexType: 'UNIQUE' as const, indexFields: ['code'] },
      ];
      await expect(
        operation === 'create'
          ? createLocodeDatabaseDraftTable(client, {
              databaseId: 'db',
              tableName: 'sample',
              tableLabelName: 'Sample',
              columns,
              indexes,
            })
          : saveLocodeDatabaseDraftTableColumns(client, {
              tableId: 'draft',
              columns,
              indexes,
              expectedFingerprint: 'first',
            }),
      ).rejects.toMatchObject({
        committed: true,
        cause: expect.objectContaining({ message: expect.stringMatching(/readback/) }),
      });
      expect(
        request.mock.calls.filter(([, options]) => ['POST', 'PUT'].includes(options?.method ?? '')),
      ).toHaveLength(1);
    },
  );

  it('sends the editing baseline even when its save-time read sees a newer shared draft', async () => {
    const stored = {
      tableId: 'shared',
      tableName: 'SHARED',
      draftFingerprint: 'other-page',
      metadataJson: { columns: [], indexes: [] },
    };
    const request = vi.fn(async (_path: string, options?: { method?: string; body?: unknown }) => {
      if (options?.method === 'PUT') {
        const body = options.body as Record<string, unknown>;
        if (body.expectedFingerprint !== stored.draftFingerprint) throw new Error('draft_conflict');
      }
      return structuredClone(stored);
    });
    await expect(
      saveLocodeDatabaseDraftTableColumns({ request } as unknown as LocodeApiClient, {
        tableId: 'shared',
        expectedFingerprint: 'opened',
        columns: [{ name: 'OLD_EDIT', type: 'INT' }],
      }),
    ).rejects.toThrow('draft_conflict');
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[1]?.body).toMatchObject({ expectedFingerprint: 'opened' });
    expect(stored.metadataJson.columns).toEqual([]);
  });

  it('rejects missing editing baselines before reading or writing a draft', async () => {
    const request = vi.fn();
    await expect(
      saveLocodeDatabaseDraftTableColumns({ request } as unknown as LocodeApiClient, {
        tableId: 'shared',
        expectedFingerprint: '',
        columns: [],
      }),
    ).rejects.toThrow('缺少草稿编辑基线');
    expect(request).not.toHaveBeenCalled();
  });

  it('updates draft table struct columns while preserving the table payload', async () => {
    let storedPayload: Record<string, unknown> = {
      tableId: 'table-draft-1',
      tableName: 'users',
      tableLabelName: '用户表',
      publishStatus: 'N',
      draftFingerprint: 'editing-start',
      metadataJson: {
        indexes: [{ indexName: 'idx_users_code' }],
        createSql: 'create table users (...)',
        columns: [],
      },
    };
    const client = {
      request: vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
        if (path === '/res/table/table-draft-1') {
          return storedPayload;
        }
        if (path === '/res/table' && options?.method === 'PUT') {
          storedPayload = options.body as Record<string, unknown>;
          return {};
        }
        return {};
      }),
    } as unknown as LocodeApiClient;

    const result = await saveLocodeDatabaseDraftTableColumns(client, {
      tableId: 'table-draft-1',
      expectedFingerprint: 'editing-start',
      columns: [
        {
          name: 'user_code',
          type: 'long',
          fieldType: 'long',
          label: '用户编码',
          length: 18,
          scale: 0,
          isPrimaryKey: true,
          notNull: true,
          defaultValue: '0',
          comment: '用户编码',
          raw: {
            persistedFlag: 'kept',
            propertyName: 'userCode',
          },
        },
      ],
    });

    expect(client.request).toHaveBeenNthCalledWith(1, '/res/table/table-draft-1');
    expect(client.request).toHaveBeenNthCalledWith(2, '/res/table', {
      method: 'PUT',
      body: expect.any(Object),
    });
    expect(client.request).toHaveBeenNthCalledWith(3, '/res/table/table-draft-1');

    const putBody = (client.request as ReturnType<typeof vi.fn>).mock.calls[1]?.[1]?.body as Record<
      string,
      unknown
    >;
    expect(putBody).toEqual(
      expect.objectContaining({
        tableId: 'table-draft-1',
        tableName: 'users',
        tableLabelName: '用户表',
        expectedFingerprint: 'editing-start',
      }),
    );
    expect(putBody.metadataJson).toEqual(
      expect.objectContaining({
        indexes: [{ indexName: 'idx_users_code' }],
        createSql: 'create table users (...)',
        columns: [
          expect.objectContaining({
            persistedFlag: 'kept',
            columnName: 'USER_CODE',
            propertyName: 'userCode',
            fieldLabelName: '用户编码',
            fieldType: 'long',
            maxLength: 18,
            scale: 0,
            primaryKey: true,
            mandatory: true,
            defaultValue: '0',
            columnComment: '用户编码',
            index: 1,
          }),
        ],
      }),
    );
    expect(result?.columns[0]).toEqual(
      expect.objectContaining({
        name: 'USER_CODE',
        fieldType: 'long',
        length: 18,
        scale: 0,
      }),
    );
  });

  it.each(['addColumn', 'deleteColumn', 'columnProps'] as const)(
    'normalizes the field code for %s without changing property values',
    async (action) => {
      const request = vi.fn<(path: string, options?: { body?: unknown }) => Promise<unknown[]>>(
        async () => [],
      );
      const api = createLocodeDatabaseResourceApi({ request } as unknown as LocodeApiClient);
      await api.batchPatch!({
        action,
        targets: [
          {
            resourceId: 'resource',
            tableName: 'TABLE',
            tableId: 'draft',
            metadataTableId: 'metadata',
          },
        ],
        props: {
          columnName: ' item_Code ',
          fieldLabelName: '中文Name',
          autoCreateParam: "'MiXeD'",
        },
      });
      const options = request.mock.calls[0]?.[1] as { body: Record<string, unknown> };
      const field =
        action === 'addColumn'
          ? (options.body.columns as { columns: Array<Record<string, unknown>> }).columns[0]
          : action === 'columnProps'
            ? options.body.props
            : options.body;
      expect(field).toMatchObject({ columnName: 'ITEM_CODE' });
      if (action !== 'deleteColumn')
        expect(field).toMatchObject({ fieldLabelName: '中文Name', autoCreateParam: "'MiXeD'" });
    },
  );

  it('updates metadata column behavior through its dedicated endpoint only', async () => {
    const client = {
      request: vi.fn(async () => undefined),
    } as unknown as LocodeApiClient;
    const record = {
      columnName: 'status',
      columnType: 'VARCHAR',
      maxLength: 32,
      scale: 0,
      primaryKey: false,
      mandatory: true,
      defaultValue: 'N',
      autoCreateRule: 'U',
      referenceType: '1',
      referenceData: 'orderStatus',
    };

    await updateLocodeDatabaseMetadataColumn(client, {
      tableId: 'meta-orders',
      columnName: 'status',
      record,
    });

    expect(client.request).toHaveBeenCalledOnce();
    expect(client.request).toHaveBeenCalledWith('/res/meta/column/meta-orders/status', {
      method: 'PUT',
      body: record,
    });
    expect(vi.mocked(client.request).mock.calls.some(([path]) => path === '/res/table')).toBe(
      false,
    );
  });

  it('reads a single physical table through the table detail endpoint only', async () => {
    const client = {
      request: vi.fn(async () => ({
        tableName: 'users',
        tableLabelName: '用户表',
        indexes: [{ indexName: 'IDX_CODE', indexType: 'UNIQUE', indexFields: ['user_code'] }],
        viewSql: 'select user_code from SOURCE',
        columns: [
          {
            columnName: 'user_code',
            fieldType: 'VARCHAR',
            columnType: 'VARCHAR',
            columnLength: 32,
            primaryKey: true,
            mandatory: true,
            columnComment: '用户编码',
            fieldLabelName: '用户编码',
            defaultValue: '',
          },
        ],
      })),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabasePhysicalTableSchema(
        client,
        { serviceId: 'svc-single-1', serviceName: '单表库', dbtype: 'mysql' },
        { tableName: 'users' },
      ),
    ).resolves.toEqual({
      id: 'svc-single-1:users',
      tableName: 'users',
      tableLabelName: '用户表',
      indexes: [{ indexName: 'IDX_CODE', indexType: 'UNIQUE', indexFields: ['user_code'] }],
      viewSql: 'select user_code from SOURCE',
      position: { x: 80, y: 80 },
      columns: [
        expect.objectContaining({
          name: 'user_code',
          type: 'VARCHAR',
          columnType: 'VARCHAR',
          length: 32,
          isPrimaryKey: true,
          notNull: true,
          comment: '用户编码',
          label: '用户编码',
          defaultValue: '',
          raw: expect.objectContaining({
            columnName: 'user_code',
            columnLength: 32,
            columnComment: '用户编码',
            fieldLabelName: '用户编码',
          }),
        }),
      ],
    });
    expect(client.request).toHaveBeenCalledTimes(1);
    expect(client.request).toHaveBeenCalledWith('/res/meta/database/svc-single-1/users', {
      captureDatabaseGeneration: 'svc-single-1',
    });
  });

  it('reads a single metadata table through filtered list and current table endpoints', async () => {
    const client = {
      request: vi.fn(async (url: string) => {
        if (url === '/res/meta/tables/svc-single-2') {
          return {
            objList: [
              { tableId: 'meta-orders', tableName: 'orders' },
              { tableId: 'meta-users', tableName: 'users', tableLabelName: '用户表' },
            ],
          };
        }
        if (url === '/res/meta/table/meta-users') {
          return {
            tableId: 'meta-users',
            tableName: 'users',
            tableLabelName: '用户表',
            x: 300,
            y: 400,
          };
        }
        if (url === '/res/meta/columns/meta-users') {
          return {
            objList: [
              {
                columnName: 'user_code',
                columnType: 'VARCHAR',
                columnLength: 32,
                primaryKey: true,
                mandatory: true,
                columnComment: '用户编码',
                fieldLabelName: '用户编码',
              },
            ],
          };
        }
        throw new Error(`unexpected request: ${url}`);
      }),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabaseMetadataTableSnapshot(
        client,
        { serviceId: 'svc-single-2', serviceName: '单表库', dbtype: 'mysql' },
        { tableName: 'users' },
      ),
    ).resolves.toEqual({
      id: 'meta-users',
      tableName: 'users',
      tableLabelName: '用户表',
      tableComment: '',
      position: { x: 300, y: 400 },
      columns: [
        expect.objectContaining({
          name: 'user_code',
          type: 'VARCHAR',
          length: 32,
          isPrimaryKey: true,
          notNull: true,
          comment: '用户编码',
          label: '用户编码',
          raw: expect.objectContaining({
            columnName: 'user_code',
            columnLength: 32,
            columnComment: '用户编码',
            fieldLabelName: '用户编码',
          }),
        }),
      ],
    });
    expect(client.request).toHaveBeenCalledTimes(3);
    expect(client.request).toHaveBeenNthCalledWith(1, '/res/meta/tables/svc-single-2', {
      query: { tableName: 'users', pageNo: 1, pageSize: 10 },
    });
    expect(client.request).toHaveBeenNthCalledWith(2, '/res/meta/table/meta-users');
    expect(client.request).toHaveBeenNthCalledWith(3, '/res/meta/columns/meta-users', {
      query: { tableId: 'meta-users', pageNo: 1, pageSize: 500 },
    });
  });

  it('reads a single draft table through filtered list and current table detail', async () => {
    const client = {
      request: vi.fn(async (url: string) => {
        if (url === '/res/table/list/svc-single-3') {
          return {
            objList: [
              {
                tableId: 'draft-users',
                tableName: 'users',
                tableLabelName: '用户表',
                publishStatus: 'W',
              },
            ],
          };
        }
        if (url === '/res/table/draft-users') {
          return {
            tableId: 'draft-users',
            tableName: 'users',
            tableLabelName: '用户表',
            publishStatus: 'W',
            metadataJson: {
              columns: [
                {
                  columnName: 'user_code',
                  columnType: 'VARCHAR',
                  maxLength: 32,
                  primaryKey: true,
                  mandatory: true,
                  columnComment: '用户编码',
                  fieldLabelName: '用户编码',
                },
              ],
            },
          };
        }
        throw new Error(`unexpected request: ${url}`);
      }),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabaseDraftTableSchema(
        client,
        { serviceId: 'svc-single-3', serviceName: '单表库', dbtype: 'mysql' },
        { tableName: 'users' },
      ),
    ).resolves.toEqual({
      id: 'draft-users',
      tableName: 'users',
      tableLabelName: '用户表',
      position: { x: 80, y: 80 },
      publishStatus: 'W',
      definitionIssues: [],
      columns: [
        expect.objectContaining({
          name: 'user_code',
          type: 'VARCHAR',
          length: 32,
          isPrimaryKey: true,
          notNull: true,
          comment: '用户编码',
          label: '用户编码',
          raw: expect.objectContaining({
            columnName: 'user_code',
            maxLength: 32,
            columnComment: '用户编码',
            fieldLabelName: '用户编码',
          }),
        }),
      ],
    });
    expect(client.request).toHaveBeenCalledTimes(2);
    expect(client.request).toHaveBeenNthCalledWith(1, '/res/table/list/svc-single-3', {
      captureDatabaseGeneration: 'svc-single-3',
      query: { tableName: 'users', pageNo: 1, pageSize: 10 },
    });
    expect(client.request).toHaveBeenNthCalledWith(2, '/res/table/draft-users');
  });

  it('returns no draft table when the filtered draft list has no current table match', async () => {
    const client = {
      request: vi.fn(async () => ({ objList: [{ tableId: 'draft-orders', tableName: 'orders' }] })),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabaseDraftTableSchema(
        client,
        { serviceId: 'svc-single-4', serviceName: '单表库', dbtype: 'mysql' },
        { tableName: 'users' },
      ),
    ).resolves.toBeUndefined();
    expect(client.request).toHaveBeenCalledTimes(1);
    expect(client.request).toHaveBeenCalledWith('/res/table/list/svc-single-4', {
      captureDatabaseGeneration: 'svc-single-4',
      query: { tableName: 'users', pageNo: 1, pageSize: 10 },
    });
  });

  it('reads the three single table sources without scanning other tables', async () => {
    const client = {
      request: vi.fn(async (url: string) => {
        if (url === '/res/meta/database/svc-single-5/users') {
          return { tableName: 'users', columns: [{ columnName: 'id', columnType: 'BIGINT' }] };
        }
        if (url === '/res/meta/tables/svc-single-5') {
          return { objList: [{ tableId: 'meta-users', tableName: 'users' }] };
        }
        if (url === '/res/meta/table/meta-users') {
          return { tableId: 'meta-users', tableName: 'users' };
        }
        if (url === '/res/meta/columns/meta-users') {
          return { objList: [{ columnName: 'id', columnType: 'BIGINT' }] };
        }
        if (url === '/res/table/list/svc-single-5') {
          return { objList: [] };
        }
        throw new Error(`unexpected request: ${url}`);
      }),
    } as unknown as LocodeApiClient;

    const result = await readLocodeDatabaseSingleTableSchema(
      client,
      { serviceId: 'svc-single-5', serviceName: '单表库', dbtype: 'mysql' },
      { tableName: 'users' },
    );

    expect(result.physical?.tableName).toBe('users');
    expect(result.metadata?.tableName).toBe('users');
    expect(result.draft).toBeUndefined();
    expect(client.request).toHaveBeenCalledWith('/res/meta/database/svc-single-5/users', {
      captureDatabaseGeneration: 'svc-single-5',
    });
    expect(client.request).not.toHaveBeenCalledWith('/res/meta/database/svc-single-5');
  });

  it('reads table preview data through the metadata object query endpoint', async () => {
    const client = {
      request: vi.fn(async () => ({
        objList: [
          {
            user_code: 'U0001',
            user_name: '张三',
          },
        ],
        pageDesc: {
          pageNo: 2,
          pageSize: 10,
          totalRows: 36,
        },
      })),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabaseTableData(client, {
        tableId: 'meta-table-1',
        pageNo: 2,
        pageSize: 10,
      }),
    ).resolves.toEqual({
      rows: [
        {
          user_code: 'U0001',
          user_name: '张三',
        },
      ],
      pageNo: 2,
      pageSize: 10,
      total: 36,
    });

    expect(client.request).toHaveBeenCalledWith('/res/data/meta-table-1/list', {
      query: {
        pageNo: 2,
        pageSize: 10,
      },
    });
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

    await expect(getLocodeDatabaseResourceDetail(client, { resourceId: 'svc-3' })).resolves.toEqual(
      {
        serviceId: 'svc-3',
        serviceName: '编辑资源',
        dbtype: 'mysql',
        serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
        serviceDesc: '联调',
        username: 'root',
        password: 'secret',
      },
    );
  });

  it('maps physical table list plus detail into a normalized physical snapshot', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce([
          {
            tableName: 'CUSTOMER',
            tableLabelName: '客户',
            tableComment: '客户表',
          },
        ])
        .mockResolvedValueOnce({
          tableName: 'CUSTOMER',
          tableLabelName: '客户',
          tableComment: '客户表',
          columns: [
            {
              columnName: 'CUSTOMER_ID',
              fieldType: 'integer',
              columnType: 'DECIMAL',
              maxLength: 10,
              scale: 0,
              primaryKey: 'true',
              mandatory: 'Y',
              columnComment: '客户主键',
              propertyName: 'customerId',
              lazyFetch: false,
            },
            {
              columnName: 'CUSTOMER_NAME',
              fieldType: 'string',
              columnType: 'VARCHAR',
              maxLength: 100,
              mandatory: 1,
              fieldLabelName: '客户名称',
              columnComment: '客户姓名字段',
              propertyName: 'customerName',
              lazyFetch: false,
            },
          ],
        }),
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
          tableLabelName: '客户',
          tableComment: '客户表',
          position: { x: 80, y: 80 },
          columns: [
            {
              name: 'CUSTOMER_ID',
              type: 'DECIMAL',
              fieldType: 'integer',
              columnType: 'DECIMAL',
              length: 10,
              scale: 0,
              isPrimaryKey: true,
              notNull: true,
              comment: '客户主键',
              propertyName: 'customerId',
              lazyFetch: false,
              raw: expect.objectContaining({
                columnName: 'CUSTOMER_ID',
                maxLength: 10,
                columnComment: '客户主键',
              }),
            },
            {
              name: 'CUSTOMER_NAME',
              type: 'VARCHAR',
              fieldType: 'string',
              columnType: 'VARCHAR',
              length: 100,
              notNull: true,
              label: '客户名称',
              comment: '客户姓名字段',
              propertyName: 'customerName',
              lazyFetch: false,
              raw: expect.objectContaining({
                columnName: 'CUSTOMER_NAME',
                maxLength: 100,
                fieldLabelName: '客户名称',
                columnComment: '客户姓名字段',
              }),
            },
          ],
        },
      ],
    });
  });

  it('scans table structs through list plus detail requests and normalizes them into a draft snapshot', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          list: [
            {
              tableId: 'table-1',
              tableName: 'CUSTOMER',
            },
            {
              tableId: 'table-2',
              tableName: 'ORDERS',
            },
          ],
        })
        .mockResolvedValueOnce({
          tableId: 'table-1',
          tableName: 'CUSTOMER',
          tableLabelName: '客户',
          tableComment: '客户草稿表',
          metadataJson: {
            columns: [
              {
                columnName: 'CUSTOMER_ID',
                columnType: 'DECIMAL',
                columnLength: 10,
                primaryKey: true,
                mandatory: true,
                fieldLabelName: '客户编号',
                columnComment: '客户主键',
              },
            ],
          },
        })
        .mockResolvedValueOnce({
          tableId: 'table-2',
          tableName: 'ORDERS',
          tableComment: '订单草稿表',
          metadataJson: {
            columns: [
              {
                columnName: 'ORDER_ID',
                fieldType: 'VARCHAR',
                maxLength: 32,
                mandatory: 'Y',
                fieldLabelName: '订单编号',
              },
            ],
          },
        }),
    } as unknown as LocodeApiClient;
    const progress: Array<{ current: number; total: number; tableName?: string }> = [];

    await expect(
      readLocodeDatabaseDraftSchema(
        client,
        {
          serviceId: 'svc-authoritative-1',
          serviceName: '权威库',
          dbtype: 'mysql',
        },
        {
          concurrency: 1,
          onProgress: (item) => {
            progress.push(item);
          },
        },
      ),
    ).resolves.toEqual({
      id: 'svc-authoritative-1',
      name: '权威库',
      databaseType: 'mysql',
      tables: [
        {
          id: 'table-1',
          tableName: 'CUSTOMER',
          tableLabelName: '客户',
          tableComment: '客户草稿表',
          position: { x: 80, y: 80 },
          definitionIssues: [],
          columns: [
            {
              name: 'CUSTOMER_ID',
              type: 'DECIMAL',
              isPrimaryKey: true,
              notNull: true,
              comment: '客户主键',
              label: '客户编号',
              length: 10,
              raw: expect.objectContaining({
                columnName: 'CUSTOMER_ID',
                columnLength: 10,
                fieldLabelName: '客户编号',
                columnComment: '客户主键',
              }),
            },
          ],
        },
        {
          id: 'table-2',
          tableName: 'ORDERS',
          tableComment: '订单草稿表',
          position: { x: 440, y: 80 },
          definitionIssues: [{ code: 'missing_primary_key' }],
          columns: [
            {
              name: 'ORDER_ID',
              type: 'VARCHAR',
              fieldType: 'VARCHAR',
              label: '订单编号',
              length: 32,
              notNull: true,
              raw: expect.objectContaining({
                columnName: 'ORDER_ID',
                maxLength: 32,
                fieldLabelName: '订单编号',
              }),
            },
          ],
        },
      ],
    });

    expect(progress).toEqual([
      { current: 0, total: 2 },
      { current: 1, total: 2, tableName: 'CUSTOMER' },
      { current: 2, total: 2, tableName: 'ORDERS' },
    ]);
  });

  it('fails draft scans after collecting per-table detail errors', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          list: [
            {
              tableId: 'table-1',
              tableName: 'CUSTOMER',
            },
            {
              tableId: 'table-2',
              tableName: 'ORDERS',
            },
          ],
        })
        .mockResolvedValueOnce({
          tableId: 'table-1',
          tableName: 'CUSTOMER',
          metadataJson: {
            columns: [],
          },
        })
        .mockRejectedValueOnce(new Error('detail failed')),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabaseDraftSchema(client, {
        serviceId: 'svc-authoritative-2',
        serviceName: '失败库',
        dbtype: 'postgresql',
      }),
    ).rejects.toThrow('草稿表读取失败（1 张表）：ORDERS: detail failed');
  });

  it.each(['', undefined])(
    'preserves absent metadata comments without substituting table summaries (%s)',
    async (tableComment) => {
      const client = {
        request: vi
          .fn()
          .mockResolvedValueOnce({
            objList: [{ tableId: 'meta-empty-comment', tableName: 'GUARD' }],
          })
          .mockResolvedValueOnce({
            tableId: 'meta-empty-comment',
            tableName: 'GUARD',
            tableComment,
            tableSummary: 'GUARD GUARD null; ID ID;',
          })
          .mockResolvedValueOnce({ objList: [] }),
      } as unknown as LocodeApiClient;
      const table = await readLocodeDatabaseMetadataTableSnapshot(
        client,
        { serviceId: 'empty-comment', serviceName: 'test', dbtype: 'mysql' },
        { tableName: 'GUARD' },
      );
      expect(table?.tableComment ?? '').toBe('');
      const stale = {
        type: 'database-er-module-table-design',
        format: 'unified',
        version: 2,
        resources: [{ resourceId: 'empty-comment', resourceName: 'test' }],
        tables: [
          {
            id: 'node-guard',
            resourceId: 'empty-comment',
            tableName: 'GUARD',
            sources: {
              draft: { id: 'draft-guard', tableName: 'GUARD', tableComment: '', columns: [] },
              metadata: {
                id: 'meta-empty-comment',
                tableName: 'GUARD',
                tableComment: 'GUARD GUARD null; ID ID;',
                columns: [],
                sourceExtension: true,
              },
            },
          },
        ],
        graph: {
          id: 'comment-design',
          name: 'comment-design',
          tables: [
            {
              id: 'node-guard',
              resourceId: 'empty-comment',
              tableName: 'GUARD',
              groupIds: [],
              position: { x: 12, y: 34 },
            },
          ],
          groups: [],
          relations: [],
          viewport: { x: 1, y: 2, zoom: 0.5 },
        },
      };
      const parsed = parseLocodeDatabaseModuleTableDesignContent(stale)!;
      const part = parsed.byResource['empty-comment']!;
      part.metadata.tables = [table!];
      const fresh = createLocodeDatabaseModuleTableDesignContent(
        { serviceId: 'empty-comment', serviceName: 'test' },
        part,
        { ...normalizeDatabaseDocument(stale), docId: 'remote-design' },
      );
      expect(fresh.tables[0]?.sources.metadata).toMatchObject({
        tableComment: '',
        sourceExtension: true,
      });
      expect(normalizeDatabaseDocument(fresh).nodes[0]?.data.tableComment).toBe('');
      expect(fresh.graph.tables).toEqual(stale.graph.tables);
      const reopened =
        parseLocodeDatabaseModuleTableDesignContent(fresh)!.byResource['empty-comment']!;
      const refreshedAgain = createLocodeDatabaseModuleTableDesignContent(
        { serviceId: 'empty-comment', serviceName: 'test' },
        reopened,
        { ...normalizeDatabaseDocument(stale), docId: 'remote-design' },
      );
      expect(refreshedAgain.tables[0]?.sources.metadata).toMatchObject({
        tableComment: '',
        sourceExtension: true,
      });
    },
  );

  it('reads published metadata tables plus columns into a metadata snapshot', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          objList: [
            {
              tableId: 'meta-1',
              tableName: 'CUSTOMER',
              tableLabelName: '客户',
            },
          ],
        })
        .mockResolvedValueOnce({
          tableId: 'meta-1',
          tableName: 'CUSTOMER',
          tableLabelName: '客户',
          tableComment: '客户主数据',
          tableSummary: '客户主数据',
        })
        .mockResolvedValueOnce({
          objList: [
            {
              columnName: 'CUSTOMER_ID',
              columnType: 'integer',
              columnLength: 32,
              primaryKey: true,
              mandatory: true,
              fieldLabelName: '客户编号',
              columnComment: '客户主键',
            },
            {
              columnName: 'CUSTOMER_NAME',
              fieldType: 'string',
              columnLength: 100,
              fieldLabelName: '客户名称',
            },
          ],
        }),
    } as unknown as LocodeApiClient;

    await expect(
      readLocodeDatabaseMetadataSchema(client, {
        serviceId: 'svc-meta-1',
        serviceName: '元数据',
        dbtype: 'postgresql',
      }),
    ).resolves.toEqual({
      id: 'svc-meta-1',
      name: '元数据',
      databaseType: 'postgresql',
      tables: [
        {
          id: 'meta-1',
          tableName: 'CUSTOMER',
          tableLabelName: '客户',
          tableComment: '客户主数据',
          position: { x: 80, y: 80 },
          columns: [
            {
              name: 'CUSTOMER_ID',
              type: 'INT',
              isPrimaryKey: true,
              notNull: true,
              comment: '客户主键',
              label: '客户编号',
              length: 32,
              referenceType: '0',
              reference: { kind: 'none', type: '0' },
              raw: expect.objectContaining({
                columnName: 'CUSTOMER_ID',
                columnLength: 32,
                fieldLabelName: '客户编号',
                columnComment: '客户主键',
              }),
            },
            {
              name: 'CUSTOMER_NAME',
              type: 'VARCHAR',
              fieldType: 'string',
              label: '客户名称',
              length: 100,
              referenceType: '0',
              reference: { kind: 'none', type: '0' },
              raw: expect.objectContaining({
                columnName: 'CUSTOMER_NAME',
                columnLength: 100,
                fieldLabelName: '客户名称',
              }),
            },
          ],
        },
      ],
    });
  });

  it('normalizes metadata decimal precision and treats zero precision as unknown', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          objList: [
            {
              tableId: 'meta-warehouse',
              tableName: 'OIL_WAREHOUSE',
              tableLabelName: '仓库信息表',
            },
          ],
        })
        .mockResolvedValueOnce({
          tableId: 'meta-warehouse',
          tableName: 'OIL_WAREHOUSE',
          tableLabelName: '仓库信息表',
        })
        .mockResolvedValueOnce({
          objList: [
            {
              columnName: 'area_size',
              fieldLabelName: '占地面积',
              columnType: 'DECIMAL',
              fieldType: 'decimal',
              columnLength: 24,
              scale: 0,
            },
            {
              columnName: 'legacy_amount',
              fieldLabelName: '旧金额',
              columnType: 'DECIMAL',
              fieldType: 'decimal',
              columnLength: 0,
              scale: 0,
            },
            {
              columnName: 'precise_amount',
              fieldLabelName: '精确金额',
              columnType: 'NUMERIC',
              fieldType: 'decimal',
              precision: 18,
              numericScale: 2,
            },
          ],
        }),
    } as unknown as LocodeApiClient;

    const schema = await readLocodeDatabaseMetadataSchema(client, {
      serviceId: 'svc-meta-decimal',
      serviceName: '油料库',
      dbtype: 'mysql',
    });
    const columns = schema.tables[0]?.columns ?? [];

    expect(columns.find((column) => column.name === 'area_size')).toMatchObject({
      type: 'DECIMAL',
      fieldType: 'decimal',
      length: 24,
      scale: 0,
    });
    expect(columns.find((column) => column.name === 'legacy_amount')).toMatchObject({
      type: 'DECIMAL',
      fieldType: 'decimal',
      scale: 0,
    });
    expect(columns.find((column) => column.name === 'legacy_amount')).not.toHaveProperty('length');
    expect(columns.find((column) => column.name === 'precise_amount')).toMatchObject({
      type: 'NUMERIC',
      length: 18,
      scale: 2,
    });
  });

  it('uses metadata propertyName as context schema property keys', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          tableId: 'meta-camel-1',
          tableName: 'CUSTOMER',
          tableLabelName: '客户',
        })
        .mockResolvedValueOnce({
          objList: [
            {
              columnName: 'CUSTOMER_ID',
              fieldType: 'integer',
              mandatory: true,
              fieldLabelName: '客户编号',
              propertyName: 'customerId',
            },
            {
              columnName: 'CUSTOMER_NAME',
              fieldType: 'string',
              fieldLabelName: '客户名称',
              propertyName: 'customerName',
            },
            {
              columnName: 'CREATE_TIME',
              fieldType: 'date',
              fieldLabelName: '创建时间',
            },
          ],
        }),
    } as unknown as LocodeApiClient;

    const schema = await readLocodeDatabaseMetadataTableSchema(
      client,
      {
        serviceId: 'svc-meta-camel-1',
        serviceName: '元数据',
        dbtype: 'postgresql',
      },
      {
        tableId: 'meta-camel-1',
      },
    );

    expect(schema.kind).toBe('object');
    if (schema.kind !== 'object') throw new Error('Expected object schema');
    expect(schema.properties?.customerId).toMatchObject({
      kind: 'number',
      required: true,
      source: {
        type: 'metadata-table',
        id: 'meta-camel-1.CUSTOMER_ID',
        label: '客户编号',
      },
    });
    expect(schema.properties?.customerName).toMatchObject({
      kind: 'string',
      source: {
        type: 'metadata-table',
        id: 'meta-camel-1.CUSTOMER_NAME',
        label: '客户名称',
      },
    });
    expect(schema.properties?.createTime).toMatchObject({
      kind: 'string',
      source: {
        type: 'metadata-table',
        id: 'meta-camel-1.CREATE_TIME',
        label: '创建时间',
      },
    });
    expect(schema.properties?.CUSTOMER_ID).toBeUndefined();
    expect(schema.properties?.CUSTOMER_NAME).toBeUndefined();
    expect(schema.properties?.CREATE_TIME).toBeUndefined();
  });

  it('exposes normalized metadata reference behavior and Desc display fields', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({ tableId: 'meta-orders', tableName: 'ORDERS' })
        .mockResolvedValueOnce({
          objList: [
            {
              columnName: 'STATUS',
              propertyName: 'status',
              fieldType: 'string',
              referenceType: '1',
              referenceData: 'orderStatus',
            },
            {
              columnName: 'OWNER_CODE',
              propertyName: 'ownerCode',
              fieldType: 'string',
              referenceType: '1',
              referenceData: 'userCode',
            },
            {
              columnName: 'MAPPED_CODE',
              propertyName: 'mappedCode',
              fieldType: 'string',
              referenceType: '1',
              referenceData: '{"label":"mappedName"}',
            },
            {
              columnName: 'EXPR_CODE',
              propertyName: 'exprCode',
              fieldType: 'string',
              referenceType: '2',
              referenceData: '{"label":"name"}',
            },
            {
              columnName: 'SQL_CODE',
              propertyName: 'sqlCode',
              fieldType: 'string',
              referenceType: '3',
              referenceData: 'select name from types',
            },
            {
              columnName: 'ADDRESS_CODE',
              propertyName: 'addressCode',
              fieldType: 'string',
              referenceType: '4',
              referenceData: '{"province":"provinceCode"}',
            },
            {
              columnName: 'REGION_CODE',
              propertyName: 'regionCode',
              fieldType: 'string',
              referenceType: '4',
              referenceData: 'regionalAddress',
            },
          ],
        }),
    } as unknown as LocodeApiClient;

    const schema = await readLocodeDatabaseMetadataTableSchema(
      client,
      { serviceId: 'svc-meta-orders', serviceName: '元数据', dbtype: 'postgresql' },
      { tableId: 'meta-orders' },
    );
    expect(schema.kind).toBe('object');
    if (schema.kind !== 'object') throw new Error('Expected object schema');
    expect(schema.properties?.status).toMatchObject({ customType: 'dict:orderStatus' });
    expect(schema.properties?.statusDesc?.source?.description).toContain('displayFor=status');
    expect(schema.properties?.ownerCode).toMatchObject({ customType: 'system:user' });
    expect(schema.properties?.ownerCodeDesc).toBeDefined();
    expect(schema.properties?.mappedCode?.source?.description).toContain('referenceKind=json');
    expect(schema.properties?.mappedCodeDesc).toBeUndefined();
    expect(schema.properties?.exprCodeDesc).toBeDefined();
    expect(schema.properties?.sqlCodeDesc).toBeDefined();
    expect(schema.properties?.addressCode?.source?.description).toContain(
      'referenceKind=compound-dictionary',
    );
    expect(schema.properties?.addressCodeDesc).toBeUndefined();
    expect(schema.properties?.regionCode).toMatchObject({ customType: 'dict:regionalAddress' });
    expect(schema.properties?.regionCode?.source?.description).toContain(
      'referenceKind=compound-dictionary',
    );
    expect(schema.properties?.regionCodeDesc?.source?.description).toContain(
      'displayFor=regionCode',
    );
  });

  it('builds a three-layer schema bundle and reports staged progress', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce([
          {
            tableName: 'customer',
            columns: [],
          },
          {
            tableName: 'PHYSICAL_ONLY',
            columns: [],
          },
        ])
        .mockResolvedValueOnce({
          tableName: 'customer',
          columns: [
            {
              columnName: 'customer_id',
              fieldType: 'string',
              maxLength: 32,
            },
            {
              columnName: 'physical_only_column',
              fieldType: 'string',
              maxLength: 32,
            },
          ],
        })
        .mockResolvedValueOnce({
          tableName: 'PHYSICAL_ONLY',
          columns: [],
        })
        .mockResolvedValueOnce({
          objList: [
            {
              tableId: 'draft-1',
              tableName: 'CUSTOMER',
              publishStatus: 'W',
            },
          ],
        })
        .mockResolvedValueOnce({
          tableId: 'draft-1',
          tableName: 'CUSTOMER',
          publishStatus: 'W',
          metadataJson: {
            columns: [
              { columnName: 'CUSTOMER_ID', fieldType: 'string', maxLength: 32 },
              { fieldType: 'string', maxLength: 32 },
            ],
          },
        })
        .mockResolvedValueOnce({
          objList: [
            {
              tableId: 'meta-1',
              tableName: 'CUSTOMER',
            },
          ],
        })
        .mockResolvedValueOnce({
          tableId: 'meta-1',
          tableName: 'CUSTOMER',
        })
        .mockResolvedValueOnce({
          objList: [
            {
              columnName: 'CUSTOMER_ID',
              fieldType: 'string',
              columnLength: 32,
            },
          ],
        }),
    } as unknown as LocodeApiClient;
    const progress: Array<{ stage: string; current: number; total: number; message?: string }> = [];

    const result = await scanLocodeDatabaseSchemaBundle(
      client,
      {
        serviceId: 'svc-bundle-1',
        serviceName: '三层库',
        dbtype: 'postgresql',
      },
      {
        concurrency: 1,
        onProgress: (item) => {
          progress.push({
            stage: item.stage,
            current: item.current,
            total: item.total,
            ...(item.message ? { message: item.message } : {}),
          });
        },
      },
    );

    expect(result.draft.tables[0]?.publishStatus).toBe('W');
    expect(result.draft.tables[0]?.columns).toHaveLength(1);
    expect(result.metadata.tables[0]?.tableName).toBe('CUSTOMER');
    expect(result.physical.tables[0]?.tableName).toBe('customer');
    expect(result.physical.tables[0]?.columns).toHaveLength(2);
    expect(
      result.physicalDrift.tables.find((table) => table.tableName === 'CUSTOMER')?.status,
    ).toBe('different');
    expect(result.physicalDrift.physicalOnlyCount).toBe(1);
    expect(result.physicalDrift.driftedTableCount).toBe(2);
    expect(result.physicalDrift.driftedColumnCount).toBe(1);
    expect(progress.map((item) => item.message)).toEqual([
      '读取真实表',
      '读取真实表 0/2',
      '读取真实表 1/2',
      '读取真实表 2/2',
      '读取草稿 0/0',
      '读取草稿 0/1',
      '读取草稿 1/1',
      '读取已发布元数据 0/0',
      '读取已发布元数据 0/1',
      '读取已发布元数据 1/1',
      '计算差异',
    ]);
  });

  it('uses the ER semantic comparator for scanned physical defaults and ignores metadata business comments', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce([{ tableName: 'CJK' }])
        .mockResolvedValueOnce({
          tableName: 'CJK',
          columns: [
            {
              columnName: 'UNIT',
              fieldType: 'string',
              maxLength: 16,
              defaultValue: "U&'\\5347'",
              columnComment: '物理库说明',
            },
          ],
        })
        .mockResolvedValueOnce({ objList: [] })
        .mockResolvedValueOnce({ objList: [{ tableId: 'meta-cjk', tableName: 'CJK' }] })
        .mockResolvedValueOnce({ tableId: 'meta-cjk', tableName: 'CJK' })
        .mockResolvedValueOnce({
          objList: [
            {
              columnName: 'UNIT',
              fieldType: 'string',
              columnLength: 16,
              defaultValue: "'升'",
              columnComment: '业务字段说明',
              autoCreateRule: 'C',
            },
          ],
        }),
    } as unknown as LocodeApiClient;
    const result = await scanLocodeDatabaseSchemaBundle(
      client,
      {
        serviceId: 'svc-unicode-default',
        serviceName: '语义比较',
        dbtype: 'h2',
      },
      { concurrency: 1 },
    );
    expect(result.physicalDrift.matchedCount).toBe(1);
    expect(result.physicalDrift.driftedColumnCount).toBe(0);
    expect(result.metadata.tables[0]?.columns[0]?.comment).toBe('业务字段说明');
    expect(result.physical.tables[0]?.columns[0]?.defaultValue).toBe("U&'\\5347'");
  });

  it('continues the full schema scan when a physical table detail is empty', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce([
          {
            tableName: 'CUSTOMER',
            columns: [],
          },
          {
            tableName: 'USERS',
            columns: [],
          },
        ])
        .mockResolvedValueOnce({
          tableName: 'CUSTOMER',
          columns: [
            {
              columnName: 'CUSTOMER_ID',
              fieldType: 'string',
              maxLength: 32,
            },
          ],
        })
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ objList: [] })
        .mockResolvedValueOnce({ objList: [] }),
    } as unknown as LocodeApiClient;

    const result = await scanLocodeDatabaseSchemaBundle(
      client,
      {
        serviceId: 'svc-bundle-partial-1',
        serviceName: '部分空表库',
        dbtype: 'postgresql',
      },
      { concurrency: 1 },
    );

    expect(result.physical.tables).toHaveLength(2);
    expect(result.physical.tables[0]?.tableName).toBe('CUSTOMER');
    expect(result.physical.tables[0]?.columns).toHaveLength(1);
    expect(result.physical.tables[1]).toMatchObject({
      tableName: 'USERS',
      columns: [],
      readStatus: 'incomplete',
    });
  });

  it.each(['request error', 'missing columns'])(
    'does not retry incomplete physical details and recovers on an explicit same-scope scan: %s',
    async (failure) => {
      const resource = { serviceId: 'quality-scan', serviceName: 'quality', dbtype: 'h2' as const };
      let detailsAvailable = false;
      const request = vi.fn(async (url: string) => {
        if (url === '/res/meta/database/quality-scan') return [{ tableName: 'T' }];
        if (url === '/res/meta/database/quality-scan/T') {
          if (!detailsAvailable && failure === 'request error') throw new Error('JDBC read failed');
          return { tableName: 'T', ...(detailsAvailable ? { columns: [] } : {}) };
        }
        if (url === '/res/table/list/quality-scan')
          return { objList: [{ tableId: 'draft-quality', tableName: 'T' }] };
        if (url === '/res/table/draft-quality')
          return { tableId: 'draft-quality', tableName: 'T', metadataJson: { columns: [] } };
        if (url === '/res/meta/tables/quality-scan')
          return { objList: [{ tableId: 'meta-quality', tableName: 'T' }] };
        if (url === '/res/meta/table/meta-quality')
          return { tableId: 'meta-quality', tableName: 'T', tableState: 'W' };
        if (url === '/res/meta/columns/meta-quality') return { objList: [] };
        throw new Error(`unexpected request: ${url}`);
      });
      const client = { request } as unknown as LocodeApiClient;
      const scanOptions = { concurrency: 1, refreshMetadata: true };
      const bundle = await scanLocodeDatabaseSchemaBundle(client, resource, scanOptions);
      expect(bundle.physical.tables[0]).toMatchObject({ tableName: 'T', readStatus: 'incomplete' });
      if (failure === 'request error') {
        expect(bundle.physical.tables[0]?.readError).toBe('JDBC read failed');
      } else {
        expect(bundle.physical.tables[0]?.readError).toBeUndefined();
      }
      expect(bundle.metadata.tables[0]?.tableState).toBe('W');
      expect(request.mock.calls.map(([url]) => url)).toEqual([
        '/res/meta/database/quality-scan',
        '/res/meta/database/quality-scan/T',
        '/res/table/list/quality-scan',
        '/res/table/draft-quality',
        '/res/meta/tables/quality-scan',
        '/res/meta/table/meta-quality',
        '/res/meta/columns/meta-quality',
      ]);
      expect(request).toHaveBeenCalledWith('/res/table/list/quality-scan', {
        query: { pageNo: 1, pageSize: 500 },
      });
      expect(request).toHaveBeenCalledWith('/res/meta/columns/meta-quality', {
        query: { tableId: 'meta-quality', pageNo: 1, pageSize: 500 },
      });
      const initialRequests = [...request.mock.calls];
      detailsAvailable = true;
      const recovered = await scanLocodeDatabaseSchemaBundle(client, resource, scanOptions);
      expect(recovered.physical.tables[0]?.readStatus).not.toBe('incomplete');
      expect(recovered.physicalDrift.tables[0]?.status).toBe('matched');
      expect(request).toHaveBeenCalledTimes(14);
      expect(request.mock.calls.slice(7)).toEqual(initialRequests);
    },
  );

  it('preserves confirmed missing-table placeholders without turning them into read failures', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce([{ tableName: 'MISSING', tableType: 'Z' }])
      .mockResolvedValueOnce(null);
    const snapshot = await readLocodeDatabasePhysicalSchema(
      { request } as unknown as LocodeApiClient,
      { serviceId: 'quality-missing', serviceName: 'quality' },
    );
    expect(snapshot.tables[0]).toMatchObject({ tableName: 'MISSING', tableType: 'Z' });
    expect(snapshot.tables[0]?.readStatus).not.toBe('incomplete');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('keeps shallow table existence separate from unread column details without extra reads', async () => {
    const request = vi.fn(async () => [
      { tableName: 'EXISTS', tableType: 'T' },
      { tableName: 'MISSING', tableType: 'Z' },
    ]);
    const snapshot = await readLocodeDatabasePhysicalSchema(
      { request } as unknown as LocodeApiClient,
      { serviceId: 'quality-shallow', serviceName: 'quality' },
      { includeColumns: false },
    );
    expect(snapshot.readStatus).not.toBe('incomplete');
    expect(snapshot.tables[0]).toMatchObject({ tableName: 'EXISTS', readStatus: 'incomplete' });
    expect(snapshot.tables[1]).toMatchObject({ tableName: 'MISSING', tableType: 'Z' });
    expect(snapshot.tables[1]?.readStatus).not.toBe('incomplete');
    expect(request).toHaveBeenCalledExactlyOnceWith('/res/meta/database/quality-shallow', {
      captureDatabaseGeneration: 'quality-shallow',
    });
  });

  it('does not retry truncated draft lists or widen pagination and recovers on an explicit same-scope read', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        objList: [{ tableId: 'known-draft', tableName: 'KNOWN' }],
        pageDesc: { pageNo: 1, pageSize: 500, totalRows: 501 },
      })
      .mockResolvedValueOnce({
        tableId: 'known-draft',
        tableName: 'KNOWN',
        metadataJson: { columns: [] },
      })
      .mockResolvedValueOnce({
        objList: [{ tableId: 'known-draft', tableName: 'KNOWN' }],
        pageDesc: { pageNo: 1, pageSize: 500, totalRows: 1 },
      })
      .mockResolvedValueOnce({
        tableId: 'known-draft',
        tableName: 'KNOWN',
        metadataJson: { columns: [] },
      });
    const client = { request } as unknown as LocodeApiClient;
    const resource = { serviceId: 'quality-drafts', serviceName: 'quality' };
    const snapshot = await readLocodeDatabaseDraftSchema(client, resource);
    expect(snapshot.readStatus).toBe('incomplete');
    expect(snapshot.tables.map((table) => table.id)).toEqual(['known-draft']);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1, '/res/table/list/quality-drafts', {
      query: { pageNo: 1, pageSize: 500 },
    });
    const initialRequests = [...request.mock.calls];
    const recovered = await readLocodeDatabaseDraftSchema(client, resource);
    expect(recovered.readStatus).not.toBe('incomplete');
    expect(recovered.tables.map((table) => table.id)).toEqual(['known-draft']);
    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls.slice(2)).toEqual(initialRequests);
  });

  it.each([
    { name: 'missing columns', body: {}, incomplete: true },
    { name: 'missing metadata columns', body: { metadataJson: {} }, incomplete: true },
    { name: 'null metadata columns', body: { metadataJson: { columns: null } }, incomplete: true },
    {
      name: 'malformed metadata columns',
      body: { metadataJson: { columns: {} } },
      incomplete: true,
    },
    { name: 'malformed direct columns', body: { columns: 'unread' }, incomplete: true },
    { name: 'empty metadata columns', body: { metadataJson: { columns: [] } }, incomplete: false },
    { name: 'empty direct columns', body: { columns: [] }, incomplete: false },
    { name: 'empty table-info columns', body: { tableInfo: { columns: [] } }, incomplete: false },
    {
      name: 'empty list in an existing metadata source',
      body: { metadata: { columns: { objList: [] } } },
      incomplete: false,
    },
  ])(
    'distinguishes unread draft columns from valid empty designs: $name',
    async ({ body, incomplete }) => {
      const request = vi
        .fn()
        .mockResolvedValueOnce({ objList: [{ tableId: 'draft-empty', tableName: 'T' }] })
        .mockResolvedValueOnce({ tableId: 'draft-empty', tableName: 'T', ...body });
      const table = await readLocodeDatabaseDraftTableSchema(
        { request } as unknown as LocodeApiClient,
        { serviceId: 'quality-empty-draft', serviceName: 'quality' },
        { tableName: 'T' },
      );
      expect(table?.columns).toEqual([]);
      expect(table?.readStatus === 'incomplete').toBe(incomplete);
      expect(table?.definitionIssues).toEqual(incomplete ? [] : [{ code: 'no_columns' }]);
      expect(request).toHaveBeenCalledTimes(2);
      expect(request).toHaveBeenNthCalledWith(1, '/res/table/list/quality-empty-draft', {
        captureDatabaseGeneration: 'quality-empty-draft',
        query: { tableName: 'T', pageNo: 1, pageSize: 10 },
      });
      expect(request).toHaveBeenNthCalledWith(2, '/res/table/draft-empty');
      if (incomplete) {
        request
          .mockResolvedValueOnce({ objList: [{ tableId: 'draft-empty', tableName: 'T' }] })
          .mockResolvedValueOnce({
            tableId: 'draft-empty',
            tableName: 'T',
            metadataJson: { columns: [] },
          });
        const recovered = await readLocodeDatabaseDraftTableSchema(
          { request } as unknown as LocodeApiClient,
          { serviceId: 'quality-empty-draft', serviceName: 'quality' },
          { tableName: 'T' },
        );
        expect(recovered?.readStatus).not.toBe('incomplete');
        expect(recovered?.columns).toEqual([]);
        expect(recovered?.definitionIssues).toEqual([{ code: 'no_columns' }]);
        expect(request).toHaveBeenCalledTimes(4);
        expect(request.mock.calls.slice(2)).toEqual(request.mock.calls.slice(0, 2));
      }
    },
  );

  it('retains raw draft definition errors before malformed columns are filtered without extra reads', async () => {
    const rawColumns = [
      { columnName: 'ID', fieldType: 'string', primaryKey: 'Y' },
      { columnName: ' ', fieldType: 'string' },
      { columnName: 'NO_TYPE' },
      { columnName: 'id', fieldType: 'string' },
      null,
      { columnName: '', propertyName: 'PROPERTY_ALIAS', fieldType: 'string' },
    ];
    const before = JSON.stringify(rawColumns);
    const request = vi
      .fn()
      .mockResolvedValueOnce({ objList: [{ tableId: 'raw-draft', tableName: 'T' }] })
      .mockResolvedValueOnce({
        tableId: 'raw-draft',
        tableName: 'T',
        metadataJson: { columns: rawColumns },
      });
    const table = await readLocodeDatabaseDraftTableSchema(
      { request } as unknown as LocodeApiClient,
      { serviceId: 'quality-raw-draft', serviceName: 'quality' },
      { tableName: 'T' },
    );
    expect(table?.columns.map((column) => column.name)).toEqual(['ID', 'id', 'PROPERTY_ALIAS']);
    expect(table?.readStatus).toBe('incomplete');
    expect(table?.definitionIssues).toEqual([
      { code: 'missing_column_name', columnIndex: 1 },
      { code: 'missing_column_type', columnIndex: 2, columnName: 'NO_TYPE' },
      { code: 'duplicate_column_name', columnIndex: 3, columnName: 'id' },
      { code: 'missing_column_name', columnIndex: 4 },
      { code: 'missing_column_type', columnIndex: 4 },
      { code: 'missing_column_name', columnIndex: 5 },
    ]);
    expect(JSON.stringify(rawColumns)).toBe(before);
    expect(request.mock.calls).toEqual([
      [
        '/res/table/list/quality-raw-draft',
        {
          captureDatabaseGeneration: 'quality-raw-draft',
          query: { tableName: 'T', pageNo: 1, pageSize: 10 },
        },
      ],
      ['/res/table/raw-draft'],
    ]);
  });

  it.each([
    { columns: [], issues: [] },
    { columns: [{ columnName: 'ID', fieldType: 'string' }], issues: [] },
    {
      columns: [{ columnName: 'NO_TYPE' }],
      issues: [{ code: 'missing_column_type', columnIndex: 0, columnName: 'NO_TYPE' }],
    },
  ])(
    'uses existing column pagination facts to avoid absent-definition claims: $columns',
    async (entry) => {
      const request = vi.fn().mockResolvedValue({
        tableId: 'partial-definition',
        tableName: 'T',
        serviceId: 'quality-definitions',
        metadataJson: {
          columns: { objList: entry.columns, pageDesc: { pageNo: 1, totalRows: 2 } },
        },
      });
      const result = await readLocodeDatabaseDraftTableById(
        { request } as unknown as LocodeApiClient,
        { tableId: 'partial-definition' },
      );
      expect(result?.draft.definitionIssues).toEqual(entry.issues);
      expect(request.mock.calls).toEqual([
        ['/res/table/partial-definition', { captureDatabaseGeneration: 'table-owner' }],
      ]);
    },
  );

  it.each([
    { tableType: 'T', columns: [], issues: [{ code: 'no_columns' }] },
    { tableType: 'V', columns: [], issues: [] },
    {
      tableType: 'T',
      columns: [{ columnName: 'ID', fieldType: 'integer', autoIncrement: true }],
      issues: [{ code: 'missing_primary_key' }],
    },
    {
      tableType: 'V',
      columns: [{ columnName: 'ID', fieldType: 'integer', autoIncrement: true }],
      issues: [],
    },
  ])(
    'derives actual draft definition facts for $tableType without metadata reads',
    async (entry) => {
      const request = vi.fn().mockResolvedValue({
        tableId: 'definition-draft',
        tableName: 'T',
        serviceId: 'quality-definitions',
        tableType: entry.tableType,
        metadataJson: { columns: entry.columns },
      });
      const result = await readLocodeDatabaseDraftTableById(
        { request } as unknown as LocodeApiClient,
        { tableId: 'definition-draft' },
      );
      expect(result?.draft.definitionIssues).toEqual(entry.issues);
      expect(result?.draft.readStatus).not.toBe('incomplete');
      expect(request.mock.calls).toEqual([
        ['/res/table/definition-draft', { captureDatabaseGeneration: 'table-owner' }],
      ]);
    },
  );

  it('retains incomplete metadata-list evidence on cache hits and does not expand reads', async () => {
    const request = vi.fn(async (url: string) => {
      if (url === '/res/meta/tables/quality-meta-list')
        return {
          objList: [{ tableId: 'known-meta', tableName: 'KNOWN' }],
          pageDesc: { totalRows: 2 },
        };
      if (url === '/res/meta/table/known-meta')
        return { tableId: 'known-meta', tableName: 'KNOWN', tableState: 'W' };
      if (url === '/res/meta/columns/known-meta') return { objList: [] };
      throw new Error(`unexpected request: ${url}`);
    });
    const client = { request } as unknown as LocodeApiClient;
    const resource = { serviceId: 'quality-meta-list', serviceName: 'quality' };
    for (let read = 0; read < 2; read += 1) {
      const snapshot = await readLocodeDatabaseMetadataSchema(client, resource);
      expect(snapshot.readStatus).toBe('incomplete');
      expect(snapshot.tables).toHaveLength(1);
      expect(snapshot.tables[0]?.tableState).toBe('W');
    }
    expect(
      request.mock.calls.filter(([url]) => url === '/res/meta/tables/quality-meta-list'),
    ).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(5);
    expect(request).toHaveBeenCalledWith('/res/meta/tables/quality-meta-list', {
      captureDatabaseGeneration: 'quality-meta-list',
      query: { pageNo: 1, pageSize: -1 },
    });
  });

  it.each([true, false])(
    'marks capped metadata columns incomplete without requesting more (total supplied: %s)',
    async (hasTotal) => {
      const columns = Array.from({ length: 500 }, (_, index) => ({
        columnName: `COLUMN_${index}`,
        fieldType: 'string',
      }));
      const request = vi
        .fn()
        .mockResolvedValueOnce({ objList: [{ tableId: 'capped-meta', tableName: 'T' }] })
        .mockResolvedValueOnce({ tableId: 'capped-meta', tableName: 'T', tableState: 'W' })
        .mockResolvedValueOnce({
          objList: columns,
          ...(hasTotal ? { pageDesc: { pageNo: 1, pageSize: 500, totalRows: 501 } } : {}),
        })
        .mockResolvedValueOnce({ objList: [{ tableId: 'capped-meta', tableName: 'T' }] })
        .mockResolvedValueOnce({ tableId: 'capped-meta', tableName: 'T', tableState: 'W' })
        .mockResolvedValueOnce({
          objList: columns,
          pageDesc: { pageNo: 1, pageSize: 500, totalRows: 500 },
        });
      const client = { request } as unknown as LocodeApiClient;
      const resource = { serviceId: 'quality-capped', serviceName: 'quality' };
      const input = { tableName: 'T' };
      const table = await readLocodeDatabaseMetadataTableSnapshot(client, resource, input);
      expect(table).toMatchObject({ tableName: 'T', tableState: 'W', readStatus: 'incomplete' });
      expect(table?.columns).toHaveLength(500);
      expect(request).toHaveBeenCalledTimes(3);
      expect(request).toHaveBeenNthCalledWith(1, '/res/meta/tables/quality-capped', {
        query: { tableName: 'T', pageNo: 1, pageSize: 10 },
      });
      expect(request).toHaveBeenCalledWith('/res/meta/columns/capped-meta', {
        query: { tableId: 'capped-meta', pageNo: 1, pageSize: 500 },
      });
      const recovered = await readLocodeDatabaseMetadataTableSnapshot(client, resource, input);
      expect(recovered?.readStatus).not.toBe('incomplete');
      expect(recovered?.columns).toHaveLength(500);
      expect(request).toHaveBeenCalledTimes(6);
      expect(request.mock.calls.slice(3)).toEqual(request.mock.calls.slice(0, 3));
    },
  );

  it('does not claim a missing member draft when the existing filtered response is incomplete', async () => {
    const request = vi.fn(async () => ({
      objList: [],
      pageDesc: { pageNo: 1, pageSize: 10, totalRows: 1 },
    }));
    await expect(
      readLocodeDatabaseDraftTableSchema(
        { request } as unknown as LocodeApiClient,
        { serviceId: 'quality-filtered', serviceName: 'quality' },
        { tableName: 'T' },
      ),
    ).rejects.toThrow();
    expect(request).toHaveBeenCalledExactlyOnceWith('/res/table/list/quality-filtered', {
      captureDatabaseGeneration: 'quality-filtered',
      query: { tableName: 'T', pageNo: 1, pageSize: 10 },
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

  it('posts expression calculations with normalized variables', async () => {
    const client = {
      request: vi.fn(async () => 3),
    } as unknown as LocodeApiClient;

    await expect(
      calculateLocodeExpression(client, {
        value: 'sum(a, b)',
        variables: [
          { key: 'a', value: '1' },
          { name: 'b', value: '2' },
          { key: ' ', value: 'ignored' },
        ],
      }),
    ).resolves.toBe('计算结果：3');

    expect(client.request).toHaveBeenCalledWith('/res/check/testFormula', {
      method: 'POST',
      body: {
        formula: 'sum(a, b)',
        params: {
          a: '1',
          b: '2',
        },
      },
    });
  });

  it('clears cached bound resource lists after resource update', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValueOnce({
          list: [
            {
              serviceId: 'svc-update-cache',
              serviceName: '更新前',
              dbtype: 'mysql',
            },
          ],
        })
        .mockResolvedValueOnce({
          serviceId: 'svc-update-cache',
          serviceName: '更新后',
          dbtype: 'mysql',
        })
        .mockResolvedValueOnce({
          list: [
            {
              serviceId: 'svc-update-cache',
              serviceName: '更新后',
              dbtype: 'mysql',
            },
          ],
        }),
    } as unknown as LocodeApiClient;

    await listLocodeDatabaseResources(client, { applicationId: 'app-cache-3' });
    await updateLocodeDatabaseResource(client, {
      serviceId: 'svc-update-cache',
      serviceName: '更新后',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
      username: 'root',
      password: 'secret',
      dbtype: 'mysql',
    });
    const afterUpdate = await listLocodeDatabaseResources(client, {
      applicationId: 'app-cache-3',
    });

    expect(afterUpdate[0]?.serviceName).toBe('更新后');
    expect(client.request).toHaveBeenCalledTimes(3);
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

  it('round-trips three source snapshots through canonical table design JSON', async () => {
    const resource = {
      serviceId: 'svc-1',
      serviceName: 'AI测试库',
      dbtype: 'mysql' as const,
    };
    const schemaBundle = {
      scannedAt: '2026-05-21T07:00:00.000Z',
      draft: {
        id: 'svc-1',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'draft-users',
            tableName: 'users',
            publishStatus: 'W' as const,
            position: { x: 50, y: 60 },
            columns: [
              {
                name: 'id',
                type: 'VARCHAR',
                label: '用户编码',
                comment: '用户编码',
                length: 32,
                propertyName: 'userCode',
                raw: {
                  columnName: 'id',
                  propertyName: 'userCode',
                  columnType: 'VARCHAR',
                  maxLength: 32,
                  fieldLabelName: '用户编码',
                  columnComment: '用户编码',
                },
              },
            ],
          },
        ],
      },
      metadata: {
        id: 'svc-1',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'meta-users',
            tableName: 'users',
            position: { x: 10, y: 20 },
            columns: [],
          },
        ],
      },
      physical: {
        id: 'svc-1',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'physical-users',
            tableName: 'users',
            position: { x: 30, y: 40 },
            columns: [],
          },
        ],
      },
      physicalDrift: {
        tables: [],
        matchedCount: 0,
        metadataMissingCount: 0,
        physicalOnlyCount: 0,
        driftedTableCount: 0,
        driftedColumnCount: 0,
      },
    };
    const docContent = createLocodeDatabaseModuleTableDesignContent(resource, schemaBundle);

    const result = parseLocodeDatabaseModuleTableDesignContent(docContent);

    expect(result?.resourceId).toBe('svc-1');
    expect(result?.format).toBe('unified');
    expect(result?.physical.tables[0]?.tableName).toBe('users');
    expect(result?.metadata.tables[0]?.id).toBe('meta-users');
    expect(result?.draft.tables[0]).toEqual(
      expect.objectContaining({
        id: 'draft-users',
        publishStatus: 'W',
        columns: [expect.objectContaining({ name: 'id', type: 'VARCHAR' })],
      }),
    );
    expect(result?.graph.tableIds).toEqual(['["svc-1","USERS"]']);
    expect(result?.graph.tables[0]?.position).toEqual({ x: 10, y: 20 });
  });

  it('preserves canonical user tables, groups and relations with former demo names', async () => {
    const documentPayload = {
      type: 'database-er-module-table-design',
      version: 2,
      resources: [{ resourceId: 'svc-demo-strip', resourceName: 'AI测试库' }],
      resourceId: 'svc-demo-strip',
      resourceName: 'AI测试库',
      scannedAt: '2026-05-21T07:00:00.000Z',
      format: 'unified',
      graph: {
        id: 'svc-demo-strip',
        name: 'AI测试库',
        tableIds: ['table:USERS', 'table:CUSTOMER'],
        tables: [
          {
            id: 'table:USERS',
            resourceId: 'svc-demo-strip',
            tableName: 'users',
            position: { x: 10, y: 20 },
          },
          {
            id: 'table:CUSTOMER',
            resourceId: 'svc-demo-strip',
            tableName: 'CUSTOMER',
            groupIds: ['group-trade'],
            position: { x: 760, y: 70 },
          },
        ],
        relations: [
          {
            id: 'edge-sales-order-customer',
            source: 'table:CUSTOMER',
            target: 'table:USERS',
          },
        ],
        groups: [{ id: 'group-trade', name: '交易订单', order: 20 }],
      },
      tables: [
        {
          id: 'table:USERS',
          resourceId: 'svc-demo-strip',
          tableName: 'users',
          sources: {
            metadata: {
              id: 'meta-users',
              resourceId: 'svc-demo-strip',
              tableName: 'users',
              columns: [{ name: 'id', type: 'BIGINT' }],
            },
          },
        },
        {
          id: 'table:CUSTOMER',
          resourceId: 'svc-demo-strip',
          tableName: 'CUSTOMER',
          sources: {
            metadata: {
              id: 'meta-customer',
              resourceId: 'svc-demo-strip',
              tableName: 'CUSTOMER',
              columns: [{ name: 'CUSTOMER_ID', type: 'INT' }],
            },
          },
        },
      ],
    };

    const result = parseLocodeDatabaseModuleTableDesignContent(documentPayload);

    expect(result?.metadata.tables.map((table) => table.tableName)).toEqual(['users', 'CUSTOMER']);
    expect(result?.graph.tableIds).toEqual(['table:USERS', 'table:CUSTOMER']);
    expect(result?.graph.groups).toEqual([{ id: 'group-trade', name: '交易订单', order: 20 }]);
    expect(result?.graph.relations).toEqual([
      expect.objectContaining({
        id: 'edge-sales-order-customer',
        source: 'table:CUSTOMER',
        target: 'table:USERS',
      }),
    ]);
  });

  it('creates compact AI context with metadata taking priority over physical and draft tables', () => {
    const resource = {
      serviceId: 'svc-ai-context',
      serviceName: 'AI测试库',
      dbtype: 'mysql' as const,
    };
    const schemaBundle = {
      scannedAt: '2026-05-21T07:00:00.000Z',
      draft: {
        id: 'svc-ai-context',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'draft-users',
            tableName: 'users',
            tableLabelName: '用户表草稿',
            tableComment: '用户表草稿',
            position: { x: 50, y: 60 },
            publishStatus: 'W' as const,
            columns: [
              {
                name: 'user_code',
                type: 'string',
                fieldType: 'string',
                length: 19,
                label: '用户编码',
                comment: '用户编码',
                isPrimaryKey: true,
                notNull: true,
              },
              {
                name: 'user_name',
                type: 'string',
                fieldType: 'string',
                length: 100,
                label: '用户姓名',
                comment: '草稿新增用户姓名',
                defaultValue: "'未命名'",
                raw: { hidden: 'raw draft should not leak' },
              },
            ],
          },
        ],
      },
      metadata: {
        id: 'svc-ai-context',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'meta-users',
            tableName: 'users',
            tableLabelName: '用户表',
            tableComment: '用户表',
            position: { x: 10, y: 20 },
            columns: [
              {
                name: 'user_code',
                type: 'VARCHAR',
                propertyName: 'userCode',
                label: '用户编码',
                comment: '用户编码',
                isPrimaryKey: true,
                notNull: true,
                raw: { hidden: 'raw metadata should not leak' },
              },
            ],
          },
          {
            id: 'meta-orders',
            tableName: 'orders',
            tableLabelName: '订单表',
            position: { x: 360, y: 20 },
            columns: [
              {
                name: 'user_code',
                type: 'VARCHAR',
                label: '用户编码',
              },
            ],
          },
        ],
        relations: [
          {
            relationId: 'meta-rel-users-orders',
            relationName: 'users_orders',
            relationComment: '用户订单',
            parentTableId: 'meta-users',
            parentTableName: 'users',
            childTableId: 'meta-orders',
            childTableName: 'orders',
            relationDetail: { user_code: 'user_code' },
          },
        ],
      },
      physical: {
        id: 'svc-ai-context',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'physical-users',
            tableName: 'users',
            tableLabelName: '用户表',
            position: { x: 30, y: 40 },
            columns: [
              {
                name: 'user_code',
                type: 'VARCHAR',
                comment: '物理用户编码',
              },
            ],
          },
          {
            id: 'physical-ai-logs',
            tableName: 'ai_logs',
            tableLabelName: 'AI日志表',
            position: { x: 360, y: 40 },
            columns: [
              {
                name: 'id',
                type: 'VARCHAR',
                isPrimaryKey: true,
                notNull: true,
              },
            ],
          },
        ],
      },
      physicalDrift: {
        tables: [],
        matchedCount: 0,
        metadataMissingCount: 0,
        physicalOnlyCount: 1,
        driftedTableCount: 1,
        driftedColumnCount: 1,
      },
    };

    const tableContexts = createLocodeDatabaseAiTableContextContents(resource, schemaBundle);
    const context = createLocodeDatabaseAiContextContent(
      resource,
      schemaBundle,
      Object.fromEntries(
        tableContexts.map((table) => [
          table.tableKey,
          {
            fileId: `file-${table.tableKey}`,
            fileName: `__db_resource__svc-ai-context__table__${table.tableKey}`,
          },
        ]),
      ),
    );
    const usersTable = context.tables.find((table) => table.tableName === 'users');
    const logsTable = context.tables.find((table) => table.tableName === 'ai_logs');
    const usersTableContext = tableContexts.find((table) => table.tableName === 'users');
    const logsTableContext = tableContexts.find((table) => table.tableName === 'ai_logs');

    expect(context).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-context',
        version: 1,
        resourceId: 'svc-ai-context',
        resourceName: 'AI测试库',
        scannedAt: '2026-05-21T07:00:00.000Z',
      }),
    );
    expect(usersTable).toEqual(
      expect.objectContaining({
        classification: 'metadata_backed',
        hasMetadata: true,
        hasPhysical: true,
        hasDraft: true,
        metadataTableId: 'meta-users',
        tableContextFileId: expect.any(String),
        tableContextFileName: expect.stringContaining('__table__'),
      }),
    );
    expect(usersTable).not.toHaveProperty('physicalTableId');
    expect(usersTable).not.toHaveProperty('columnsSource');
    expect(usersTable).not.toHaveProperty('columns');
    expect(context.relations).toEqual([
      {
        relationId: 'meta-rel-users-orders',
        relationName: 'users_orders',
        relationComment: '用户订单',
        parentTableId: 'meta-users',
        parentTableName: 'users',
        childTableId: 'meta-orders',
        childTableName: 'orders',
        relationDetail: { user_code: 'user_code' },
      },
    ]);
    expect(context).not.toHaveProperty('edges');
    expect(context).not.toHaveProperty('graph');
    expect(usersTableContext).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        classification: 'metadata_backed',
        metadataTableId: 'meta-users',
        physicalTableId: 'physical-users',
        draftTableId: 'draft-users',
        draftPublishStatus: 'W',
        columnsSource: 'metadata',
        columns: [
          expect.objectContaining({
            name: 'user_code',
            type: 'VARCHAR',
            propertyName: 'userCode',
            isPrimaryKey: true,
            notNull: true,
          }),
        ],
        metadataColumns: [
          expect.objectContaining({
            name: 'user_code',
            type: 'VARCHAR',
            propertyName: 'userCode',
          }),
        ],
        physicalColumns: [
          expect.objectContaining({
            name: 'user_code',
            type: 'VARCHAR',
            comment: '物理用户编码',
          }),
        ],
        draftColumns: [
          expect.objectContaining({
            name: 'user_code',
            fieldType: 'string',
            length: 19,
            isPrimaryKey: true,
          }),
          expect.objectContaining({
            name: 'user_name',
            fieldType: 'string',
            length: 100,
            defaultValue: "'未命名'",
          }),
        ],
      }),
    );
    expect(usersTableContext?.columns).toHaveLength(1);
    expect(usersTableContext?.columns[0]).not.toHaveProperty('raw');
    expect(usersTableContext?.draftColumns?.[1]).not.toHaveProperty('raw');
    expect(logsTable).toEqual(
      expect.objectContaining({
        classification: 'physical_only',
        hasMetadata: false,
        hasPhysical: true,
        tableContextFileId: expect.any(String),
      }),
    );
    expect(logsTableContext).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        classification: 'physical_only',
        physicalTableId: 'physical-ai-logs',
        columnsSource: 'physical',
      }),
    );
    expect(logsTable).not.toHaveProperty('metadataTableId');
  });

  it('excludes generated canvas IDs from shared draft sources', async () => {
    const documentPayload = {
      type: 'database-er-module-table-design',
      version: 2,
      resources: [{ resourceId: 'svc-synthetic-draft', resourceName: 'AI测试库' }],
      resourceId: 'svc-synthetic-draft',
      resourceName: 'AI测试库',
      scannedAt: '2026-05-21T07:00:00.000Z',
      format: 'unified',
      graph: {
        id: 'svc-synthetic-draft',
        name: 'AI测试库',
        tableIds: ['table:USERS'],
        tables: [
          {
            id: 'table:USERS',
            resourceId: 'svc-synthetic-draft',
            tableName: 'users',
            position: { x: 10, y: 20 },
          },
        ],
        relations: [],
        groups: [],
      },
      tables: [
        {
          id: 'table:USERS',
          resourceId: 'svc-synthetic-draft',
          tableName: 'users',
          sources: {
            physical: {
              id: 'physical-users',
              resourceId: 'svc-synthetic-draft',
              tableName: 'users',
              columns: [{ name: 'id', type: 'BIGINT' }],
            },
            metadata: {
              id: 'meta-users',
              resourceId: 'svc-synthetic-draft',
              tableName: 'users',
              columns: [{ name: 'id', type: 'BIGINT' }],
            },
            draft: {
              id: 'table:USERS',
              resourceId: 'svc-synthetic-draft',
              tableName: 'users',
              columns: [{ name: 'id', type: 'BIGINT' }],
            },
          },
        },
      ],
    };

    const result = parseLocodeDatabaseModuleTableDesignContent(documentPayload);

    expect(result?.draft.tables).toEqual([]);
    expect(result?.metadata.tables[0]?.tableName).toBe('users');
    expect(result?.physical.tables[0]?.tableName).toBe('users');
  });

  it('creates canonical table design JSON with document layouts and relation properties', async () => {
    const resource = {
      serviceId: 'svc-2',
      serviceName: 'AI测试库',
      dbtype: 'mysql' as const,
    };
    const schemaBundle = {
      scannedAt: '2026-05-21T07:00:00.000Z',
      draft: {
        id: 'svc-2',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'draft-users',
            tableName: 'users',
            publishStatus: 'W' as const,
            position: { x: 50, y: 60 },
            columns: [
              {
                name: 'id',
                type: 'VARCHAR',
                label: '用户编码',
                comment: '用户编码',
                length: 32,
                propertyName: 'userCode',
                raw: {
                  columnName: 'id',
                  propertyName: 'userCode',
                  columnType: 'VARCHAR',
                  maxLength: 32,
                  fieldLabelName: '用户编码',
                  columnComment: '用户编码',
                },
              },
            ],
          },
        ],
      },
      metadata: {
        id: 'svc-2',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'meta-users',
            tableName: 'users',
            tableLabelName: '用户表',
            groupIds: ['group-core'],
            position: { x: 10, y: 20 },
            columns: [
              {
                name: 'id',
                type: 'BIGINT',
                isPrimaryKey: true,
                label: '用户编码',
                comment: '用户编码',
                length: 19,
                raw: {
                  columnName: 'id',
                  columnType: 'BIGINT',
                  columnLength: 19,
                  fieldLabelName: '用户编码',
                  columnComment: '用户编码',
                  primaryKey: true,
                },
              },
            ],
          },
          {
            id: 'meta-orders',
            tableName: 'orders',
            position: { x: 360, y: 20 },
            columns: [{ name: 'id', type: 'BIGINT', isPrimaryKey: true }],
          },
        ],
      },
      physical: {
        id: 'svc-2',
        name: 'AI测试库',
        databaseType: 'mysql' as const,
        tables: [
          {
            id: 'physical-users',
            tableName: 'users',
            tableType: 'T',
            position: { x: 30, y: 40 },
            columns: [
              {
                name: 'id',
                type: 'BIGINT',
                fieldType: 'long',
                length: 19,
                raw: {
                  columnName: 'id',
                  columnType: 'BIGINT',
                  columnLength: 19,
                  fieldType: 'long',
                },
              },
            ],
          },
        ],
      },
      physicalDrift: {
        tables: [],
        matchedCount: 0,
        metadataMissingCount: 0,
        physicalOnlyCount: 0,
        driftedTableCount: 0,
        driftedColumnCount: 0,
      },
    };

    const document = {
      id: 'svc-2',
      name: 'AI测试库',
      databaseType: 'mysql' as const,
      nodes: [
        {
          id: 'node-users',
          type: 'table' as const,
          position: { x: 10, y: 20 },
          data: { tableName: 'users', groupIds: ['group-core'], columns: [] },
        },
        {
          id: 'node-orders',
          type: 'table' as const,
          position: { x: 360, y: 20 },
          data: { tableName: 'orders', groupIds: ['group-core'], columns: [] },
        },
      ],
      edges: [
        {
          id: 'relation-users-orders',
          type: 'relation' as const,
          source: 'node-users',
          target: 'node-orders',
          data: {
            relationType: '1:N' as const,
            metadataRelationId: 'meta-rel-users-orders',
            relationName: 'users_orders',
            relationComment: '用户订单',
            relationDetail: { id: 'user_id' },
          },
        },
      ],
      groups: [{ id: 'group-core', name: '核心表', order: 1 }],
    };

    const body = createLocodeDatabaseModuleTableDesignContent(
      resource,
      schemaBundle,
      document,
    ) as unknown as ModuleTableDesignBodyForTest;
    expect(body).toEqual(
      expect.objectContaining({
        type: 'database-er-module-table-design',
        version: 2,
        resourceId: 'svc-2',
        format: 'unified',
        graph: expect.objectContaining({
          tableIds: ['node-users', 'node-orders'],
          tables: [
            expect.objectContaining({
              id: 'node-users',
              tableName: 'users',
              position: { x: 10, y: 20 },
              groupIds: ['group-core'],
            }),
            expect.objectContaining({
              id: 'node-orders',
              tableName: 'orders',
              position: { x: 360, y: 20 },
              groupIds: ['group-core'],
            }),
          ],
          relations: [
            expect.objectContaining({
              id: 'relation-users-orders',
              source: 'node-users',
              target: 'node-orders',
              relationType: '1:N',
              metadataRelationId: 'meta-rel-users-orders',
              relationName: 'users_orders',
              relationComment: '用户订单',
              relationDetail: { id: 'user_id' },
            }),
          ],
          groups: [{ id: 'group-core', name: '核心表', order: 1 }],
        }),
      }),
    );
    expect(body).not.toHaveProperty('dbTables');
    expect(body).not.toHaveProperty('metaTables');
    const usersTable = body.tables.find((table) => table.id === 'node-users');
    expect(usersTable).toBeDefined();
    const usersTableContent = usersTable!;
    expect(usersTableContent).toEqual(
      expect.objectContaining({
        tableName: 'users',
        tableLabelName: '用户表',
        sources: expect.objectContaining({
          physical: expect.objectContaining({
            id: 'physical-users',
            tableType: 'T',
          }),
          metadata: expect.objectContaining({
            id: 'meta-users',
          }),
          draft: expect.objectContaining({
            id: 'draft-users',
            publishStatus: 'W',
          }),
        }),
      }),
    );
    expect(usersTableContent.sources.physical).not.toHaveProperty('position');
    expect(usersTableContent.sources.metadata).not.toHaveProperty('position');
    expect(usersTableContent.sources.metadata).not.toHaveProperty('groupIds');
    expect(usersTableContent.sources.draft).not.toHaveProperty('position');
    expect(usersTableContent.sources.draft).not.toHaveProperty('groupIds');
    expect(usersTableContent.sources.metadata.columns[0]).toEqual(
      expect.objectContaining({
        name: 'id',
        type: 'BIGINT',
        label: '用户编码',
        comment: '用户编码',
        length: 19,
        raw: expect.objectContaining({
          columnName: 'id',
          columnType: 'BIGINT',
          columnLength: 19,
          fieldLabelName: '用户编码',
          columnComment: '用户编码',
        }),
      }),
    );
    expect(usersTableContent.sources.metadata.columns[0]).not.toHaveProperty('columnComment');
    expect(usersTableContent.sources.metadata.columns[0]).not.toHaveProperty('fieldLabelName');
    expect(usersTableContent.sources.draft.columns[0]).toEqual(
      expect.objectContaining({
        name: 'id',
        type: 'VARCHAR',
        label: '用户编码',
        length: 32,
        propertyName: 'userCode',
        raw: expect.objectContaining({
          columnName: 'id',
          propertyName: 'userCode',
          maxLength: 32,
        }),
      }),
    );
    expect(usersTableContent.sources.physical.columns[0]).toEqual(
      expect.objectContaining({
        name: 'id',
        type: 'BIGINT',
        length: 19,
        fieldType: 'long',
        raw: expect.objectContaining({
          columnName: 'id',
          columnLength: 19,
        }),
      }),
    );
  });

  it('rejects unrecognized non-unified documents without replacing their contents', () => {
    const payload = {
      type: 'database-er-module-table-design',
      version: 1,
      resourceId: 'svc-old',
      resourceName: '旧结构库',
      dbTables: [],
      metaTables: [],
    };
    expect(() => parseLocodeDatabaseModuleTableDesignContent(payload)).toThrow('版本');
    expect(payload).toHaveProperty('dbTables');
  });

  it('treats empty module tableDesign payloads as missing data', () => {
    for (const payload of [null, undefined, {}])
      expect(parseLocodeDatabaseModuleTableDesignContent(payload)).toBeUndefined();
  });

  it('parses unified documents without a resource identity', () => {
    const result = parseLocodeDatabaseModuleTableDesignContent({
      type: 'database-er-module-table-design',
      version: 2,
      format: 'unified',
      resources: [],
      graph: {
        id: 'blank-design',
        name: '空白设计',
        tableIds: [],
        tables: [],
        relations: [],
        groups: [],
      },
      tables: [],
    });
    expect(result).toBeDefined();
    expect(result?.format).toBe('unified');
    expect(result?.metadata.tables).toEqual([]);
  });
});

describe('updateLocodeDatabaseResourceWorkflow', () => {
  function createApi(
    overrides: Partial<LocodeDatabaseResourceApi> = {},
  ): LocodeDatabaseResourceApi {
    return {
      listResources: vi.fn(async () => []),
      listMetadataTableOptions: vi.fn(async () => []),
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
      deleteResource: vi.fn(async () => undefined),
      syncTables: vi.fn(async (input) => ({ databaseId: input.databaseId, tables: [] })),
      publishTable: vi.fn(async () => undefined),
      readTableData: vi.fn(async () => ({
        rows: [],
        pageNo: 1,
        pageSize: 20,
      })),
      calculateExpression: vi.fn(async (input) => input.value),
      readSingleTableSchema: vi.fn(async () => ({})),
      readPhysicalSchema: vi.fn(async () => ({
        id: 'svc-1',
        name: '本地 PostgreSQL',
        databaseType: 'postgresql' as const,
        tables: [],
      })),
      scanSchemaBundle: vi.fn(async (resource) => ({
        scannedAt: '2026-04-15T00:00:00.000Z',
        draft: {
          id: resource.serviceId,
          name: resource.serviceName,
          databaseType: 'postgresql' as const,
          tables: [],
        },
        metadata: {
          id: resource.serviceId,
          name: resource.serviceName,
          databaseType: 'postgresql' as const,
          tables: [],
        },
        physical: {
          id: resource.serviceId,
          name: resource.serviceName,
          databaseType: 'postgresql' as const,
          tables: [],
        },
        physicalDrift: {
          tables: [],
          matchedCount: 0,
          metadataMissingCount: 0,
          physicalOnlyCount: 0,
          driftedTableCount: 0,
          driftedColumnCount: 0,
        },
      })),
      ...overrides,
    };
  }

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

it('preserves graph, source extensions and viewport when saving a multi-database document', () => {
  const raw = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: ['a', 'b'].map((resourceId) => ({ resourceId, resourceName: resourceId })),
    tables: ['a', 'b'].map((resourceId) => ({
      id: `node-${resourceId}`,
      resourceId,
      tableName: 'USERS',
      sources: {
        customSource: { tag: true },
        draft: { id: `draft-${resourceId}`, tableName: 'USERS', columns: [], customDraft: true },
      },
    })),
    graph: {
      id: 'design',
      name: 'design',
      extension: { keep: true },
      viewport: { x: 8, y: 9, zoom: 0.5 },
      groups: [],
      tables: ['a', 'b'].map((r) => ({
        id: `node-${r}`,
        tableName: 'USERS',
        resourceId: r,
        position: { x: 1, y: 2 },
        layoutExtra: true,
      })),
      relations: [{ id: 'cross', source: 'node-a', target: 'node-b', customRelation: 'keep' }],
    },
  };
  const parsed = parseLocodeDatabaseModuleTableDesignContent(raw)!;
  const document = { ...normalizeDatabaseDocument(raw), docId: 'remote-design' };
  const bundle = aggregateResourceBundles('design', 'design', parsed.byResource);
  const saved = createLocodeDatabaseModuleTableDesignContent(
    { serviceId: '', serviceName: 'design' },
    bundle,
    document,
  );
  expect(saved.graph).toMatchObject({
    extension: { keep: true },
    viewport: { x: 8, y: 9, zoom: 0.5 },
  });
  expect(saved.tables[0]).toMatchObject({
    id: 'node-a',
    resourceId: 'a',
    sources: { customSource: { tag: true }, draft: { id: 'draft-a', customDraft: true } },
  });
  expect(saved.graph.tables[1]).toMatchObject({ id: 'node-b', layoutExtra: true });
  expect(saved.graph.relations[0]).toMatchObject({ customRelation: 'keep' });
});

it.each([false, true])(
  'preserves modern file members when shared snapshots are partial (multi-resource=%s)',
  (multiResource) => {
    const resources = (multiResource ? ['b', 'a'] : ['a']).map((resourceId) => ({
      resourceId,
      resourceName: resourceId,
      available: true,
    }));
    const members = [
      { id: 'missing-a', resourceId: 'a', tableName: 'USERS' },
      ...(multiResource ? [{ id: 'live-b', resourceId: 'b', tableName: 'USERS' }] : []),
      { id: 'new-a', resourceId: 'a', tableName: 'NEW_DRAFT' },
    ];
    const raw = {
      type: 'database-er-module-table-design',
      format: 'unified',
      version: 2,
      resources,
      tables: members.map((member) => ({
        ...member,
        memberExtension: member.id,
        sources: {
          customSource: { owner: member.resourceId },
          draft: {
            id: `draft-${member.id}`,
            tableName: member.tableName,
            draftFingerprint: 'file-fingerprint',
            publishStatus: 'N',
            columns: [{ name: 'ID', type: 'BIGINT', raw: { fileColumn: true } }],
            sourceExtension: member.id,
          },
        },
      })),
      graph: {
        id: 'design',
        name: 'design',
        graphExtension: true,
        viewport: { x: 8, y: 9, zoom: 0.5 },
        groups: [{ id: 'g', name: '验证分组', order: 0 }],
        tables: members.map((member, index) => ({
          ...member,
          position: { x: 100 + index, y: 200 + index },
          groupIds: ['g'],
          layoutExtension: member.id,
        })),
        relations: [
          { id: 'same-db', source: 'missing-a', target: 'new-a', edgeExtension: true },
          ...(multiResource
            ? [{ id: 'cross-db', source: 'missing-a', target: 'live-b', edgeExtension: true }]
            : []),
        ],
      },
    };
    const live = {
      ...raw,
      tables: [
        ...raw.tables.filter((member) => member.id !== 'missing-a'),
        {
          id: 'outside-file',
          resourceId: 'a',
          tableName: 'OUTSIDE_FILE',
          sources: { draft: { id: 'draft-outside', tableName: 'OUTSIDE_FILE', columns: [] } },
        },
      ].map((member) => ({
        ...member,
        sources: {
          draft: { ...member.sources.draft, draftFingerprint: 'live-fingerprint' },
        },
      })),
    };
    const parsed = parseLocodeDatabaseModuleTableDesignContent(live)!;
    for (const part of Object.values(parsed.byResource)) {
      part.draft.tables = part.draft.tables.map((table) => ({
        ...table,
        draftFingerprint: 'live-fingerprint',
      }));
    }
    const bundle = multiResource
      ? aggregateResourceBundles('design', 'design', parsed.byResource)
      : parsed.byResource.a!;
    const document = { ...normalizeDatabaseDocument(raw), docId: 'file-design' };
    const original = structuredClone({ raw, bundle, document });
    const saved = createLocodeDatabaseModuleTableDesignContent(
      { serviceId: multiResource ? '' : 'a', serviceName: 'design' },
      bundle,
      document,
    );

    expect(saved.tables.map((member) => member.id)).toEqual(members.map((member) => member.id));
    expect(saved.resources).toEqual(resources);
    expect(saved.graph.tableIds).toEqual(members.map((member) => member.id));
    expect(saved.graph.tables).toEqual(raw.graph.tables);
    expect(saved.graph.relations).toMatchObject(raw.graph.relations);
    expect(saved.graph.groups).toEqual(raw.graph.groups);
    expect(saved.graph).toMatchObject({ graphExtension: true, viewport: raw.graph.viewport });
    expect(saved.tables[0]).toEqual(raw.tables[0]);
    for (const member of saved.tables.slice(1)) {
      expect(member.sources).toMatchObject({
        customSource: { owner: member.resourceId },
        draft: {
          id: `draft-${member.id}`,
          draftFingerprint: 'live-fingerprint',
          sourceExtension: member.id,
        },
      });
    }
    const reopened = normalizeDatabaseDocument(saved);
    expect(reopened.nodes.map((node) => node.id)).toEqual(members.map((member) => member.id));
    expect(reopened.nodes[0]).toMatchObject({
      id: 'missing-a',
      position: { x: 100, y: 200 },
      data: { resourceId: 'a', draftTableId: 'draft-missing-a', groupIds: ['g'] },
    });
    expect(reopened.edges.map((edge) => edge.id)).toEqual(
      raw.graph.relations.map((edge) => edge.id),
    );
    expect(bundle.draft.tables.some((table) => table.id === 'draft-missing-a')).toBe(false);
    expect({ raw, bundle, document }).toEqual(original);

    const removed = createLocodeDatabaseModuleTableDesignContent(
      { serviceId: multiResource ? '' : 'a', serviceName: 'design' },
      bundle,
      { ...document, nodes: document.nodes.slice(1), edges: [] },
    );
    expect(removed.tables.map((member) => member.id)).toEqual(
      members.slice(1).map((member) => member.id),
    );
    expect(removed.graph.relations).toEqual([]);
  },
);

it('recognizes runtime-shaped design documents written back without docId', () => {
  const canonical = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [{ resourceId: 'svc-1', resourceName: '库一' }],
    tables: [{ id: 'table:USERS', resourceId: 'svc-1', tableName: 'users', sources: {} }],
    graph: {
      id: 'design',
      name: '设计',
      tableIds: ['table:USERS'],
      tables: [{ id: 'table:USERS', resourceId: 'svc-1', tableName: 'users' }],
      relations: [],
      groups: [],
    },
  };
  // ErCanvas 在运行时文档缺 docId 时会把画布文档原样写盘：无 type、顶层 nodes/edges，
  // 但保留 tableDesignSource 与 resources。
  const runtimeShaped = {
    ...normalizeDatabaseDocument(canonical),
    tableDesignSource: canonical,
    nodes: [
      {
        id: 'table:USERS',
        type: 'table',
        position: { x: 5, y: 6 },
        data: {
          resourceId: 'svc-1',
          tableName: 'users',
          draftTableId: 'draft-1',
          metadataTableId: 'meta-1',
          columns: [],
        },
      },
    ],
    edges: [],
    groups: [],
  };
  expect('type' in runtimeShaped).toBe(false);
  const parsed = parseLocodeDatabaseModuleTableDesignContent(runtimeShaped)!;
  expect(parsed.resourceId).toBe('svc-1');
  expect(parsed.byResource['svc-1']).toBeTruthy();
  // Runtime hydration does not introduce sources absent from the persisted baseline.
  expect(parsed.metadata.tables).toEqual([]);
  expect(parsed.draft.tables).toEqual([]);
  expect(parsed.raw.type).toBe('database-er-module-table-design');
  // 无 tableDesignSource 的普通画布文档不应被误判为数据库设计文档。
  expect(
    parseLocodeDatabaseModuleTableDesignContent({
      ...runtimeShaped,
      tableDesignSource: undefined,
    }),
  ).toBeUndefined();
});
