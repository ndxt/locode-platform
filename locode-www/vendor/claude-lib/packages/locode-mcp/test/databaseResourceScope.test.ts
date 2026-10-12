import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_DB_LIST_RESOURCES_TOOL_NAME } from '../src/toolDefinitions.js';

const applicationId = 'TestOnt01';
const resourceId = 'TestOnt01:H2';
const columns = [{ columnName: 'ID', fieldType: 'string', primaryKey: true }];

function applicationDeveloperFixture(
  options: { resourceIds?: string[]; rejectSelectedState?: boolean } = {},
) {
  const requests: Array<{ path: string; method: string; headers: Headers }> = [];
  const resources = options.resourceIds ?? [resourceId];
  let draft: Record<string, unknown> | undefined;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId,
    baseUrl: 'https://scope.example.test',
    apiPrefix: '/apis/locode',
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      const path = decodeURIComponent(url.pathname.slice('/apis/locode'.length));
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      requests.push({ path, method, headers });
      if (path === `/app/info/${applicationId}`) {
        return Response.json({
          code: 0,
          data: { applicationId, generation: '7', topUnit: 'Toftxj8v' },
        });
      }
      if (path === `/app/info/resources/services/${applicationId}`) {
        assert.equal(url.searchParams.get('serviceType'), 'D');
        return Response.json({
          code: 0,
          data: resources.map((serviceId, index) => ({
            serviceId,
            serviceName: `Bound database ${index + 1}`,
            ...(index === 0 ? { asDefault: 'T' } : {}),
          })),
        });
      }
      if (path === `/res/service/${resourceId}/write-state` && !options.rejectSelectedState) {
        return Response.json({
          code: 0,
          data: { serviceId: resourceId, expectedGenerations: { [applicationId]: '7', peer: '3' } },
        });
      }
      if ([`/res/meta/tables/${resourceId}`, `/res/table/list/${resourceId}`].includes(path)) {
        return Response.json({ code: 0, data: [] });
      }
      if (path === '/res/table' && method === 'POST') {
        assert.deepEqual(JSON.parse(headers.get('X-Project-Generations')!), {
          [applicationId]: '7',
          peer: '3',
        });
        draft = { ...JSON.parse(String(init?.body)), tableId: 'scope-draft' };
        return Response.json({ code: 0, data: draft });
      }
      if (path === '/res/table/scope-draft' && draft) {
        return Response.json({ code: 0, data: draft });
      }
      // This identity has application development access, not tenant resource administration.
      return Response.json({ code: 403, message: 'Resource scope denied' });
    },
  });
  return { service, requests };
}

function createDraft(service: LocodeArtifactService) {
  return service.createDatabaseDraftTable({
    resourceId,
    tableName: 'SCOPE_SAMPLE',
    tableLabelName: 'Scope sample',
    columns,
    confirmWrite: true,
  });
}

test('application developer resource discovery succeeds without tenant or candidate write-state access', async () => {
  const fixture = applicationDeveloperFixture();
  const result = (await executeLocodeArtifactTool(
    fixture.service,
    LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
    {},
  )) as Awaited<ReturnType<LocodeArtifactService['listDatabaseResources']>>;
  assert.deepEqual(
    result.boundResources.map((resource) => resource.serviceId),
    [resourceId],
  );
  assert.equal(result.defaultResource?.serviceId, resourceId);
  assert.equal(Object.hasOwn(result, 'referenceableResources'), false);
  assert.deepEqual(
    fixture.requests.map((request) => request.path),
    [`/app/info/${applicationId}`, `/app/info/resources/services/${applicationId}`],
  );
  assert.ok(fixture.requests.every((request) => request.method === 'GET'));
});

test('empty application resources never substitute a tenant-wide resource', async () => {
  const fixture = applicationDeveloperFixture({ resourceIds: [] });
  const result = await fixture.service.listDatabaseResources();
  assert.deepEqual(result.boundResources, []);
  assert.equal(result.defaultResource, undefined);
  await assert.rejects(fixture.service.readDatabaseContext({ resourceId }), /没有可用数据库资源/);
  assert.ok(fixture.requests.every((request) => request.path.startsWith('/app/info/')));
});

test('multiple bound databases require a selection even when one is the application default', async () => {
  const fixture = applicationDeveloperFixture({ resourceIds: [resourceId, 'BoundPeer:H2'] });
  const result = await fixture.service.listDatabaseResources();
  assert.equal(result.boundResources.length, 2);
  assert.equal(result.defaultResource?.serviceId, resourceId);
  await assert.rejects(fixture.service.readDatabaseContext(), /resourceId is required/);
  assert.equal(
    fixture.requests.some((request) => request.path.endsWith('/write-state')),
    false,
  );

  const context = await fixture.service.readDatabaseContext({ resourceId });
  assert.equal(context.resource.serviceId, resourceId);
  assert.deepEqual(
    fixture.requests
      .filter((request) => request.path.endsWith('/write-state'))
      .map((request) => request.path),
    [`/res/service/${resourceId}/write-state`],
  );
});

test('an explicit unbound resource is refused before reading its state or metadata', async () => {
  const fixture = applicationDeveloperFixture();
  await assert.rejects(
    fixture.service.readDatabaseContext({ resourceId: 'OtherApplication:H2' }),
    /没有可用数据库资源/,
  );
  assert.ok(fixture.requests.every((request) => request.path.startsWith('/app/info/')));
});

test('catalog discovery alone cannot prepare a confirmed structural write', async () => {
  const fixture = applicationDeveloperFixture();
  await fixture.service.listDatabaseResources();
  const before = fixture.requests.length;
  await assert.rejects(createDraft(fixture.service), /PROJECT_GENERATION_REQUIRED/);
  assert.equal(fixture.requests.length, before);
});

test('selected context captures the full shared baseline and confirmed writes retain it', async () => {
  const fixture = applicationDeveloperFixture({ resourceIds: [resourceId, 'BoundPeer:H2'] });
  await fixture.service.readDatabaseContext({ resourceId });
  await createDraft(fixture.service);
  assert.equal(
    fixture.requests.filter((request) => request.path.endsWith('/write-state')).length,
    1,
  );
  assert.equal(fixture.requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(fixture.requests.at(-1)?.path, '/res/table/scope-draft');
  assert.equal(
    fixture.requests.some((request) => request.path === '/res/service'),
    false,
  );
  assert.equal(
    fixture.requests.some((request) => request.path.includes('BoundPeer')),
    false,
  );
});

test('denied selected write-state cannot establish a baseline or bypass the write guard', async () => {
  const fixture = applicationDeveloperFixture({ rejectSelectedState: true });
  await fixture.service.listDatabaseResources();
  await assert.rejects(
    fixture.service.readDatabaseContext({ resourceId }),
    /Resource scope denied/,
  );
  const before = fixture.requests.length;
  await assert.rejects(createDraft(fixture.service), /PROJECT_GENERATION_REQUIRED/);
  assert.equal(fixture.requests.length, before);
  assert.ok(fixture.requests.every((request) => request.method === 'GET'));
  assert.equal(
    fixture.requests.some((request) => request.path.startsWith('/res/meta/')),
    false,
  );
});
