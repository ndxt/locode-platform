import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';

function fixture(page: (pageNo: number) => unknown) {
  const queries: URLSearchParams[] = [];
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.invalid',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      let data: unknown;
      if (parsed.pathname.endsWith('/app/info/app'))
        data = { applicationId: 'app', generation: '7' };
      else if (parsed.pathname.endsWith('/app/info/resources/services/app')) {
        queries.push(parsed.searchParams);
        assert.equal(parsed.searchParams.get('serviceType'), 'D');
        assert.equal(parsed.searchParams.get('pageSize'), '500');
        data = page(Number(parsed.searchParams.get('pageNo')));
      } else
        throw new Error('Resource discovery must not substitute a tenant-wide or workspace list.');
      return Response.json({ code: 0, data });
    },
  });
  return { service, queries };
}

const database = (index: number) => ({
  serviceId: `database-${index}`,
  serviceType: 'D',
  serviceName: `Database ${index}`,
});

test('bound database discovery follows all native pages with fixed database-only query', async () => {
  const f = fixture((pageNo) => ({
    objList: Array.from({ length: pageNo === 1 ? 500 : 1 }, (_, i) =>
      database((pageNo - 1) * 500 + i),
    ),
    pageDesc: { totalRows: 501 },
  }));
  const result = await f.service.listDatabaseResources();
  assert.equal(result.boundResources.length, 501);
  assert.ok(result.boundResources.some((row) => row.serviceId === 'database-500'));
  assert.deepEqual(
    f.queries.map((query) => query.get('pageNo')),
    ['1', '2'],
  );
});

for (const [label, payload] of [
  [
    'partial total cannot become a unique resource',
    { objList: [database(0)], pageDesc: { totalRows: 2 } },
  ],
  [
    'empty truncated page cannot become zero resources',
    { objList: [], pageDesc: { totalRows: 2 } },
  ],
  ['malformed row cannot be silently omitted', [database(0), null]],
  [
    'missing canonical serviceId cannot use an alias',
    [{ id: 'local-or-guessed', serviceType: 'D' }],
  ],
  [
    'padded resource identity cannot be normalized',
    [{ ...database(0), serviceId: ' database-0 ' }],
  ],
  ['other service type is not a database candidate', [{ ...database(0), serviceType: 'W' }]],
  [
    'foreign application cannot enter native candidates',
    [{ ...database(0), applicationId: 'other-app' }],
  ],
  ['duplicate resources cannot shrink the denominator', [database(0), database(0)]],
] as const) {
  test(`bound database catalog rejects ${label}`, async () => {
    const f = fixture(() => payload);
    await assert.rejects(
      f.service.listDatabaseResources(),
      /truncated|incomplete|serviceId|duplicate|invalid native/,
    );
  });
}

test('changing totals and repeated pages cannot establish complete resource discovery', async () => {
  for (const mode of ['total-changed', 'overlap'] as const) {
    const f = fixture((pageNo) => ({
      objList: Array.from({ length: pageNo === 1 ? 500 : 1 }, (_, i) =>
        database(pageNo === 1 ? i : mode === 'overlap' ? 0 : 500),
      ),
      pageDesc: { totalRows: pageNo === 2 && mode === 'total-changed' ? 502 : 501 },
    }));
    await assert.rejects(f.service.listDatabaseResources(), /total changed|duplicate/);
  }
});

test('a complete native empty catalog remains zero without default or global-resource substitution', async () => {
  const f = fixture(() => ({ objList: [], pageDesc: { totalRows: 0 } }));
  const result = await f.service.listDatabaseResources();
  assert.deepEqual(result.boundResources, []);
  assert.equal(result.defaultResource, undefined);
  assert.equal(f.queries.length, 1);
});
