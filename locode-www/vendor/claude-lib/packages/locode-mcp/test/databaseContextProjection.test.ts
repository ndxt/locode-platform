import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_DB_READ_CONTEXT_TOOL_NAME } from '../src/toolDefinitions.js';

function fixture(draftOnly = false) {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    baseUrl: 'https://example.test',
    applicationId: 'app',
  });
  const columns = [{ columnName: 'amount', nullable: true, defaultValue: null, maxLength: 12 }];
  const draftColumns = [
    { columnName: 'amount', nullable: false, defaultValue: '0', maxLength: 15 },
  ];
  const context = {
    resource: {
      serviceId: 'db',
      serviceName: 'Database',
      raw: { irrelevant: 'DETAIL '.repeat(1000) },
    },
    context: {
      type: 'database-er-ai-context' as const,
      version: 1,
      resourceId: 'db',
      tables: Array.from({ length: 103 }, (_, i) => ({
        tableId: `m${String(i).padStart(3, '0')}`,
        tableName: `TABLE_${i}`,
        metadataTableId: `m${String(i).padStart(3, '0')}`,
        draftTableId: `d${i}`,
        hasMetadata: true,
        hasDraft: true,
        raw: { metadataJson: 'DETAIL '.repeat(1000) },
      })).reverse(),
      relations: [
        {
          relationId: 'r0',
          relationName: 'related',
          parentTableId: 'm000',
          childTableId: 'm100',
          relationDetail: { amount: 'amount' },
        },
        {
          relationId: 'r1',
          relationName: 'unrelated',
          parentTableId: 'm101',
          childTableId: 'm102',
          relationDetail: { amount: 'amount' },
        },
      ],
    },
    tableContext: {
      type: 'database-er-ai-table-context' as const,
      version: 1,
      tableId: 'm000',
      tableName: 'TABLE_0',
      columns: draftOnly ? draftColumns : columns,
      columnsSource: draftOnly ? ('draft' as const) : ('metadata' as const),
      ...(draftOnly ? {} : { metadataColumns: columns, metadataTableId: 'm000' }),
      draftColumns,
      draftTableId: 'd0',
      draftFingerprint: 'complete-draft-baseline',
      hasDraft: true,
      hasMetadata: !draftOnly,
      rawTable: {
        tableId: 'm000',
        remarks: 'retained target properties',
        draftFingerprint: 'incomplete-catalog-baseline',
      },
    },
    issues: ['Existing diagnostic must remain visible'],
  };
  let reads = 0;
  service.readDatabaseContext = async (input) => {
    reads++;
    const { tableContext, ...index } = context;
    return input?.tableId === 'missing' ||
      ![input?.tableId, input?.tableName, input?.tableKey].some(Boolean)
      ? index
      : context;
  };
  const call = (input: Record<string, unknown>) =>
    executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, input) as Promise<any>;
  return { service, context, reads: () => reads, call };
}

test('exact table projection retains native identity, distinct layer content and related references only', async () => {
  const { context, call } = fixture();
  const before = structuredClone(context);
  const result = await call({ tableId: 'd0' });
  assert.equal(result.catalogTableCount, 103);
  assert.deepEqual(
    result.context.tables.map((t: any) => t.tableId),
    ['m000'],
  );
  assert.deepEqual(result.context.relations, [context.context.relations[0]]);
  assert.deepEqual(result.tableContext.columns, context.tableContext.columns);
  assert.deepEqual(result.tableContext.draftColumns, context.tableContext.draftColumns);
  assert.deepEqual(result.tableContext.rawTable, {
    tableId: 'm000',
    remarks: 'retained target properties',
  });
  assert.equal(result.tableContext.draftFingerprint, 'complete-draft-baseline');
  assert.equal(Object.hasOwn(result.tableContext, 'metadataColumns'), false);
  assert.equal(result.context.tables[0].draftTableId, 'd0');
  assert.equal(result.tablePage.hasMore, false);
  assert.deepEqual(result.issues, context.issues);
  assert.ok(!JSON.stringify(result).includes('DETAIL'));
  assert.ok(JSON.stringify(result).length < JSON.stringify(context).length / 10);
  assert.deepEqual(
    context,
    before,
    'Internal editor/native verification content must remain intact',
  );
});

test('draft-only columns are returned once with their source and native draft identity', async () => {
  const { context, call } = fixture(true);
  const result = await call({ tableKey: 'table:TABLE_0' });
  assert.equal(result.tableContext.columnsSource, 'draft');
  assert.deepEqual(result.tableContext.columns, context.tableContext.draftColumns);
  assert.equal(Object.hasOwn(result.tableContext, 'draftColumns'), false);
  assert.equal(result.tableContext.draftTableId, 'd0');
  assert.equal(result.tableContext.draftFingerprint, 'complete-draft-baseline');
  assert.equal(Object.hasOwn(result.tableContext.rawTable, 'draftFingerprint'), false);
  assert.equal(context.tableContext.rawTable.draftFingerprint, 'incomplete-catalog-baseline');
});

test('catalog pages cover every stable ID without raw rows or full unrelated relation graphs', async () => {
  const { call } = fixture();
  const ids: string[] = [];
  for (const offset of [0, 50, 100]) {
    const result = await call({ offset });
    assert.equal(result.tablePage.total, 103);
    assert.equal(result.tablePage.hasMore, offset < 100);
    assert.equal(result.tablePage.nextOffset, offset < 100 ? offset + 50 : null);
    assert.equal(result.tableContext, undefined);
    ids.push(...result.context.tables.map((t: any) => t.tableId));
    assert.ok(!JSON.stringify(result).includes('DETAIL'));
  }
  assert.equal(new Set(ids).size, 103);
  assert.equal(ids[0], 'm000');
  assert.equal(ids.at(-1), 'm102');
});

test('missing selected table never falls back to the entire catalog', async () => {
  const { call } = fixture();
  const result = await call({ tableId: 'missing' });
  assert.equal(result.context.tables.length, 0);
  assert.equal(result.tableContext, undefined);
  assert.equal(result.catalogTableCount, 103);
  assert.equal(result.tablePage.total, 0);
});

test('invalid or mixed paging fails before any backend work', async () => {
  const { reads, call } = fixture();
  for (const input of [
    { offset: -1 },
    { limit: 101 },
    { offset: 0.5 },
    { limit: '10' },
    { tableId: 'm000', limit: 1 },
    { verificationLayer: 'metadata', resourceId: 'db', tableId: 'm000', offset: 0 },
    { compareLayers: true, resourceId: 'db', tableId: 'm000', draftTableId: 'd0', offset: 0 },
  ])
    await assert.rejects(call(input), /offset|limit|pag/i);
  assert.equal(reads(), 0);
});

test('native verification and comparison bypass projection and remain fresh calls', async () => {
  const { service, call } = fixture();
  let nativeReads = 0;
  const native = { actual: { columns: [{ defaultValue: null }] }, identity: { tableId: 'm000' } };
  service.readDatabaseVerification = async () => {
    nativeReads++;
    return native as never;
  };
  service.compareDatabaseLayers = async () => {
    nativeReads++;
    return native as never;
  };
  assert.deepEqual(
    await call({ verificationLayer: 'metadata', resourceId: 'db', tableId: 'm000' }),
    native,
  );
  assert.deepEqual(
    await call({ verificationLayer: 'metadata', resourceId: 'db', tableId: 'm000' }),
    native,
  );
  assert.deepEqual(
    await call({ compareLayers: true, resourceId: 'db', tableId: 'm000', draftTableId: 'd0' }),
    native,
  );
  assert.equal(nativeReads, 3);
});
