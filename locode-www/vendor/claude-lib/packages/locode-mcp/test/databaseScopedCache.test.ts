import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeDatabaseService, type LocodeDatabaseSessionState } from '../src/databaseService.js';

const json = (data: unknown) => Response.json({ code: 0, data });

function fixture() {
  let label = 'Before sync';
  let columnReads = 0;
  let writes = 0;
  let loseAcknowledgment = false;
  let deferColumns = false;
  let releaseColumns: (() => void) | undefined;
  let columnsStarted: (() => void) | undefined;
  const waitingForColumns = new Promise<void>((resolve) => (columnsStarted = resolve));
  const document = {
    id: 'api-list',
    name: 'List',
    type: 'api-gateway',
    meta: { routeUrl: '/items', taskType: 'G' },
    nodes: [
      { id: 'start', kind: 'start', config: {} },
      { id: 'query', kind: 'query', config: { tableId: 'meta-item', queryType: 'list' } },
      {
        id: 'end',
        kind: 'end',
        config: { resultType: 'data', returnData: { __type__: 'variable', value: 'query' } },
      },
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'query' },
      { id: 'e2', source: 'query', target: 'end' },
    ],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/app/info/app')) return json({ applicationId: 'app', generation: '7' });
    if (path.endsWith('/app/info/resources/services/app'))
      return json({ objList: [{ serviceId: 'db', serviceName: 'Database', asDefault: 'T' }] });
    if (path.endsWith('/res/service/db/write-state'))
      return json({ serviceId: 'db', expectedGenerations: { app: '7' } });
    if (path.endsWith('/res/meta/tables/db'))
      return json({ objList: [{ tableId: 'meta-item', tableName: 'ITEM' }] });
    if (path.endsWith('/res/meta/table/meta-item'))
      return json({ tableId: 'meta-item', tableName: 'ITEM', relations: null, parents: null });
    if (path.endsWith('/res/meta/columns/meta-item')) {
      columnReads++;
      const response = json({
        objList: [
          {
            columnName: 'ITEM_ID',
            propertyName: 'itemId',
            fieldType: 'varchar',
            fieldLabelName: label,
          },
        ],
      });
      if (deferColumns) {
        deferColumns = false;
        columnsStarted!();
        await new Promise<void>((resolve) => (releaseColumns = resolve));
      }
      return response;
    }
    if (path.endsWith('/res/meta/syncTables') && init?.method === 'POST') {
      writes++;
      label = 'After sync';
      if (loseAcknowledgment) throw new TypeError('fetch failed');
      return json({
        databaseId: 'db',
        tables: [
          {
            tableName: 'ITEM',
            metadataTableId: 'meta-item',
            syncStatus: 'synced',
            physical: { tableName: 'ITEM' },
            metadata: { tableId: 'meta-item', tableName: 'ITEM' },
          },
        ],
      });
    }
    if (path.endsWith('/snapshot'))
      return json({
        mode: 'v2',
        generation: '7',
        revision: '1',
        fileTree: { version: 1, applicationId: 'app', nodes: [], tombstones: [] },
      });
    if (path.endsWith('/dde/info/draft/api-list'))
      return json({
        agentInputSchema: { type: 'object', properties: {} },
        draft: {
          optApiId: 'api-list',
          applicationId: 'app',
          optName: 'List',
          moduleId: 'business',
          taskType: 'G',
          schemaProps: { gatewayEditorDocument: document },
        },
      });
    throw new Error(`Unexpected fixture request: ${path}`);
  };
  return {
    fetchImpl,
    waitingForColumns,
    deferNextColumns: () => (deferColumns = true),
    releaseColumns: () => releaseColumns!(),
    loseAcknowledgment: () => (loseAcknowledgment = true),
    columnReads: () => columnReads,
    writes: () => writes,
  };
}

for (const unknown of [false, true]) {
  test(`an original SDK instance invalidates cached API metadata after a scoped ${unknown ? 'unknown' : 'confirmed'} DB write`, async () => {
    const f = fixture();
    const service = new LocodeArtifactService({
      applicationId: 'app',
      projectGeneration: '7',
      baseUrl: 'https://fixture.invalid',
      fetchImpl: f.fetchImpl,
    });
    const before = await service.readApiContractContext({ fileId: 'api-list' });
    assert.match(JSON.stringify(before.responseSchema), /Before sync/);
    assert.deepEqual(
      (await service.readApiContractContext({ fileId: 'api-list' })).responseSchema,
      before.responseSchema,
    );
    assert.equal(f.columnReads(), 1, 'unchanged SDK reads retain their instance-local cache');
    const writer = service.withRequestSignal(new AbortController().signal);
    const input = { resourceId: 'db', tableNames: ['ITEM'] };
    await writer.syncDatabaseMetadata(input);
    if (unknown) f.loseAcknowledgment();
    const write = writer.syncDatabaseMetadata({ ...input, confirmWrite: true });
    if (unknown) await assert.rejects(write, /fetch failed/);
    else assert.equal((await write).confirmed, true);
    const after = await service.readApiContractContext({ fileId: 'api-list' });
    assert.match(JSON.stringify(after.responseSchema), /After sync/);
    assert.doesNotMatch(JSON.stringify(after.responseSchema), /Before sync/);
    assert.equal(f.columnReads(), 2);
    assert.equal(f.writes(), 1, 'an unknown write is never replayed to refresh the cache');
  });
}

test('a metadata epoch change rejects the old pending read and keeps the newer local cache without auto reread', async () => {
  const f = fixture();
  const state: LocodeDatabaseSessionState = {
    resourceGenerations: new Map(),
    resourceGenerationChanged: false,
    metadataEpoch: 0,
  };
  const client = new LocodeBackendClient({
    baseUrl: 'https://fixture.invalid',
    fetchImpl: f.fetchImpl,
  });
  const database = (signal: AbortSignal) =>
    new LocodeDatabaseService(
      {
        applicationId: 'app',
        client: client.withRequestSignal(signal),
        expectedGeneration: () => '7',
        getApplicationInfo: async () => ({ applicationId: 'app', raw: {} }),
      },
      state,
    );
  const reader = database(new AbortController().signal);
  const writer = database(new AbortController().signal);
  const target = { resourceId: 'db', tableId: 'meta-item' };
  f.deferNextColumns();
  const old = reader.findMetadataTableContext(target);
  const rejectedOld = assert.rejects(old, /METADATA_CONTEXT_CHANGED/);
  await f.waitingForColumns;
  const input = { resourceId: 'db', tableNames: ['ITEM'] };
  await writer.syncMetadata(input);
  await writer.syncMetadata({ ...input, confirmWrite: true });
  const currentPending = reader.findMetadataTableContext(target);
  f.releaseColumns();
  await rejectedOld;
  const current = await currentPending;
  assert.equal(current?.columns[0]?.fieldLabelName, 'After sync');
  assert.equal(
    (await reader.findMetadataTableContext(target))?.columns[0]?.fieldLabelName,
    'After sync',
  );
  assert.equal(
    f.columnReads(),
    2,
    'stale completion must not evict current content or retry itself',
  );
  assert.equal(f.writes(), 1);
});

test('metadata lookup promises remain local to their invocation cancellation signal', async () => {
  const f = fixture();
  const state: LocodeDatabaseSessionState = {
    resourceGenerations: new Map(),
    resourceGenerationChanged: false,
    metadataEpoch: 0,
  };
  const client = new LocodeBackendClient({
    baseUrl: 'https://fixture.invalid',
    fetchImpl: f.fetchImpl,
  });
  const database = (signal: AbortSignal) =>
    new LocodeDatabaseService(
      {
        applicationId: 'app',
        client: client.withRequestSignal(signal),
        expectedGeneration: () => '7',
        getApplicationInfo: async () => ({ applicationId: 'app', raw: {} }),
      },
      state,
    );
  const owner = new AbortController();
  const reader = database(owner.signal);
  f.deferNextColumns();
  const pending = reader.findMetadataTableContext({ resourceId: 'db', tableId: 'meta-item' });
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await f.waitingForColumns;
  const independent = await database(new AbortController().signal).findMetadataTableContext({
    resourceId: 'db',
    tableId: 'meta-item',
  });
  owner.abort(new DOMException('Only this lookup stopped', 'AbortError'));
  await rejected;
  f.releaseColumns();
  assert.equal(independent?.columns[0]?.fieldLabelName, 'Before sync');
  assert.equal(f.columnReads(), 2);
  assert.equal(f.writes(), 0);
});
