import { describe, expect, it } from 'vitest';
import type { DatabaseCompareResult, DatabaseERDocument, DatabaseSchemaBundle } from '../types';
import { createDatabaseSchemaBundle } from '../adapters';
import { aggregateResourceBundles } from '../resource-partitions';
import { computePhysicalDrift } from '../compare';
import {
  shouldDeferInitialCompareDisplay,
  shouldRefreshLocodeResourceFromExternalContent,
  describeIncompleteSchemaRead,
} from './er-canvas-startup';

describe('incomplete schema read feedback', () => {
  const empty = (): DatabaseSchemaBundle =>
    createDatabaseSchemaBundle({
      draft: { id: 'db', name: '数据库', tables: [] },
      metadata: { id: 'db', name: '数据库', tables: [] },
      physical: { id: 'db', name: '数据库', tables: [] },
      physicalDrift: computePhysicalDrift({ id: 'db', name: '数据库', tables: [] }, { tables: [] }),
    });
  it('keeps confirmed empty sources distinct from failed or incomplete reads', () => {
    expect(describeIncompleteSchemaRead(empty(), undefined)).toBeUndefined();
    const bundle = empty();
    bundle.draft.readStatus = 'incomplete';
    const message = describeIncompleteSchemaRead(bundle, undefined);
    expect(message).toContain('草稿（Draft）');
    expect(message).toContain('来源信息不完整');
    expect(message).not.toContain('缺失');
  });
  it('reports a failed member even when the response contains no table body', () => {
    const bundle = empty();
    bundle.metadata.tableReadStatus = { ORDERS: 'incomplete' };
    expect(describeIncompleteSchemaRead(bundle, undefined)).toContain(
      '数据库 / 元数据（Meta）：ORDERS',
    );
  });
  it('keeps the concrete physical read failure with the unverified table', () => {
    const bundle = empty();
    bundle.physical.tables = [
      {
        id: 'db:OPT_STUFF_INFO_copy1',
        tableName: 'OPT_STUFF_INFO_copy1',
        position: { x: 0, y: 0 },
        columns: [],
        readStatus: 'incomplete',
        readError: '真实结构采集不完整，未执行反向工程：ORA-00942: 表或视图不存在',
      },
    ];
    bundle.physical.tableReadStatus = { OPT_STUFF_INFO_COPY1: 'incomplete' };
    const message = describeIncompleteSchemaRead(bundle, undefined);
    expect(message).toContain('OPT_STUFF_INFO_copy1');
    expect(message).toContain('ORA-00942');
  });
  it('reports incomplete physical verification even when only its shared quality flag exists', () => {
    const bundle = empty();
    delete bundle.physicalDrift.physicalReadStatus;
    delete bundle.physicalDrift.metadataReadStatus;
    bundle.physicalDrift.readStatus = 'incomplete';
    expect(describeIncompleteSchemaRead(bundle, undefined)).toContain('数据库（DB）');
  });
  it.each([true, false])(
    'isolates same-name tables by resource with byResource=%s',
    (keepParts) => {
      const first = empty();
      const second = empty();
      second.physicalDrift.physicalTableReadStatus = { ORDERS: 'incomplete' };
      const bundle = aggregateResourceBundles('design', '设计', { first, second });
      if (!keepParts) delete bundle.byResource;
      const message = describeIncompleteSchemaRead(bundle, [
        { resourceId: 'first', resourceName: '数据库 A' },
        { resourceId: 'second', resourceName: '数据库 B' },
      ]);
      expect(message).toContain('数据库 B / 数据库（DB）：ORDERS');
      expect(message).not.toContain('数据库 A');
    },
  );
});

function createDocument(overrides?: Partial<DatabaseERDocument>): DatabaseERDocument {
  return {
    id: 'database-1',
    name: '数据库',
    nodes: [
      {
        id: 'table-users',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'users',
          columns: [{ name: 'id', type: 'BIGINT' }],
        },
      },
    ],
    edges: [],
    groups: [],
    ...overrides,
  };
}

function createCompareResult(): DatabaseCompareResult {
  return {
    scannedAt: '2026-05-22T00:00:00.000Z',
    draftSnapshot: { id: 'draft', name: 'draft', tables: [] },
    metadataSnapshot: { id: 'metadata', name: 'metadata', tables: [] },
    physicalDrift: {
      tables: [],
      matchedCount: 0,
      metadataMissingCount: 0,
      physicalOnlyCount: 0,
      driftedTableCount: 0,
      driftedColumnCount: 0,
    },
    tables: [],
    pullPreview: [],
    pushPreview: [],
    deleteIntentActions: [],
  };
}

describe('shouldDeferInitialCompareDisplay', () => {
  it('defers non-mock documents until the first authoritative compare result is loaded', () => {
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: false,
        document: createDocument(),
        compareResult: undefined,
      }),
    ).toBe(true);
  });

  it('does not defer once compare result exists or the initial compare pass has completed', () => {
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: false,
        document: createDocument(),
        compareResult: createCompareResult(),
      }),
    ).toBe(false);
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: true,
        document: createDocument(),
        compareResult: undefined,
      }),
    ).toBe(false);
  });

  it('keeps mock database documents on the local fallback path', () => {
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: false,
        document: createDocument({ mockResourceKey: 'production-mysql' }),
        compareResult: undefined,
      }),
    ).toBe(false);
  });
});

describe('shouldRefreshLocodeResourceFromExternalContent', () => {
  it('refreshes locode resource files when external ER document content changes', () => {
    const previousContent = createDocument({ id: 'database-before' });
    const content = createDocument({ id: 'database-after' });

    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content,
        previousContent,
      }),
    ).toBe(true);
  });

  it('does not refresh hidden AI context payloads', () => {
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content: { type: 'database-er-ai-context', databases: [] },
        previousContent: createDocument(),
      }),
    ).toBe(false);
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content: { type: 'database-er-ai-table-context', tableName: 'users' },
        previousContent: createDocument(),
      }),
    ).toBe(false);
  });

  it('does not refresh local db files, commandless contexts, or unchanged content references', () => {
    const content = createDocument();

    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: false,
        hasCommandAccess: true,
        content,
        previousContent: undefined,
      }),
    ).toBe(false);
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: false,
        content,
        previousContent: undefined,
      }),
    ).toBe(false);
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content,
        previousContent: content,
      }),
    ).toBe(false);
  });
});
