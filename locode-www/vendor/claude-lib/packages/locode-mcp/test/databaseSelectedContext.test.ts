import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeDatabaseService } from '../src/databaseService.js';

const json = (data: unknown) => Response.json({ code: 0, data });
const edge = (relationId: string, parentTableId: string, childTableId: string) => ({
  relationId,
  relationName: relationId,
  parentTableId,
  childTableId,
  relationDetail: { ID: 'PARENT_ID' },
});

function fixture(
  options: {
    tableCount?: number;
    rawTable?: Record<string, unknown>;
    drafts?: Record<string, unknown>[];
    columns?: Record<string, unknown>[];
    legacyRelations?: Record<string, unknown>[];
  } = {},
) {
  const tables = Array.from({ length: options.tableCount ?? 17 }, (_, index) => ({
    tableId: `m${index}`,
    tableName: `TABLE_${index}`,
    serviceId: 'db',
  }));
  const columns = options.columns ?? [{ columnName: 'ID', propertyName: 'id' }];
  const requests: URL[] = [];
  const draftColumns = [{ columnName: 'ID', fieldType: 'S', mandatory: true }];
  const client = new LocodeBackendClient({
    baseUrl: 'https://selected-context.invalid',
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      requests.push(parsed);
      const path = parsed.pathname;
      if (path.endsWith('/app/info/resources/services/app'))
        return json([{ serviceId: 'db', serviceType: 'D', applicationId: 'app' }]);
      if (path.endsWith('/res/service/db/write-state'))
        return json({ serviceId: 'db', expectedGenerations: { app: '7' } });
      if (path.endsWith('/res/meta/tables/db')) return json(tables);
      if (path.endsWith('/res/table/list/db')) return json(options.drafts ?? []);
      if (path.endsWith('/res/meta/table/m0'))
        return json({
          ...tables[0],
          relations: null,
          parents: null,
          ...options.rawTable,
        });
      if (path.endsWith('/res/meta/columns/m0')) {
        const pageNo = Number(parsed.searchParams.get('pageNo'));
        assert.equal(parsed.searchParams.get('pageSize'), '500');
        return json({
          objList: columns.slice((pageNo - 1) * 500, pageNo * 500),
          pageDesc: { totalRows: columns.length },
        });
      }
      if (/\/res\/meta\/relations\/m\d+$/.test(path)) return json(options.legacyRelations ?? []);
      if (path.endsWith('/res/table/draft0'))
        return json({
          tableId: 'draft0',
          tableName: options.drafts?.[0]?.tableName,
          serviceId: 'db',
          draftFingerprint: 'complete-native-draft-baseline',
          metadataJson: { columns: draftColumns },
        });
      throw new Error(`Unexpected native fixture request: ${path}`);
    },
  });
  const service = new LocodeDatabaseService({
    applicationId: 'app',
    client,
    getApplicationInfo: async () => ({ applicationId: 'app', raw: {} }),
    expectedGeneration: () => '7',
  });
  const paths = () => requests.map((request) => request.pathname);
  const relationReads = () => paths().filter((path) => path.includes('/res/meta/relations/'));
  return { service, requests, paths, relationReads, draftColumns, columns };
}

test('selected-table native reads remain constant across 1, 17 and 103 catalog tables', async () => {
  const counts: number[] = [];
  for (const tableCount of [1, 17, 103]) {
    const f = fixture({ tableCount });
    const result = await f.service.readContext({ resourceId: 'db', tableId: 'm0' });
    assert.equal(result.tableContext?.tableId, 'm0');
    assert.deepEqual(f.relationReads(), [], 'A selector must not enumerate catalog relations.');
    assert.equal(f.paths().filter((path) => path.endsWith('/res/meta/table/m0')).length, 1);
    assert.equal(f.paths().filter((path) => path.endsWith('/res/meta/columns/m0')).length, 1);
    counts.push(f.requests.length);
  }
  assert.deepEqual(counts, [6, 6, 6]);
});

test('selected raw table retains outgoing, incoming and deduplicated self relations', async () => {
  const outgoing = edge('outgoing', 'm0', 'm1');
  const incoming = edge('incoming', 'm2', 'm0');
  const self = edge('self', 'm0', 'm0');
  const f = fixture({
    rawTable: { relations: [outgoing, self], parents: [incoming, self] },
  });
  const result = await f.service.readContext({ tableId: 'm0' });
  assert.deepEqual(result.context.relations?.map((relation) => relation.relationId).sort(), [
    'incoming',
    'outgoing',
    'self',
  ]);
  assert.equal(
    result.context.relations?.find((relation) => relation.relationId === 'incoming')
      ?.parentTableName,
    'TABLE_2',
  );
  assert.equal(
    result.context.relations?.find((relation) => relation.relationId === 'outgoing')
      ?.childTableName,
    'TABLE_1',
  );
  assert.deepEqual(result.issues, []);
  assert.deepEqual(f.relationReads(), []);
});

test('conflicting copies of one relation identity are rejected instead of deduplicated', async () => {
  const relation = edge('same-identity', 'm0', 'm0');
  const f = fixture({
    rawTable: {
      relations: [relation],
      parents: [{ ...relation, relationDetail: { ID: 'OTHER_ID' } }],
    },
  });
  await assert.rejects(f.service.readContext({ tableId: 'm0' }), /conflicting relation/i);
});

test('a native edge unrelated to the selected table cannot enter its reference context', async () => {
  const f = fixture({ rawTable: { relations: [edge('unrelated', 'm1', 'm2')], parents: null } });
  await assert.rejects(f.service.readContext({ tableId: 'm0' }), /invalid.*relation/i);
});

for (const [selector, value] of [
  ['tableName', 'table_0'],
  ['tableKey', 'table:TABLE_0'],
  ['tableId', 'draft0'],
] as const) {
  test(`selected ${selector} resolves before reading only its formal references`, async () => {
    const f = fixture({ drafts: [{ tableId: 'draft0', tableName: 'TABLE_0' }] });
    const result = await f.service.readContext({ [selector]: value });
    assert.equal(result.tableContext?.metadataTableId, 'm0');
    assert.equal(result.tableContext?.draftTableId, 'draft0');
    assert.equal(result.tableContext?.draftFingerprint, 'complete-native-draft-baseline');
    assert.deepEqual(result.tableContext?.draftColumns, f.draftColumns);
    assert.deepEqual(f.relationReads(), []);
  });
}

test('unmatched selector does not scan unrelated formal references or table bodies', async () => {
  const f = fixture();
  const result = await f.service.readContext({ tableId: 'missing' });
  assert.equal(result.tableContext, undefined);
  assert.ok(result.issues.length > 0);
  assert.deepEqual(f.relationReads(), []);
  assert.ok(!f.paths().some((path) => /\/res\/meta\/(table|columns)\//.test(path)));
});

test('draft-only selector reads its complete draft without any formal reference scan', async () => {
  const f = fixture({ drafts: [{ tableId: 'draft0', tableName: 'DRAFT_ONLY' }] });
  const result = await f.service.readContext({ tableId: 'draft0' });
  assert.equal(result.tableContext?.hasMetadata, false);
  assert.equal(result.tableContext?.columnsSource, 'draft');
  assert.equal(result.tableContext?.draftFingerprint, 'complete-native-draft-baseline');
  assert.deepEqual(result.tableContext?.columns, f.draftColumns);
  assert.deepEqual(f.relationReads(), []);
  assert.ok(!f.paths().some((path) => /\/res\/meta\/(table|columns)\//.test(path)));
  assert.equal(f.paths().filter((path) => path.endsWith('/res/table/draft0')).length, 1);
});

test('native null relations and parents are a complete empty selected-table reference set', async () => {
  const f = fixture();
  const result = await f.service.readContext({ tableId: 'm0' });
  assert.equal(result.context.relations?.length ?? 0, 0);
  assert.equal(result.tableContext?.rawTable.relations, null);
  assert.equal(result.tableContext?.rawTable.parents, null);
  assert.deepEqual(result.issues, []);
});

for (const [label, rawTable] of [
  ['missing relations', { relations: undefined, parents: null }],
  ['missing parents', { relations: null, parents: undefined }],
  ['object instead of array', { relations: {}, parents: null }],
  ['string instead of array', { relations: null, parents: '[]' }],
  ['malformed relation row', { relations: [null], parents: null }],
  [
    'incomplete relation identity',
    { relations: [{ ...edge('broken', 'm0', 'm1'), childTableId: undefined }], parents: null },
  ],
] as const) {
  test(`selected native ${label} cannot establish an empty reference set`, async () => {
    const f = fixture({ rawTable });
    await assert.rejects(
      f.service.readContext({ tableId: 'm0' }),
      /relations|parents|关联|reference|relation|incomplete/i,
    );
  });
}

test('selected columns still follow complete pagination while draft content stays a separate baseline', async () => {
  const f = fixture({
    columns: Array.from({ length: 501 }, (_, index) => ({ columnName: `C${index}` })),
    drafts: [{ tableId: 'draft0', tableName: 'TABLE_0' }],
  });
  const result = await f.service.readContext({ tableId: 'm0' });
  assert.equal(result.tableContext?.columns.length, 501);
  assert.deepEqual(result.tableContext?.draftColumns, f.draftColumns);
  assert.equal(result.tableContext?.draftFingerprint, 'complete-native-draft-baseline');
  assert.deepEqual(
    f.requests
      .filter((request) => request.pathname.endsWith('/res/meta/columns/m0'))
      .map((request) => request.searchParams.get('pageNo')),
    ['1', '2'],
  );
});

test('catalog discovery without a selector preserves the existing full relation collection', async () => {
  const outgoing = edge('outgoing', 'm0', 'm1');
  const f = fixture({ legacyRelations: [outgoing] });
  const result = await f.service.readContext();
  assert.equal(result.tableContext, undefined);
  assert.equal(result.context.tables.length, 17);
  assert.equal(f.relationReads().length, 17);
  assert.equal(result.context.relations?.length, 1);
  assert.equal(result.context.relations?.[0]?.parentTableName, 'TABLE_0');
  assert.equal(result.context.relations?.[0]?.childTableName, 'TABLE_1');
});
