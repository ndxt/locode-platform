import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocodeBackendClient } from '../src/client.js';
import { LocodePermissionService, type LocodePermissionPower } from '../src/permissionService.js';
import { MemoryStageRepository, type StageRepository } from '../src/stageRepository.js';
import { FileStageRepository } from '../src/fileStageRepository.js';
import { ProjectGenerationSession } from '../src/projectGeneration.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { isLocodeExecutionFailure } from '../src/executionFeedback.js';
import {
  LOCODE_PERMISSION_STAGE_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
} from '../src/toolDefinitions.js';

function fixture(repository: StageRepository = new MemoryStageRepository()) {
  const state = {
    generation: '3',
    fingerprint: 'before',
    powers: [
      { optApiId: 'keep', powerType: 'A', optScopeCodes: 'owner' },
    ] as LocodePermissionPower[],
    loseReceipt: false,
    deny: false,
    unavailableAfterPut: false,
    unavailable: false,
    wrongSnapshot: false,
    resetDuringReadback: false,
  };
  const requests: { method: string; path: string; body?: unknown; generation?: string | null }[] =
    [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({
        method,
        path,
        body,
        generation: new Headers(init?.headers).get('X-Project-Generation'),
      });
      if (method === 'PUT') {
        if (state.deny) return Response.json({ message: 'denied' }, { status: 403 });
        assert.equal(body.expectedFingerprint, state.fingerprint);
        const targets = new Set([...body.managedApiIds, ...body.managedModuleIds]);
        state.powers = [...state.powers.filter((p) => !targets.has(p.optApiId)), ...body.powers];
        state.fingerprint = 'after';
        state.unavailable = state.unavailableAfterPut;
        if (state.loseReceipt) throw new Error('receipt lost');
        return Response.json({ code: 0, data: {} });
      }
      if (path.includes('/topUnitRole/'))
        return Response.json({
          code: 0,
          data: [
            { roleCode: 'reader', topUnit: 'tenant', applicationId: 'app1' },
            { roleCode: 'other', topUnit: 'tenant', applicationId: 'app2' },
            { roleCode: 'public', topUnit: 'system' },
            { roleCode: 'anonymous', topUnit: 'system' },
            { roleCode: 'system-admin', topUnit: 'system' },
          ],
        });
      if (path.includes('/app/module/'))
        return Response.json({ code: 0, data: [{ moduleId: 'menu' }] });
      if (path.includes('/permissions'))
        return Response.json({ code: 0, data: [{ optApiId: 'api' }, { optApiId: 'keep' }] });
      if (path.includes('/optScope/'))
        return Response.json({ code: 0, data: [{ optScopeCode: 'owner', moduleId: 'menu' }] });
      if (state.unavailable) throw new Error('readback unavailable');
      if (state.resetDuringReadback && state.fingerprint === 'after') state.generation = '4';
      return Response.json({
        code: 0,
        data: {
          roleCode: path.includes('/public/') ? 'public' : 'reader',
          applicationId: state.wrongSnapshot ? 'app2' : 'app1',
          fingerprint: state.fingerprint,
          powers: state.powers,
        },
      });
    },
  });
  const makeService = (authContextHash = 'caller') => {
    const generation = new ProjectGenerationSession();
    return new LocodePermissionService({
      applicationId: 'app1',
      client,
      stageRepository: repository,
      authContextHash,
      projectGeneration: generation,
      getApplicationInfo: async () => {
        generation.observe(state.generation);
        return { applicationId: 'app1', topUnit: 'tenant', raw: { generation: state.generation } };
      },
    });
  };
  return {
    state,
    requests,
    repository,
    makeService,
    service: makeService(),
    puts: () => requests.filter((r) => r.method === 'PUT'),
  };
}

const input = {
  roleCode: 'reader',
  expectedFingerprint: 'before',
  changes: [
    { optApiId: 'api', powerType: 'A' as const, granted: true, optScopeCodes: 'owner' },
    { optApiId: 'menu', powerType: 'M' as const, granted: true },
  ],
};

test('preview is read-only; atomic commit preserves unselected powers and completed replay does not PUT', async () => {
  const f = fixture();
  const staged = await f.service.stage(input);
  assert.equal(f.puts().length, 0);
  assert.equal(staged.changed, true);
  const committed = await f.service.commit(staged.stageId);
  assert.equal(committed.status, 'completed');
  assert.deepEqual(
    committed.snapshot?.powers.map((p) => p.optApiId),
    ['api', 'keep', 'menu'],
  );
  assert.equal(f.puts()[0].generation, '3');
  assert.equal(f.requests.at(-1)?.method, 'GET');
  assert.equal((await f.service.commit(staged.stageId)).replayed, true);
  assert.equal(f.puts().length, 1);
});

test('lost successful receipt is independently recovered without repeating PUT', async () => {
  const f = fixture();
  f.state.loseReceipt = true;
  const staged = await f.service.stage(input);
  assert.equal((await f.service.commit(staged.stageId)).status, 'completed');
  assert.equal(f.puts().length, 1);
});

test('uncertain write survives TTL cleanup and process restart; retry only reads', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'locode-permission-'));
  const f = fixture(new FileStageRepository(directory));
  f.state.loseReceipt = true;
  f.state.unavailableAfterPut = true;
  const staged = await f.service.stage(input);
  assert.equal((await f.service.commit(staged.stageId)).status, 'uncertain');
  await f.repository.cleanup(Date.now() + 48 * 60 * 60 * 1000);
  assert.equal(
    (await new FileStageRepository(directory).get(staged.stageId))?.permissionWritePending,
    true,
  );
  f.state.unavailable = false;
  assert.equal((await f.makeService().commit(staged.stageId)).status, 'completed');
  assert.equal(f.puts().length, 1);
});

test('new project generation and reset during readback cannot confirm an old uncertain operation', async () => {
  for (const resetDuringReadback of [false, true]) {
    const f = fixture();
    f.state.unavailableAfterPut = true;
    const staged = await f.service.stage(input);
    assert.equal((await f.service.commit(staged.stageId)).status, 'uncertain');
    f.state.unavailable = false;
    f.state.resetDuringReadback = resetDuringReadback;
    if (!resetDuringReadback) f.state.generation = '4';
    assert.equal((await f.makeService().commit(staged.stageId)).status, 'uncertain');
    assert.equal(f.puts().length, 1);
  }
});

test('stale fingerprint, project reset and expired unsubmitted stage never write', async () => {
  const f = fixture();
  const staged = await f.service.stage(input);
  f.state.fingerprint = 'changed';
  await assert.rejects(f.service.commit(staged.stageId), /fingerprint changed/);
  f.state.fingerprint = 'before';
  f.state.generation = '4';
  await assert.rejects(f.service.commit(staged.stageId), /PROJECT_GENERATION_CHANGED/);
  const record = (await f.repository.get(staged.stageId))!;
  record.expiresAt = new Date(0).toISOString();
  await f.repository.update(record);
  await assert.rejects(f.makeService().commit(staged.stageId), /expired/);
  assert.equal(f.puts().length, 0);
});

test('explicit native rejection is failed and cannot be retried as an unknown write', async () => {
  const f = fixture();
  f.state.deny = true;
  const staged = await f.service.stage(input);
  await assert.rejects(f.service.commit(staged.stageId), /denied/);
  await assert.rejects(f.service.commit(staged.stageId), /new reviewed plan/);
  assert.equal((await f.repository.get(staged.stageId))?.permissionWritePending, undefined);
  assert.equal(f.puts().length, 1);
});

test('cross-application roles/targets/snapshots and caller stage substitution are rejected', async () => {
  const f = fixture();
  const context = await f.service.readContext();
  assert.deepEqual(
    context.roles.map((r) => r.roleCode),
    ['reader', 'public', 'anonymous'],
  );
  await assert.rejects(f.service.stage({ ...input, roleCode: 'other' }), /not available/);
  await assert.rejects(
    f.service.stage({
      ...input,
      changes: [{ optApiId: 'foreign', powerType: 'A', granted: false }],
    }),
    /does not belong/,
  );
  await assert.rejects(
    f.service.stage({ ...input, changes: [{ optApiId: 'menu', powerType: 'A', granted: false }] }),
    /does not belong/,
  );
  const staged = await f.service.stage(input);
  await assert.rejects(f.makeService('different').commit(staged.stageId), /inaccessible/);
  f.state.wrongSnapshot = true;
  await assert.rejects(f.service.stage(input), /snapshot identity/);
  assert.equal(f.puts().length, 0);
});

test('native null/empty/all/named scopes are explicit; unknown scopes and menu scopes are rejected', async () => {
  for (const optScopeCodes of [null, '', 'all', 'owner']) {
    const f = fixture();
    const staged = await f.service.stage({
      ...input,
      changes: [{ optApiId: 'api', powerType: 'A', granted: true, optScopeCodes }],
    });
    assert.equal(
      (await f.service.commit(staged.stageId)).snapshot?.powers.find((p) => p.optApiId === 'api')
        ?.optScopeCodes,
      optScopeCodes,
    );
  }
  const f = fixture();
  await assert.rejects(
    f.service.stage({ ...input, changes: [{ optApiId: 'api', powerType: 'A', granted: true }] }),
    /explicit data scope/,
  );
  await assert.rejects(
    f.service.stage({
      ...input,
      changes: [{ optApiId: 'api', powerType: 'A', granted: true, optScopeCodes: 'foreign' }],
    }),
    /not available/,
  );
  await assert.rejects(
    f.service.stage({
      ...input,
      changes: [{ optApiId: 'menu', powerType: 'M', granted: true, optScopeCodes: 'owner' }],
    }),
    /must not carry/,
  );
});

test('selected revocation preserves all other grants; unchanged stage commits without PUT', async () => {
  const f = fixture();
  const staged = await f.service.stage({
    ...input,
    changes: [{ optApiId: 'api', powerType: 'A', granted: false }],
  });
  assert.equal(staged.changed, false);
  assert.equal((await f.service.commit(staged.stageId)).status, 'completed');
  assert.equal(f.puts().length, 0);
});

test('stdio and browser validate input before service; denied runtime permission never commits', async () => {
  let called = false;
  const service = {
    commitPermissionStage: async () => {
      called = true;
      return { status: 'completed' };
    },
  } as never;
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_PERMISSION_STAGE_TOOL_NAME, {
      ...input,
      changes: [{ optApiId: 'api', powerType: 'A', granted: true }],
    }),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  const tool = createLocodeArtifactRuntimeTools(service).find(
    (t) => t.name === LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  )!;
  const iterator = tool.execute({ stageId: 'stage' }, {
    toolUseId: 'permission',
    services: {
      sessionId: 'session',
      permissionChannel: {
        async *request() {
          return { behavior: 'deny', message: 'denied' };
        },
      },
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  assert.equal(step.value.isError, true);
  assert.equal(called, false);
  assert.equal(
    isLocodeExecutionFailure(LOCODE_PERMISSION_COMMIT_TOOL_NAME, { status: 'uncertain' }),
    true,
  );
});
