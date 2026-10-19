import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryStorageAdapter,
  projectBusinessProgress,
  type AgentSession,
  type BatchProgress,
  type RuntimeTool,
} from '../packages/core/src/browser.js';
import {
  LocodeBusinessProgressStore,
  withLocodePlanCheckpoint,
} from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { renderBusinessPlan } from '../packages/locode-mcp/src/businessProgressService.js';
import {
  createStageRecord,
  MemoryStageRepository,
} from '../packages/locode-mcp/src/stageRepository.js';
import { createTestContainer, runTool } from './helpers.js';

const owner = { applicationId: 'app1', topUnit: 'tenant1', userCode: 'developer' };
const sessionId = 'original-session';
const stageId = 'original-plan-stage';
const ledgerKey = 'batch-progress-' + sessionId;
const bindingKey = 'locode-plan-binding-' + sessionId;
const initialSource =
  '# Plan\n\n## Goal\nBuild orders.\n\n## Tasks\n### T01 Build orders\nResult: Save the orders API.\n';
const identity = {
  applicationId: 'app1',
  planDocId: 'plan1',
  generation: '7',
  nodeRevision: '3',
  contentRevision: '4',
};
const originalLedger: BatchProgress = {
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

// A real Markdown-update stage and service, including its original prepared native operation.
// The only fake transport response is an unknown receipt for that exact operation.
async function fixture() {
  const storage = createMemoryStorageAdapter();
  const repository = new MemoryStageRepository();
  const requests: Array<{ path: string; method: string }> = [];
  const durableBatchAtReceiptReads: unknown[] = [];
  const projection = projectBusinessProgress(originalLedger, { identity, evidence: [] });
  const intended = renderBusinessPlan(initialSource, projection, ['T01']);
  const stage = createStageRecord({
    id: stageId,
    applicationId: 'app1',
    kind: 'artifact',
    stepIds: ['artifact:plan1'],
    payload: [
      {
        fileId: 'plan1',
        name: 'Plan',
        operation: 'update',
        input: {
          fileType: 'md',
          fileId: 'plan1',
          docType: 'plan',
          name: 'Plan',
          source: intended,
          expectedNodeRevision: '3',
          expectedContentRevision: '4',
        },
      },
    ],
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
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.invalid',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      requests.push({ path, method });
      if (path.endsWith('/operations/original-operation')) {
        durableBatchAtReceiptReads.push(
          structuredClone((await storage.readAgentMetadata(ledgerKey))?.batch),
        );
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            operationId: 'original-operation',
            status: 'unknown',
          },
        });
      }
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
            revision: '5',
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
                  nodeRevision: '3',
                  contentRevision: '4',
                },
              ],
            },
          },
        });
      if (path.endsWith('/contents:batch'))
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            items: [
              {
                status: 'ok',
                remoteId: 'plan1',
                fileType: 'md',
                nodeRevision: '3',
                contentRevision: '4',
                draft: {
                  applicationId: 'app1',
                  docId: 'plan1',
                  docType: 'plan',
                  docContent: initialSource,
                },
              },
            ],
          },
        });
      throw new Error('Unexpected fixture request: ' + method + ' ' + path);
    },
  });
  const onSyncError = vi.fn();
  const makeStore = (currentOwner = owner) =>
    new LocodeBusinessProgressStore({ storage, service, owner: currentOwner, onSyncError });
  const store = makeStore();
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
    originalLedger,
  );
  await storage.writeAgentMetadata(
    ledgerKey,
    { version: 1, batch: structuredClone(originalLedger) },
    sessionId,
  );
  const saved = (await storage.readAgentMetadata(bindingKey))!;
  const binding = saved.binding as Record<string, unknown>;
  binding.state = 'unknown';
  binding.error = 'Original Markdown operation is still unknown';
  binding.pendingPlanSync = {
    stageId,
    intendedDigest: await artifactDiffDigest(intended),
    projectionDigest: await artifactDiffDigest({ ...projection, identity: undefined }),
  };
  await storage.writeAgentMetadata(bindingKey, saved, sessionId);
  requests.length = 0;
  const originalStage = structuredClone(await repository.get(stageId));
  const originalBinding = structuredClone(await storage.readAgentMetadata(bindingKey));
  return {
    storage,
    repository,
    service,
    store,
    makeStore,
    requests,
    onSyncError,
    durableBatchAtReceiptReads,
    originalStage,
    originalBinding,
  };
}

function containerWithLedger() {
  const container = createTestContainer({ cwd: process.cwd() });
  container.sessionId = sessionId;
  container.appState.set((state) => ({ ...state, batchProgress: structuredClone(originalLedger) }));
  return container;
}

async function expectOriginalPendingRetained(f: Awaited<ReturnType<typeof fixture>>) {
  expect(await f.repository.get(stageId)).toEqual(f.originalStage);
  expect(await f.store.readPendingPlanWrite(sessionId)).toEqual({ planDocId: 'plan1', stageId });
  const saved = await f.storage.readAgentMetadata(bindingKey);
  expect(saved?.binding).toMatchObject({
    identity,
    owner,
    state: 'unknown',
    pendingPlanSync: (f.originalBinding?.binding as Record<string, unknown>).pendingPlanSync,
  });
}

function expectReceiptReadsOnly(f: Awaited<ReturnType<typeof fixture>>) {
  expect(f.requests.length).toBeGreaterThan(0);
  expect(f.requests.every((request) => request.method === 'GET')).toBe(true);
  expect(
    f.requests.every((request) =>
      request.path.endsWith('/app/workspace/app1/operations/original-operation'),
    ),
  ).toBe(true);
}

describe('SOP derived progress is not a session-wide prerequisite', () => {
  it.each(['status', 'checkpoint'] as const)(
    'keeps chat available when local plan %s metadata cannot be read',
    async (phase) => {
      const f = await fixture();
      if (phase === 'checkpoint')
        vi.spyOn(f.store, 'status').mockResolvedValue({
          bound: true,
          planDocId: 'plan1',
          state: 'ready',
        } as Awaited<ReturnType<typeof f.store.status>>);
      const read = vi
        .spyOn(f.storage, 'readAgentMetadata')
        .mockRejectedValueOnce(new Error('Local plan metadata unavailable'));
      const send = vi.fn(async function* (_input: Parameters<AgentSession['send']>[0]) {
        yield { type: 'text_delta' as const, text: 'Conversation continues.' };
      });
      const session = f.store.guardSession({ id: sessionId, send } as unknown as AgentSession);
      for await (const _event of session.send('Explain the next task')) {
        /* Consume the original send. */
      }
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0]?.[0]).toContain('Local plan metadata unavailable');
      expect(f.requests).toEqual([]);
      read.mockRestore();
      expect(await f.storage.readAgentMetadata(bindingKey)).toEqual(f.originalBinding);
      expect(await f.repository.get(stageId)).toEqual(f.originalStage);
    },
  );

  it('starts the real underlying send with the original unknown MD stage, without automatic recovery IO', async () => {
    const f = await fixture();
    const prepare = vi.spyOn(f.store, 'prepareContinuation');
    const recover = vi.spyOn(f.service, 'recoverArtifactStageReceipt');
    const resolver = vi.spyOn(f.service, 'resolveUncertainStage');
    const commit = vi.spyOn(f.service, 'commitStage');
    const restage = vi.spyOn(f.service, 'stageBusinessProgressFromBatch');
    const send = vi.fn(async function* (_input: Parameters<AgentSession['send']>[0]) {
      yield { type: 'text_delta' as const, text: 'Diagnosis remains available.' };
      yield { type: 'result' as const, result: 'No business write attempted.', isError: false };
    });
    const guarded = f.store.guardSession({ id: sessionId, send } as unknown as AgentSession);
    const attachments = [{ type: 'file' as const, uri: 'attachment://original' }];
    const input = { text: 'Explain the retained checkpoint', attachments };
    const events = [];
    for await (const event of guarded.send(input)) events.push(event);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ attachments });
    expect(events).toContainEqual({ type: 'text_delta', text: 'Diagnosis remains available.' });
    expect(prepare).not.toHaveBeenCalled();
    expect(recover).not.toHaveBeenCalled();
    expect(resolver).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    expect(restage).not.toHaveBeenCalled();
    expect(f.requests).toEqual([]);
    expect(await f.storage.readAgentMetadata(bindingKey)).toEqual(f.originalBinding);
    expect((await f.storage.readAgentMetadata(ledgerKey))?.batch).toEqual(originalLedger);
    await expectOriginalPendingRetained(f);
  });

  it('persists TodoWrite ledger updates before a failed MD receipt read and keeps its successful result', async () => {
    const f = await fixture();
    const prepare = vi.spyOn(f.store, 'prepareContinuation');
    const container = containerWithLedger();
    const nextLedger = structuredClone(originalLedger);
    nextLedger.items[0]!.status = 'in_progress';
    const rawResult = { content: 'Ledger advanced locally.', data: { savedLedger: true } };
    const executed = vi.fn();
    const protect = vi.fn(async () => {
      throw new Error('TodoWrite must not be a native plan-target write');
    });
    const tool = withLocodePlanCheckpoint(
      {
        name: 'TodoWrite',
        description: 'Durable ledger update fixture',
        inputSchema: { type: 'object' },
        effects: { workspace: 'none' },
        async *execute(_input, context) {
          executed();
          context.services.appState.set((state) => ({ ...state, batchProgress: nextLedger }));
          return rawResult;
        },
      },
      f.store,
      protect,
    );
    const { result } = await runTool(
      tool,
      { updates: [{ path: 'orders.api.json', status: 'in_progress' }] },
      container,
    );
    expect(executed).toHaveBeenCalledOnce();
    expect(protect).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(result.isError).toBeUndefined();
    expect(result.content).toContain(rawResult.content);
    expect(result.data).toMatchObject({ savedLedger: true });
    expect((await f.storage.readAgentMetadata(ledgerKey))?.batch).toEqual(nextLedger);
    expect(f.durableBatchAtReceiptReads).toEqual([nextLedger]);
    expect(f.onSyncError).toHaveBeenCalled();
    expectReceiptReadsOnly(f);
    await expectOriginalPendingRetained(f);
  });

  it.each([false, true])(
    'retains an independent business tool result (isError=%s) under the unknown MD stage',
    async (isError) => {
      const f = await fixture();
      const prepare = vi.spyOn(f.store, 'prepareContinuation');
      const container = containerWithLedger();
      const rawResult = {
        content: isError ? 'Original business operation failed.' : 'Business operation saved.',
        isError,
        data: { operationId: 'independent-business-operation', nativeValue: 42 },
      };
      const executed = vi.fn();
      const allowIndependent: NonNullable<
        Parameters<typeof withLocodePlanCheckpoint>[2]
      > = async () => {};
      const protect = vi.fn(allowIndependent);
      const tool = withLocodePlanCheckpoint(
        {
          name: 'mcp__locode_artifact__commit',
          description: 'Independent business target fixture',
          inputSchema: { type: 'object' },
          effects: { workspace: 'none', external: 'write' },
          taskEffect: 'save',
          async *execute() {
            executed();
            return rawResult;
          },
        },
        f.store,
        protect,
      );
      const input = { stageId: 'independent-business-stage' };
      const { result } = await runTool(tool, input, container);
      expect(executed).toHaveBeenCalledOnce();
      expect(protect).toHaveBeenCalledOnce();
      expect(protect.mock.calls[0]?.[3]).toEqual({ planDocId: 'plan1', stageId });
      expect(result.isError).toBe(isError);
      expect(result.content.startsWith(rawResult.content)).toBe(true);
      expect(result.data).toMatchObject(rawResult.data);
      expect(prepare).not.toHaveBeenCalled();
      if (isError) {
        expect(result).toBe(rawResult);
        expect(f.requests).toEqual([]);
      } else {
        expect((await f.storage.readAgentMetadata(ledgerKey))?.batch).toEqual(originalLedger);
        expectReceiptReadsOnly(f);
      }
      await expectOriginalPendingRetained(f);
    },
  );

  it('rejects a same-plan target locally, while allowing the following independent target', async () => {
    const f = await fixture();
    const container = containerWithLedger();
    const executed = vi.fn();
    const check: NonNullable<Parameters<typeof withLocodePlanCheckpoint>[2]> = async (
      _tool,
      input,
      _context,
      pending,
    ) => {
      if ((input as { fileIds: string[] }).fileIds.includes(pending.planDocId))
        throw new Error('The original plan target retains its unknown operation.');
    };
    const protect = vi.fn(check);
    const raw: RuntimeTool = {
      name: 'mcp__locode_artifact__stage',
      description: 'Native target stage fixture',
      inputSchema: { type: 'object' },
      effects: { workspace: 'none', external: 'write' },
      async *execute() {
        executed();
        return { content: 'Independent target staged.' };
      },
    };
    const tool = withLocodePlanCheckpoint(raw, f.store, protect);
    const refused = await runTool(tool, { fileIds: ['independent-api', 'plan1'] }, container);
    expect(refused.result).toMatchObject({
      isError: true,
      content: expect.stringContaining('unknown operation'),
    });
    expect(executed).not.toHaveBeenCalled();
    expect(protect).toHaveBeenCalledOnce();
    const accepted = await runTool(tool, { fileIds: ['independent-api'] }, container);
    expect(accepted.result.isError).toBeUndefined();
    expect(executed).toHaveBeenCalledOnce();
    expect(protect).toHaveBeenCalledTimes(2);
    expect(f.requests).toEqual([]);
    await expectOriginalPendingRetained(f);
  });

  it('retains owner checks on a pending native target without invoking the write or its callback', async () => {
    const f = await fixture();
    const foreign = f.makeStore({ ...owner, userCode: 'another-user' });
    await expect(foreign.readPendingPlanWrite(sessionId)).rejects.toThrow(
      /another application, tenant, user or engine/,
    );
    const executed = vi.fn();
    const protect = vi.fn(async () => {});
    const tool = withLocodePlanCheckpoint(
      {
        name: 'IndependentWrite',
        description: 'Owner validation fixture',
        inputSchema: { type: 'object' },
        effects: { workspace: 'none', external: 'write' },
        async *execute() {
          executed();
          return { content: 'Unexpected foreign write' };
        },
      },
      foreign,
      protect,
    );
    expect((await runTool(tool, {}, containerWithLedger())).result.isError).toBe(true);
    expect(executed).not.toHaveBeenCalled();
    expect(protect).not.toHaveBeenCalled();
    expect(f.requests).toEqual([]);
    expect(await f.storage.readAgentMetadata(bindingKey)).toEqual(f.originalBinding);
    await expectOriginalPendingRetained(f);
  });
});
