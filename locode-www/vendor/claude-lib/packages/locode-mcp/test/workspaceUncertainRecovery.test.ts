import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createStageRecord, MemoryStageRepository } from '../src/stageRepository.js';
import { sha256Hex } from '../src/sha256.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { validateLocodeToolInput } from '../src/toolInputValidation.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { isMcpPersistentWriteToolCall } from '../src/activity.js';
import { isLocodeExecutionFailure } from '../src/executionFeedback.js';
import { frozenRecoveryIdentity } from '../src/workspaceUncertainRecovery.js';

async function fixture(
  options: {
    getFirst?: Record<string, unknown>;
    alterProof?: (proof: Record<string, unknown>) => void;
    lostPost?: boolean;
    unknownPost?: boolean;
    lostReadback?: boolean;
    committedPost?: boolean;
    mutateReadback?: boolean;
    plan?: boolean;
    historicalAuth?: boolean;
    deniedRead?: 'operation';
  } = {},
) {
  const repository = new MemoryStageRepository();
  const fileId = options.plan ? 'plan1' : 'api1';
  const generation = options.plan ? '0' : '7';
  const native = {
    node: {
      id: fileId,
      remoteId: fileId,
      fileType: 'md',
      type: 'file',
      docType: 'plan',
      name: 'Plan.md',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '5',
      contentRevision: '5',
    },
    document: {
      docId: fileId,
      applicationId: 'app1',
      docType: 'plan',
      moduleId: 'app1_common',
      docName: 'Plan',
      deleted: false,
    },
    source: '# Current native plan',
  };
  const request = {
    operationId: 'op1',
    transactionId: 'tx1',
    clientId: 'locode-mcp',
    baseRevision: '5',
    expectedGeneration: generation,
    operations: [
      {
        kind: 'upsert',
        nodeId: fileId,
        remoteId: fileId,
        fileType: options.plan ? 'md' : 'api',
        node: options.plan
          ? { ...native.node }
          : { id: 'api1', remoteId: 'api1', fileType: 'api', type: 'file' },
        draft: options.plan
          ? {
              applicationId: 'app1',
              docId: fileId,
              docType: 'plan',
              moduleId: 'app1_common',
              docName: 'Plan',
              docContent: '# Proposed native plan',
            }
          : {
              applicationId: 'app1',
              optApiId: 'api1',
              optName: '\u4e2d\u6587<&',
              dataOptDescJson: { nodes: [] },
            },
        publish: false,
        ...(options.plan ? { expectedNodeRevision: '5', expectedContentRevision: '5' } : {}),
      },
    ],
  };
  const stage = createStageRecord({
    id: 'stage1',
    kind: 'artifact',
    applicationId: 'app1',
    payload: [
      {
        fileId,
        name: options.plan ? 'Plan' : 'API',
        operation: options.plan ? 'update' : 'create',
        moduleId: 'app1_common',
        input: options.plan
          ? {
              fileId,
              fileType: 'md',
              docType: 'plan',
              source: '# Proposed native plan',
              expectedNodeRevision: '5',
              expectedContentRevision: '5',
            }
          : {
              fileType: 'api',
              content: { id: 'api1', type: 'api-gateway', nodes: [], edges: [] },
            },
      },
    ],
    stepIds: ['artifact:' + fileId],
  });
  if (options.historicalAuth) stage.authContextHash = 'historical-expired-token';
  stage.preparedRequest = request;
  stage.workspaceCommitPending = true;
  stage.state = 'failed';
  await repository.put(stage);
  const proof: Record<string, unknown> = {
    status: 'not-committed',
    applicationId: 'app1',
    operationId: 'op1',
    transactionId: 'tx1',
    clientId: 'locode-mcp',
    baseRevision: '5',
    generation,
    requestDigest: sha256Hex(JSON.stringify(request)),
    fingerprint: 'a'.repeat(64),
    fenced: true,
    proofRevision: '6',
    resolvedAt: '2026-10-09T01:00:00Z',
    resolvedBy: 'admin',
    nodeId: fileId,
    remoteId: fileId,
    fileType: options.plan ? 'md' : 'api',
    ...(options.plan ? { docType: 'plan' } : {}),
  };
  options.alterProof?.(proof);
  const committed = {
    status: 'committed',
    applicationId: 'app1',
    operationId: 'op1',
    transactionId: 'tx1',
    generation,
    revision: '6',
    artifacts: options.plan
      ? []
      : [{ nodeId: 'api1', remoteId: 'api1', fileType: 'api', moduleId: 'app1_common' }],
    ...(options.plan
      ? { nodes: [{ ...native.node, nodeRevision: '6', contentRevision: '6' }] }
      : {}),
  };
  const unknown = {
    applicationId: 'app1',
    operationId: 'op1',
    status: 'unknown',
    reason: 'OUTCOME_UNKNOWN',
  };
  let current: Record<string, unknown> = options.getFirst ?? unknown;
  let postCount = 0;
  const calls: Array<{ path: string; method: string; body?: unknown; generation?: string | null }> =
    [];
  const config: ConstructorParameters<typeof LocodeArtifactService>[0] = {
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({
        path,
        method: init?.method ?? 'GET',
        body,
        generation: new Headers(init?.headers).get('X-Project-Generation'),
      });
      if (path.endsWith('/resolve-uncertain')) {
        postCount++;
        assert.equal((await repository.get('stage1'))?.workspaceResolutionPending, true);
        assert.deepEqual(body, { originalRequestJson: JSON.stringify(request) });
        assert.equal(new Headers(init?.headers).get('X-Project-Generation'), generation);
        if (options.lostPost) throw new Error('connection lost');
        if (options.unknownPost) return Response.json({ code: 0, data: unknown });
        current = {
          applicationId: 'app1',
          operationId: 'op1',
          currentRevision: '6',
          generation,
          status: options.committedPost ? 'committed' : 'not-committed',
          result: options.committedPost ? committed : proof,
        };
        return Response.json({
          code: 0,
          data: {
            ...current,
            ...(options.committedPost
              ? { requestDigest: proof.requestDigest, fingerprint: proof.fingerprint }
              : {}),
          },
        });
      }
      if (path.endsWith('/operations/op1')) {
        if (options.deniedRead === 'operation')
          return Response.json({ code: 403 }, { status: 403 });
        if (postCount && options.lostReadback) throw new Error('readback lost');
        const observed = structuredClone(current);
        if (
          postCount &&
          options.mutateReadback &&
          typeof observed.result === 'object' &&
          observed.result
        )
          (observed.result as Record<string, unknown>).fingerprint = 'b'.repeat(64);
        return Response.json({ code: 0, data: observed });
      }
      throw new Error(`Unexpected IO: ${path}`);
    },
  };
  return {
    repository,
    request,
    proof,
    committed,
    calls,
    native,
    service: new LocodeArtifactService(config),
    rebuild: () => new LocodeArtifactService(config),
    setCurrent: (value: Record<string, unknown>) => {
      current = value;
    },
  };
}

test('preview only reads the original operation and requires confirmation for fencing', async () => {
  const f = await fixture();
  const before = await f.repository.get('stage1');
  const result = await f.service.resolveUncertainStage('stage1');
  assert.equal(result.status, 'unknown');
  assert.equal(result.requiresConfirmation, true);
  assert.equal(result.writeAttempted, false);
  assert.equal(result.ok, true);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0]!.method, 'GET');
  assert.deepEqual(await f.repository.get('stage1'), before);
});

test('confirmed native fence is independently read and closes without changing frozen bytes or generation', async () => {
  const f = await fixture();
  const original = JSON.stringify(f.request);
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.status, 'not-committed');
  assert.equal(result.stageState, 'closed-not-committed');
  assert.equal(result.nextAction, 'read-diff-stage-new-intent');
  assert.deepEqual(
    f.calls.map((x) => x.method),
    ['GET', 'POST', 'GET'],
  );
  const saved = (await f.repository.get('stage1'))!;
  assert.equal(JSON.stringify(saved.preparedRequest), original);
  assert.equal(saved.preparedRequest!.expectedGeneration, '7');
  assert.equal(saved.workspaceCommitPending, true);
  assert.equal(saved.state, 'closed-not-committed');
  const n = f.calls.length;
  assert.equal((await f.rebuild().resolveUncertainStage('stage1', true)).status, 'not-committed');
  await assert.rejects(f.rebuild().commitStage('stage1'), /CLOSED_NOT_COMMITTED/);
  assert.equal(f.calls.length, n);
});

test('a durable matching GET fence closes an uncertain stage without POST', async () => {
  const f = await fixture();
  f.setCurrent({
    applicationId: 'app1',
    operationId: 'op1',
    status: 'not-committed',
    currentRevision: '9',
    result: f.proof,
  });
  const result = await f.service.resolveUncertainStage('stage1');
  assert.equal(result.status, 'not-committed');
  assert.equal(f.calls.length, 1);
});

test('lost resolver response retains uncertainty and subsequent calls never POST again', async () => {
  const f = await fixture({ lostPost: true });
  assert.equal((await f.service.resolveUncertainStage('stage1', true)).status, 'unknown');
  assert.equal((await f.rebuild().resolveUncertainStage('stage1', true)).status, 'unknown');
  assert.equal(f.calls.filter((x) => x.method === 'POST').length, 1);
  assert.equal((await f.repository.get('stage1'))!.workspaceCommitPending, true);
  assert.equal((await f.repository.get('stage1'))!.state, 'failed');
});

test('explicit unknown resolver result never authorizes restage or repeat POST', async () => {
  const f = await fixture({ unknownPost: true });
  const r = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(r.ok, false);
  assert.equal(r.nextAction, 'read-original-receipt');
  await f.rebuild().resolveUncertainStage('stage1', true);
  assert.equal(f.calls.filter((x) => x.method === 'POST').length, 1);
});

test('lost fence readback preserves proof and original pending request for later GET verification', async () => {
  const f = await fixture({ lostReadback: true });
  assert.equal((await f.service.resolveUncertainStage('stage1', true)).status, 'unknown');
  const s = (await f.repository.get('stage1'))!;
  assert.equal(s.state, 'failed');
  assert.equal(s.workspaceNotCommittedProof!.fingerprint, 'a'.repeat(64));
  assert.equal(s.workspaceCommitPending, true);
});

test('a changed fingerprint in independent fence readback never closes the stage', async () => {
  const f = await fixture({ mutateReadback: true });
  assert.equal((await f.service.resolveUncertainStage('stage1', true)).status, 'unknown');
  assert.equal((await f.repository.get('stage1'))!.state, 'failed');
});

for (const [key, value] of Object.entries({
  applicationId: 'foreign',
  operationId: 'foreign',
  transactionId: 'foreign',
  clientId: 'foreign',
  baseRevision: '4',
  generation: '8',
  requestDigest: 'b'.repeat(64),
  fingerprint: 'bad',
  fenced: false,
  proofRevision: '10',
  resolvedAt: 'not-a-date',
  resolvedBy: '',
  nodeId: 'foreign',
  remoteId: 'foreign',
  fileType: 'page',
})) {
  test(`rejects mismatched absence proof field ${key}`, async () => {
    const f = await fixture({
      alterProof: (p) => {
        p[key] = value;
      },
    });
    const r = await f.service.resolveUncertainStage('stage1', true);
    assert.equal(r.status, 'unknown');
    assert.equal(r.ok, false);
    assert.equal((await f.repository.get('stage1'))!.state, 'failed');
    assert.equal(f.calls.filter((x) => x.path.endsWith('/commit')).length, 0);
  });
}

test('committed result from resolver verifies independent receipt then completes without commit replay', async () => {
  const f = await fixture({ committedPost: true });
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.status, 'committed');
  assert.equal(result.commit!.committed[0]!.fileId, 'api1');
  assert.equal((await f.repository.get('stage1'))!.state, 'completed');
  assert.equal(f.calls.filter((x) => x.path.endsWith('/commit')).length, 0);
});

for (const key of ['requestDigest', 'fingerprint']) {
  test(`committed resolver result cannot bypass original request proof: ${key}`, async () => {
    const f = await fixture({
      committedPost: true,
      alterProof: (p) => {
        p[key] = key === 'requestDigest' ? 'b'.repeat(64) : 'invalid';
      },
    });
    const result = await f.service.resolveUncertainStage('stage1', true);
    assert.equal(result.status, 'unknown');
    assert.equal((await f.repository.get('stage1'))?.state, 'failed');
    assert.equal(f.calls.filter((x) => x.path.endsWith('/commit')).length, 0);
  });
}

test('changed committed independent receipt cannot complete recovery', async () => {
  const f = await fixture({ committedPost: true, mutateReadback: true });
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.status, 'unknown');
  assert.equal((await f.repository.get('stage1'))?.state, 'failed');
});

test('an already committed original GET receipt completes without a resolver write', async () => {
  const f = await fixture();
  f.setCurrent({
    applicationId: 'app1',
    operationId: 'op1',
    status: 'committed',
    result: f.committed,
  });
  const result = await f.service.resolveUncertainStage('stage1');
  assert.equal(result.status, 'committed');
  assert.equal(result.writeAttempted, false);
  assert.equal(f.calls.length, 1);
});

for (const kind of [
  'foreign-app',
  'foreign-auth',
  'no-uncertainty',
  'update',
  'batch',
  'publish',
  'stale-identity',
] as const) {
  test(`rejects unsupported or unauthorized stage: ${kind}`, async () => {
    const f = await fixture();
    const s = (await f.repository.get('stage1'))!;
    if (kind === 'foreign-app') s.applicationId = 'foreign';
    if (kind === 'foreign-auth') s.authContextHash = 'foreign';
    if (kind === 'no-uncertainty') s.workspaceCommitPending = undefined;
    if (kind === 'update') (s.payload as Array<Record<string, unknown>>)[0]!.operation = 'update';
    const ops = s.preparedRequest!.operations as Array<Record<string, unknown>>;
    if (kind === 'batch') ops.push(structuredClone(ops[0]!));
    if (kind === 'publish') ops[0]!.publish = true;
    if (kind === 'stale-identity') ops[0]!.remoteId = 'other';
    await f.repository.update(s);
    const before = structuredClone(await f.repository.get('stage1'));
    for (const confirmResolve of kind === 'update' ? [false, true] : [true]) {
      await assert.rejects(f.service.resolveUncertainStage('stage1', confirmResolve), (error) => {
        assert.ok(error instanceof Error);
        if (['update', 'batch', 'publish'].includes(kind)) {
          assert.match(error.message, /^WORKSPACE_RESOLUTION_UNSUPPORTED:/);
          assert.match(error.message, /Existing API updates/);
          assert.match(error.message, /including read-only use/);
          assert.match(
            error.message,
            /No operation receipt was read or resolver request dispatched/,
          );
          assert.ok(error.message.includes(LOCODE_ARTIFACT_COMMIT_TOOL_NAME));
          assert.match(error.message, /Only after verifying workspaceCommitPending=true/);
          assert.match(error.message, /committing an undispatched stage writes/);
          assert.match(error.message, /do not replay, clear or restage/);
        }
        return true;
      });
    }
    assert.equal(f.calls.length, 0);
    assert.deepEqual(await f.repository.get('stage1'), before);
  });
}

test('wire input and runtime classify explicit recovery as a write and preview as observation', () => {
  const name = LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME;
  assert.throws(() => validateLocodeToolInput(name, { stageId: 's', confirmResolve: 'true' }));
  assert.throws(() =>
    validateLocodeToolInput(name, { stageId: 's', originalRequestJson: 'injected' }),
  );
  const tool = createLocodeArtifactRuntimeTools({} as never).find((x) => x.name === name)!;
  assert.match(
    tool.description,
    /Existing API updates.*unsupported, including default read-only use/,
  );
  assert.match(tool.description, /only after verifying workspaceCommitPending=true/);
  assert.match(tool.description, /Committing an undispatched stage writes/);
  assert.equal(tool.effects!.external, 'write');
  assert.equal(tool.effects!.observationOnly!({ stageId: 's' }), true);
  assert.equal(tool.effects!.observationOnly!({ stageId: 's', confirmResolve: true }), false);
  assert.equal(isMcpPersistentWriteToolCall(name, { stageId: 's' }), false);
  assert.equal(isMcpPersistentWriteToolCall(name, { stageId: 's', confirmResolve: true }), true);
  assert.equal(isLocodeExecutionFailure(name, { ok: false, status: 'unknown' }), true);
});

test('denied runtime recovery permission performs zero service IO', async () => {
  let serviceCalls = 0,
    permissionRequests = 0;
  const service = new Proxy(
    {},
    {
      get() {
        serviceCalls++;
        throw new Error('service accessed before authorization');
      },
    },
  );
  const tool = createLocodeArtifactRuntimeTools(service as never).find(
    (x) => x.name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  )!;
  const run = tool.execute({ stageId: 'stage1', confirmResolve: true }, {
    toolUseId: 't1',
    agentId: 'a1',
    services: {
      permissionChannel: {
        request: async function* () {
          permissionRequests++;
          return { behavior: 'deny', message: 'Denied' };
        },
      },
    },
  } as never);
  let step = await run.next();
  while (!step.done) step = await run.next();
  assert.equal(step.value.isError, true);
  assert.equal(permissionRequests, 1);
  assert.equal(serviceCalls, 0);
});

test('concurrent recovery calls share stage lease and issue at most one resolver POST', async () => {
  const f = await fixture();
  const results = await Promise.all([
    f.service.resolveUncertainStage('stage1', true),
    f.rebuild().resolveUncertainStage('stage1', true),
  ]);
  assert.ok(results.every((x) => x.status === 'not-committed'));
  assert.equal(f.calls.filter((x) => x.method === 'POST').length, 1);
});

test('a later exact durable GET can complete recovery after the resolver transport was lost', async () => {
  const f = await fixture({ lostPost: true });
  assert.equal((await f.service.resolveUncertainStage('stage1', true)).status, 'unknown');
  f.setCurrent({
    applicationId: 'app1',
    operationId: 'op1',
    status: 'not-committed',
    currentRevision: '8',
    result: f.proof,
  });
  assert.equal((await f.rebuild().resolveUncertainStage('stage1', true)).status, 'not-committed');
  assert.equal(f.calls.filter((x) => x.method === 'POST').length, 1);
});

test('transport errors and malformed envelopes reveal no arbitrary backend payload', async () => {
  const f = await fixture({
    getFirst: {
      applicationId: 'foreign',
      operationId: 'op1',
      status: 'unknown',
      reason: 'private-sql-token',
    },
  });
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.ok, false);
  assert.equal(result.status, 'unknown');
  assert.equal(JSON.stringify(result).includes('private-sql-token'), false);
  assert.equal(f.calls.filter((x) => x.method === 'POST').length, 0);
});

for (const status of ['committed', 'not-committed', 'unknown']) {
  test(`embedded recovery refreshes only an observed committed workspace: ${status}`, async () => {
    let refreshes = 0;
    const service = {
      resolveUncertainStage: async () => ({
        ok: status !== 'unknown',
        status,
        stageState:
          status === 'committed'
            ? 'completed'
            : status === 'not-committed'
              ? 'closed-not-committed'
              : 'uncertain',
        writeAttempted: false,
      }),
    };
    const tool = createLocodeArtifactRuntimeTools(service as never, {
      refreshWorkspace: async () => {
        refreshes++;
      },
    }).find((x) => x.name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME)!;
    const run = tool.execute({ stageId: 'stage1' }, { services: {} } as never);
    let step = await run.next();
    while (!step.done) step = await run.next();
    assert.equal(refreshes, status === 'committed' ? 1 : 0);
    assert.equal(step.value.isError === true, status === 'unknown');
  });
}

test('plan preview reads only its original operation after token rotation without mutating history', async () => {
  const f = await fixture({ plan: true, historicalAuth: true });
  const before = structuredClone(await f.repository.get('stage1'));
  const result = await f.service.resolveUncertainStage('stage1');
  assert.equal(result.status, 'unknown');
  assert.equal(result.requiresConfirmation, true);
  assert.equal(result.generation, '0');
  assert.deepEqual(
    f.calls.map(({ path, method }) => ({ path, method })),
    [{ path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' }],
  );
  assert.deepEqual(await f.repository.get('stage1'), before);
});

test('a manually edited current plan does not prevent fencing the old operation or get read or overwritten', async () => {
  const f = await fixture({ plan: true, historicalAuth: true });
  f.native.source = '# Human updated the plan';
  f.native.node.nodeRevision = '88';
  f.native.node.contentRevision = '88';
  f.native.node.name = 'Human Plan.md';
  const currentPlan = structuredClone(f.native);
  const before = (await f.repository.get('stage1'))!;
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.status, 'not-committed');
  assert.equal(result.stageState, 'closed-not-committed');
  assert.deepEqual(
    f.calls.map(({ path, method }) => ({ path, method })),
    [
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
      { path: '/locode2/api/app/workspace/app1/operations/op1/resolve-uncertain', method: 'POST' },
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
    ],
  );
  assert.deepEqual(f.native, currentPlan);
  const after = (await f.repository.get('stage1'))!;
  assert.deepEqual(after.preparedRequest, before.preparedRequest);
  assert.deepEqual(after.payload, before.payload);
  assert.equal(after.authContextHash, before.authContextHash);
  assert.equal(after.workspaceCommitPending, true);
  assert.equal(after.workspaceNotCommittedProof!.fileType, 'md');
  assert.equal('expectedNodeRevision' in after.workspaceNotCommittedProof!, false);
  assert.equal('expectedContentRevision' in after.workspaceNotCommittedProof!, false);
});

test('plan recovery accepts an independently confirmed original commit without replay or plan reads', async () => {
  const f = await fixture({ plan: true, historicalAuth: true, committedPost: true });
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.status, 'committed');
  assert.equal(result.commit!.committed[0]!.fileId, 'plan1');
  assert.deepEqual(
    f.calls.map(({ method }) => method),
    ['GET', 'POST', 'GET'],
  );
  assert.equal((await f.repository.get('stage1'))!.state, 'completed');
});

test('a retained plan GET proof closes after a lost resolver response, with no further POST', async () => {
  const f = await fixture({ plan: true, historicalAuth: true, lostPost: true });
  assert.equal((await f.service.resolveUncertainStage('stage1', true)).status, 'unknown');
  assert.equal((await f.rebuild().resolveUncertainStage('stage1', true)).status, 'unknown');
  assert.equal(f.calls.filter(({ method }) => method === 'POST').length, 1);
  assert.deepEqual(
    f.calls.map(({ path, method }) => ({ path, method })),
    [
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
      { path: '/locode2/api/app/workspace/app1/operations/op1/resolve-uncertain', method: 'POST' },
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
    ],
  );
  assert.equal((await f.repository.get('stage1'))!.state, 'failed');
  f.setCurrent({
    applicationId: 'app1',
    operationId: 'op1',
    status: 'not-committed',
    currentRevision: '9',
    result: f.proof,
  });
  assert.equal((await f.rebuild().resolveUncertainStage('stage1', true)).status, 'not-committed');
  assert.equal(f.calls.filter(({ method }) => method === 'POST').length, 1);
  assert.deepEqual(
    f.calls.map(({ path, method }) => ({ path, method })),
    [
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
      { path: '/locode2/api/app/workspace/app1/operations/op1/resolve-uncertain', method: 'POST' },
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
      { path: '/locode2/api/app/workspace/app1/operations/op1', method: 'GET' },
    ],
  );
});

test('an unknown native plan outcome never closes or repeats resolution', async () => {
  const f = await fixture({ plan: true, historicalAuth: true, unknownPost: true });
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.ok, false);
  assert.equal(result.status, 'unknown');
  await f.rebuild().resolveUncertainStage('stage1', true);
  assert.equal((await f.repository.get('stage1'))!.state, 'failed');
  assert.equal(f.calls.filter(({ method }) => method === 'POST').length, 1);
});

for (const [field, value] of Object.entries({
  fileType: 'api',
  docType: 'requirement',
  requestDigest: 'b'.repeat(64),
  generation: '1',
  remoteId: 'foreign',
})) {
  test(`a mismatched plan proof never closes the stage: ${field}`, async () => {
    const f = await fixture({
      plan: true,
      historicalAuth: true,
      alterProof: (proof) => {
        proof[field] = value;
      },
    });
    const result = await f.service.resolveUncertainStage('stage1', true);
    assert.equal(result.status, 'unknown');
    assert.equal(result.ok, false);
    assert.equal((await f.repository.get('stage1'))!.state, 'failed');
  });
}

test('a changed independent plan proof retains uncertainty', async () => {
  const f = await fixture({ plan: true, historicalAuth: true, mutateReadback: true });
  assert.equal((await f.service.resolveUncertainStage('stage1', true)).status, 'unknown');
  assert.equal((await f.repository.get('stage1'))!.state, 'failed');
});

test('backend denial of an old-token plan operation cannot authorize closure', async () => {
  const f = await fixture({ plan: true, historicalAuth: true, deniedRead: 'operation' });
  const before = structuredClone(await f.repository.get('stage1'));
  const result = await f.service.resolveUncertainStage('stage1', true);
  assert.equal(result.status, 'unknown');
  assert.equal(result.ok, false);
  assert.equal(f.calls.filter(({ method }) => method === 'POST').length, 0);
  assert.deepEqual(await f.repository.get('stage1'), before);
});

test('plan recovery keeps the existing stage lease and issues at most one resolver POST', async () => {
  const f = await fixture({ plan: true, historicalAuth: true });
  const results = await Promise.all([
    f.service.resolveUncertainStage('stage1', true),
    f.rebuild().resolveUncertainStage('stage1', true),
  ]);
  assert.ok(results.every(({ status }) => status === 'not-committed'));
  assert.equal(f.calls.filter(({ method }) => method === 'POST').length, 1);
});

for (const kind of [
  'requirement',
  'create',
  'batch',
  'publish',
  'identity',
  'new-node',
  'source',
] as const) {
  test(`plan scope stays narrow without inspecting the current document: ${kind}`, async () => {
    const f = await fixture({ plan: true, historicalAuth: true });
    const stage = (await f.repository.get('stage1'))!;
    const artifact = (
      stage.payload as Array<{ operation: string; input: Record<string, unknown> }>
    )[0]!;
    const operations = stage.preparedRequest!.operations as Array<Record<string, unknown>>;
    if (kind === 'source') {
      artifact.input.source = '# A later local proposal is unrelated to the original operation';
      await f.repository.update(stage);
      const before = JSON.stringify(stage.preparedRequest);
      assert.equal((await f.service.resolveUncertainStage('stage1')).status, 'unknown');
      assert.equal(JSON.stringify((await f.repository.get('stage1'))!.preparedRequest), before);
      assert.equal(f.calls.length, 1);
      return;
    }
    if (kind === 'requirement') artifact.input.docType = 'requirement';
    if (kind === 'create') artifact.operation = 'create';
    if (kind === 'batch') operations.push(structuredClone(operations[0]!));
    if (kind === 'publish') operations[0]!.publish = true;
    if (kind === 'identity') operations[0]!.remoteId = 'foreign';
    if (kind === 'new-node') delete operations[0]!.expectedNodeRevision;
    await f.repository.update(stage);
    assert.throws(() => frozenRecoveryIdentity(stage));
    await assert.rejects(f.service.resolveUncertainStage('stage1', true));
    assert.equal(f.calls.length, 0);
  });
}
