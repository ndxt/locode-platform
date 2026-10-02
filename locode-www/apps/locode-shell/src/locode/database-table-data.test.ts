import { describe, expect, it, vi } from 'vitest';
import type { MetadataTableSnapshot } from '@shenbi/editor-plugin-database-er';
import type { LocodeApiClient } from './client';
import {
  createLocodeDatabaseTableData,
  updateLocodeDatabaseTableData,
  deleteLocodeDatabaseTableData,
  readLocodeDatabaseTableData,
  readLocodeDatabaseTableDataMetadata,
  listLocodeDatabaseMetadataTableOptions,
  type LocodeDatabaseResourceApi,
} from './database-resources';
import {
  createLocodeDatabaseTableData as createInHost,
  updateLocodeDatabaseTableData as updateInHost,
  deleteLocodeDatabaseTableData as deleteInHost,
  readLocodeDatabaseTableData as readInHost,
  resolveLocodeDatabaseTableDataSource,
} from './database-resource-host';

const target = { resourceId: 'service', tableName: 'USERS', tableId: 'meta/table' };
const primaryKey = { tenantId: 'tenant', userId: '9007199254740993' };

function makeClient(result: unknown = {}) {
  return { request: vi.fn().mockResolvedValue(result) } as unknown as LocodeApiClient;
}

function makeHost(tablePatch: Partial<MetadataTableSnapshot> = {}) {
  const table: MetadataTableSnapshot = {
    id: target.tableId,
    tableName: 'users',
    position: { x: 0, y: 0 },
    columns: [
      { name: 'TENANT_ID', propertyName: 'tenantId', type: 'VARCHAR', isPrimaryKey: true },
      { name: 'USER_ID', propertyName: 'userId', type: 'BIGINT', isPrimaryKey: true },
      { name: 'NAME', propertyName: 'name', type: 'VARCHAR', notNull: true },
      { name: 'NOTE', propertyName: 'note', type: 'VARCHAR' },
    ],
    ...tablePatch,
  };
  const api = {
    listResources: vi.fn().mockResolvedValue([{ serviceId: 'service', serviceName: '数据库' }]),
    readSingleTableSchema: vi.fn().mockResolvedValue({ metadata: table }),
    readTableData: vi.fn().mockResolvedValue({ rows: [], pageNo: 1, pageSize: 20 }),
    createTableData: vi.fn().mockResolvedValue({ ...primaryKey, name: '新记录' }),
    updateTableData: vi.fn().mockResolvedValue(undefined),
    deleteTableData: vi.fn().mockResolvedValue(undefined),
  } as unknown as LocodeDatabaseResourceApi;
  return { api, context: { applicationId: 'app' } };
}

describe('database table row HTTP contract', () => {
  it('reads authoritative metadata by ID and verifies the resource without reading drafts or physical tables', async () => {
    const client = makeClient();
    vi.mocked(client.request).mockImplementation(
      async (path) =>
        (path.includes('/columns/')
          ? {
              objList: [
                {
                  columnName: 'USER_ID',
                  propertyName: 'userId',
                  fieldType: 'LONG',
                  primaryKey: true,
                },
              ],
            }
          : { tableId: 'meta/table', serviceId: 'service', tableName: 'USERS' }) as never,
    );
    const table = await readLocodeDatabaseTableDataMetadata(client, target);
    expect(table.id).toBe('meta/table');
    expect(table.columns[0]).toMatchObject({ propertyName: 'userId', isPrimaryKey: true });
    expect(client.request).toHaveBeenCalledTimes(2);
    expect(client.request).toHaveBeenCalledWith('/res/meta/columns/meta%2Ftable', {
      query: { pageNo: 1, pageSize: -1 },
    });
    await expect(
      readLocodeDatabaseTableDataMetadata(client, {
        ...target,
        resourceId: 'foreign',
      }),
    ).rejects.toThrow('不匹配');
  });

  it('keeps create null, empty strings, and precise decimal text; omits undefined', async () => {
    const client = makeClient({ id: 'generated' });
    await expect(
      createLocodeDatabaseTableData(client, {
        ...target,
        values: { note: null, name: '', amount: '12345678901234567890.12', omitted: undefined },
      }),
    ).resolves.toEqual({ id: 'generated' });
    expect(client.request).toHaveBeenCalledWith('/res/data/meta%2Ftable', {
      method: 'POST',
      body: { note: null, name: '', amount: '12345678901234567890.12' },
    });
  });

  it('uses partial PUT with the unchanged composite primary key', async () => {
    const client = makeClient();
    await updateLocodeDatabaseTableData(client, { ...target, primaryKey, values: { note: null } });
    expect(client.request).toHaveBeenCalledWith('/res/data/meta%2Ftable', {
      method: 'PUT',
      body: { note: null, ...primaryKey },
    });
  });

  it('deletes only by composite key query, without cascading batch endpoints', async () => {
    const client = makeClient();
    await deleteLocodeDatabaseTableData(client, { ...target, primaryKey });
    expect(client.request).toHaveBeenCalledWith('/res/data/meta%2Ftable', {
      method: 'DELETE',
      query: primaryKey,
    });
  });

  it.each([{}, { userId: null }, { userId: '' }, { userId: 9007199254740992 }])(
    'rejects invalid row identity before issuing HTTP: %j',
    async (key) => {
      const client = makeClient();
      await expect(
        deleteLocodeDatabaseTableData(client, {
          ...target,
          primaryKey: key as typeof primaryKey,
        }),
      ).rejects.toThrow('主键');
      expect(client.request).not.toHaveBeenCalled();
    },
  );

  it('passes supported filters separately from bounded pagination', async () => {
    const client = makeClient({ objList: [], pageDesc: { totalRows: 0 } });
    await readLocodeDatabaseTableData(client, {
      tableId: 'table',
      pageSize: 9999,
      filters: { userId: '123', name_lk: '%张%', note: null },
    });
    expect(client.request).toHaveBeenCalledWith('/res/data/table/list', {
      query: { userId: '123', name_lk: '%张%', note_nv: true, pageNo: 1, pageSize: 500 },
    });
  });

  it('does not retry an indeterminate mutation result', async () => {
    const client = makeClient();
    vi.mocked(client.request).mockRejectedValue(new Error('timeout'));
    await expect(
      createLocodeDatabaseTableData(client, { ...target, values: { name: 'A' } }),
    ).rejects.toThrow('timeout');
    expect(client.request).toHaveBeenCalledTimes(1);
  });
});

describe('database table row command safety', () => {
  it('resolves a previously missing table from a refreshed complete directory without business writes', async () => {
    const { context, api } = makeHost();
    const resource = { serviceId: 'stale-source-test', serviceName: '数据库' };
    const client = makeClient();
    let listReads = 0;
    vi.mocked(client.request).mockImplementation(async (path) => {
      if (path === '/res/meta/tables/stale-source-test') {
        listReads += 1;
        return {
          objList: listReads === 1 ? [] : [{ tableId: 'real-id', tableName: 'USERS' }],
        } as never;
      }
      if (path === '/res/meta/table/real-id') {
        return { tableId: 'real-id', serviceId: 'stale-source-test', tableName: 'USERS' } as never;
      }
      if (path === '/res/meta/columns/real-id') return { objList: [] } as never;
      throw new Error(`Unexpected request: ${path}`);
    });
    await expect(listLocodeDatabaseMetadataTableOptions(client, resource)).resolves.toEqual([]);
    vi.mocked(api.listResources).mockResolvedValue([resource]);
    api.listMetadataTableOptions = (entry, options) =>
      listLocodeDatabaseMetadataTableOptions(client, entry, options);
    api.readTableDataMetadata = (input) => readLocodeDatabaseTableDataMetadata(client, input);
    const result = await resolveLocodeDatabaseTableDataSource(context, api, {
      resourceId: resource.serviceId,
      tableName: ' users ',
    });
    expect(result?.id).toBe('real-id');
    expect(listReads).toBe(2);
    expect(client.request).toHaveBeenCalledWith('/res/meta/tables/stale-source-test', {
      captureDatabaseGeneration: 'stale-source-test',
      query: { pageNo: 1, pageSize: -1 },
    });
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.createTableData).not.toHaveBeenCalled();
    expect(api.updateTableData).not.toHaveBeenCalled();
  });

  it('distinguishes truly absent metadata, ambiguous identity, and permission/network failures', async () => {
    const { context, api } = makeHost();
    api.listMetadataTableOptions = vi.fn().mockResolvedValue([]);
    const input = { resourceId: target.resourceId, tableName: target.tableName };
    await expect(resolveLocodeDatabaseTableDataSource(context, api, input)).resolves.toBeNull();
    vi.mocked(api.listMetadataTableOptions).mockResolvedValue([
      { tableId: 'one', tableName: 'users' },
      { tableId: 'two', tableName: 'USERS' },
    ]);
    await expect(resolveLocodeDatabaseTableDataSource(context, api, input)).rejects.toThrow(
      '多个同名',
    );
    vi.mocked(api.listMetadataTableOptions).mockRejectedValue(new Error('403 forbidden'));
    await expect(resolveLocodeDatabaseTableDataSource(context, api, input)).rejects.toThrow(
      '403 forbidden',
    );
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
  });

  it('resolves the bound resource and current metadata before a partial update', async () => {
    const { context, api } = makeHost();
    await updateInHost(context, api, {
      ...target,
      primaryKey,
      values: { note: null, name: undefined },
    });
    expect(api.listResources).toHaveBeenCalledWith({ applicationId: 'app' });
    expect(api.readSingleTableSchema).toHaveBeenCalledWith(
      { serviceId: 'service', serviceName: '数据库' },
      { tableName: 'USERS' },
    );
    expect(api.updateTableData).toHaveBeenCalledWith({
      ...target,
      primaryKey,
      values: { note: null },
    });
  });

  it.each([
    { tenantId: 'tenant' },
    { ...primaryKey, unrelated: 'x' },
    { ...primaryKey, userId: 9007199254740992 },
  ])('rejects missing, extra, or imprecise composite keys: %j', async (key) => {
    const { context, api } = makeHost();
    await expect(deleteInHost(context, api, { ...target, primaryKey: key })).rejects.toThrow(
      '主键',
    );
    expect(api.deleteTableData).not.toHaveBeenCalled();
  });

  it('rejects a table without a primary key', async () => {
    const { context, api } = makeHost({ columns: [{ name: 'name', type: 'VARCHAR' }] });
    await expect(
      deleteInHost(context, api, { ...target, primaryKey: { name: 'A' } }),
    ).rejects.toThrow('没有主键');
    expect(api.deleteTableData).not.toHaveBeenCalled();
  });

  it.each([{ accessType: 'R' }, { accessType: 'S' }, { tableType: 'V' }])(
    'blocks mutations on explicitly protected metadata tables: %j',
    async (flags) => {
      const { context, api } = makeHost(flags);
      await expect(
        createInHost(context, api, { ...target, values: { name: 'A' } }),
      ).rejects.toThrow('只读');
      await expect(deleteInHost(context, api, { ...target, primaryKey })).rejects.toThrow('只读');
      expect(api.createTableData).not.toHaveBeenCalled();
      expect(api.deleteTableData).not.toHaveBeenCalled();
    },
  );

  it('rejects foreign resources and stale metadata IDs', async () => {
    const { context, api } = makeHost();
    await expect(
      createInHost(context, api, { ...target, resourceId: 'other', values: {} }),
    ).rejects.toThrow('不属于');
    await expect(
      createInHost(context, api, { ...target, tableId: 'other', values: {} }),
    ).rejects.toThrow('不匹配');
    expect(api.createTableData).not.toHaveBeenCalled();
  });

  it.each([{ unknown: 'value' }, { name: null }, { userId: 'different' }])(
    'rejects unknown, nonnullable, or primary-key changes: %j',
    async (values) => {
      const { context, api } = makeHost();
      await expect(updateInHost(context, api, { ...target, primaryKey, values })).rejects.toThrow();
      expect(api.updateTableData).not.toHaveBeenCalled();
    },
  );

  it('rejects filters against fields outside the current table', async () => {
    const { context, api } = makeHost();
    await expect(
      readInHost(context, api, { ...target, filters: { other: 'value' } }),
    ).rejects.toThrow('查询字段');
    expect(api.readTableData).not.toHaveBeenCalled();
    await readInHost(context, api, { ...target, filters: { name_lk: '%A%' } });
    expect(api.readTableData).toHaveBeenCalledWith({
      tableId: target.tableId,
      filters: { name_lk: '%A%' },
    });
  });

  it('creates rows without requiring caller-supplied generated primary keys', async () => {
    const { context, api } = makeHost();
    await createInHost(context, api, { ...target, values: { name: '新记录', note: '' } });
    expect(api.createTableData).toHaveBeenCalledWith({
      ...target,
      values: { name: '新记录', note: '' },
    });
  });
});
