import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createStageRecord, MemoryStageRepository } from '../src/stageRepository.js';
import { canonicalJson } from '../src/utils.js';

async function stageFixture(uncertain = false) {
  const repository = new MemoryStageRepository();
  const payload = [
    {
      input: {
        fileType: 'page' as const,
        fileId: 'page1',
        content: {
          id: 'page1',
          name: 'Page',
          body: { id: 'root', component: 'Container', children: [] },
        },
      },
      fileId: 'page1',
      name: 'Page',
      moduleId: undefined,
      path: undefined,
      operation: 'update' as const,
    },
  ];
  const stage = createStageRecord({
    id: 'stage1',
    kind: 'artifact',
    applicationId: 'app1',
    payload,
    stepIds: ['artifact:page1'],
  });
  stage.error = 'previous attempt';
  stage.state = 'failed';
  stage.preparedRequest = {
    operationId: 'stage1',
    transactionId: 'tx1',
    expectedGeneration: '7',
    baseRevision: '5',
    operations: [],
  };
  if (uncertain) stage.workspaceCommitPending = true;
  await repository.put(stage);
  const frozenRequest = canonicalJson(stage.preparedRequest);
  const frozenPayload = canonicalJson(stage.payload);
  const requests: Array<{ path: string; method: string }> = [];
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.invalid',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      requests.push({ path, method: init?.method ?? 'GET' });
      const running = await repository.get('stage1');
      assert.ok(running);
      assert.equal(running.state, 'running');
      assert.equal(Object.hasOwn(running, 'error'), true);
      assert.equal(running.error, undefined);
      assert.equal(running.workspaceCommitPending, true);
      assert.equal(canonicalJson(running.payload), frozenPayload);
      assert.equal(canonicalJson(running.preparedRequest), frozenRequest);
      if (path.endsWith('/commit'))
        return Response.json({ code: 0, data: { status: 'committed', revision: '6' } });
      if (path.endsWith('/operations/stage1'))
        return Response.json({
          code: 0,
          data: { status: 'unknown', applicationId: 'app1', operationId: 'stage1' },
        });
      throw new Error(`Unexpected request ${path}`);
    },
  });
  return { service, repository, requests, frozenRequest, frozenPayload };
}

test('completed artifact stages retain explicit cleared fields through structuredClone and omit them in JSON', async () => {
  const fixture = await stageFixture();
  const result = await fixture.service.commitStage('stage1');
  const completed = await fixture.repository.get('stage1');
  assert.ok(completed);
  assert.equal(completed.state, 'completed');
  for (const key of ['error', 'workspaceCommitPending'] as const) {
    assert.equal(Object.hasOwn(completed, key), true);
    assert.equal(completed[key], undefined);
    assert.equal(Object.hasOwn(structuredClone(completed), key), true);
    assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(completed)), key), false);
  }
  assert.equal(canonicalJson(completed.payload), fixture.frozenPayload);
  assert.equal(canonicalJson(completed.preparedRequest), fixture.frozenRequest);
  assert.equal(fixture.requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(result.committed[0]?.fileId, 'page1');
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(result.committed[0])), 'moduleId'), false);
});

test('unknown artifact stages preserve original request and explicit absent ownership without replay', async () => {
  const fixture = await stageFixture(true);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await assert.rejects(fixture.service.commitStage('stage1'), /WORKSPACE_COMMIT_UNCERTAIN/);
    const retained = await fixture.repository.get('stage1');
    assert.ok(retained);
    assert.equal(retained.workspaceCommitPending, true);
    assert.equal(canonicalJson(retained.preparedRequest), fixture.frozenRequest);
    assert.equal(canonicalJson(retained.payload), fixture.frozenPayload);
  }
  assert.deepEqual(
    fixture.requests.map((request) => request.method),
    ['GET', 'GET'],
  );
});

test('menu and permission dispatch markers retain explicit clearing in repository snapshots', async () => {
  for (const key of ['menuWritePending', 'permissionWritePending'] as const) {
    const repository = new MemoryStageRepository();
    const record = createStageRecord({
      id: key,
      kind: 'permission',
      applicationId: 'app1',
      payload: {},
    });
    record[key] = true;
    await repository.put(record);
    const dispatched = await repository.get(key);
    assert.equal(dispatched?.[key], true);
    record[key] = undefined;
    await repository.update(record);
    const cleared = await repository.get(key);
    assert.ok(cleared);
    assert.equal(Object.hasOwn(cleared, key), true);
    assert.equal(cleared[key], undefined);
    assert.equal(Object.hasOwn(structuredClone(cleared), key), true);
    assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(cleared)), key), false);
  }
});

test('API test context keeps false, null and empty values while optional metadata stays absent', async () => {
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.invalid',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
            revision: '1',
            fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
          },
        });
      if (path.endsWith('/dde/info/draft/api1'))
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            optApiId: 'api1',
            optName: 'API',
            schemaProps: {
              gatewayEditorDocument: {
                id: 'api1',
                name: 'API',
                type: 'api-gateway',
                nodes: [{ id: 'start', kind: 'start', config: { httpMethod: 'POST' } }],
                edges: [],
                tests: [
                  {
                    caseId: 'case1',
                    name: 'Falsy values',
                    source: 'manual',
                    content: {
                      kind: 'api',
                      method: 'POST',
                      body: false,
                      assertions: [
                        { target: 'data.enabled', operator: 'equals', expected: false },
                        { target: 'data.deletedAt', operator: 'equals', expected: null },
                        { target: 'data.name', operator: 'equals', expected: '' },
                      ],
                      steps: [{ method: 'POST', path: '/values', body: null }],
                    },
                  },
                ],
              },
            },
          },
        });
      throw new Error(`Unexpected request ${path}`);
    },
  });
  const context = await service.readApiTestContext({ fileId: 'api1' });
  const savedCase = context.existingTests[0];
  assert.ok(savedCase);
  assert.equal(Object.hasOwn(savedCase, 'createdBy'), false);
  assert.equal(Object.hasOwn(savedCase, 'targetPath'), false);
  assert.equal(savedCase.content.kind, 'api');
  if (savedCase.content.kind !== 'api') throw new Error('Expected API content');
  assert.equal(savedCase.content.body, false);
  const assertions = savedCase.content.assertions ?? [];
  assert.deepEqual(
    assertions.filter((item) => item.target !== 'status').map((item) => item.expected),
    [false, null, ''],
  );
  for (const assertion of assertions) assert.equal(Object.hasOwn(assertion, 'id'), false);
  const step = savedCase.content.steps?.[0];
  assert.ok(step);
  assert.equal(Object.hasOwn(step, 'body'), true);
  assert.equal(step.body, null);
  assert.equal(Object.hasOwn(step, 'name'), false);
  assert.equal(Object.hasOwn(step, 'query'), false);
});
