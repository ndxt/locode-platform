import { resourceWriteStateResponse } from './resourceWriteState.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';

function fixture(mode: 'complete' | 'truncated' | 'overlap' | 'malformed') {
  const pages: number[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url) => {
      const resourceState = resourceWriteStateResponse(url, 'app');
      if (resourceState) return resourceState;
      const parsed = new URL(String(url));
      const path = parsed.pathname;
      let data: unknown = [];
      if (path.endsWith('/app/info/app'))
        data = { generation: '7', applicationId: 'app', topUnit: 'unit' };
      else if (path.endsWith('/app/info/resources/services/app')) data = [{ serviceId: 'db' }];
      else if (path.endsWith('/res/meta/tables/db')) {
        const pageNo = Number(parsed.searchParams.get('pageNo'));
        pages.push(pageNo);
        const ids =
          pageNo === 1
            ? Array.from({ length: 500 }, (_, i) => i)
            : mode === 'truncated'
              ? []
              : [mode === 'overlap' ? 0 : 500];
        data =
          mode === 'malformed'
            ? { unexpected: [] }
            : {
                objList: ids.map((i) => ({ tableId: `m${i}`, tableName: `TABLE_${i}` })),
                pageDesc: { totalRows: 501 },
              };
      }
      return Response.json({ code: 0, data });
    },
  });
  return { service, pages };
}

test('database catalog includes metadata beyond the first 500 rows', async () => {
  const { service, pages } = fixture('complete');
  const result = await service.readDatabaseContext();
  assert.equal(result.context.tables.length, 501);
  assert.deepEqual(pages, [1, 2]);
});

for (const mode of ['truncated', 'overlap', 'malformed'] as const) {
  test(`database catalog rejects ${mode} data instead of claiming a smaller denominator`, async () => {
    const { service } = fixture(mode);
    await assert.rejects(service.readDatabaseContext(), /truncated|duplicate|incomplete/);
  });
}

for (const kind of ['draft catalog', 'selected columns'] as const) {
  test(`database context reads all 501 ${kind} rows`, async () => {
    const pages: number[] = [];
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app',
      baseUrl: 'https://example.test',
      fetchImpl: async (url) => {
        const resourceState = resourceWriteStateResponse(url, 'app');
        if (resourceState) return resourceState;
        const parsed = new URL(String(url));
        const path = parsed.pathname;
        let data: unknown = [];
        if (path.endsWith('/app/info/app'))
          data = { generation: '7', applicationId: 'app', topUnit: 'unit' };
        else if (path.endsWith('/app/info/resources/services/app')) data = [{ serviceId: 'db' }];
        else if (
          path.endsWith(kind === 'draft catalog' ? '/res/table/list/db' : '/res/meta/columns/m0')
        ) {
          const pageNo = Number(parsed.searchParams.get('pageNo'));
          pages.push(pageNo);
          data = {
            objList: Array.from({ length: pageNo === 1 ? 500 : 1 }, (_, i) => {
              const index = (pageNo - 1) * 500 + i;
              return kind === 'draft catalog'
                ? { tableId: `d${index}`, tableName: `TABLE_${index}` }
                : { columnName: `c${index}`, defaultValue: null };
            }),
            pageDesc: { totalRows: 501 },
          };
        } else if (kind === 'selected columns' && path.endsWith('/res/meta/tables/db'))
          data = [{ tableId: 'm0', tableName: 'TABLE_0' }];
        else if (path.endsWith('/res/meta/table/m0'))
          data = { tableId: 'm0', tableName: 'TABLE_0', relations: null, parents: null };
        return Response.json({ code: 0, data });
      },
    });
    const result = await service.readDatabaseContext(
      kind === 'selected columns' ? { tableId: 'm0' } : {},
    );
    assert.deepEqual(pages, [1, 2]);
    assert.equal(
      kind === 'draft catalog' ? result.context.tables.length : result.tableContext?.columns.length,
      501,
    );
  });
}
