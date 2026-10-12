import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeDatabaseService } from '../src/databaseService.js';

const selector = { resourceId: 'db', tableId: 'records' };
const exactId = '2109701955474575360';
const unsafeId = Number(exactId);

function fixture(
  rows: Record<string, unknown>[] = [],
  relation?: { parentType: string; childType: string },
) {
  const columns = [
    { columnName: 'ID', propertyName: 'id', fieldType: 'long', primaryKey: true },
    { columnName: 'COUNT', propertyName: 'count', fieldType: 'integer' },
    {
      columnName: 'SEQUENCE',
      propertyName: 'sequence',
      fieldType: relation?.childType ?? 'identity',
    },
    { columnName: 'AMOUNT', propertyName: 'amount', fieldType: 'double' },
    { columnName: 'LABEL', propertyName: 'label', fieldType: 'string' },
  ];
  const requests: Array<{
    method: string;
    path: string;
    query: URLSearchParams;
    body: unknown;
  }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://fixture.test',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      const path = parsed.pathname.replace(/^\/locode2\/api/, '');
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path, query: parsed.searchParams, body });
      let data: unknown;
      if (path === '/app/info/resources/services/app') data = [{ serviceId: 'db' }];
      else if (path === '/res/meta/tables/db')
        data = [
          { tableId: 'records', tableName: 'RECORDS', serviceId: 'db' },
          ...(relation ? [{ tableId: 'parents', tableName: 'PARENTS', serviceId: 'db' }] : []),
        ];
      else if (path === '/res/meta/table/records')
        data = { tableId: 'records', tableName: 'RECORDS', serviceId: 'db' };
      else if (path === '/res/meta/columns/records') data = columns;
      else if (relation && path === '/res/meta/table/parents')
        data = { tableId: 'parents', tableName: 'PARENTS', serviceId: 'db' };
      else if (relation && path === '/res/meta/columns/parents')
        data = [
          { columnName: 'PARENT_ID', propertyName: 'parentId', fieldType: relation.parentType },
        ];
      else if (
        relation &&
        ['/res/meta/relations/records', '/res/meta/relations/parents'].includes(path)
      )
        data = [
          {
            relationId: 'parent-child',
            relationName: 'parent_child',
            parentTableId: 'parents',
            childTableId: 'records',
            relationDetail: { PARENT_ID: 'SEQUENCE' },
          },
        ];
      else if (path === '/res/data/records/list')
        data = { objList: rows, pageDesc: { totalRows: rows.length } };
      else if (path === '/res/data/records' || (relation && path === '/res/data/parents'))
        data = body ?? { status: 'completed' };
      else throw new Error(`Unexpected fixture request: ${method} ${path}`);
      return Response.json({ code: 0, data });
    },
  });
  const service = new LocodeDatabaseService({
    applicationId: 'app',
    client,
    getApplicationInfo: async () => ({ applicationId: 'app', raw: {} }),
    expectedGeneration: () => '7',
  });
  return {
    service,
    requests,
    dataRequests: () => requests.filter((request) => request.path.startsWith('/res/data/')),
  };
}

test('unsafe typed numbers fail before any data query, insert, update or delete request', async () => {
  const operations = [
    (service: LocodeDatabaseService) =>
      service.readTableData({ ...selector, query: { id: unsafeId } }),
    (service: LocodeDatabaseService) =>
      service.readTableData({ ...selector, query: { ID: [exactId, unsafeId] } }),
    (service: LocodeDatabaseService) =>
      service.insertTableRows({
        ...selector,
        rows: [{ id: exactId }, { ID: unsafeId }],
        confirmWrite: true,
      }),
    (service: LocodeDatabaseService) =>
      service.updateTableRows({
        ...selector,
        updates: [{ pk: { id: unsafeId }, values: { label: 'updated' } }],
        confirmWrite: true,
      }),
    (service: LocodeDatabaseService) =>
      service.updateTableRows({
        ...selector,
        updates: [
          { pk: { id: exactId }, values: { count: 1 } },
          { pk: { id: '2' }, values: { sequence: unsafeId } },
        ],
        confirmWrite: true,
      }),
    (service: LocodeDatabaseService) =>
      service.deleteTableRows({
        ...selector,
        keys: [{ id: exactId }, { id: unsafeId }],
        confirmWrite: true,
      }),
  ];
  for (const operation of operations) {
    const f = fixture();
    await assert.rejects(operation(f.service), /Unsafe JavaScript numbers/);
    assert.ok(f.requests.some((request) => request.path === '/res/meta/columns/records'));
    assert.deepEqual(f.dataRequests(), [], 'Resolve metadata, but do not send rounded data');
  }
});

test('exact 19-digit strings survive list query, row bodies, primary-key updates and delete URL', async () => {
  const f = fixture([{ id: exactId, sequence: exactId, count: 0 }]);
  const result = await f.service.readTableData({ ...selector, query: { id: exactId } });
  assert.deepEqual(result.rows, [{ id: exactId, sequence: exactId, count: 0 }]);
  await f.service.insertTableRows({
    ...selector,
    rows: [{ ID: exactId, SEQUENCE: exactId, COUNT: '-2147483648', label: 'new' }],
    confirmWrite: true,
  });
  await f.service.updateTableRows({
    ...selector,
    updates: [{ pk: { ID: exactId }, values: { sequence: '9223372036854775807' } }],
    confirmWrite: true,
  });
  await f.service.deleteTableRows({ ...selector, keys: [{ ID: exactId }], confirmWrite: true });
  const [read, insert, update, remove] = f.dataRequests();
  assert.equal(read!.query.get('id'), exactId);
  assert.deepEqual(insert!.body, {
    id: exactId,
    sequence: exactId,
    count: '-2147483648',
    label: 'new',
  });
  assert.deepEqual(update!.body, { id: exactId, sequence: '9223372036854775807' });
  assert.equal(remove!.method, 'DELETE');
  assert.equal(remove!.query.get('id'), exactId);
  assert.ok(!JSON.stringify(f.dataRequests()).includes(String(unsafeId)));
});

test('native suffixed/grouped integer queries cannot bypass unsafe-number validation', async () => {
  for (const query of [
    { id_eq: unsafeId },
    { id_in: [exactId, unsafeId] },
    { id_ge: unsafeId },
    { g1_id_gt: unsafeId },
    { G2x_id_ne: unsafeId },
    { g4_id_xx: unsafeId },
    { id_lk: unsafeId },
    { g0a_id_ft: unsafeId },
  ]) {
    const f = fixture();
    await assert.rejects(
      f.service.readTableData({ ...selector, query }),
      /Unsafe JavaScript numbers/,
    );
    assert.deepEqual(f.dataRequests(), []);
  }
});

test('native suffix/group query keys preserve exact decimals, text patterns and nonbinding flags', async () => {
  const f = fixture();
  const query = {
    id_eq: exactId,
    id_in: [exactId, '9223372036854775807'],
    id_ge: exactId,
    g1_id_gt: exactId,
    G2x_id_ne: exactId,
    g4_id_xx: exactId,
    id_lk: '%123%',
    g0a_id_nk: '%456%',
    id_ft: '+123',
    count_lk: 2147483648,
    sequence_ft: 1.5,
    id_nv: true,
    g1_id_nn: unsafeId,
    G2x_id_bk: 'flag',
  };
  await f.service.readTableData({ ...selector, query });
  const [request] = f.dataRequests();
  assert.ok(request);
  for (const [key, value] of Object.entries(query))
    assert.deepEqual(request.query.getAll(key), Array.isArray(value) ? value : [String(value)]);
});

test('integer32 and long/identity64 enforce their actual ranges and canonical decimal text', async () => {
  for (const [field, value] of [
    ['count', 2147483648],
    ['count', '-2147483649'],
    ['id', '9223372036854775808'],
    ['sequence', '-9223372036854775809'],
    ['id', '01'],
    ['id', '-0'],
    ['id', '+1'],
    ['id', '1e3'],
    ['id', '1.0'],
    ['id', ' 1'],
    ['sequence', 1.5],
    ['count', unsafeId],
  ] as const) {
    const f = fixture();
    await assert.rejects(
      f.service.insertTableRows({ ...selector, rows: [{ [field]: value }], confirmWrite: true }),
      /signed (32|64)-bit range/,
    );
    assert.deepEqual(f.dataRequests(), []);
  }
  const f = fixture();
  await f.service.insertTableRows({
    ...selector,
    rows: [
      { id: '-9223372036854775808', sequence: '9223372036854775807', count: 2147483647 },
      { id: 0, sequence: -1, count: -2147483648, amount: 1.5, label: exactId },
      { id: null, count: null },
    ],
    confirmWrite: true,
  });
  assert.deepEqual(
    f.dataRequests().map((request) => request.body),
    [
      { id: '-9223372036854775808', sequence: '9223372036854775807', count: 2147483647 },
      { id: 0, sequence: -1, count: -2147483648, amount: 1.5, label: exactId },
      { id: null, count: null },
    ],
  );
});

test('an unsafe number returned by the backend is rejected instead of exposing a fabricated key', async () => {
  const f = fixture([{ id: unsafeId }]);
  await assert.rejects(f.service.readTableData(selector), /Unsafe JavaScript numbers/);
  assert.equal(f.dataRequests().length, 1);
});

test('seed relation fill validates every completed child row before preview or any parent/child POST', async () => {
  for (const [parentType, childType, value, error] of [
    ['string', 'long', unsafeId, /Unsafe JavaScript numbers/],
    ['double', 'long', unsafeId, /Unsafe JavaScript numbers/],
    ['long', 'integer', exactId, /signed 32-bit range/],
  ] as const) {
    for (const confirmWrite of [false, true]) {
      const f = fixture([], { parentType, childType });
      await assert.rejects(
        f.service.seedMockData({
          resourceId: 'db',
          tables: [
            { tableId: 'parents', rows: [{ _mockRef: 'parentA', parentId: value }] },
            { tableId: 'records', rows: [{ id: '1', _relationRefs: { parents: 'parentA' } }] },
          ],
          confirmWrite,
        }),
        error,
      );
      assert.deepEqual(f.dataRequests(), [], 'Do not write the parent before rejecting the child');
    }
  }
});

test('seed relation fill preserves legal 19-digit decimal strings in parent and child write bodies', async () => {
  const f = fixture([], { parentType: 'long', childType: 'long' });
  await f.service.seedMockData({
    resourceId: 'db',
    tables: [
      { tableId: 'records', rows: [{ id: '1', _relationRefs: { parents: 'parentA' } }] },
      { tableId: 'parents', rows: [{ _mockRef: 'parentA', parentId: exactId }] },
    ],
    confirmWrite: true,
  });
  assert.deepEqual(
    f.dataRequests().map(({ method, path, body }) => ({ method, path, body })),
    [
      { method: 'POST', path: '/res/data/parents', body: { parentId: exactId } },
      { method: 'POST', path: '/res/data/records', body: { id: '1', sequence: exactId } },
    ],
  );
});
