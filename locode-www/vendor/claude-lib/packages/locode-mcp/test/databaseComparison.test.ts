import assert from 'node:assert/strict';
import test from 'node:test';
import { DATABASE_FIELD_TYPES } from '@shenbi/schema';
import { readDatabaseLayerComparison } from '../src/databaseComparison.js';
import type { LocodeBackendClient } from '../src/client.js';

const target = { resourceId: 'db', tableId: 'meta', draftTableId: 'draft' };
const col = {
  columnName: 'id',
  fieldType: 'string',
  maxLength: 32,
  scale: 0,
  mandatory: true,
  primaryKey: true,
  defaultValue: '',
};

function fixture() {
  const physical = {
    source: 'jdbc-verification',
    requestedTableName: 'example',
    tableName: 'EXAMPLE',
    unquotedIdentifierCase: 'upper',
    identityResolution: 'unquoted-case-fold',
    catalog: 'DB',
    schema: 'PUBLIC',
    tableType: 'BASE TABLE',
    columns: [{ ...col, columnName: 'ID', defaultDefinition: { present: false } }],
    primaryKeys: [{ columnName: 'ID', sequence: 1 }],
    indexes: [],
    importedKeys: [],
    exportedKeys: [],
    unverified: ['runtime'],
  };
  const draft = {
    tableId: 'draft',
    serviceId: 'db',
    tableName: 'example',
    metadataJson: { columns: [{ ...col }], orm: { checkVersionField: 'id', deleteTagField: '' } },
  };
  const metadata = {
    tableId: 'meta',
    serviceId: 'db',
    tableName: 'example',
    checkVersionField: 'id',
    deleteTagField: '',
  };
  const state: Record<string, unknown> = {
    '/res/table/draft': draft,
    '/res/meta/table/meta': metadata,
    '/res/meta/columns/meta': [{ ...col, tableId: 'meta' }],
    '/res/meta/relations/meta': [],
    '/res/meta/database/db/example/verification': physical,
  };
  const calls: string[] = [];
  const client = {
    request: async (path: string) => {
      calls.push(path);
      if (!(path in state)) throw new Error(`Unexpected ${path}`);
      if (state[path] instanceof Error) throw state[path];
      return state[path];
    },
  } as unknown as LocodeBackendClient;
  return { client, calls, state, physical, draft, metadata };
}

test('three native layers expose compact content revisions and complete column coverage, not a completion verdict', async () => {
  const { client, calls } = fixture();
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.status, 'aligned-within-coverage');
  assert.equal(result.completionEvidence, false);
  assert.equal(result.differenceCount, 0);
  assert.deepEqual(
    result.coverage.map((p) => [p.leftColumns, p.rightColumns, p.matchedColumns]),
    [
      [1, 1, 1],
      [1, 1, 1],
    ],
  );
  assert.ok(
    result.layers.every((layer) => layer.contentSha256?.length === 64 && layer.columnCount === 1),
  );
  assert.ok(
    result.unverified.some((limit) =>
      limit.includes('metadata relations are not physical foreign keys'),
    ),
  );
  assert.ok(!JSON.stringify(result).includes('"columns":'));
  assert.ok(calls.every((path) => !/sync|publish|sql|data\//i.test(path)));
});

test('null, absent, false, zero, quoted empty defaults and dictionary configuration stay distinct', async () => {
  const { client, state, draft, physical } = fixture();
  Object.assign(draft.metadataJson.columns[0]!, {
    referenceType: '1',
    referenceData: 'STATUS',
    defaultValue: "''",
  });
  state['/res/meta/columns/meta'] = [
    {
      ...col,
      tableId: 'meta',
      referenceType: '1',
      referenceData: null,
      mandatory: false,
      defaultValue: '0',
    },
  ];
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.status, 'differences');
  assert.ok(
    result.differences.some(
      (d) => d.field === 'referenceData' && (d.right as { value: unknown }).value === null,
    ),
  );
  assert.ok(
    result.differences.some((d) => d.field === 'mandatory' && d.left === true && d.right === false),
  );
  assert.ok(
    result.differences.some(
      (d) =>
        d.pair === 'metadata:physical' &&
        d.field === 'defaultValue' &&
        (d.left as { expression: string }).expression === '0',
    ),
  );
  delete (physical.columns[0] as Record<string, unknown>).mandatory;
  const incomplete = await readDatabaseLayerComparison(client, target);
  assert.ok(incomplete.unresolved.some((d) => d.field === 'mandatory'));
  assert.equal(incomplete.status, 'incomplete');
});

test('missing or extra columns cannot be hidden by equal total counts', async () => {
  const { client, physical } = fixture();
  physical.columns[0]!.columnName = 'DIFFERENT';
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.coverage[1]?.matchedColumns, 0);
  assert.equal(
    result.differences.filter((d) => d.pair === 'metadata:physical' && d.field === 'columnName')
      .length,
    2,
  );
});

test('quoted native columns are not arbitrarily case-folded into logical matches', async () => {
  const { client, physical } = fixture();
  physical.columns[0]!.columnName = 'Id';
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.coverage[1]?.matchedColumns, 0);
  physical.columns.push(
    { ...physical.columns[0]!, columnName: 'id' },
    { ...physical.columns[0]!, columnName: 'ID' },
  );
  const ambiguous = await readDatabaseLayerComparison(client, target);
  assert.equal(ambiguous.status, 'incomplete');
  assert.ok(ambiguous.unresolved.some((d) => d.reason.includes('Both exact and folded')));
});

test('a different draft table cannot be treated as an aligned table with the same columns', async () => {
  const { client, draft } = fixture();
  draft.tableName = 'other';
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.coverage[0]?.matchedColumns, 0);
  assert.ok(result.differences.some((d) => d.field === 'tableName'));
});

test('one failed physical read retains successful draft and metadata evidence without an empty fake result or retry', async () => {
  const { client, state, calls } = fixture();
  state['/res/meta/database/db/example/verification'] = new Error('JDBC metadata unavailable');
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.status, 'incomplete');
  assert.deepEqual(
    result.layers.map((l) => l.status),
    ['read', 'read', 'unavailable'],
  );
  assert.equal(result.layers[2]?.columnCount, null);
  assert.equal(result.layers[2]?.contentSha256, null);
  assert.equal(calls.filter((p) => p.endsWith('/verification')).length, 1);
  assert.equal(result.coverage.length, 1);
});

test('content revision changes for table behavior and column behavior, but not volatile audit metadata or JSON key order', async () => {
  const { client, metadata, state, draft } = fixture();
  const baseline = await readDatabaseLayerComparison(client, target);
  Object.assign(metadata, { lastUpdateTime: 12345 });
  draft.metadataJson.orm = { deleteTagField: '', checkVersionField: 'id' };
  const reordered = await readDatabaseLayerComparison(client, target);
  assert.deepEqual(
    reordered.layers.map((l) => l.contentSha256),
    baseline.layers.map((l) => l.contentSha256),
  );
  metadata.checkVersionField = '';
  const behavior = await readDatabaseLayerComparison(client, target);
  assert.notEqual(behavior.layers[1]?.contentSha256, baseline.layers[1]?.contentSha256);
  assert.ok(behavior.differences.some((d) => d.field === 'tableProperties.checkVersionField'));
  state['/res/meta/columns/meta'] = [{ ...col, tableId: 'meta', checkRuleId: 'rule' }];
  const rules = await readDatabaseLayerComparison(client, target);
  assert.notEqual(rules.layers[1]?.contentSha256, behavior.layers[1]?.contentSha256);
});

test('bounded mismatch output keeps the full denominator and reports truncation', async () => {
  const { client, state, physical } = fixture();
  state['/res/meta/columns/meta'] = Array.from({ length: 120 }, (_, n) => ({
    ...col,
    tableId: 'meta',
    columnName: `field_${n}`,
  }));
  physical.columns = Array.from({ length: 120 }, (_, n) => ({
    ...physical.columns[0]!,
    columnName: `OTHER_${n}`,
  }));
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.differences.length, 100);
  assert.ok(result.differenceCount > 100);
  assert.equal(result.truncated, true);
  assert.equal(result.coverage[1]?.leftColumns, 120);
  assert.equal(result.coverage[1]?.rightColumns, 120);
});

test('cancellation is propagated rather than disguised as an unavailable layer', async () => {
  const { client } = fixture();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(readDatabaseLayerComparison(client, target, controller.signal), {
    name: 'AbortError',
  });
});

test('equal integer precision values remain unresolved without a driver-specific mapping', async () => {
  const { client, physical, state, draft } = fixture();
  Object.assign(draft.metadataJson.columns[0]!, { fieldType: 'long', maxLength: 0, scale: 0 });
  state['/res/meta/columns/meta'] = [{ ...draft.metadataJson.columns[0], tableId: 'meta' }];
  Object.assign(physical.columns[0]!, { fieldType: 'long', maxLength: 0, scale: 0 });
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.status, 'incomplete');
  assert.equal(result.completionEvidence, false);
  assert.ok(result.unresolved.some((row) => row.field === 'maxLength'));
  assert.ok(result.unresolved.some((row) => row.field === 'scale'));
  assert.ok(result.unverified.some((row) => row.includes('trigger')));
  assert.ok(result.unverified.some((row) => row.includes('runtime')));
});

const semanticTypeCases = [
  ['money', 'decimal'],
  ['fileId', 'string'],
  ['enum', 'string'],
  ['identity', 'long'],
  ['object', 'text'],
  ['file', 'bytes'],
  ['boolean', 'string'],
  ['float', 'double'],
  ['datetime', 'timestamp'],
  ['text', 'string'],
] as const;

for (const [logical, storage] of semanticTypeCases) {
  test(`${logical} versus JDBC ${storage} needs mapping evidence instead of a false type difference`, async () => {
    const { client, physical, state, draft } = fixture();
    draft.metadataJson.columns[0]!.fieldType = logical;
    state['/res/meta/columns/meta'] = [{ ...draft.metadataJson.columns[0], tableId: 'meta' }];
    physical.columns[0]!.fieldType = storage;
    const result = await readDatabaseLayerComparison(client, target);
    assert.equal(result.status, 'incomplete');
    assert.equal(result.completionEvidence, false);
    assert.ok(
      result.unresolved.some(
        (row) => row.pair === 'metadata:physical' && row.field === 'fieldType',
      ),
    );
    assert.ok(
      !result.differences.some(
        (row) => row.pair === 'metadata:physical' && row.field === 'fieldType',
      ),
    );
    assert.equal(draft.metadataJson.columns[0]!.fieldType, logical);
    assert.equal(physical.columns[0]!.fieldType, storage);
  });

  test(`draft ${logical} versus metadata ${storage} remains an unresolved logical alias`, async () => {
    const { client, physical, state, draft } = fixture();
    draft.metadataJson.columns[0]!.fieldType = logical;
    state['/res/meta/columns/meta'] = [{ ...col, tableId: 'meta', fieldType: storage }];
    physical.columns[0]!.fieldType = storage;
    const result = await readDatabaseLayerComparison(client, target);
    assert.equal(result.status, 'incomplete');
    assert.ok(
      result.unresolved.some((row) => row.pair === 'draft:metadata' && row.field === 'fieldType'),
    );
    assert.ok(
      !result.differences.some((row) => row.pair === 'draft:metadata' && row.field === 'fieldType'),
    );
  });
}

test('all 18 H2 JDBC type observations remain evidence without false logical type differences', async () => {
  // FieldType.mapToFieldType preserves the unrecognized binary type and misclassifies CLOB as string.
  // These are independent verification facts, not the normalized structure/publication projection.
  const nativeTypes = {
    identity: ['long', 'BIGINT'],
    string: ['string', 'CHARACTER VARYING'],
    integer: ['integer', 'INTEGER'],
    decimal: ['decimal', 'DECIMAL'],
    float: ['double', 'DOUBLE PRECISION'],
    money: ['decimal', 'DECIMAL'],
    double: ['double', 'DOUBLE PRECISION'],
    long: ['long', 'BIGINT'],
    boolean: ['string', 'CHARACTER'],
    date: ['date', 'DATE'],
    datetime: ['timestamp', 'TIMESTAMP'],
    timestamp: ['timestamp', 'TIMESTAMP'],
    fileId: ['string', 'CHARACTER VARYING'],
    enum: ['string', 'CHARACTER VARYING'],
    text: ['string', 'CHARACTER LARGE OBJECT'],
    bytes: ['BINARY LARGE OBJECT', 'BINARY LARGE OBJECT'],
    file: ['BINARY LARGE OBJECT', 'BINARY LARGE OBJECT'],
    object: ['string', 'CHARACTER LARGE OBJECT'],
  } as const;
  assert.equal(Object.keys(nativeTypes).length, 18);
  for (const logical of DATABASE_FIELD_TYPES) {
    const { client, physical, state, draft } = fixture();
    const [fieldType, columnType] = nativeTypes[logical];
    draft.metadataJson.columns[0]!.fieldType = logical;
    state['/res/meta/columns/meta'] = [{ ...draft.metadataJson.columns[0], tableId: 'meta' }];
    Object.assign(physical.columns[0]!, { fieldType, columnType });
    const result = await readDatabaseLayerComparison(client, target);
    assert.ok(
      !result.differences.some(
        (row) => row.pair === 'metadata:physical' && row.field === 'fieldType',
      ),
      `${logical} versus native ${fieldType}`,
    );
    if (logical !== fieldType) {
      assert.ok(
        result.unresolved.some(
          (row) => row.pair === 'metadata:physical' && row.field === 'fieldType',
        ),
        `${logical} storage mapping is not proven`,
      );
      assert.equal(result.status, 'incomplete');
    }
    assert.equal(result.completionEvidence, false);
    assert.equal(draft.metadataJson.columns[0]!.fieldType, logical);
    assert.equal(physical.columns[0]!.fieldType, fieldType);
    assert.equal((physical.columns[0] as Record<string, unknown>).columnType, columnType);
  }
});

test('actual integer/long and distinct semantic type changes remain explicit differences', async () => {
  for (const [left, right, pair] of [
    ['integer', 'long', 'draft:metadata'],
    ['integer', 'long', 'metadata:physical'],
    ['money', 'fileId', 'draft:metadata'],
  ] as const) {
    const { client, physical, state, draft } = fixture();
    draft.metadataJson.columns[0]!.fieldType = left;
    state['/res/meta/columns/meta'] = [
      { ...col, tableId: 'meta', fieldType: pair === 'draft:metadata' ? right : left },
    ];
    physical.columns[0]!.fieldType = right;
    const result = await readDatabaseLayerComparison(client, target);
    assert.ok(
      result.differences.some(
        (row) =>
          row.pair === pair &&
          row.field === 'fieldType' &&
          row.left === left &&
          row.right === right,
      ),
    );
    assert.ok(!result.unresolved.some((row) => row.pair === pair && row.field === 'fieldType'));
  }
});

test('missing native length and scale cannot become inferred zero values', async () => {
  const { client, physical } = fixture();
  delete (physical.columns[0] as Record<string, unknown>).maxLength;
  delete (physical.columns[0] as Record<string, unknown>).scale;
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.status, 'incomplete');
  assert.equal(result.completionEvidence, false);
  assert.deepEqual(
    result.unresolved
      .filter((row) => ['maxLength', 'scale'].includes(row.field))
      .map((row) => row.field),
    ['maxLength', 'scale'],
  );
  assert.equal(result.coverage[1]?.leftColumns, 1);
  assert.equal(result.coverage[1]?.rightColumns, 1);
});

test('logical relation alignment never establishes an actual foreign key', async () => {
  const { client, state, physical } = fixture();
  state['/res/meta/relations/meta'] = [
    {
      relationId: 'logical',
      parentTableId: 'meta',
      childTableId: 'other',
      relationDetail: { id: 'ownerId' },
    },
  ];
  const result = await readDatabaseLayerComparison(client, target);
  assert.equal(result.completionEvidence, false);
  assert.equal(result.layers[1]?.relationCount, 1);
  assert.deepEqual(physical.importedKeys, []);
  assert.ok(
    result.unverified.some((row) =>
      row.includes('metadata relations are not physical foreign keys'),
    ),
  );
});
