import { resourceWriteStateResponse } from './resourceWriteState.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import {
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { LocodePartialWriteError } from '../src/partialWrite.js';

const columns = [
  { columnName: 'id', fieldType: 'string' },
  { columnName: 'code', fieldType: 'string' },
];
const indexes = [{ indexName: 'uq_code', indexType: 'UNIQUE', indexFields: ['code'] }];
function fixture(stale = false) {
  let stored: Record<string, unknown> = {
    tableId: 'draft',
    serviceId: 'db',
    tableName: 'sample',
    metadataJson: { columns, indexes: [], orm: { objectTitle: 'keep' } },
  };
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method, body });
      let data: unknown = [];
      if (path.endsWith('/app/info/app')) data = { generation: '7', applicationId: 'app' };
      else if (path.endsWith('/app/info/resources/services/app')) data = [{ serviceId: 'db' }];
      else if (path.endsWith('/res/table/draft')) data = stored;
      else if (path.endsWith('/res/table') && ['POST', 'PUT'].includes(method)) {
        const next = { ...body, tableId: 'draft' };
        if (!stale) stored = next;
        data = next;
      }
      return Response.json({ code: 0, data });
    },
  });
  return { service, requests };
}

for (const name of [
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
]) {
  test(`${name} preserves indexes in preview and independent saved readback`, async () => {
    const { service, requests } = fixture();
    const input = {
      ...(name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME
        ? { expectedFingerprint: 'baseline-1' }
        : {}),
      resourceId: 'db',
      tableId: 'draft',
      tableName: 'sample',
      tableLabelName: 'Sample',
      columns,
      indexes,
    };
    const preview = (await executeLocodeArtifactTool(service, name, input)) as any;
    assert.deepEqual(preview.payload.metadataJson.indexes, indexes);
    assert.equal(
      requests.some((value) => ['PUT', 'POST'].includes(value.method)),
      false,
    );
    const result = (await executeLocodeArtifactTool(service, name, {
      ...input,
      confirmWrite: true,
    })) as any;
    assert.deepEqual(result.draftTable.metadataJson.indexes, indexes);
    const write = requests.findIndex((value) => ['PUT', 'POST'].includes(value.method));
    assert.ok(
      requests
        .slice(write + 1)
        .some((value) => value.path.endsWith('/res/table/draft') && value.method === 'GET'),
    );
  });

  test(`${name} rejects stale index readback without replay`, async () => {
    const { service, requests } = fixture(true);
    await service.readDatabaseContext({ resourceId: 'db' });
    await assert.rejects(
      executeLocodeArtifactTool(service, name, {
        ...(name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME
          ? { expectedFingerprint: 'baseline-1' }
          : {}),
        resourceId: 'db',
        tableId: 'draft',
        tableName: 'sample',
        tableLabelName: 'Sample',
        columns,
        indexes,
        confirmWrite: true,
      }),
      LocodePartialWriteError,
    );
    assert.equal(requests.filter((value) => ['PUT', 'POST'].includes(value.method)).length, 1);
  });

  test(`${name} never silently filters invalid index definitions`, async () => {
    for (const invalid of [
      [null],
      [{ ...indexes[0], indexType: 'HASH' }],
      [{ ...indexes[0], indexName: 'bad;drop' }],
      [{ ...indexes[0], indexFields: ['unknown'] }],
      [{ ...indexes[0], indexFields: ['code', 'CODE'] }],
      [indexes[0], indexes[0]],
      [{ ...indexes[0], filter: 'code is not null' }],
    ]) {
      const { service, requests } = fixture();
      await assert.rejects(
        executeLocodeArtifactTool(service, name, {
          ...(name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME
            ? { expectedFingerprint: 'baseline-1' }
            : {}),
          resourceId: 'db',
          tableId: 'draft',
          tableName: 'sample',
          tableLabelName: 'Sample',
          columns,
          indexes: invalid,
          confirmWrite: true,
        }),
      );
      assert.equal(
        requests.some((value) => ['PUT', 'POST'].includes(value.method)),
        false,
      );
    }
  });
}
