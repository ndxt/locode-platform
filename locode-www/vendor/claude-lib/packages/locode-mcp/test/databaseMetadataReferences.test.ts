import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeDatabaseService } from '../src/databaseService.js';

const enumMapping = '{"0":"No","0.25":"Partial","A-B":"Other"}';

function fixture(options: { referenceData?: string; derivedConflict?: boolean } = {}) {
  const columns = [
    {
      tableId: 'metadata-table',
      columnName: 'STATUS',
      propertyName: 'status',
      fieldType: 'string',
      referenceType: options.referenceData === undefined ? '0' : '2',
      ...(options.referenceData === undefined ? {} : { referenceData: options.referenceData }),
      fieldLabelName: 'Status',
    },
    {
      tableId: 'metadata-table',
      columnName: 'OCCUPIED',
      propertyName: options.derivedConflict ? 'statusDesc' : 'occupied',
      fieldType: 'string',
      referenceType: '0',
    },
  ];
  const requests: Array<{ method: string; path: string; body?: unknown }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://metadata-reference.invalid',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      const path = parsed.pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path, body });
      const json = (data: unknown) => Response.json({ code: 0, data });
      if (path.endsWith('/app/info/resources/services/app'))
        return json([{ serviceId: 'db', serviceType: 'D', applicationId: 'app' }]);
      if (path.endsWith('/res/service/db/write-state'))
        return json({ serviceId: 'db', expectedGenerations: { app: '7' } });
      if (path.endsWith('/res/meta/tables/db'))
        return json([{ tableId: 'metadata-table', tableName: 'RECORDS', serviceId: 'db' }]);
      if (path.endsWith('/res/meta/table/metadata-table'))
        return json({ tableId: 'metadata-table', tableName: 'RECORDS', serviceId: 'db' });
      if (path.endsWith('/res/meta/columns/metadata-table')) {
        const columnName = parsed.searchParams.get('columnName');
        const selected = columnName
          ? columns.filter((column) => column.columnName === columnName)
          : columns;
        return json({ objList: selected, pageDesc: { totalRows: selected.length } });
      }
      if (path.endsWith('/res/meta/relations/metadata-table')) return json([]);
      if (path.endsWith('/res/options/query') && method === 'POST') {
        assert.equal(body.applicationId, 'app');
        assert.equal(body.source, 'dictionary');
        if (body.catalogCode === 'allowedCatalog')
          return json({ objList: [], pageDesc: { totalRows: 0 } });
        return Response.json({ code: 611, message: 'Unavailable catalog' }, { status: 403 });
      }
      throw new Error(`Unexpected fixture request: ${method} ${path}`);
    },
  });
  const service = new LocodeDatabaseService({
    applicationId: 'app',
    client,
    getApplicationInfo: async () => ({ applicationId: 'app', raw: {} }),
    expectedGeneration: () => '7',
  });
  const preview = (referenceType: string, referenceData: string) =>
    service.updateMetadataColumns({
      resourceId: 'db',
      tableId: 'metadata-table',
      updates: [{ columnName: 'STATUS', referenceType, referenceData }],
    });
  return { service, requests, preview, columns };
}

test('type-2 preview preserves numeric, decimal and hyphenated value codes without dictionary IO', async () => {
  const f = fixture();
  const preview = await f.preview('2', enumMapping);
  assert.equal(preview.confirmed, false);
  assert.equal(preview.completedCount, 0);
  assert.equal(preview.columns[0]?.merged.referenceData, enumMapping);
  assert.equal(preview.columns[0]?.merged.propertyName, 'status');
  assert.deepEqual(preview.columns[0]?.diff, [
    { field: 'referenceType', before: '0', after: '2' },
    { field: 'referenceData', before: null, after: enumMapping },
  ]);
  assert.ok(f.requests.every((request) => request.method === 'GET'));
  assert.equal(f.columns[0]?.referenceType, '0');
});

test('an unrelated field edit can preview an existing type-2 mapping unchanged', async () => {
  const f = fixture({ referenceData: enumMapping });
  const preview = await f.service.updateMetadataColumns({
    resourceId: 'db',
    tableId: 'metadata-table',
    updates: [{ columnName: 'STATUS', fieldLabelName: 'New status label' }],
  });
  assert.equal(preview.confirmed, false);
  assert.equal(preview.columns[0]?.merged.referenceData, enumMapping);
  assert.deepEqual(preview.columns[0]?.diff, [
    { field: 'fieldLabelName', before: 'Status', after: 'New status label' },
  ]);
  assert.ok(f.requests.every((request) => request.method === 'GET'));
});

test('type-2 accepts an empty JSON object without requiring a dictionary mapping', async () => {
  const f = fixture();
  const preview = await f.preview('2', '{}');
  assert.equal(preview.confirmed, false);
  assert.equal(preview.columns[0]?.merged.referenceData, '{}');
  assert.ok(f.requests.every((request) => request.method === 'GET'));
});

test('type-2 checks the Desc output for a physical collision, rather than its value codes', async () => {
  const clear = fixture();
  const preview = await clear.preview('2', '{"occupied":"Display value"}');
  assert.equal(preview.confirmed, false);
  const conflicting = fixture({ derivedConflict: true });
  await assert.rejects(conflicting.preview('2', enumMapping), /派生属性 statusDesc 与物理字段/);
  assert.ok(conflicting.requests.every((request) => request.method === 'GET'));
});

for (const referenceData of ['[]', 'null', '"text"', '1', 'true', '{"0":', "{'0':'No'}"]) {
  test(`type-2 rejects a non-object or invalid JSON mapping: ${referenceData}`, async () => {
    const f = fixture();
    await assert.rejects(f.preview('2', referenceData), /必须是合法 JSON 对象/);
    assert.ok(f.requests.every((request) => request.method === 'GET'));
  });
}

for (const referenceType of ['1', '4']) {
  test(`type-${referenceType} retains valid derived names and authenticated catalog checks`, async () => {
    const f = fixture();
    const preview = await f.preview(referenceType, '{"statusLabel":"allowedCatalog"}');
    assert.equal(preview.confirmed, false);
    assert.equal(preview.columns[0]?.merged.referenceData, '{"statusLabel":"allowedCatalog"}');
    assert.equal(
      f.requests.filter((request) => request.path.endsWith('/res/options/query')).length,
      1,
    );
    await assert.rejects(
      f.preview(referenceType, '{"statusLabel":"missingCatalog"}'),
      /数据字典不存在或当前用户不可访问/,
    );
    assert.ok(
      f.requests.every(
        (request) => request.method === 'GET' || request.path.endsWith('/res/options/query'),
      ),
    );
  });

  for (const key of ['0', '0.25', 'A-B']) {
    test(`type-${referenceType} still rejects ${key} as a derived property name`, async () => {
      const f = fixture();
      await assert.rejects(
        f.preview(referenceType, JSON.stringify({ [key]: 'allowedCatalog' })),
        /非法派生属性名/,
      );
      assert.ok(f.requests.every((request) => request.method === 'GET'));
    });
  }

  test(`type-${referenceType} retains nonempty mapping, catalog and physical collision constraints`, async () => {
    const f = fixture();
    await assert.rejects(f.preview(referenceType, '{}'), /不能为空/);
    await assert.rejects(f.preview(referenceType, '{"statusLabel":" "}'), /字典代码不能为空/);
    await assert.rejects(
      f.preview(referenceType, '{"occupied":"allowedCatalog"}'),
      /派生属性 occupied 与物理字段/,
    );
    assert.ok(f.requests.every((request) => request.method === 'GET'));
  });
}
