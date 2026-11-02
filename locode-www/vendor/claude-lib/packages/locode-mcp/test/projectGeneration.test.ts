import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient } from '../src/client.js';
import { ProjectGenerationSession, validateProjectGeneration } from '../src/projectGeneration.js';
import { MemoryStageRepository } from '../src/stageRepository.js';

test('project generations preserve decimal long values and reject coercion', () => {
  for (const value of ['0', '7', '9007199254740993', '9223372036854775807'])
    assert.equal(validateProjectGeneration(value), value);
  for (const value of [
    7,
    null,
    undefined,
    '',
    ' 7',
    '07',
    '+7',
    '-1',
    '7.0',
    '9223372036854775808',
  ])
    assert.throws(() => validateProjectGeneration(value), /PROJECT_WRITE_REQUEST_INVALID/);
});

test('an observed replacement permanently closes the original project session', () => {
  const session = new ProjectGenerationSession();
  assert.throws(() => session.require(), /PROJECT_GENERATION_REQUIRED/);
  assert.equal(session.observe('7'), '7');
  assert.equal(session.frozen('7'), '7');
  assert.throws(() => session.observe('8'), /PROJECT_GENERATION_CHANGED/);
  assert.throws(() => session.observe('7'), /PROJECT_GENERATION_CHANGED/);
  assert.throws(() => session.frozen('8'), /PROJECT_GENERATION_CHANGED/);
  assert.throws(() => session.require(), /PROJECT_GENERATION_CHANGED/);
});

test('backend writes send the caller generation without reading or changing it', async () => {
  const calls: Array<{ method: string; generation: string | null; body: string | null }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://example.test',
    fetchImpl: async (_url, init) => {
      calls.push({
        method: init?.method ?? 'GET',
        generation: new Headers(init?.headers).get('X-Project-Generation'),
        body: init?.body ? String(init.body) : null,
      });
      return Response.json({ code: 0, data: {} });
    },
  });
  await client.request('/app/module', {
    method: 'POST',
    body: { moduleId: 'reviewed-module' },
    expectedGeneration: '9007199254740993',
  });
  assert.deepEqual(calls, [
    {
      method: 'POST',
      generation: '9007199254740993',
      body: '{"moduleId":"reviewed-module"}',
    },
  ]);
  await assert.rejects(
    client.request('/app/module', { method: 'POST', expectedGeneration: '07' }),
    /PROJECT_WRITE_REQUEST_INVALID/,
  );
  assert.equal(calls.length, 1);
});

function fixture(options: { loseReceipt?: boolean; unknownReceipt?: boolean } = {}) {
  const repository = new MemoryStageRepository();
  let generation = '7';
  const requests: Array<{ path: string; method: string; body?: Record<string, unknown> }> = [];
  const configuration: ConstructorParameters<typeof LocodeArtifactService>[0] = {
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method, body });
      if (path.endsWith('/app/info/app1'))
        return Response.json({ code: 0, data: { applicationId: 'app1', generation } });
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation,
            revision: '5',
            fileTree: {
              version: 1,
              applicationId: 'app1',
              nodes: [],
              tombstones: [],
              updatedAt: '',
            },
          },
        });
      if (path.endsWith('/commit')) {
        if (body.expectedGeneration !== generation)
          return Response.json(
            { code: 409, message: 'PROJECT_GENERATION_CHANGED' },
            { status: 409 },
          );
        if (options.loseReceipt) throw new Error('receipt lost after delivery');
        return Response.json({ code: 0, data: { status: 'committed', revision: '6', generation } });
      }
      if (path.includes('/operations/')) {
        const operationId = decodeURIComponent(path.split('/').at(-1)!);
        const original = requests.find((request) => request.path.endsWith('/commit'))!.body!;
        assert.equal(operationId, original.operationId);
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            operationId,
            generation,
            status: options.unknownReceipt ? 'unknown' : 'committed',
            result: {
              applicationId: 'app1',
              operationId,
              transactionId: original.transactionId,
              generation: original.expectedGeneration,
              status: 'committed',
              revision: '6',
            },
          },
        });
      }
      return Response.json({ code: 0, data: [] });
    },
  };
  return {
    service: new LocodeArtifactService(configuration),
    repository,
    requests,
    replaceProject: () => {
      generation = '8';
    },
    rebuild: () => new LocodeArtifactService(configuration),
  };
}

test('artifact dispatch sends the frozen generation and retains its rejected request', async () => {
  const f = fixture();
  const stage = await f.service.stageArtifacts([
    { docType: 'requirement', name: 'Reviewed', source: '# Reviewed' },
  ]);
  assert.equal(stage.ok, true);
  const frozen = JSON.stringify((await f.repository.get(stage.stageId!))!.preparedRequest);
  f.replaceProject();
  const before = f.requests.length;
  await assert.rejects(f.service.commitStage(stage.stageId!), /PROJECT_GENERATION_CHANGED/);
  const dispatch = f.requests.slice(before);
  assert.equal(dispatch.length, 1);
  assert.ok(dispatch[0]!.path.endsWith('/commit'));
  assert.equal(dispatch[0]!.body!.expectedGeneration, '7');
  assert.equal(JSON.stringify((await f.repository.get(stage.stageId!))!.preparedRequest), frozen);
  assert.equal((await f.repository.get(stage.stageId!))!.workspaceCommitPending, undefined);
  await assert.rejects(f.service.getContext(), /PROJECT_GENERATION_CHANGED/);
  const reads = f.requests.length;
  await assert.rejects(f.service.commitStage(stage.stageId!), /PROJECT_GENERATION_CHANGED/);
  assert.equal(f.requests.length, reads);
});

test('a reconstructed newer session cannot send an unsent artifact from an old generation', async () => {
  const f = fixture();
  const stage = await f.service.stageArtifacts([
    { docType: 'requirement', name: 'Reviewed', source: '# Reviewed' },
  ]);
  const frozen = JSON.stringify((await f.repository.get(stage.stageId!))!.preparedRequest);
  f.replaceProject();
  const rebuilt = f.rebuild();
  await rebuilt.getContext();
  const before = f.requests.length;
  await assert.rejects(rebuilt.commitStage(stage.stageId!), /PROJECT_GENERATION_CHANGED/);
  assert.equal(f.requests.length, before);
  assert.equal(JSON.stringify((await f.repository.get(stage.stageId!))!.preparedRequest), frozen);
});

for (const kind of ['artifact', 'file-operation'] as const) {
  for (const unknownReceipt of [false, true]) {
    test(`uncertain ${kind} reads only its original receipt after a project replacement (${unknownReceipt ? 'unknown' : 'committed'})`, async () => {
      const f = fixture({ loseReceipt: true, unknownReceipt });
      const stage =
        kind === 'artifact'
          ? await f.service.stageArtifacts([
              { docType: 'requirement', name: 'Reviewed', source: '# Reviewed' },
            ])
          : await f.service.stageFileOperations([{ action: 'mkdir', newName: 'Reviewed' }]);
      assert.equal(stage.ok, true);
      const commit = (service: LocodeArtifactService) =>
        kind === 'artifact'
          ? service.commitStage(stage.stageId!)
          : service.commitFileOperationStage(stage.stageId!);
      await assert.rejects(commit(f.service), /receipt lost after delivery/);
      const frozen = JSON.stringify((await f.repository.get(stage.stageId!))!.preparedRequest);
      f.replaceProject();
      const rebuilt = f.rebuild();
      await rebuilt.getContext();
      const before = f.requests.length;
      if (unknownReceipt)
        await assert.rejects(commit(rebuilt), /receipt|WORKSPACE_COMMIT_UNCERTAIN/);
      else assert.equal((await commit(rebuilt)).status, 'completed');
      const recovery = f.requests.slice(before);
      assert.equal(recovery.length, 1);
      assert.equal(recovery[0]!.method, 'GET');
      assert.ok(recovery[0]!.path.includes('/operations/'));
      assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 1);
      assert.equal(
        JSON.stringify((await f.repository.get(stage.stageId!))!.preparedRequest),
        frozen,
      );
      if (unknownReceipt)
        assert.equal((await f.repository.get(stage.stageId!))!.workspaceCommitPending, true);
    });
  }
}

test('confirmed ordinary writes without a project baseline fail before backend reads', async () => {
  const f = fixture();
  await assert.rejects(
    f.service.createBusinessModule({
      moduleId: '0123456789abcdefghijAB',
      moduleName: 'Reviewed',
      confirmWrite: true,
    }),
    /PROJECT_GENERATION_REQUIRED/,
  );
  await assert.rejects(
    f.service.publishArtifact({
      fileId: 'api1',
      docType: 'api',
      confirmPublish: true,
      expectedDraftDigest: 'reviewed',
    }),
    /PROJECT_GENERATION_REQUIRED/,
  );
  assert.equal(f.requests.length, 0);
});
