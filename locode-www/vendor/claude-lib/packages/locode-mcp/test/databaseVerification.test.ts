import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_DB_READ_CONTEXT_TOOL_NAME } from '../src/toolDefinitions.js';
import {
  databaseVerificationTarget,
  parseDatabaseVerificationTarget,
} from '../src/databaseVerification.js';
import { verifyBatchTargets, type BatchProgress } from '../../core/src/runtime/batchProgress.js';

const column = { columnName: 'ID', fieldType: 'long', mandatory: true, primaryKey: true };
const meta = { tableId: 'meta-1', serviceId: 'db', tableName: 'EXAMPLE' };
const draft = { ...meta, tableId: 'draft-1', metadataJson: { columns: [column] } };
const relation = {
  relationId: 'rel-1',
  parentTableId: 'meta-1',
  childTableId: 'other',
  relationDetail: { ID: 'OWNER_ID' },
};
const physical = {
  tableName: 'EXAMPLE',
  requestedTableName: 'EXAMPLE',
  unquotedIdentifierCase: 'upper',
  identityResolution: 'exact',
  source: 'jdbc-verification',
  columns: [column],
  primaryKeys: [{ columnName: 'ID', name: 'PK_EXAMPLE', sequence: 1 }],
  indexes: [],
  importedKeys: [],
  exportedKeys: [],
  unverified: ['check constraints, triggers and runtime behavior'],
};

function fixture(overrides: Record<string, unknown | ((page: number) => unknown)> = {}) {
  const requests: { path: string; page: number; method: string }[] = [];
  const state = {
    '/app/info/app': { generation: '7', applicationId: 'app' },
    '/app/info/resources/services/app': [{ serviceId: 'db' }],
    '/res/meta/table/meta-1': meta,
    '/res/table/draft-1': draft,
    '/res/meta/columns/meta-1': [{ tableId: 'meta-1', ...column }],
    '/res/meta/relations/meta-1': [relation],
    '/res/meta/database/db/EXAMPLE/verification': physical,
    ...overrides,
  } as Record<string, unknown | ((page: number) => unknown)>;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      const path = parsed.pathname.replace(/^\/apis\/locode/, '');
      const page = Number(parsed.searchParams.get('pageNo')) || 1;
      requests.push({ path, page, method: init?.method ?? 'GET' });
      if (!(path in state)) throw new Error(`Unexpected request ${path}`);
      const value = state[path];
      const data = typeof value === 'function' ? value(page) : value;
      return Response.json({ code: 0, data });
    },
  });
  return { service, requests, state };
}

for (const layer of ['draft', 'metadata', 'physical'] as const) {
  test(`${layer} reads native source and exposes separate, stable verification identity`, async () => {
    const { service, requests } = fixture();
    const tableId = layer === 'draft' ? 'draft-1' : 'meta-1';
    const result = (await executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, {
      resourceId: 'db',
      tableId,
      verificationLayer: layer,
    })) as Awaited<ReturnType<typeof service.readDatabaseVerification>>;
    assert.deepEqual(result.columns, [column]);
    assert.equal(result.target, `locode-db://${layer}/db/${tableId}`);
    assert.deepEqual(result.relations, layer === 'metadata' ? [relation] : undefined);
    assert.ok(result.unverified.length > 0);
    assert.ok(requests.every((request) => request.method === 'GET'));
    assert.ok(!requests.some((request) => request.path.includes('/res/data/')));
  });
}

for (const [label, overrides] of Object.entries({
  wrongResource: { '/res/meta/table/meta-1': { ...meta, serviceId: 'different' } },
  wrongIdentity: { '/res/meta/table/meta-1': { ...meta, tableId: 'other' } },
  malformedColumns: { '/res/meta/columns/meta-1': null },
  truncatedColumns: {
    '/res/meta/columns/meta-1': {
      objList: [{ tableId: 'meta-1', ...column }],
      pageDesc: { totalRows: 2 },
    },
  },
  duplicateColumns: {
    '/res/meta/columns/meta-1': [
      { tableId: 'meta-1', ...column },
      { tableId: 'meta-1', ...column },
    ],
  },
  wrongColumnOwner: { '/res/meta/columns/meta-1': [{ tableId: 'other', ...column }] },
  absentType: { '/res/meta/columns/meta-1': [{ tableId: 'meta-1', columnName: 'ID' }] },
  missingRelations: { '/res/meta/relations/meta-1': {} },
  invalidMapping: { '/res/meta/relations/meta-1': [{ ...relation, relationDetail: '{}' }] },
})) {
  test(`native metadata rejects ${label} rather than reporting empty or partial success`, async () => {
    const { service } = fixture(overrides);
    await assert.rejects(
      service.readDatabaseVerification({ resourceId: 'db', tableId: 'meta-1', layer: 'metadata' }),
      /readback|truncated|duplicate|different table|missing|mapping/,
    );
  });
}

test('native metadata reads the full field denominator beyond one page and ignores volatile audit fields', async () => {
  const all = Array.from({ length: 501 }, (_, i) => ({
    tableId: 'meta-1',
    columnName: `FIELD_${String(i).padStart(3, '0')}`,
    fieldType: 'S',
    lastUpdator: 'excluded',
  }));
  const { service, requests } = fixture({
    '/res/meta/columns/meta-1': (page: number) => ({
      objList: all.slice((page - 1) * 500, page * 500),
      pageDesc: { totalRows: 501 },
    }),
  });
  const result = await service.readDatabaseVerification({
    resourceId: 'db',
    tableId: 'meta-1',
    layer: 'metadata',
  });
  assert.equal(result.columns.length, 501);
  assert.deepEqual(
    requests.filter((r) => r.path.includes('/columns/')).map((r) => r.page),
    [1, 2],
  );
  assert.equal(result.columns[0]?.lastUpdator, undefined);
});

test('an overlapping next page cannot satisfy the full denominator', async () => {
  const page = Array.from({ length: 500 }, (_, i) => ({
    tableId: 'meta-1',
    columnName: String(i),
    fieldType: 'S',
  }));
  const { service } = fixture({
    '/res/meta/columns/meta-1': { objList: page, pageDesc: { totalRows: 1000 } },
  });
  await assert.rejects(
    service.readDatabaseVerification({ resourceId: 'db', tableId: 'meta-1', layer: 'metadata' }),
    /duplicate/,
  );
});

test('physical placeholder, legacy projection or incomplete constraints cannot prove DDL succeeded', async () => {
  for (const value of [
    null,
    { tableName: 'EXAMPLE', tableType: 'Z', columns: [column] },
    { tableName: 'EXAMPLE' },
    { ...physical, source: undefined },
    { ...physical, importedKeys: undefined },
    { ...physical, exportedKeys: {} },
    { ...physical, primaryKeys: null },
    { ...physical, unverified: null },
    { ...physical, requestedTableName: 'OTHER' },
    { ...physical, identityResolution: undefined },
    { ...physical, unquotedIdentifierCase: 'unknown' },
  ]) {
    const { service } = fixture({ '/res/meta/database/db/EXAMPLE/verification': value });
    await assert.rejects(
      service.readDatabaseVerification({ resourceId: 'db', tableId: 'meta-1', layer: 'physical' }),
    );
  }
});

test('physical identity permits only a driver-declared case fold and preserves the actual name', async () => {
  const values = [
    { requested: 'example', actual: 'EXAMPLE', rule: 'upper', valid: true },
    { requested: 'EXAMPLE', actual: 'example', rule: 'lower', valid: true },
    { requested: 'example', actual: 'EXAMPLE', rule: 'preserved', valid: false },
    { requested: 'example', actual: 'OTHER', rule: 'upper', valid: false },
    { requested: 'example', actual: 'Example', rule: 'upper', valid: false },
  ];
  for (const value of values) {
    const { service } = fixture({
      '/res/meta/table/meta-1': { ...meta, tableName: value.requested },
      [`/res/meta/database/db/${value.requested}/verification`]: {
        ...physical,
        requestedTableName: value.requested,
        tableName: value.actual,
        identityResolution: 'unquoted-case-fold',
        unquotedIdentifierCase: value.rule,
      },
    });
    const result = service.readDatabaseVerification({
      resourceId: 'db',
      tableId: 'meta-1',
      layer: 'physical',
    });
    if (!value.valid) {
      await assert.rejects(result, /identity/);
      continue;
    }
    const snapshot = await result;
    assert.equal(snapshot.tableName, value.requested);
    assert.equal(snapshot.physicalIdentity?.tableName, value.actual);
    assert.equal(snapshot.physicalIdentity?.unquotedIdentifierCase, value.rule);
  }
});

test('physical evidence preserves default expressions and all constraint rows, and requires full checks', async () => {
  const completeColumn = {
    ...column,
    defaultDefinition: { present: true, expression: '0' },
    jdbcType: 4,
  };
  const expected = {
    ...physical,
    columns: [completeColumn],
    indexes: [{ name: 'IX', columnName: 'ID', unique: true, sequence: 1, direction: 'A' }],
  };
  const { service } = fixture({ '/res/meta/database/db/EXAMPLE/verification': expected });
  const verifier = createLocodeArtifactRuntimeTools(service).find(
    (tool) => tool.name === LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  )!.taskVerification!;
  const services = { abortSignal: new AbortController().signal } as never;
  const path = 'locode-db://physical/db/meta-1';
  const partial = await verifier.read(path, services, [
    { pointer: '/columns', equals: [completeColumn] },
  ]);
  assert.equal(partial.valid, false);
  assert.match(partial.details?.join(' ') ?? '', /complete intended \/indexes/);
  const checks = ['columns', 'primaryKeys', 'indexes', 'importedKeys', 'exportedKeys'].map(
    (key) => ({
      pointer: `/${key}`,
      equals: expected[key as keyof typeof expected],
    }),
  );
  const result = await verifier.read(path, services, checks);
  assert.equal(result.valid, true);
  assert.deepEqual((result.actual as { columns: unknown[] }).columns, [completeColumn]);
  assert.deepEqual((result.actual as { indexes: unknown[] }).indexes, expected.indexes);
  assert.match(result.details?.join(' ') ?? '', /Unverified: check constraints/);
});

test('invalid resource targets and invalid verification inputs fail before IO', async () => {
  const target = { layer: 'metadata' as const, resourceId: 'db A', tableId: 'Case/Id' };
  assert.deepEqual(parseDatabaseVerificationTarget(databaseVerificationTarget(target)), target);
  for (const path of [
    'locode-db://metadata/db/a/b',
    'locode-db://metadata/db/%ZZ',
    'locode-db://physical/db/',
  ])
    assert.throws(() => parseDatabaseVerificationTarget(path));
  const { service, requests } = fixture();
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, {
      verificationLayer: 'metadata',
      tableName: 'EXAMPLE',
    }),
  );
  assert.equal(requests.length, 0);
  for (const input of [
    { compareLayers: true, resourceId: 'db', tableId: 'meta-1' },
    {
      compareLayers: true,
      resourceId: 'db',
      tableId: 'meta-1',
      draftTableId: 'draft-1',
      verificationLayer: 'metadata',
    },
    { draftTableId: 'draft-1' },
    { compareLayers: 'true' },
  ])
    await assert.rejects(
      executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, input),
    );
  assert.equal(requests.length, 0);
});

test('read_context layer comparison follows the existing resource permission path', async () => {
  const { service, requests } = fixture();
  const result = (await executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, {
    compareLayers: true,
    resourceId: 'db',
    tableId: 'meta-1',
    draftTableId: 'draft-1',
  })) as { layers: unknown[]; completionEvidence: boolean };
  assert.equal(result.layers.length, 3);
  assert.equal(result.completionEvidence, false);
  assert.ok(requests.some((r) => r.path === '/app/info/resources/services/app'));
  assert.ok(requests.every((r) => r.method === 'GET'));
});

test('cancellation between native metadata pages prevents further reads', async () => {
  const controller = new AbortController();
  const { service, requests } = fixture({
    '/res/meta/columns/meta-1': () => {
      controller.abort();
      return Array.from({ length: 500 }, (_, i) => ({
        tableId: 'meta-1',
        columnName: String(i),
        fieldType: 'S',
      }));
    },
  });
  await assert.rejects(
    service.readDatabaseVerification(
      { resourceId: 'db', tableId: 'meta-1', layer: 'metadata' },
      controller.signal,
    ),
    (error: unknown) => error instanceof Error && error.name === 'AbortError',
  );
  assert.equal(requests.filter((r) => r.path.includes('/columns/')).length, 1);
  assert.equal(requests.filter((r) => r.path.includes('/relations/')).length, 0);
});

test('batch verifier requires complete intended columns and relations, preserves native identity and invalidates changed structure', async () => {
  const { service, state } = fixture();
  const tools = createLocodeArtifactRuntimeTools(service);
  const path = 'locode-db://metadata/db/meta-1';
  const batch: BatchProgress = {
    id: 'db',
    objective: 'DB',
    scopes: [{ id: 'db', objective: 'DB', targets: [path] }],
    items: [
      {
        path,
        status: 'in_progress',
        reviewed: true,
        checks: [{ pointer: '/tableId', equals: 'meta-1' }],
      },
    ],
  };
  const services = {
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async () => {
        throw new Error('Native resource must not resolve as a workspace path');
      },
    },
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
  } as never;
  await verifyBatchTargets(batch, tools, services, { requestedPaths: [path] });
  assert.equal(batch.items[0]?.status, 'in_progress');
  assert.match(batch.items[0]?.verification?.details.join(' ') ?? '', /complete intended/);
  batch.items[0]!.checks.push(
    { pointer: '/columns', equals: [column] },
    { pointer: '/relations', equals: [relation] },
    { pointer: '/tableProperties', equals: {} },
  );
  await verifyBatchTargets(batch, tools, services, { requestedPaths: [path] });
  assert.equal(batch.items[0]?.status, 'completed');
  const prior = batch.items[0]?.verification?.fingerprint;
  state['/res/meta/columns/meta-1'] = [{ tableId: 'meta-1', ...column, mandatory: false }];
  await verifyBatchTargets(batch, tools, services, { requestedPaths: [path] });
  assert.equal(batch.items[0]?.status, 'in_progress');
  assert.notEqual(batch.items[0]?.verification?.fingerprint, prior);
  assert.equal(batch.items[0]?.lastSuccessfulVerification?.fingerprint, prior);
  assert.equal(batch.items[0]?.verification?.checksPassed, false);
});

test('table behavior participates in mandatory checks and fresh readback instead of a field-only completion', async () => {
  const { service, state } = fixture({
    '/res/meta/table/meta-1': { ...meta, checkVersionField: 'id' },
  });
  const verifier = createLocodeArtifactRuntimeTools(service).find(
    (tool) => tool.name === LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  )!.taskVerification!;
  const context = { abortSignal: new AbortController().signal } as never;
  const fields = [
    { pointer: '/columns', equals: [column] },
    { pointer: '/relations', equals: [relation] },
  ];
  const missing = await verifier.read('locode-db://metadata/db/meta-1', context, fields);
  assert.equal(missing.valid, false);
  assert.match(missing.details?.join(' ') ?? '', /tableProperties/);
  const intended = { checkVersionField: 'id' };
  const complete = [...fields, { pointer: '/tableProperties', equals: intended }];
  const read = await verifier.read('locode-db://metadata/db/meta-1', context, complete);
  assert.equal(read.valid, true);
  assert.deepEqual(read.identity, {
    applicationId: 'app',
    generation: '7',
    resourceId: 'db',
    tableId: 'meta-1',
    layer: 'metadata',
  });
  assert.deepEqual((read.actual as { tableProperties: unknown }).tableProperties, intended);
  state['/res/meta/table/meta-1'] = { ...meta, checkVersionField: null };
  const changed = await verifier.read('locode-db://metadata/db/meta-1', context, complete);
  assert.notDeepEqual(changed.actual, read.actual);
  assert.deepEqual((changed.actual as { tableProperties: unknown }).tableProperties, {
    checkVersionField: null,
  });
});
