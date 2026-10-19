import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryStorageAdapter,
  projectBusinessProgress,
  type BatchProgress,
} from '../packages/core/src/browser.js';
import { LocodeBusinessProgressStore } from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { renderBusinessPlan } from '../packages/locode-mcp/src/businessProgressService.js';
import {
  createStageAuthContextHash,
  createStageRecord,
  MemoryStageRepository,
} from '../packages/locode-mcp/src/stageRepository.js';

const owner = { applicationId: 'app1', topUnit: 'tenant1', userCode: 'developer' };
const sessionId = 'original-session';
const stageId = 'original-plan-stage';
const initialSource =
  '# Plan\n\n## Goal\nBuild orders.\n\n## Tasks\n### T01 Build orders\nResult: Save the orders API.\n';
const identity = {
  applicationId: 'app1',
  planDocId: 'plan1',
  generation: '7',
  nodeRevision: '3',
  contentRevision: '4',
};
const ledger: BatchProgress = {
  id: 'T01',
  objective: 'Build orders',
  scopes: [{ id: 'T01', objective: 'Build orders', targets: ['orders.api.json'] }],
  items: [
    {
      path: 'orders.api.json',
      status: 'pending',
      checks: [{ pointer: '/name', equals: 'orders' }],
    },
  ],
};

type Outcome =
  | 'committed'
  | 'unknown'
  | 'mismatch'
  | 'generation-mismatch'
  | 'inner-status-mismatch'
  | 'bad-revision'
  | 'forbidden'
  | 'read-error'
  | 'stale-revision'
  | 'missing-nodes'
  | 'wrong-node'
  | 'wrong-filetype'
  | 'wrong-doctype';

async function fixture(outcome: Outcome = 'committed', statusNotifications = false) {
  const storage = createMemoryStorageAdapter();
  const repository = new MemoryStageRepository();
  let source = initialSource;
  let revision = '5';
  let nodeRevision = '3';
  let contentRevision = '4';
  let failReadback = false;
  const requests: Array<{ path: string; method: string }> = [];
  const projection = projectBusinessProgress(ledger, { identity, evidence: [] });
  const intended = renderBusinessPlan(initialSource, projection, ['T01']);
  const payload = [
    {
      fileId: 'plan1',
      name: 'Plan',
      operation: 'update' as const,
      input: {
        fileType: 'md' as const,
        fileId: 'plan1',
        docType: 'plan',
        name: 'Plan',
        source: intended,
        expectedNodeRevision: '3',
        expectedContentRevision: '4',
      },
    },
  ];
  const stage = createStageRecord({
    id: stageId,
    applicationId: 'app1',
    kind: 'artifact',
    payload,
    stepIds: ['artifact:plan1'],
    ...(statusNotifications
      ? { authContextHash: createStageAuthContextHash('app1', undefined, 'status-scope') }
      : {}),
  });
  stage.state = 'failed';
  stage.error = 'Original response lost';
  stage.workspaceCommitPending = true;
  stage.preparedRequest = {
    operationId: 'original-operation',
    transactionId: 'original-transaction',
    clientId: 'original-client',
    baseRevision: '5',
    expectedGeneration: '7',
    operations: [
      {
        kind: 'upsert',
        nodeId: 'plan-node',
        remoteId: 'plan1',
        fileType: 'md',
        publish: false,
        expectedNodeRevision: '3',
        expectedContentRevision: '4',
        node: { id: 'plan-node', remoteId: 'plan1', fileType: 'md', docType: 'plan' },
        draft: { applicationId: 'app1', docId: 'plan1', docType: 'plan', docContent: intended },
      },
    ],
  };
  await repository.put(stage);
  const configuration: ConstructorParameters<typeof LocodeArtifactService>[0] = {
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.invalid',
    stageRepository: repository,
    ...(statusNotifications
      ? { mcpStatusUrl: 'https://fixture.invalid/status', mcpStatusScope: 'status-scope' }
      : {}),
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      requests.push({ path, method });
      if (path.endsWith('/operations/original-operation')) {
        expect(method).toBe('GET');
        if (outcome === 'read-error') throw new Error('Receipt transport unavailable');
        if (outcome === 'forbidden') return Response.json({ code: 403 }, { status: 403 });
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            operationId: 'original-operation',
            status: outcome === 'unknown' ? 'unknown' : 'committed',
            ...(outcome === 'unknown'
              ? {}
              : {
                  result: {
                    status: outcome === 'inner-status-mismatch' ? 'unknown' : 'committed',
                    applicationId: 'app1',
                    operationId: 'original-operation',
                    transactionId:
                      outcome === 'mismatch' ? 'different-transaction' : 'original-transaction',
                    generation: outcome === 'generation-mismatch' ? '8' : '7',
                    revision:
                      outcome === 'bad-revision'
                        ? 'invalid'
                        : outcome === 'stale-revision'
                          ? '5'
                          : '6',
                    nodes:
                      outcome === 'missing-nodes'
                        ? []
                        : [
                            {
                              id: outcome === 'wrong-node' ? 'other-node' : 'plan-node',
                              remoteId: 'plan1',
                              fileType: outcome === 'wrong-filetype' ? 'api' : 'md',
                              docType: outcome === 'wrong-doctype' ? 'requirement' : 'plan',
                            },
                          ],
                  },
                }),
          },
        });
      }
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
            revision,
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: '',
              tombstones: [],
              nodes: [
                {
                  id: 'plan-node',
                  remoteId: 'plan1',
                  fileType: 'md',
                  docType: 'plan',
                  name: 'Plan',
                  type: 'file',
                  parentId: null,
                  createdAt: 1,
                  updatedAt: 1,
                  nodeRevision,
                  contentRevision,
                },
              ],
            },
          },
        });
      if (path.endsWith('/contents:batch')) {
        if (failReadback) throw new Error('Plan content readback unavailable');
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            items: [
              {
                status: 'ok',
                remoteId: 'plan1',
                fileType: 'md',
                nodeRevision,
                contentRevision,
                draft: {
                  applicationId: 'app1',
                  docId: 'plan1',
                  docType: 'plan',
                  docContent: source,
                },
              },
            ],
          },
        });
      }
      throw new Error('Unexpected fixture request: ' + method + ' ' + path);
    },
  };
  const makeService = () => new LocodeArtifactService(configuration);
  const makeStore = (service = makeService()) =>
    new LocodeBusinessProgressStore({ storage, service, owner });
  const service = makeService();
  const store = makeStore(service);
  await store.bind(
    sessionId,
    {
      planDocId: 'plan1',
      selectedTaskIds: ['T01'],
      expectedGeneration: '7',
      expectedNodeRevision: '3',
      expectedContentRevision: '4',
      expectedDigest: await artifactDiffDigest(initialSource),
    },
    ledger,
  );
  await storage.writeAgentMetadata(
    'batch-progress-' + sessionId,
    { version: 1, batch: structuredClone(ledger) },
    sessionId,
  );
  const saved = (await storage.readAgentMetadata('locode-plan-binding-' + sessionId))!;
  const binding = saved.binding as Record<string, unknown>;
  binding.state = 'unknown';
  binding.error = 'Previous recovery failed';
  binding.pendingPlanSync = {
    stageId,
    intendedDigest: await artifactDiffDigest(intended),
    projectionDigest: await artifactDiffDigest({ ...projection, identity: undefined }),
  };
  await storage.writeAgentMetadata('locode-plan-binding-' + sessionId, saved, sessionId);
  if (outcome === 'committed') {
    source = intended;
    revision = '6';
    nodeRevision = '4';
    contentRevision = '5';
  }
  requests.length = 0;
  return {
    storage,
    repository,
    service,
    store,
    makeStore,
    makeService,
    requests,
    intended,
    failReadback: () => {
      failReadback = true;
    },
    recoverReadback: () => {
      failReadback = false;
    },
    changeSource: (value: string) => {
      source = value;
    },
  };
}

describe('real Markdown update stage receipt recovery through explicit plan synchronization', () => {
  it('does not POST even when a status notification sink is configured', async () => {
    const f = await fixture('committed', true);
    const result = await f.service.recoverArtifactStageReceipt(stageId);
    expect(result.status).toBe('completed');
    expect(f.requests).toEqual([
      {
        method: 'GET',
        path: expect.stringMatching(/\/app\/workspace\/app1\/operations\/original-operation$/),
      },
    ]);
  });

  it('observes the original receipt and matching native plan, without calling the API-only resolver', async () => {
    const f = await fixture();
    const resolver = vi.spyOn(f.service, 'resolveUncertainStage');
    await f.store.prepareContinuation(sessionId);
    expect(await f.store.status(sessionId)).toMatchObject({
      state: 'synchronized',
      lastOperation: { stageId, status: 'committed' },
    });
    expect(await f.store.status(sessionId)).not.toHaveProperty('pendingPlanSync');
    expect((await f.repository.get(stageId))?.state).toBe('completed');
    expect(f.requests.filter((request) => request.path.includes('/operations/'))).toHaveLength(1);
    expect(f.requests.some((request) => /\/commit$|resolve-uncertain/.test(request.path))).toBe(
      false,
    );
    expect(resolver).not.toHaveBeenCalled();
    expect((await f.storage.readAgentMetadata('batch-progress-' + sessionId))?.batch).toEqual(
      ledger,
    );
  });

  it.each<Outcome>([
    'unknown',
    'mismatch',
    'generation-mismatch',
    'inner-status-mismatch',
    'bad-revision',
    'forbidden',
    'read-error',
    'stale-revision',
    'missing-nodes',
    'wrong-node',
    'wrong-filetype',
    'wrong-doctype',
  ])(
    'retains the frozen MD stage and complete ledger for a %s receipt, across reconstruction',
    async (outcome) => {
      const f = await fixture(outcome);
      const before = await f.repository.get(stageId);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await expect(f.makeStore().prepareContinuation(sessionId)).rejects.toThrow(
          /WORKSPACE_COMMIT_UNCERTAIN/,
        );
        expect(await f.makeStore().status(sessionId)).toMatchObject({
          state: 'unknown',
          pendingPlanSync: true,
          pendingStageId: stageId,
        });
        expect(await f.repository.get(stageId)).toEqual(before);
      }
      expect(f.requests.filter((request) => request.path.includes('/operations/'))).toHaveLength(2);
      expect(f.requests.every((request) => request.method === 'GET')).toBe(true);
      expect((await f.storage.readAgentMetadata('batch-progress-' + sessionId))?.batch).toEqual(
        ledger,
      );
    },
  );

  it('retains the committed receipt until independent plan content readback succeeds', async () => {
    const f = await fixture();
    f.failReadback();
    await expect(f.store.prepareContinuation(sessionId)).rejects.toThrow(/readback unavailable/);
    expect(await f.store.status(sessionId)).toMatchObject({
      pendingPlanSync: true,
      lastOperation: { stageId, status: 'committed' },
    });
    const receiptReads = f.requests.filter((request) =>
      request.path.includes('/operations/'),
    ).length;
    f.recoverReadback();
    await f.makeStore().prepareContinuation(sessionId);
    expect(await f.makeStore().status(sessionId)).not.toHaveProperty('pendingPlanSync');
    expect(f.requests.filter((request) => request.path.includes('/operations/'))).toHaveLength(
      receiptReads,
    );
    expect(f.requests.some((request) => /\/commit$|resolve-uncertain/.test(request.path))).toBe(
      false,
    );
  });

  it('does not clear a committed pending stage when current native content has an intent conflict', async () => {
    const f = await fixture();
    f.changeSource(f.intended.replace('Save the orders API.', 'Delete the orders API.'));
    await expect(f.store.prepareContinuation(sessionId)).rejects.toThrow(/task intent/);
    expect(await f.store.status(sessionId)).toMatchObject({
      state: 'conflict',
      pendingStageId: stageId,
      pendingPlanSync: true,
    });
    expect(f.requests.some((request) => /\/commit$|resolve-uncertain/.test(request.path))).toBe(
      false,
    );
  });

  it.each(['not-dispatched', 'explicitly-rejected'])(
    'retains a %s original stage and attempts only fresh plan staging from the current native baseline',
    async (reason) => {
      const f = await fixture('unknown');
      const stage = (await f.repository.get(stageId))!;
      stage.workspaceCommitPending = undefined;
      stage.state = reason === 'not-dispatched' ? 'pending' : 'failed';
      stage.error = reason;
      await f.repository.update(stage);
      const recover = vi.spyOn(f.service, 'recoverArtifactStageReceipt');
      const restage = vi
        .spyOn(f.service, 'stageBusinessProgressFromBatch')
        .mockRejectedValue(new Error('Fresh plan staging observed'));
      await expect(f.store.prepareContinuation(sessionId)).rejects.toThrow(/Fresh plan staging/);
      expect(restage).toHaveBeenCalledOnce();
      expect(restage.mock.calls[0]?.[0]).toMatchObject({
        planDocId: 'plan1',
        expectedGeneration: '7',
        expectedNodeRevision: '3',
        expectedContentRevision: '4',
      });
      expect(recover).not.toHaveBeenCalled();
      expect(await f.repository.get(stageId)).toEqual(stage);
      expect(await f.store.status(sessionId)).toMatchObject({
        state: 'pending',
        pendingPlanSync: true,
        lastOperation: { stageId, status: 'not-dispatched-or-rejected' },
      });
      expect(await f.store.status(sessionId)).not.toHaveProperty('pendingStageId');
      expect(f.requests.some((request) => /\/commit$|\/operations\//.test(request.path))).toBe(
        false,
      );
    },
  );

  it('never treats a closed MD stage as an API fence proof or permits another write', async () => {
    const f = await fixture('unknown');
    const stage = (await f.repository.get(stageId))!;
    stage.state = 'closed-not-committed';
    await f.repository.update(stage);
    const resolver = vi.spyOn(f.service, 'resolveUncertainStage');
    await expect(f.store.prepareContinuation(sessionId)).rejects.toThrow(
      /original plan operation is closed/,
    );
    expect(resolver).not.toHaveBeenCalled();
    expect(await f.store.status(sessionId)).toMatchObject({
      state: 'unknown',
      pendingPlanSync: true,
      pendingStageId: stageId,
    });
    expect(await f.repository.get(stageId)).toEqual(stage);
    expect(f.requests).toEqual([]);
  });

  it('serializes concurrent receipt recovery and returns the same original completion', async () => {
    const f = await fixture();
    const result = await Promise.all([
      f.service.recoverArtifactStageReceipt(stageId),
      f.makeService().recoverArtifactStageReceipt(stageId),
    ]);
    expect(result[0]?.stageId).toBe(stageId);
    expect(result[1]).toMatchObject({ stageId, replayed: true });
    expect(f.requests).toEqual([
      {
        method: 'GET',
        path: expect.stringMatching(/\/app\/workspace\/app1\/operations\/original-operation$/),
      },
    ]);
  });

  it('rechecks dispatch under the same lease when a queued receipt observation becomes undispatched', async () => {
    const f = await fixture();
    let release!: () => void;
    let entered!: () => void;
    const acquired = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = f.repository.withLease(stageId, async () => {
      entered();
      await gate;
      const stage = (await f.repository.get(stageId))!;
      stage.workspaceCommitPending = undefined;
      await f.repository.update(stage);
    });
    await acquired;
    const recovery = f.service.recoverArtifactStageReceipt(stageId);
    release();
    await held;
    await expect(recovery).rejects.toThrow(/WORKSPACE_RECEIPT_NOT_UNCERTAIN/);
    expect(f.requests).toEqual([]);
  });

  it.each(['pending', 'failed', 'cancelled', 'running', 'closed-not-committed'] as const)(
    'atomically refuses the receipt-only API for a %s stage without a dispatch marker',
    async (state) => {
      const f = await fixture();
      const stage = (await f.repository.get(stageId))!;
      stage.state = state;
      stage.workspaceCommitPending = undefined;
      await f.repository.update(stage);
      const before = await f.repository.get(stageId);
      await expect(f.service.recoverArtifactStageReceipt(stageId)).rejects.toThrow(
        /WORKSPACE_RECEIPT_NOT_UNCERTAIN/,
      );
      expect(f.requests).toEqual([]);
      expect(await f.repository.get(stageId)).toEqual(before);
    },
  );

  it.each([
    'foreign-app',
    'foreign-auth',
    'wrong-kind',
    'missing-operation',
    'missing-transaction',
    'missing-generation',
  ])('refuses %s recovery without any backend operation', async (kind) => {
    const f = await fixture();
    const stage = (await f.repository.get(stageId))!;
    if (kind === 'foreign-app') stage.applicationId = 'foreign';
    if (kind === 'foreign-auth') stage.authContextHash = 'foreign';
    if (kind === 'wrong-kind') stage.kind = 'menu';
    if (kind === 'missing-operation') delete stage.preparedRequest!.operationId;
    if (kind === 'missing-transaction') delete stage.preparedRequest!.transactionId;
    if (kind === 'missing-generation') delete stage.preparedRequest!.expectedGeneration;
    await f.repository.update(stage);
    const before = await f.repository.get(stageId);
    await expect(f.service.recoverArtifactStageReceipt(stageId)).rejects.toThrow();
    expect(f.requests).toEqual([]);
    expect(await f.repository.get(stageId)).toEqual(before);
  });
});
