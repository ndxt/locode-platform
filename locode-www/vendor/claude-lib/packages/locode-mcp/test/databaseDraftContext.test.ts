import { resourceWriteStateResponse } from './resourceWriteState.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_DB_READ_CONTEXT_TOOL_NAME } from '../src/toolDefinitions.js';

function fixture(withMetadata = false, denyDrafts = false) {
  const requests: string[] = [];
  const draftColumns = [{ columnName: 'note', fieldType: 'S', maxLength: 100, mandatory: false }];
  const metadataColumns = [{ columnName: 'note', propertyName: 'note', columnLength: 50 }];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url) => {
      const resourceState = resourceWriteStateResponse(url, 'app');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      requests.push(path);
      let data: unknown = [];
      if (path.endsWith('/app/info/app'))
        data = { generation: '7', applicationId: 'app', topUnit: 'unit' };
      else if (path.endsWith('/app/info/resources/services/app')) data = [{ serviceId: 'db' }];
      else if (path.endsWith('/res/meta/tables/db'))
        data = withMetadata ? [{ tableId: 'meta-1', tableName: 'SAMPLE' }] : [];
      else if (path.endsWith('/res/table/list/db')) {
        if (denyDrafts) return Response.json({ code: 403, message: 'draft access denied' });
        data = [
          {
            tableId: 'draft-1',
            tableName: 'SAMPLE',
            publishStatus: 'N',
            metadataJson: {},
            draftFingerprint: 'incomplete-list-baseline',
          },
        ];
      } else if (path.endsWith('/res/table/draft-1')) {
        data = {
          tableId: 'draft-1',
          tableName: 'SAMPLE',
          serviceId: 'db',
          draftFingerprint: 'baseline-1',
          metadataJson: { columns: draftColumns },
        };
      } else if (path.endsWith('/res/meta/table/meta-1'))
        data = { tableId: 'meta-1', tableName: 'SAMPLE', relations: null, parents: null };
      else if (path.endsWith('/res/meta/columns/meta-1')) data = metadataColumns;
      return Response.json({ code: 0, data });
    },
  });
  return { service, requests, draftColumns, metadataColumns };
}

test('unpublished tables can be discovered and edited without publishing or metadata binding', async () => {
  const { service, requests, draftColumns } = fixture();
  const index = await service.readDatabaseContext();
  assert.equal(index.context.tables.length, 1);
  assert.equal(index.context.tables[0]?.hasDraft, true);
  assert.equal(index.context.tables[0]?.hasMetadata, false);
  assert.ok(
    !requests.some((path) => path.endsWith('/res/table/draft-1')),
    'Index must not load all draft bodies',
  );
  const selected = await service.readDatabaseContext({ tableKey: 'table:SAMPLE' });
  assert.deepEqual(selected.tableContext?.draftColumns, draftColumns);
  assert.equal(selected.tableContext?.draftFingerprint, 'baseline-1');
  assert.equal(selected.tableContext?.columnsSource, 'draft');
  assert.equal(selected.tableContext?.metadataTableId, undefined);
  await assert.rejects(service.readDatabaseTableData({ tableId: 'draft-1' }), /目标表/);
  assert.ok(
    !requests.some((path) => path.includes('/res/data/')),
    'Draft identity must not become a runtime binding',
  );
});

test('draft-id lookup preserves runtime columns and exposes a separate editable draft baseline', async () => {
  const { service, draftColumns, metadataColumns } = fixture(true);
  const result = await service.readDatabaseContext({ tableId: 'draft-1' });
  assert.equal(result.context.tables.length, 1, 'Same physical table must not be duplicated');
  assert.equal(result.tableContext?.metadataTableId, 'meta-1');
  assert.equal(result.tableContext?.draftTableId, 'draft-1');
  assert.equal(result.tableContext?.columnsSource, 'metadata');
  assert.deepEqual(result.tableContext?.columns, metadataColumns);
  assert.deepEqual(result.tableContext?.draftColumns, draftColumns);
});

test('draft permission failure is not presented as an empty or complete context', async () => {
  const { service } = fixture(true, true);
  await assert.rejects(service.readDatabaseContext({ tableName: 'SAMPLE' }), /draft access denied/);
});

for (const withMetadata of [false, true]) {
  test(`model draft baseline comes from complete native read (${withMetadata ? 'distinct metadata/draft' : 'draft only'})`, async () => {
    const { service, requests, draftColumns } = fixture(withMetadata);
    const read = service.readDatabaseContext.bind(service);
    let nativeRead: Awaited<ReturnType<typeof read>> | undefined;
    service.readDatabaseContext = async (input) => (nativeRead = await read(input));
    const projected = (await executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, {
      resourceId: 'db',
      tableId: 'draft-1',
    })) as any;
    assert.equal(projected.tableContext.draftFingerprint, 'baseline-1');
    assert.equal(Object.hasOwn(projected.tableContext.rawTable, 'draftFingerprint'), false);
    assert.equal(nativeRead?.tableContext?.draftFingerprint, 'baseline-1');
    if (!withMetadata)
      assert.equal(nativeRead?.tableContext?.rawTable.draftFingerprint, 'incomplete-list-baseline');
    assert.deepEqual(
      projected.tableContext[withMetadata ? 'draftColumns' : 'columns'],
      draftColumns,
    );
    assert.equal(requests.filter((path) => path.endsWith('/res/table/draft-1')).length, 1);
  });
}
