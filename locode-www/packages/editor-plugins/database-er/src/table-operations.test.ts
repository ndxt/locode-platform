import { describe, expect, it, vi } from 'vitest';
import {
  buildTableOperationRows,
  executeTableOperation,
  reconcileTableOperationResults,
  type TableOperationRow,
  type TableOperationService,
} from './table-operations';
import { compareDatabaseSchemas, computePhysicalDrift } from './compare';
import type { DatabaseERDocument, DatabaseSchemaBundle } from './types';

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
const published = { ...pending, eligible: false, status: '已发布', reason: '没有待发布变更' };
function service(overrides: Partial<TableOperationService> = {}): TableOperationService {
  return {
    assertReady: vi.fn(),
    read: vi.fn(async () => [pending]),
    preview: vi.fn(async () => ['ALTER TABLE orders ADD note TEXT']),
    write: vi.fn(async () => ({}) as DatabaseSchemaBundle),
    accept: vi.fn(() => [published]),
    ...overrides,
  };
}

describe('table operations', () => {
  it('includes all resource tables and counts pending metadata-only changes independently of SQL', () => {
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
    const document: DatabaseERDocument = { id: 'db', name: 'db', nodes: [], edges: [] };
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
    expect(sync.filter((r) => r.eligible)).toHaveLength(3);
    expect(sync.filter((r) => r.pendingDraft)).toHaveLength(2);
  });

  it('publishes empty SQL previews and checks the published state', async () => {
    const host = service({ preview: vi.fn(async () => []) });
    expect(await executeTableOperation(host, 'publish', pending, [], vi.fn())).toMatchObject({
      phase: 'success',
      message: '已发布元数据，无需执行 DDL',
    });
    expect(host.write).toHaveBeenCalledWith(pending);
  });

  it('stops changed SQL and keeps the remote table id', async () => {
    const host = service();
    expect(
      await executeTableOperation(host, 'publish', pending, ['old SQL'], vi.fn()),
    ).toMatchObject({ phase: 'failed', message: expect.stringContaining('SQL 已变化') });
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
    expect(
      await executeTableOperation(
        host,
        'publish',
        pending,
        ['ALTER TABLE orders ADD note TEXT'],
        vi.fn(),
      ),
    ).toMatchObject({ phase: 'success' });
    expect(host.write).toHaveBeenCalledTimes(1);
  });

  it('keeps timeouts uncertain while status is still pending, and allows later reconciliation', async () => {
    const host = service({
      write: vi.fn(async () => {
        throw new Error('timeout');
      }),
    });
    const result = await executeTableOperation(
      host,
      'publish',
      pending,
      ['ALTER TABLE orders ADD note TEXT'],
      vi.fn(),
    );
    expect(result.phase).toBe('uncertain');
    expect(
      reconcileTableOperationResults({ ORDERS: result }, [pending], 'publish').ORDERS?.phase,
    ).toBe('uncertain');
    expect(
      reconcileTableOperationResults({ ORDERS: result }, [published], 'publish').ORDERS?.phase,
    ).toBe('success');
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
        (
          await executeTableOperation(
            rejected,
            'publish',
            pending,
            ['ALTER TABLE orders ADD note TEXT'],
            vi.fn(),
          )
        ).phase,
      ).toBe('failed');
      const refreshFailed = service({
        accept: vi.fn(() => {
          throw new Error('refresh failed');
        }),
      });
      expect(
        (
          await executeTableOperation(
            refreshFailed,
            'publish',
            pending,
            ['ALTER TABLE orders ADD note TEXT'],
            vi.fn(),
          )
        ).phase,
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
    expect(
      (
        await executeTableOperation(
          host,
          'publish',
          pending,
          ['ALTER TABLE orders ADD note TEXT'],
          vi.fn(),
        )
      ).phase,
    ).toBe('failed');
    expect(host.write).not.toHaveBeenCalled();
  });
});
