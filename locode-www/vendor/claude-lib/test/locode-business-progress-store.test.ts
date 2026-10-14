import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryStorageAdapter,
  projectBusinessProgress,
  type BatchProgress,
} from '../packages/core/src/browser.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { renderBusinessPlan } from '../packages/locode-mcp/src/businessProgressService.js';
import { parseMarkdownPlan } from '../packages/locode-mcp/src/planMarkdown.js';
import {
  LocodeBusinessProgressStore,
  createLocodePlanHostTools,
  withLocodePlanCheckpoint,
} from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import { createTestContainer, runTool } from './helpers.js';

const owner = { applicationId: 'app-1', topUnit: 'tenant-1', userCode: 'developer' };
const batch = (): BatchProgress => ({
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
});
function fixture() {
  const storage = createMemoryStorageAdapter();
  let snapshot = {
    identity: {
      applicationId: 'app-1',
      planDocId: 'plan-1',
      generation: '2',
      nodeRevision: '3',
      contentRevision: '4',
    },
    name: 'Plan',
    source:
      '# Orders plan\n\n## Goal\nBuild orders.\n\n## Tasks\n### T01 Build orders\nResult: Save the orders API.\n\n### T02 Later page\nResult: Build the page later.\n',
  };
  let stagedSource = '';
  let replyLost = false;
  const service = {
    readBusinessProgressRecord: vi.fn(async () => ({
      snapshot: structuredClone(snapshot),
      plan: await parseMarkdownPlan(snapshot.source),
      digest: await artifactDiffDigest(snapshot.source),
    })),
    stageBusinessProgressFromBatch: vi.fn(async (_baseline, ledger, evidence, _signal, taskIds) => {
      stagedSource = renderBusinessPlan(
        snapshot.source,
        projectBusinessProgress(ledger, { identity: snapshot.identity, evidence }),
        taskIds,
      );
      return {
        ok: true,
        stageId: 'stage-' + service.stageBusinessProgressFromBatch.mock.calls.length,
      };
    }),
    commitStage: vi.fn(async () => {
      snapshot = {
        ...snapshot,
        identity: {
          ...snapshot.identity,
          nodeRevision: String(Number(snapshot.identity.nodeRevision) + 1),
          contentRevision: String(Number(snapshot.identity.contentRevision) + 1),
        },
        source: stagedSource,
      };
      if (replyLost) throw new Error('Response lost after native commit');
      return { committed: [{ fileId: 'plan-1' }] };
    }),
    resolveUncertainStage: vi.fn(async () => ({ status: 'committed' })),
    readArtifactStageDispatchState: vi.fn(async () => 'uncertain'),
  };
  const prepareStage = vi.fn(async () => undefined);
  const refreshWorkspace = vi.fn(async () => undefined);
  const create = (boundOwner = owner, engineId = 'claude') =>
    new LocodeBusinessProgressStore({
      storage,
      service: service as never,
      owner: boundOwner,
      engineId,
      prepareStage,
      refreshWorkspace,
    });
  const baseline = async (selectedTaskIds = ['T01']) => ({
    planDocId: snapshot.identity.planDocId,
    selectedTaskIds,
    expectedGeneration: snapshot.identity.generation,
    expectedNodeRevision: snapshot.identity.nodeRevision,
    expectedContentRevision: snapshot.identity.contentRevision,
    expectedDigest: await artifactDiffDigest(snapshot.source),
  });
  const persist = (store: LocodeBusinessProgressStore, ledger = batch()) =>
    store.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: ledger },
      'session-1',
    );
  const change = (source: string) => {
    snapshot = {
      ...snapshot,
      source,
      identity: {
        ...snapshot.identity,
        contentRevision: String(Number(snapshot.identity.contentRevision) + 1),
      },
    };
  };
  return {
    storage,
    service,
    create,
    baseline,
    persist,
    prepareStage,
    refreshWorkspace,
    change,
    snapshot: () => snapshot,
    loseReply: () => {
      replyLost = true;
    },
    restoreReplies: () => {
      replyLost = false;
    },
  };
}

describe('ordinary Markdown plan binding and durable plan-only synchronization', () => {
  it('never selects a plan implicitly and retains the complete local ledger', async () => {
    const f = fixture();
    const store = f.create();
    await f.persist(store);
    expect(f.service.readBusinessProgressRecord).not.toHaveBeenCalled();
    expect(await store.status('session-1')).toEqual({ bound: false });
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(batch());
  });

  it('persists selected task IDs and original session identity independently of the Markdown', async () => {
    const f = fixture();
    const store = f.create();
    const local = batch();
    local.items[0]!.expected = { originalFrozenIntent: true };
    expect(await store.bind('session-1', await f.baseline(), local)).toEqual(local);
    await f.persist(store, local);
    expect(await f.create().findPlanSession('plan-1')).toBe('session-1');
    expect(await f.create().status('session-1')).toMatchObject({
      selectedTaskIds: ['T01'],
      engineId: 'claude',
    });
    expect((await f.create().storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
      local,
    );
    expect(f.snapshot().source).not.toContain('locode-progress');
    expect(f.snapshot().source).not.toContain('originalFrozenIntent');
    expect(f.snapshot().source).toContain('### T02 Later page');
  });

  it('allows an empty Markdown plan to bind without inventing a batch or completion', async () => {
    const f = fixture();
    f.change('# Empty plan\n');
    expect(await f.create().bind('session-1', await f.baseline([]))).toBeUndefined();
    expect(await f.storage.readAgentMetadata('batch-progress-session-1')).toBeUndefined();
    expect(f.service.commitStage).not.toHaveBeenCalled();
  });

  it('rejects duplicate, unknown and unspecified task scopes', async () => {
    const f = fixture();
    await expect(f.create().bind('session-1', await f.baseline(['T01', 'T01']))).rejects.toThrow(
      /distinct/,
    );
    await expect(f.create().bind('session-1', await f.baseline(['missing']))).rejects.toThrow(
      /absent/,
    );
    await expect(f.create().bind('session-1', await f.baseline([]))).rejects.toThrow(/Explicitly/);
    expect(f.service.commitStage).not.toHaveBeenCalled();
  });

  it('requires exact baselines and tells another root to resume the original session', async () => {
    const f = fixture();
    const store = f.create();
    const baseline = await f.baseline();
    await expect(store.bind('session-1', { ...baseline, expectedDigest: 'wrong' })).rejects.toThrow(
      /exact/,
    );
    await store.bind('session-1', baseline);
    await expect(f.create().bind('session-2', baseline)).rejects.toThrow(
      /original session: session-1/,
    );
  });

  it('uses stage, commit and independent readback, then deduplicates unchanged batch saves', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    await f.persist(store);
    await f.persist(store);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(1);
    expect(f.service.stageBusinessProgressFromBatch.mock.calls[0]![4]).toEqual(['T01']);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(await store.status('session-1')).toMatchObject({
      state: 'synchronized',
      identity: { contentRevision: '5' },
    });
    expect(await store.status('session-1')).not.toHaveProperty('pendingPlanSync');
  });

  it('rebases a human edit to an unselected task and preserves that prose', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(
      f
        .snapshot()
        .source.replace('Build the page later.', 'Use the existing page and preserve its filters.'),
    );
    await f.persist(store);
    expect(f.snapshot().source).toContain('Use the existing page and preserve its filters.');
    expect(await store.status('session-1')).toMatchObject({ state: 'synchronized' });
  });

  it('stops selected intent changes before writes without discarding local work', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(
      f
        .snapshot()
        .source.replace('Save the orders API.', 'Save orders with a new permission rule.'),
    );
    await f.persist(store);
    expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
    expect(await store.status('session-1')).toMatchObject({
      state: 'conflict',
      pendingPlanSync: true,
    });
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(batch());
  });

  it('rebinds reviewed task prose without reducing old targets, checks or frozen intent', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.items[0]!.expected = { frozen: true };
    await store.bind('session-1', await f.baseline(), ledger);
    await f.persist(store, ledger);
    f.change(
      f
        .snapshot()
        .source.replace('Save the orders API.', 'Add the explicitly reviewed permission rule.'),
    );
    await expect(store.prepareContinuation('session-1')).rejects.toThrow(/intent changed/);
    expect(await store.bind('session-1', await f.baseline(), ledger)).toEqual(ledger);
    expect((await store.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
      ledger,
    );
  });

  it('blocks TodoWrite verification after selected plan drift while allowing its inspector', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(
      f.snapshot().source.replace('Save the orders API.', 'Use the changed business contract.'),
    );
    let calls = 0;
    const raw = {
      name: 'TodoWrite',
      description: 'Test verifier',
      inputSchema: { type: 'object' },
      async *execute() {
        calls++;
        return { content: 'Actual verifier called' };
      },
    };
    const tool = withLocodePlanCheckpoint(raw as never, store);
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    container.appState.set((state) => ({ ...state, batchProgress: batch() }));
    const { result } = await runTool(
      tool,
      { updates: [{ path: 'orders.api.json', status: 'verify' }] },
      container,
    );
    expect(result.isError).toBe(true);
    expect(calls).toBe(0);
    expect(await store.status('session-1')).toMatchObject({ state: 'conflict' });
    const inspected = await runTool(tool, { inspect: 'orders.api.json' }, container);
    expect(inspected.result.isError).toBeUndefined();
    expect(calls).toBe(1);
  });

  it('retains pendingPlanSync when staging fails and retries only the plan using the same ledger', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.service.stageBusinessProgressFromBatch.mockRejectedValueOnce(
      new Error('Plan endpoint unavailable'),
    );
    await f.persist(store);
    expect(await store.status('session-1')).toMatchObject({
      state: 'pending',
      pendingPlanSync: true,
    });
    expect(f.service.commitStage).not.toHaveBeenCalled();
    await store.prepareContinuation('session-1');
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(2);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(await store.status('session-1')).toMatchObject({ state: 'synchronized' });
  });

  it('restores uncertain plan commits through the original receipt without another POST', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.persist(store);
    expect(await store.status('session-1')).toMatchObject({
      state: 'unknown',
      pendingStageId: 'stage-1',
      pendingPlanSync: true,
    });
    await expect(store.detach('session-1')).rejects.toThrow(/recovery/);
    await f.create().prepareContinuation('session-1');
    expect(f.service.resolveUncertainStage).toHaveBeenCalledWith('stage-1', false);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(1);
    expect(await f.create().status('session-1')).toMatchObject({ state: 'synchronized' });
  });

  it('synchronizes a newer durable batch after recovering an older plan commit', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.persist(store);
    const newer = batch();
    newer.items[0]!.status = 'in_progress';
    await f.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: newer },
      'session-1',
    );
    f.restoreReplies();
    await f.create().prepareContinuation('session-1');
    expect(f.service.commitStage).toHaveBeenCalledTimes(2);
    expect(f.service.resolveUncertainStage).toHaveBeenCalledWith('stage-1', false);
    expect(f.snapshot().source).toContain('in_progress');
    expect(await f.create().status('session-1')).toMatchObject({ state: 'synchronized' });
  });

  it('does not clear pendingPlanSync until committed Markdown is independently read back', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    const commit = f.service.commitStage.getMockImplementation()!;
    f.service.commitStage.mockImplementationOnce(async () => {
      const result = await commit();
      f.service.readBusinessProgressRecord.mockRejectedValueOnce(new Error('Readback unavailable'));
      return result;
    });
    await f.persist(store);
    expect(await store.status('session-1')).toMatchObject({
      pendingPlanSync: true,
      lastOperation: { status: 'committed' },
    });
    await f.create().prepareContinuation('session-1');
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.service.resolveUncertainStage).not.toHaveBeenCalled();
    expect(await f.create().status('session-1')).not.toHaveProperty('pendingPlanSync');
  });

  it('retains unknown receipts and blocks continuation and new plan writes', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.persist(store);
    f.service.resolveUncertainStage.mockResolvedValue({ status: 'unknown' });
    await expect(f.create().prepareContinuation('session-1')).rejects.toThrow(/unknown/);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(1);
  });

  it('rejects tenant, user and engine substitution while retaining the local ledger', async () => {
    const f = fixture();
    await f.create().bind('session-1', await f.baseline(), batch());
    await f.persist(f.create());
    expect(await f.create({ ...owner, userCode: 'other' }).status('session-1')).toMatchObject({
      bound: false,
      state: 'conflict',
    });
    await expect(f.create(owner, 'pi').findPlanSession('plan-1')).rejects.toThrow(/engine/);
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(batch());
  });

  it('detaches only synchronized plans and preserves their original batch and receipts', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    await f.persist(store);
    await store.detach('session-1');
    expect(await store.findPlanSession('plan-1')).toBeUndefined();
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(batch());
  });

  it('claims a plan exclusively when two fresh sessions bind inside their first sends', async () => {
    const f = fixture();
    const baseline = await f.baseline();
    const held = new Set<string>();
    const lockRequests: Array<{ name: string; ifAvailable: boolean }> = [];
    vi.stubGlobal('navigator', {
      locks: {
        async request(
          name: string,
          options: { ifAvailable: boolean },
          callback: (lock: { name: string } | null) => Promise<void>,
        ) {
          lockRequests.push({ name, ifAvailable: options.ifAvailable });
          if (held.has(name)) return callback(null);
          held.add(name);
          try {
            await callback({ name });
          } finally {
            held.delete(name);
          }
        },
      },
    });
    let allowRead!: () => void;
    let reading!: () => void;
    const readStarted = new Promise<void>((resolve) => {
      reading = resolve;
    });
    const readRelease = new Promise<void>((resolve) => {
      allowRead = resolve;
    });
    const originalRead = f.service.readBusinessProgressRecord.getMockImplementation()!;
    f.service.readBusinessProgressRecord.mockImplementationOnce(async () => {
      reading();
      await readRelease;
      return originalRead();
    });
    const firstStore = f.create();
    const secondStore = f.create();
    const makeSession = (id: string, store: LocodeBusinessProgressStore) =>
      store.guardSession({
        id,
        async *send() {
          await store.bind(id, baseline);
          yield { type: 'bound' };
        },
      } as never);
    const first = makeSession('fresh-1', firstStore).send('Use this plan')[Symbol.asyncIterator]();
    const firstResult = first.next();
    try {
      await readStarted;
      const second = makeSession('fresh-2', secondStore)
        .send('Use this plan')
        [Symbol.asyncIterator]();
      await expect(second.next()).rejects.toThrow(/already running/);
      expect(f.service.readBusinessProgressRecord).toHaveBeenCalledTimes(1);
      expect(await secondStore.status('fresh-2')).toEqual({ bound: false });
      const claims = lockRequests.filter((request) => request.name.startsWith('locode-plan-bind-'));
      expect(claims).toHaveLength(2);
      expect(claims[0]!.name).toBe(claims[1]!.name);
      expect(claims.every((request) => request.ifAvailable)).toBe(true);
      allowRead();
      expect((await firstResult).done).toBe(false);
      expect(await firstStore.findPlanSession('plan-1')).toBe('fresh-1');
      await first.return?.();
      const retry = makeSession('fresh-2', secondStore)
        .send('Use this plan')
        [Symbol.asyncIterator]();
      await expect(retry.next()).rejects.toThrow(/original session: fresh-1/);
      expect(f.service.commitStage).not.toHaveBeenCalled();
    } finally {
      allowRead();
      await firstResult;
      await first.return?.();
      vi.unstubAllGlobals();
    }
  });

  it('rejects a duplicate active send immediately and releases its local ownership after stopping', async () => {
    const f = fixture();
    await f.create().bind('session-1', await f.baseline());
    let finish!: () => void;
    const hold = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const session = {
      id: 'session-1',
      async *send() {
        yield { type: 'test' };
        await hold;
      },
    };
    const original = f
      .create()
      .guardSession(session as never)
      .send('continue')
      [Symbol.asyncIterator]();
    await original.next();
    const duplicate = f
      .create()
      .guardSession(session as never)
      .send('continue')
      [Symbol.asyncIterator]();
    await expect(duplicate.next()).rejects.toThrow(/already running/);
    finish();
    await original.next();
    const resumed = f
      .create()
      .guardSession(session as never)
      .send('continue')
      [Symbol.asyncIterator]();
    expect((await resumed.next()).done).toBe(false);
    await resumed.return?.();
  });

  it('binds via the host tool and reports plan sync without changing business outcomes', async () => {
    const f = fixture();
    const store = f.create();
    const tool = withLocodePlanCheckpoint(createLocodePlanHostTools(store)[0]!, store);
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    container.appState.set((state) => ({ ...state, batchProgress: batch() }));
    const { result } = await runTool(tool, { action: 'bind', ...(await f.baseline()) }, container);
    expect(result.isError).toBeUndefined();
    expect(result.data).toMatchObject({
      planSynchronization: { state: 'synchronized', selectedTaskIds: ['T01'] },
    });
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });
});
