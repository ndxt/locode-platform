import { resourceWriteStateResponse } from './resourceWriteState.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodePartialWriteError } from '../src/partialWrite.js';

const columns = [{ columnName: 'ID', fieldType: 'long', mandatory: true }];
const draft = {
  tableId: 'draft-1',
  serviceId: 'db',
  tableName: 'EXAMPLE',
  metadataJson: { columns, indexes: [{ indexName: 'pk' }] },
};

function fixture(readback: unknown, stringMetadata = false) {
  let reads = 0;
  const writes: unknown[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      let data: unknown = [];
      if (path.endsWith('/app/info/app')) data = { generation: '7', applicationId: 'app' };
      else if (path.endsWith('/app/info/resources/services/app')) data = [{ serviceId: 'db' }];
      else if (path.endsWith('/res/table/draft-1')) {
        data =
          ++reads === 1
            ? {
                ...draft,
                metadataJson: stringMetadata
                  ? JSON.stringify(draft.metadataJson)
                  : draft.metadataJson,
              }
            : readback;
      } else if (path.endsWith('/res/table') && init?.method === 'PUT') {
        writes.push(JSON.parse(String(init.body)));
        data = { saved: true };
      }
      return Response.json({ code: 0, data });
    },
  });
  return { service, writes };
}

for (const [label, readback] of Object.entries({
  null: null,
  array: [],
  missingColumns: { ...draft, metadataJson: {} },
  malformedColumn: { ...draft, metadataJson: { columns: [null] } },
  wrongIdentity: { ...draft, tableId: 'another' },
  wrongResource: { ...draft, serviceId: 'another' },
  wrongTable: { ...draft, tableName: 'another' },
  missingColumn: { ...draft, metadataJson: { columns: [] } },
  staleColumn: { ...draft, metadataJson: { columns: [{ ...columns[0], mandatory: false }] } },
})) {
  test(`draft save rejects ${label} readback without replaying the write`, async () => {
    const { service, writes } = fixture(readback);
    await service.readDatabaseContext({ resourceId: 'db' });
    await assert.rejects(
      service.saveDatabaseDraftTableColumns({
        expectedFingerprint: 'baseline-1',
        resourceId: 'db',
        tableId: 'draft-1',
        columns,
        confirmWrite: true,
      }),
      (error: unknown) => {
        assert.ok(error instanceof LocodePartialWriteError);
        assert.equal(error.details.completedCount, 1);
        assert.equal((error.details.result as { draftTable?: unknown }).draftTable, undefined);
        assert.match(error.message, /readback/i);
        return true;
      },
    );
    assert.equal(writes.length, 1);
  });
}

test('draft save preserves encoded metadata and accepts reordered object keys from independent readback', async () => {
  const actual = {
    ...draft,
    metadataJson: {
      ...draft.metadataJson,
      columns: [{ mandatory: true, fieldType: 'long', columnName: 'ID', extra: 'backend' }],
    },
  };
  const { service, writes } = fixture(actual, true);
  await service.readDatabaseContext({ resourceId: 'db' });
  const result = await service.saveDatabaseDraftTableColumns({
    expectedFingerprint: 'baseline-1',
    resourceId: 'db',
    tableId: 'draft-1',
    columns,
    confirmWrite: true,
  });
  assert.deepEqual(result.draftTable, actual);
  assert.deepEqual((writes[0] as typeof draft).metadataJson.indexes, draft.metadataJson.indexes);
});

test('a fresh save-time read cannot replace the Agent editing baseline fingerprint', async () => {
  const latest = {
    ...draft,
    draftFingerprint: 'new-baseline',
    metadataJson: { columns: [...columns, { columnName: 'OTHER_EDIT', fieldType: 'string' }] },
  };
  const writes: Record<string, unknown>[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/res/table') && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        writes.push(body);
        assert.equal(body.expectedFingerprint, 'editing-baseline');
        return Response.json({
          code: 702,
          message: 'Shared draft changed; review the latest draft.',
        });
      }
      const data = path.endsWith('/app/info/app')
        ? { generation: '7', applicationId: 'app' }
        : path.endsWith('/app/info/resources/services/app')
          ? [{ serviceId: 'db' }]
          : path.endsWith('/res/table/draft-1')
            ? latest
            : [];
      return Response.json({ code: 0, data });
    },
  });
  await service.readDatabaseContext({ resourceId: 'db' });
  await assert.rejects(
    service.saveDatabaseDraftTableColumns({
      resourceId: 'db',
      tableId: 'draft-1',
      expectedFingerprint: 'editing-baseline',
      columns,
      confirmWrite: true,
    }),
    /Shared draft changed/,
  );
  assert.equal(writes.length, 1, 'A rejected save is not replayed with the fresh fingerprint');
  assert.equal(latest.metadataJson.columns[1]?.columnName, 'OTHER_EDIT');
});

test('draft save without an editing fingerprint does not submit a write', async () => {
  const { service, writes } = fixture(draft);
  await service.readDatabaseContext({ resourceId: 'db' });
  await assert.rejects(
    service.saveDatabaseDraftTableColumns({
      resourceId: 'db',
      tableId: 'draft-1',
      expectedFingerprint: '',
      columns,
      confirmWrite: true,
    }),
    /expectedFingerprint is required/,
  );
  assert.equal(writes.length, 0);
});

test('draft replacement rejects list before writing even when bypassing the tool schema', async () => {
  const { service, writes } = fixture(draft);
  await service.readDatabaseContext({ resourceId: 'db' });
  await assert.rejects(
    service.saveDatabaseDraftTableColumns({
      resourceId: 'db',
      tableId: 'draft-1',
      expectedFingerprint: 'baseline-1',
      columns: [{ columnName: 'ITEMS', fieldType: 'list' }],
      confirmWrite: true,
    }),
    /supported common database type/,
  );
  assert.equal(writes.length, 0);
});

for (const operation of ['create', 'save'] as const) {
  test(`identity ${operation} normalizes intrinsic non-null before independent readback without forcing a primary key`, async () => {
    let stored: Record<string, unknown> = structuredClone(draft);
    const writes: Record<string, unknown>[] = [];
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app',
      baseUrl: 'https://example.test',
      fetchImpl: async (url, init) => {
        const resourceState = resourceWriteStateResponse(url, 'app');
        if (resourceState) return resourceState;
        const path = new URL(String(url)).pathname;
        let data: unknown = [];
        if (path.endsWith('/app/info/app')) data = { generation: '7', applicationId: 'app' };
        else if (path.endsWith('/app/info/resources/services/app')) data = [{ serviceId: 'db' }];
        else if (path.endsWith('/res/table/draft-1')) data = stored;
        else if (path.endsWith('/res/table') && ['POST', 'PUT'].includes(init?.method ?? '')) {
          const body = JSON.parse(String(init?.body));
          writes.push(body);
          stored = {
            ...body,
            tableId: 'draft-1',
            metadataJson: {
              ...body.metadataJson,
              columns: body.metadataJson.columns.map((column: Record<string, unknown>) =>
                column.fieldType === 'identity' ? { ...column, mandatory: true } : column,
              ),
            },
          };
          data = stored;
        }
        return Response.json({ code: 0, data });
      },
    });
    await service.readDatabaseContext({ resourceId: 'db' });
    const input = {
      resourceId: 'db',
      tableId: 'draft-1',
      tableName: 'EXAMPLE',
      tableLabelName: 'Identity example',
      expectedFingerprint: 'opened',
      columns: [
        { columnName: 'SEQUENCE', fieldType: 'identity', mandatory: false, primaryKey: false },
        { columnName: 'CODE', fieldType: 'string', mandatory: false, primaryKey: false },
      ],
      confirmWrite: true,
    };
    const result =
      operation === 'create'
        ? await service.createDatabaseDraftTable(input)
        : await service.saveDatabaseDraftTableColumns(input);
    assert.equal(writes.length, 1);
    const definition = writes[0]!.metadataJson as { columns: Record<string, unknown>[] };
    assert.equal(definition.columns[0]!.mandatory, true);
    assert.equal(definition.columns[0]!.primaryKey, false);
    assert.equal(definition.columns[1]!.mandatory, false);
    assert.deepEqual(result.draftTable, stored);
  });
}
