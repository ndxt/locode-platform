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
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      let data: unknown = [];
      if (path.endsWith('/app/info/app')) data = { applicationId: 'app' };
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
    await assert.rejects(
      service.saveDatabaseDraftTableColumns({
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
  const result = await service.saveDatabaseDraftTableColumns({
    resourceId: 'db',
    tableId: 'draft-1',
    columns,
    confirmWrite: true,
  });
  assert.deepEqual(result.draftTable, actual);
  assert.deepEqual((writes[0] as typeof draft).metadataJson.indexes, draft.metadataJson.indexes);
});
