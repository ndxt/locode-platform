import { describe, expect, it, vi } from 'vitest';
import {
  buildTableOperationRows,
  defaultTableOperationSelection,
  executeTableOperation,
  reconcileTableOperationResults,
  type TableOperationRow,
  type TableOperationService,
} from './table-operations';
import { compareDatabaseSchemas, computePhysicalDrift } from './compare';
import type {
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DatabaseTablePublishReceipt,
} from './types';

const pending: TableOperationRow = {
  key: 'ORDERS',
  tableName: 'orders',
  label: '订单',
  tableId: 'remote-draft',
  pendingDraft: true,
  eligible: true,
  status: '待发布更新',
  reason: '',
};
const preview = { fingerprint: 'v1', sql: ['ALTER TABLE orders ADD note TEXT'] };
const published = {
  ...pending,
  completed: true,
  eligible: false,
  status: '已发布',
  reason: '没有待发布变更',
};
function service(overrides: Partial<TableOperationService> = {}): TableOperationService {
  return {
    assertReady: vi.fn(),
    read: vi.fn(async () => [pending]),
    preview: vi.fn(async () => preview),
    write: vi.fn(async () => ({}) as DatabaseSchemaBundle),
    accept: vi.fn(() => [published]),
    ...overrides,
  };
}

describe('table operations', () => {
  it('only defaults verified metadata drift and missing metadata into reverse engineering', () => {
    const states = [
      'synced',
      'draft_new',
      'draft_changed',
      'db_meta_different',
      'db_missing',
      'metadata_missing',
      'unverified',
    ] as const;
    const candidates = states.map((structureStatus) => ({
      ...pending,
      key: structureStatus,
      structureStatus,
    }));
    expect(defaultTableOperationSelection(candidates, 'sync')).toEqual([
      'db_meta_different',
      'metadata_missing',
    ]);
    expect(defaultTableOperationSelection(candidates, 'sync', 'db_missing')).toEqual([
      'db_missing',
    ]);
    expect(
      defaultTableOperationSelection(
        candidates.map((row) => ({ ...row, eligible: false })),
        'sync',
      ),
    ).toEqual([]);
  });

  it('verifies only the written table when no schema result was returned', async () => {
    const host = service({
      write: vi.fn(async () => undefined),
      read: vi.fn(async () => [published]),
    });
    expect((await executeTableOperation(host, 'sync', pending, undefined, vi.fn())).phase).toBe(
      'success',
    );
    expect(host.read).toHaveBeenCalledExactlyOnceWith([pending]);
  });
  it.each([
    ['W', false],
    [undefined, false],
    ['N', true],
  ] as const)(
    'requires draft N to confirm missing-table reverse engineering: %s',
    (publishStatus, completed) => {
      const table = {
        id: 'meta-orders',
        tableName: 'ORDERS',
        tableState: 'W',
        position: { x: 0, y: 0 },
        columns: [{ name: 'ID', type: 'INT' }],
      };
      const metadata = { id: 'db', name: 'db', tables: [table] };
      const comparison = compareDatabaseSchemas(
        { id: 'db', name: 'db', nodes: [], edges: [], groups: [] },
        metadata,
        {
          draftSnapshot: {
            id: 'db',
            name: 'db',
            tables: [{ ...table, id: 'draft-orders', ...(publishStatus ? { publishStatus } : {}) }],
          },
          physicalDrift: computePhysicalDrift(metadata, { tables: [] }),
        },
      );
      expect(buildTableOperationRows(comparison, 'sync')[0]).toMatchObject({
        structureStatus: 'db_missing',
        pendingRebuild: true,
        completed,
      });
    },
  );

  it('keeps a timed-out database import failed even when metadata is already aligned', async () => {
    const host = service({
      write: vi.fn(async () => {
        throw new Error('导入请求超时');
      }),
      read: vi.fn(async () => [published]),
    });
    expect(
      await executeTableOperation(
        host,
        'sync',
        { ...pending, associate: true },
        undefined,
        vi.fn(),
      ),
    ).toMatchObject({ phase: 'failed', message: '导入请求超时' });
    expect(host.read).not.toHaveBeenCalled();
  });

  it('does not report an import as complete when metadata sync succeeded but draft association failed', async () => {
    const host = service({
      write: vi.fn(async () => {
        throw Object.assign(new Error('元数据已同步，但导入未完成'), {
          code: 'DATABASE_IMPORT_INCOMPLETE',
        });
      }),
      read: vi.fn(async () => [published]),
    });
    expect(
      await executeTableOperation(
        host,
        'sync',
        { ...pending, associate: true },
        undefined,
        vi.fn(),
      ),
    ).toMatchObject({ phase: 'failed', message: '元数据已同步，但导入未完成' });
    expect(host.read).not.toHaveBeenCalled();
  });
  it('keeps document repair candidates separate from database-only imports and pending SQL', () => {
    const tables = ['orders', 'outside-group', 'physical-only'].map((tableName) => ({
      id: tableName,
      tableName,
      position: { x: 0, y: 0 },
      columns: [{ name: 'id', type: 'INT' }],
    }));
    const metadata = { id: 'db', name: 'db', tables: tables.slice(0, 2) };
    const physical = { ...metadata, tables };
    const draft = {
      ...metadata,
      tables: metadata.tables.map((t) => ({
        ...t,
        id: `draft-${t.id}`,
        publishStatus: 'W' as const,
      })),
    };
    const document: DatabaseERDocument = { id: 'db', name: 'db', nodes: [], edges: [], groups: [] };
    const comparison = compareDatabaseSchemas(document, metadata, {
      draftSnapshot: draft,
      physicalDrift: computePhysicalDrift(metadata, physical),
      scannedAt: 'now',
    });
    expect(
      buildTableOperationRows(comparison, 'publish')
        .filter((r) => r.eligible)
        .map((r) => r.tableName),
    ).toEqual(['orders', 'outside-group']);
    const sync = buildTableOperationRows(comparison, 'sync');
    expect(sync.filter((r) => r.eligible)).toHaveLength(2);
    expect(sync.some((row) => row.tableName === 'physical-only')).toBe(false);
    expect(sync.filter((r) => r.pendingDraft)).toHaveLength(2);
  });

  it('publishes empty SQL previews and checks the published state', async () => {
    const empty = { fingerprint: 'empty', sql: [] };
    const host = service({ preview: vi.fn(async () => empty) });
    expect(await executeTableOperation(host, 'publish', pending, empty, vi.fn())).toMatchObject({
      phase: 'success',
      message: '已发布元数据，无需执行 DDL',
    });
    expect(host.write).toHaveBeenCalledWith(pending, empty);
  });

  it('stops changed SQL and keeps the remote table id', async () => {
    const host = service();
    expect(
      await executeTableOperation(
        host,
        'publish',
        pending,
        { ...preview, fingerprint: 'old' },
        vi.fn(),
      ),
    ).toMatchObject({ phase: 'failed', message: expect.stringContaining('已变化') });
    expect(host.write).not.toHaveBeenCalled();
    expect(host.preview).toHaveBeenCalledWith(expect.objectContaining({ tableId: 'remote-draft' }));
  });

  it('reconciles timeout success without a second write', async () => {
    const host = service({
      write: vi.fn(async () => {
        throw new Error('timeout');
      }),
      read: vi.fn(async () => [published]),
    });
    expect(await executeTableOperation(host, 'publish', pending, preview, vi.fn())).toMatchObject({
      phase: 'success',
    });
    expect(host.write).toHaveBeenCalledTimes(1);
    expect(host.read).toHaveBeenCalledExactlyOnceWith([pending]);
  });

  it('does not confirm missing-table publication from an old S flag after a failed or uncertain write', async () => {
    const table = { id: 'orders', tableName: 'orders', columns: [{ name: 'id', type: 'INT' }] };
    const metadata = { id: 'db', name: 'db', tables: [table] };
    const document: DatabaseERDocument = { id: 'db', name: 'db', nodes: [], edges: [], groups: [] };
    const rowsFor = (physicalExists: boolean) =>
      buildTableOperationRows(
        compareDatabaseSchemas(document, metadata, {
          draftSnapshot: {
            ...metadata,
            tables: [{ ...table, id: 'draft-orders', publishStatus: 'S' }],
          },
          physicalDrift: computePhysicalDrift(metadata, {
            ...metadata,
            tables: physicalExists ? [table] : [],
          }),
        }),
        'publish',
      );
    const missing = rowsFor(false);
    const row = missing[0]!;
    expect(row).toMatchObject({ eligible: true, completed: false, structureStatus: 'db_missing' });
    for (const status of [undefined, 701]) {
      const host = service({
        write: vi.fn(async () => {
          throw Object.assign(new Error('publication not confirmed'), { status });
        }),
        read: vi.fn(async () => missing),
      });
      const result = await executeTableOperation(host, 'publish', row, preview, vi.fn());
      expect(result.phase).toBe(status ? 'failed' : 'uncertain');
      expect(host.write).toHaveBeenCalledTimes(1);
      expect(reconcileTableOperationResults({ [row.key]: result }, missing)[row.key]?.phase).toBe(
        result.phase,
      );
      if (!status)
        expect(
          reconcileTableOperationResults({ [row.key]: result }, rowsFor(true))[row.key]?.phase,
        ).toBe('success');
    }
    const unconfirmedReadback = service({
      accept: vi.fn(() => missing),
      read: vi.fn(async () => missing),
    });
    expect(
      (await executeTableOperation(unconfirmedReadback, 'publish', row, preview, vi.fn())).phase,
    ).toBe('uncertain');
  });

  it('keeps timeouts uncertain while status is still pending, and allows later reconciliation', async () => {
    const host = service({
      write: vi.fn(async () => {
        throw new Error('timeout');
      }),
    });
    const result = await executeTableOperation(host, 'publish', pending, preview, vi.fn());
    expect(result.phase).toBe('uncertain');
    expect(reconcileTableOperationResults({ ORDERS: result }, [pending]).ORDERS?.phase).toBe(
      'uncertain',
    );
    expect(reconcileTableOperationResults({ ORDERS: result }, [published]).ORDERS?.phase).toBe(
      'success',
    );
  });

  it('preserves an explicit SQL failure and partial execution even if coarse readback looks complete', async () => {
    const receipt: DatabaseTablePublishReceipt = {
      status: 'failed',
      resourceId: 'db',
      draftTableId: pending.tableId!,
      attemptId: 'attempt-1',
      errors: [
        'Column "SYSDATE" not found;\nSQL statement: ALTER TABLE orders ADD created_at TIMESTAMP DEFAULT sysdate',
      ],
      executed: ['ALTER TABLE orders ADD note TEXT'],
      remaining: ['ALTER TABLE orders ADD created_at TIMESTAMP DEFAULT sysdate'],
    };
    const host = service({
      write: vi.fn(async () => {
        throw Object.assign(new Error('发布失败！'), {
          status: 1,
          publicationReceipt: receipt,
        });
      }),
      read: vi.fn(async () => [published]),
    });
    const result = await executeTableOperation(host, 'publish', pending, preview, vi.fn());
    expect(result).toEqual({
      phase: 'failed',
      message: 'Column "SYSDATE" not found;',
      publicationReceipt: receipt,
    });
    expect(host.write).toHaveBeenCalledOnce();
    expect(host.read).not.toHaveBeenCalled();
    expect(reconcileTableOperationResults({ ORDERS: result }, [published]).ORDERS).toEqual(result);
  });

  it.each(['unknown', 'unverified'] as const)(
    'retains a %s publication receipt until real readback verifies completion',
    async (status) => {
      const receipt: DatabaseTablePublishReceipt = {
        status,
        resourceId: 'db',
        draftTableId: pending.tableId!,
        attemptId: 'attempt-2',
        errors: ['Connection lost'],
        executed: [],
        remaining: preview.sql,
      };
      const host = service({
        write: vi.fn(async () => {
          throw Object.assign(new Error('发布结果未知'), {
            status: 701,
            publicationReceipt: receipt,
          });
        }),
      });
      const result = await executeTableOperation(host, 'publish', pending, preview, vi.fn());
      expect(result).toEqual({
        phase: 'uncertain',
        message: 'Connection lost',
        publicationReceipt: receipt,
      });
      expect(host.write).toHaveBeenCalledOnce();
      expect(host.read).toHaveBeenCalledOnce();
      expect(reconcileTableOperationResults({ ORDERS: result }, [pending]).ORDERS).toEqual(result);
      expect(reconcileTableOperationResults({ ORDERS: result }, [published]).ORDERS).toMatchObject({
        phase: 'success',
        publicationReceipt: receipt,
      });
    },
  );

  it('does not classify a minimal rollback response as a safe-to-retry rejection', async () => {
    const host = service({
      write: vi.fn(async () => {
        throw Object.assign(new Error('发布结果未核实'), {
          status: 400,
          publicationOutcomeUnknown: true,
        });
      }),
    });
    const result = await executeTableOperation(host, 'publish', pending, preview, vi.fn());
    expect(result).toEqual({ phase: 'uncertain', message: '发布结果未核实' });
    expect(host.write).toHaveBeenCalledOnce();
    expect(host.read).toHaveBeenCalledOnce();
  });

  it.each([400, 701])(
    'separates definite rejection %s from refresh failure after a successful write',
    async (status) => {
      const rejected = service({
        write: vi.fn(async () => {
          throw Object.assign(new Error('invalid field'), { status });
        }),
      });
      expect(
        (await executeTableOperation(rejected, 'publish', pending, preview, vi.fn())).phase,
      ).toBe('failed');
      const refreshFailed = service({
        accept: vi.fn(() => {
          throw new Error('refresh failed');
        }),
      });
      expect(
        (await executeTableOperation(refreshFailed, 'publish', pending, preview, vi.fn())).phase,
      ).toBe('uncertain');
    },
  );

  it('checks unsaved edits again after preview before any write', async () => {
    const guard = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementation(() => {
        throw new Error('请先保存草稿');
      });
    const host = service({ assertReady: guard });
    expect((await executeTableOperation(host, 'publish', pending, preview, vi.fn())).phase).toBe(
      'failed',
    );
    expect(host.write).not.toHaveBeenCalled();
  });

  it('treats reverse engineering of dropped physical tables as complete once marked for rebuild', async () => {
    const metadata = {
      id: 'db',
      name: 'db',
      tables: [{ id: 'meta-orders', tableName: 'orders', columns: [{ name: 'id', type: 'INT' }] }],
    };
    // 物理表已被外部删除：真实库中不存在该表。
    const physical = { id: 'db', name: 'db', tables: [] };
    const document: DatabaseERDocument = { id: 'db', name: 'db', nodes: [], edges: [], groups: [] };
    const comparisonFor = (publishStatus: 'W' | 'N') => {
      const currentMetadata = {
        ...metadata,
        tables: metadata.tables.map((table) => ({
          ...table,
          ...(publishStatus === 'N' ? { tableState: 'W' } : {}),
        })),
      };
      return compareDatabaseSchemas(document, currentMetadata, {
        draftSnapshot: {
          ...metadata,
          tables: [{ ...metadata.tables[0]!, id: 'draft-orders', publishStatus }],
        },
        physicalDrift: computePhysicalDrift(currentMetadata, physical),
        scannedAt: 'now',
      });
    };
    // 反向工程前：状态为待发布更新，完成核验不通过。
    const before = buildTableOperationRows(comparisonFor('W'), 'sync').find(
      (row) => row.tableName === 'orders',
    )!;
    expect(before.status).toBe('数据库表缺失');
    expect(before.completed).toBe(false);
    // 反向工程标记待重建后（草稿回到新建 N）：即视为服务端已确认完成。
    const after = buildTableOperationRows(comparisonFor('N'), 'sync').find(
      (row) => row.tableName === 'orders',
    )!;
    expect(after.status).toBe('数据库表缺失');
    expect(after.pendingRebuild).toBe(true);
    expect(after.completed).toBe(true);
    const marked = { ...after, tableId: 'draft-orders' };
    const host = service({
      read: vi.fn(async () => [marked]),
      accept: vi.fn(() => [marked]),
    });
    await expect(
      executeTableOperation(host, 'sync', marked, undefined, vi.fn()),
    ).resolves.toMatchObject({ phase: 'success' });
    // 标记待重建后即可按新建发布重建物理表。
    expect(
      buildTableOperationRows(comparisonFor('N'), 'publish').find(
        (row) => row.tableName === 'orders',
      ),
    ).toMatchObject({ eligible: true, tableId: 'draft-orders' });
  });
});
