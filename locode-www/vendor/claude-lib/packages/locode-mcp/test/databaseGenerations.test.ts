import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';

function fixture(
  options: { rejectNewerPeer?: boolean; secondResource?: boolean; malformed?: unknown } = {},
) {
  let peerGeneration = '3';
  let column: Record<string, unknown> = {
    tableId: 'meta-1',
    columnName: 'ID',
    fieldLabelName: 'Original',
  };
  let draft: Record<string, unknown> = {
    tableId: 'draft-1',
    serviceId: 'db',
    tableName: 'SAMPLE',
    draftFingerprint: 'opened',
    metadataJson: { columns: [{ columnName: 'ID', fieldType: 'string' }] },
  };
  const requests: Array<{
    path: string;
    method: string;
    headers: Headers;
    body: Record<string, any>;
    signal: AbortSignal | null | undefined;
  }> = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method, headers, body, signal: init?.signal });
      let data: unknown = [];
      if (path.endsWith('/app/info/app')) data = { applicationId: 'app', generation: '7' };
      else if (path.endsWith('/app/info/resources/services/app'))
        data = [{ serviceId: 'db' }, ...(options.secondResource ? [{ serviceId: 'db2' }] : [])];
      else if (path.endsWith('/write-state')) {
        const serviceId = path.split('/').at(-2)!;
        data = options.malformed ?? {
          serviceId,
          expectedGenerations: { app: '7', peer: serviceId === 'db2' ? '4' : peerGeneration },
        };
      } else if (path.endsWith('/res/table/draft-1')) data = draft;
      else if (path.endsWith('/res/meta/tables/db'))
        data = [
          { tableId: 'meta-1', tableName: 'SAMPLE' },
          { tableId: 'meta-2', tableName: 'CHILD' },
        ];
      else if (path.endsWith('/res/meta/table/meta-1'))
        data = { tableId: 'meta-1', databaseId: 'db', tableName: 'SAMPLE' };
      else if (path.endsWith('/res/meta/columns/meta-1')) data = [column];
      else if (path.endsWith('/res/table/publish/sql/draft-1'))
        data = { fingerprint: 'reviewed', sql: [], resourceId: 'db', draftTableId: 'draft-1' };
      else if (['POST', 'PUT'].includes(method)) {
        if (!path.endsWith('/revert/preview')) {
          assert.equal(headers.get('X-Project-Generation'), null);
          const generations = JSON.parse(headers.get('X-Project-Generations')!);
          assert.deepEqual(generations, { app: '7', peer: '3' });
          if (options.rejectNewerPeer && generations.peer !== peerGeneration)
            return Response.json(
              { code: 409, message: 'PROJECT_GENERATION_CHANGED: peer project replaced' },
              { status: 409 },
            );
        }
        if (path.endsWith('/res/table')) {
          draft = { ...body, tableId: 'draft-1' };
          data = draft;
        } else if (path.endsWith('/syncTables'))
          data = {
            databaseId: 'db',
            tables: [
              {
                tableName: 'SAMPLE',
                metadataTableId: 'meta-1',
                syncStatus: 'synced',
                physical: { tableName: 'SAMPLE' },
                metadata: { tableId: 'meta-1', tableName: 'SAMPLE' },
              },
            ],
          };
        else if (path.endsWith('/publish/draft-1')) data = { status: 'published' };
        else if (path.endsWith('/column/meta-1/ID')) {
          column = body;
          data = column;
        } else data = { status: 'completed' };
      }
      return Response.json({ code: 0, data });
    },
  });
  return {
    service,
    requests,
    replacePeer: () => {
      peerGeneration = '4';
    },
  };
}

const writes = {
  create: (service: LocodeArtifactService) =>
    service.createDatabaseDraftTable({
      resourceId: 'db',
      tableName: 'SAMPLE',
      tableLabelName: 'Sample',
      columns: [{ columnName: 'ID', fieldType: 'string' }],
      confirmWrite: true,
    }),
  save: (service: LocodeArtifactService) =>
    service.saveDatabaseDraftTableColumns({
      resourceId: 'db',
      tableId: 'draft-1',
      expectedFingerprint: 'opened',
      columns: [{ columnName: 'ID', fieldType: 'string' }],
      confirmWrite: true,
    }),
  publish: (service: LocodeArtifactService) =>
    service.publishDatabaseTable({
      resourceId: 'db',
      tableId: 'draft-1',
      fingerprint: 'reviewed',
      confirmPublish: true,
    }),
  sync: (service: LocodeArtifactService) =>
    service.syncDatabaseMetadata({
      resourceId: 'db',
      tableNames: ['SAMPLE'],
      confirmWrite: true,
    }),
  revert: (service: LocodeArtifactService) =>
    service.revertDatabaseTable({
      resourceId: 'db',
      draftTableId: 'draft-1',
      fingerprint: 'reviewed',
      confirmWrite: true,
    }),
  relation: (service: LocodeArtifactService) =>
    service.saveDatabaseMetadataRelation({
      resourceId: 'db',
      parentTableId: 'meta-1',
      childTableId: 'meta-2',
      relationName: 'Reviewed',
      referenceColumns: [{ parentColumn: 'ID', childColumn: 'PARENT_ID' }],
      confirmWrite: true,
    }),
  columns: (service: LocodeArtifactService) =>
    service.updateDatabaseMetadataColumns({
      resourceId: 'db',
      tableId: 'meta-1',
      updates: [{ columnName: 'ID', fieldLabelName: 'Reviewed' }],
      confirmWrite: true,
    }),
};

for (const [kind, write] of Object.entries(writes)) {
  test(`shared database ${kind} requires a resource baseline before any backend IO`, async () => {
    const f = fixture();
    await assert.rejects(write(f.service), /PROJECT_GENERATION_REQUIRED/);
    assert.equal(f.requests.length, 0);
  });

  test(`shared database ${kind} retains every reviewed project generation without a dispatch refresh`, async () => {
    const f = fixture();
    await f.service.readDatabaseContext({ resourceId: 'db' });
    f.replacePeer();
    await write(f.service);
    const baselines = f.requests.filter((request) => request.path.endsWith('/write-state'));
    assert.equal(baselines.length, 1);
    assert.equal(baselines[0]!.method, 'GET');
    assert.equal(
      f.requests.filter((request) => request.headers.has('X-Project-Generations')).length,
      1,
    );
  });
}

test('a shared peer replacement rejects the frozen map and never reads a newer map to resend', async () => {
  const f = fixture({ rejectNewerPeer: true });
  await f.service.readDatabaseContext({ resourceId: 'db' });
  f.replacePeer();
  await assert.rejects(writes.create(f.service), /PROJECT_GENERATION_CHANGED/);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/write-state')).length, 1);
  assert.equal(f.requests.filter((request) => request.method === 'POST').length, 1);
});

test('separate request scopes retain the reviewed resource baseline without refreshing it for publication', async () => {
  const f = fixture();
  const reader = new AbortController();
  const writer = new AbortController();
  await f.service.withRequestSignal(reader.signal).readDatabaseContext({ resourceId: 'db' });
  reader.abort(new DOMException('Reader completed and stopped', 'AbortError'));
  f.replacePeer();

  await writes.publish(f.service.withRequestSignal(writer.signal));
  const baselines = f.requests.filter((request) => request.path.endsWith('/write-state'));
  assert.equal(baselines.length, 1, 'confirmation must use the reviewed map, not read a newer one');
  const dispatched = f.requests.filter((request) => request.headers.has('X-Project-Generations'));
  assert.equal(dispatched.length, 1);
  assert.deepEqual(JSON.parse(dispatched[0]!.headers.get('X-Project-Generations')!), {
    app: '7',
    peer: '3',
  });
  assert.equal(
    dispatched[0]!.signal?.aborted,
    false,
    'the stopped reader must not cancel the writer',
  );
  writer.abort();
  assert.equal(
    dispatched[0]!.signal?.aborted,
    true,
    'the native write uses its own request signal',
  );
});

test('a resource generation disagreement poisons original, existing and later request scopes without writes', async () => {
  const f = fixture({ secondResource: true });
  const first = f.service.withRequestSignal(new AbortController().signal);
  const second = f.service.withRequestSignal(new AbortController().signal);
  await first.readDatabaseContext({ resourceId: 'db' });
  await assert.rejects(
    second.readDatabaseContext({ resourceId: 'db2' }),
    /PROJECT_GENERATION_CHANGED/,
  );
  assert.equal(f.requests.filter((request) => request.path.endsWith('/write-state')).length, 2);

  const before = f.requests.length;
  for (const service of [
    f.service,
    first,
    second,
    f.service.withRequestSignal(new AbortController().signal),
  ]) {
    await assert.rejects(writes.create(service), /PROJECT_GENERATION_CHANGED/);
    assert.equal(
      f.requests.length,
      before,
      'poisoned scopes must reject before additional native IO',
    );
  }
  assert.equal(f.requests.filter((request) => request.method !== 'GET').length, 0);
});

test('inconsistent shared baselines close every later resource write in the session', async () => {
  const f = fixture({ secondResource: true });
  await f.service.listDatabaseResources();
  await f.service.readDatabaseContext({ resourceId: 'db' });
  await assert.rejects(
    f.service.readDatabaseContext({ resourceId: 'db2' }),
    /PROJECT_GENERATION_CHANGED/,
  );
  const before = f.requests.length;
  await assert.rejects(writes.create(f.service), /PROJECT_GENERATION_CHANGED/);
  assert.equal(f.requests.length, before);
});

test('a resource baseline cannot upgrade the original application generation', async () => {
  const f = fixture({
    malformed: { serviceId: 'db', expectedGenerations: { app: '8', peer: '3' } },
  });
  await assert.rejects(
    f.service.readDatabaseContext({ resourceId: 'db' }),
    /PROJECT_GENERATION_CHANGED/,
  );
  const before = f.requests.length;
  await assert.rejects(writes.create(f.service), /PROJECT_GENERATION_CHANGED/);
  assert.equal(f.requests.length, before);
});

for (const malformed of [
  { serviceId: 'different', expectedGenerations: { app: '7' } },
  { serviceId: 'db', expectedGenerations: { app: 7 } },
  { serviceId: 'db', expectedGenerations: [] },
]) {
  test(`invalid shared resource baseline refuses writes: ${JSON.stringify(malformed)}`, async () => {
    const f = fixture({ malformed });
    await assert.rejects(
      f.service.readDatabaseContext({ resourceId: 'db' }),
      /PROJECT_WRITE_REQUEST_INVALID/,
    );
    await assert.rejects(writes.create(f.service), /PROJECT_GENERATION_REQUIRED/);
    assert.equal(f.requests.filter((request) => request.method !== 'GET').length, 0);
  });
}
