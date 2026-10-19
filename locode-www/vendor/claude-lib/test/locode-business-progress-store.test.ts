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
    recoverArtifactStageReceipt: vi.fn(async () => ({ committed: [{ fileId: 'plan-1' }] })),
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
  it.each(['状态', '进度'])(
    'rebases a %s-only edit before the next protected operation without treating prose as proof',
    async (label) => {
      const f = fixture();
      f.change(
        f
          .snapshot()
          .source.replace(
            'Result: Save the orders API.',
            `Result: Save the orders API.\n- ${label}：进行中（批次2）`,
          ),
      );
      const store = f.create();
      const ledger = batch();
      await store.bind('session-1', await f.baseline(), ledger);
      await f.persist(store, ledger);
      f.change(
        f
          .snapshot()
          .source.replace(
            `- ${label}：进行中（批次2）`,
            `- ${label}：已完成。本体草稿 v17 已回读。`,
          ),
      );
      const executed = vi.fn();
      const result = await runGuardedBatchUpdate(store, executed);
      expect(result.isError).toBeUndefined();
      expect(executed).toHaveBeenCalledOnce();
      expect(await store.status('session-1')).toMatchObject({ state: 'synchronized' });
      expect(f.snapshot().source).toContain(`- ${label}：已完成。本体草稿 v17 已回读。`);
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        ledger,
      );
      expect(ledger.items[0]!.status).toBe('pending');
    },
  );

  it.each(['进度记录', '成果与验证记录', 'Progress log'])(
    'rebases human %s observations without changing frozen work or accepting prose as proof',
    async (title) => {
      const f = fixture();
      f.change(`${f.snapshot().source}\n## ${title}\n- T01：已保存，尚未验证。\n`);
      const store = f.create();
      const ledger = batch();
      await store.bind('session-1', await f.baseline(), ledger);
      await f.persist(store, ledger);
      f.change(f.snapshot().source + '- T01：结构已核验，发布未验证。\n');
      const executed = vi.fn();
      expect((await runGuardedBatchUpdate(store, executed)).isError).toBeUndefined();
      expect(executed).toHaveBeenCalledOnce();
      expect(await store.status('session-1')).toMatchObject({ state: 'synchronized' });
      expect(f.snapshot().source).toContain('- T01：结构已核验，发布未验证。');
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        ledger,
      );
      expect(ledger.items[0]!.status).toBe('pending');

      f.change(f.snapshot().source + '\n## 新约束\n增加新的授权范围。\n');
      await expect(store.prepareContinuation('session-1')).rejects.toThrow(/plan context changed/);
      const continued = vi.fn();
      const result = await runGuardedBatchUpdate(store, continued);
      expect(result.isError).toBeUndefined();
      expect(continued).toHaveBeenCalledOnce();
      expect(await store.status('session-1')).toMatchObject({
        state: 'conflict',
        error: expect.stringMatching(/plan context changed/),
      });
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        ledger,
      );
    },
  );

  it('does not silently migrate a stored context fingerprint when progress normalization changes', async () => {
    const f = fixture();
    f.change(`${f.snapshot().source}\n## 进度记录\n- T01：尚未核验。\n`);
    const store = f.create();
    const ledger = batch();
    await store.bind('session-1', await f.baseline(), ledger);
    await f.persist(store, ledger);
    const key = 'locode-plan-binding-session-1';
    const saved = (await f.storage.readAgentMetadata(key))!;
    const oldDigest = await artifactDiffDigest('Original context with the prior progress log.');
    await f.storage.writeAgentMetadata(
      key,
      {
        ...saved,
        binding: { ...(saved.binding as Record<string, unknown>), contextDigest: oldDigest },
      },
      'session-1',
    );
    await expect(store.prepareContinuation('session-1')).rejects.toThrow(/plan context changed/);
    expect(await f.storage.readAgentMetadata(key)).toMatchObject({
      binding: { contextDigest: oldDigest, state: 'conflict' },
    });
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(ledger);
  });

  it.each([
    ['target', '- 完成条件：保存订单 API。', '- 完成条件：增加新的权限规则。'],
    ['dependency', '- 依赖：无', '- 依赖：T02'],
    ['acceptance', '- 核对：T01-A01 保留现有权限。', '- 核对：T01-A01 移除现有权限。'],
  ])(
    'reports a real %s edit without blocking the independent ledger operation',
    async (_kind, before, after) => {
      const f = fixture();
      f.change(
        f
          .snapshot()
          .source.replace(
            'Result: Save the orders API.',
            '- 完成条件：保存订单 API。\n- 依赖：无\n- 核对：T01-A01 保留现有权限。\n- 进度：进行中',
          ),
      );
      const store = f.create();
      const ledger = batch();
      await store.bind('session-1', await f.baseline(), ledger);
      await f.persist(store, ledger);
      f.change(f.snapshot().source.replace(before, after));
      await expect(store.prepareContinuation('session-1')).rejects.toThrow(/intent changed/);
      const executed = vi.fn();
      const result = await runGuardedBatchUpdate(store, executed);
      expect(result.isError).toBeUndefined();
      expect(executed).toHaveBeenCalledOnce();
      expect(await store.status('session-1')).toMatchObject({
        state: 'conflict',
        error: expect.stringMatching(/intent changed/),
      });
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        ledger,
      );
    },
  );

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

  it('binds readable dependencies ending in a Chinese full stop without editing the plan', async () => {
    const f = fixture();
    const source = f.snapshot().source + '- 依赖：T01。\n';
    f.change(source);
    const store = f.create();
    await store.bind('session-1', await f.baseline(['T01', 'T02']));
    expect(await store.status('session-1')).toMatchObject({
      bound: true,
      selectedTaskIds: ['T01', 'T02'],
      state: 'ready',
    });
    expect(f.snapshot().source).toBe(source);
    expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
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

  it('allows actual TodoWrite verification and inspection while reporting selected plan drift', async () => {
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
    expect(result.isError).toBeUndefined();
    expect(calls).toBe(1);
    expect(await store.status('session-1')).toMatchObject({ state: 'conflict' });
    const inspected = await runTool(tool, { inspect: 'orders.api.json' }, container);
    expect(inspected.result.isError).toBeUndefined();
    expect(calls).toBe(2);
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
    expect(f.service.recoverArtifactStageReceipt).toHaveBeenCalledWith('stage-1');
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
    expect(f.service.recoverArtifactStageReceipt).toHaveBeenCalledWith('stage-1');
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
    expect(f.service.recoverArtifactStageReceipt).not.toHaveBeenCalled();
    expect(await f.create().status('session-1')).not.toHaveProperty('pendingPlanSync');
  });

  it('retains unknown receipts and blocks continuation and new plan writes', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.persist(store);
    f.service.recoverArtifactStageReceipt.mockRejectedValue(
      new Error('Original plan write receipt remains unknown.'),
    );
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

  it.each(['task', 'context'])(
    'allows a recorded %s conflict to reach chat with advisory context and the original user text/ledger',
    async (kind) => {
      const f = fixture();
      const store = f.create();
      await store.bind('session-1', await f.baseline(), batch());
      await f.persist(store);
      f.change(
        f
          .snapshot()
          .source.replace(
            kind === 'task' ? 'Save the orders API.' : 'Build orders.',
            'Review the changed contract.',
          ),
      );
      await expect(store.prepareContinuation('session-1')).rejects.toThrow(
        kind === 'task' ? /intent changed/ : /plan context changed/,
      );
      await f.persist(store);
      const originalBinding = await f.storage.readAgentMetadata('locode-plan-binding-session-1');
      const sent = vi.fn();
      const input = { text: 'Continue by reviewing the original plan.', metadata: { keep: true } };
      const session = store.guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'test-review' };
        },
      } as never);
      const iterator = session.send(input)[Symbol.asyncIterator]();
      expect((await iterator.next()).done).toBe(false);
      await iterator.return?.();
      const submitted = sent.mock.calls[0]![0] as typeof input;
      expect(submitted.text.startsWith(input.text + '\n\n')).toBe(true);
      expect(submitted.text.replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '').trim()).toBe(
        input.text,
      );
      expect(submitted.metadata).toBe(input.metadata);
      expect(submitted.text).toContain('Plan guidance (host-observed; advisory');
      expect(submitted.text).toContain(
        'does not prevent chat, TodoWrite, or independent business work',
      );
      expect(submitted.text).toContain('"planDocId":"plan-1"');
      expect(submitted.text).toContain('"selectedTaskIds":["T01"]');
      expect(submitted.text).toContain('Follow the latest user instructions');
      expect(await store.status('session-1')).toMatchObject({
        state: 'conflict',
        recovery: 'review-and-bind',
      });
      const conflicted = await f.storage.readAgentMetadata('locode-plan-binding-session-1');
      expect(conflicted?.binding.taskIntents).toEqual(originalBinding?.binding.taskIntents);
      expect(conflicted?.binding.digest).toEqual(originalBinding?.binding.digest);
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        batch(),
      );
      expect(f.service.commitStage).toHaveBeenCalledTimes(1);
      expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['continue', '重试'])(
    'adds advisory guidance for a recorded conflict on short %s without forcing rebinding',
    async (text) => {
      const f = fixture();
      const store = f.create();
      await store.bind('session-1', await f.baseline(), batch());
      f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
      await f.persist(store);
      const sent = vi.fn();
      const iterator = store
        .guardSession({
          id: 'session-1',
          async *send(input: unknown) {
            sent(input);
            yield { type: 'review' };
          },
        } as never)
        .send(text)
        [Symbol.asyncIterator]();
      await iterator.next();
      await iterator.return?.();
      const submitted = sent.mock.calls[0]![0] as string;
      expect(typeof submitted).toBe('string');
      expect(submitted.replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '').trim()).toBe(
        text,
      );
      expect(submitted).toContain('Rebinding is not a prerequisite for unrelated work');
      expect(submitted).toContain(
        'Other targets keep their own normal permission, CAS and dependency checks',
      );
      expect(submitted).not.toContain('T07');
      expect(f.service.commitStage).not.toHaveBeenCalled();
      expect(await store.status('session-1')).toMatchObject({ state: 'conflict' });
    },
  );

  it('preserves attachments, metadata, trace, policy and existing context while adding only a recovery hint', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    await f.persist(store);
    const input = {
      text: '<locode-context>applicationId: app-1</locode-context>\n\n重试',
      createdAt: 1234,
      attachments: [{ type: 'file' as const, uri: 'docs/source.md' }],
      metadata: { original: true },
      trace: { rootSessionId: 'session-1', traceId: 'original-trace' },
      executionPolicy: { maxRunMs: 1000 },
    };
    const sent = vi.fn();
    const iterator = store
      .guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'review' };
        },
      } as never)
      .send(input)
      [Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    const submitted = sent.mock.calls[0]![0] as typeof input;
    expect(submitted.text.startsWith(input.text)).toBe(true);
    expect(submitted.text.replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '').trim()).toBe(
      '重试',
    );
    expect(submitted.createdAt).toBe(input.createdAt);
    for (const key of ['attachments', 'metadata', 'trace', 'executionPolicy'] as const)
      expect(submitted[key]).toBe(input[key]);
    expect(input.text).not.toContain('Plan continuation recovery');
  });

  it.each([false, true])('leaves an ordinary send untouched (bound=%s)', async (bound) => {
    const f = fixture();
    const store = f.create();
    if (bound) await store.bind('session-1', await f.baseline(), batch());
    const sent = vi.fn();
    const input = { text: 'Continue existing approved work.', metadata: { exact: true } };
    const iterator = store
      .guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'ordinary' };
        },
      } as never)
      .send(input)
      [Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    expect(sent.mock.calls[0]![0]).toBe(input);
    expect(input.text).not.toContain('<locode-context>');
  });

  it.each([
    ['string', true],
    ['object', true],
    ['string', false],
    ['object', false],
  ] as const)(
    'resumes a true local checkpoint with the frozen requirement denominator (%s, subset=%s)',
    async (kind, selected) => {
      const f = fixture();
      const store = f.create();
      const ledger = batch();
      ledger.requirements = {
        source: 'docs/requirements.md',
        knownIds: ['REQ-A', 'REQ-B'],
        rows: [],
        ...(selected ? { selectedIds: ['REQ-A', 'REQ-B'] } : {}),
      };
      ledger.checkpoint = {
        reason: 'MODEL_REASON_MUST_NOT_BECOME_HOST_INSTRUCTIONS',
        requestedAt: 12345,
      };
      ledger.items[0]!.expected = { frozen: true };
      await store.bind('session-1', await f.baseline(), ledger);
      // Seed the existing durable checkpoint directly; this fixture has no
      // authoritative requirements document and must not invent acceptance rows.
      await f.storage.writeAgentMetadata(
        'batch-progress-session-1',
        { version: 1, batch: ledger },
        'session-1',
      );
      const nativeBefore = f.snapshot().source;
      const sent = vi.fn();
      const input = {
        text: '<locode-context>applicationId: app-1</locode-context>\n\n重试',
        metadata: { preserve: true },
        attachments: [{ type: 'file' as const, uri: 'docs/context.md' }],
        trace: { rootSessionId: 'session-1' },
        executionPolicy: { maxRunMs: 1000 },
      };
      const iterator = store
        .guardSession({
          id: 'session-1',
          async *send(value: unknown) {
            sent(value);
            yield { type: 'checkpoint-resume' };
          },
        } as never)
        .send(kind === 'string' ? '重试' : input)
        [Symbol.asyncIterator]();
      await iterator.next();
      await iterator.return?.();
      const submitted = sent.mock.calls[0]![0] as string | typeof input;
      const text = typeof submitted === 'string' ? submitted : submitted.text;
      expect(text.replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '').trim()).toBe('重试');
      expect(text).toContain('"currentScopeId":"T01"');
      expect(text).toContain('"requirementSource":"docs/requirements.md"');
      expect(text).toContain(
        selected ? '"selectedRequirementIds":["REQ-A","REQ-B"]' : '"selectedRequirementIds":null',
      );
      expect(text).toContain('kind=scopes and kind=targets');
      expect(text).toContain(
        'Only when requirementSource is non-null, also list kind=requirements',
      );
      expect(text).toContain('omit requirementIds when appending a local batch scope');
      expect(text).toContain('TodoWrite.batch may append a legitimate new scope and targets');
      expect(text).toContain('Do not request a new bind solely because a checkpoint exists');
      expect(text).not.toContain('MODEL_REASON_MUST_NOT_BECOME_HOST_INSTRUCTIONS');
      expect(text).not.toContain('T07');
      expect(text).not.toContain('mcp__locode_plan__read');
      if (typeof submitted !== 'string')
        for (const key of ['metadata', 'attachments', 'trace', 'executionPolicy'] as const)
          expect(submitted[key]).toBe(input[key]);
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        ledger,
      );
      expect(f.snapshot().source).toBe(nativeBefore);
      expect(f.service.commitStage).not.toHaveBeenCalled();
    },
  );

  it('adds checkpoint guidance to a synchronized binding without another plan commit', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.checkpoint = { reason: 'Pause', requestedAt: 12345 };
    await store.bind('session-1', await f.baseline(), ledger);
    await f.persist(store, ledger);
    expect(await store.status('session-1')).toMatchObject({ state: 'synchronized' });
    const sent = vi.fn();
    const iterator = store
      .guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'resume' };
        },
      } as never)
      .send('重试')
      [Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    expect(sent.mock.calls[0]![0]).toContain('Checkpoint continuation guidance');
    expect(sent.mock.calls[0]![0]).toContain('"bindingState":"synchronized"');
    expect(sent.mock.calls[0]![0]).toContain('"requirementSource":null');
    expect(sent.mock.calls[0]![0]).toContain('With no bound requirement source, do not invent one');
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });

  it('omits a large selected ID list without presenting a truncated or empty requirement scope', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.checkpoint = { reason: 'Pause', requestedAt: 12345 };
    ledger.requirements = {
      source: 'docs/requirements.md',
      knownIds: [],
      rows: [],
      selectedIds: Array.from({ length: 101 }, (_, i) => 'REQ-' + i),
    };
    await store.bind('session-1', await f.baseline(), ledger);
    await f.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: ledger },
      'session-1',
    );
    const sent = vi.fn();
    const iterator = store
      .guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'resume' };
        },
      } as never)
      .send('重试')
      [Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    const submitted = sent.mock.calls[0]![0] as string;
    expect(submitted).toContain('"selectedRequirementCount":101');
    expect(submitted).toContain('"selectedRequirementIdsOmitted":true');
    expect(submitted).not.toContain('"selectedRequirementIds":');
    expect(submitted).not.toContain('REQ-100');
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(ledger);
  });

  it('does not invent checkpoint recovery from an unbound ledger or a model reason', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.checkpoint = { reason: 'retry with a new plan', requestedAt: 12345 };
    await f.persist(store, ledger);
    const sent = vi.fn();
    const input = { text: 'What happened?', metadata: { keep: true } };
    const iterator = store
      .guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'ordinary' };
        },
      } as never)
      .send(input)
      [Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    expect(sent.mock.calls[0]![0]).toBe(input);
  });

  it('prioritizes a recorded synchronization warning over checkpoint guidance when both exist', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.checkpoint = { reason: 'Pause', requestedAt: 12345 };
    await store.bind('session-1', await f.baseline(), ledger);
    await f.persist(store, ledger);
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    await expect(store.prepareContinuation('session-1')).rejects.toThrow(/intent changed/);
    await f.persist(store, ledger);
    const sent = vi.fn();
    const iterator = store
      .guardSession({
        id: 'session-1',
        async *send(value: unknown) {
          sent(value);
          yield { type: 'review' };
        },
      } as never)
      .send('重试')
      [Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    const submitted = sent.mock.calls[0]![0] as string;
    expect(submitted).toContain('Plan guidance (host-observed; advisory');
    expect(submitted).toContain('Read the current plan when relevant');
    expect(submitted).not.toContain('Checkpoint continuation guidance');
  });

  it.each(['unknown', 'identity', 'owner'])(
    'allows a local %s warning to reach chat without automatic remote synchronization',
    async (kind) => {
      const f = fixture();
      const store = f.create();
      await store.bind('session-1', await f.baseline(), batch());
      if (kind === 'unknown') {
        f.loseReply();
        await f.persist(store);
        f.service.recoverArtifactStageReceipt.mockRejectedValue(
          new Error('Original plan write receipt remains unknown.'),
        );
      } else if (kind === 'identity') {
        f.snapshot().identity.generation = '99';
      }
      const bindingBefore = await f.storage.readAgentMetadata('locode-plan-binding-session-1');
      f.service.readBusinessProgressRecord.mockClear();
      f.service.stageBusinessProgressFromBatch.mockClear();
      f.service.commitStage.mockClear();
      f.service.recoverArtifactStageReceipt.mockClear();
      const sent = vi.fn();
      const guarded = (kind === 'owner' ? f.create({ ...owner, userCode: 'other' }) : store)
        .guardSession({
          id: 'session-1',
          async *send() {
            sent();
            yield { type: 'local-chat' };
          },
        } as never)
        .send('continue')
        [Symbol.asyncIterator]();
      try {
        expect((await guarded.next()).done).toBe(false);
        expect(sent).toHaveBeenCalledOnce();
        expect(f.service.readBusinessProgressRecord).not.toHaveBeenCalled();
        expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
        expect(f.service.commitStage).not.toHaveBeenCalled();
        expect(f.service.recoverArtifactStageReceipt).not.toHaveBeenCalled();
        expect(await f.storage.readAgentMetadata('locode-plan-binding-session-1')).toEqual(
          bindingBefore,
        );
      } finally {
        await guarded.return?.();
      }
    },
  );

  it('admits an already persisted review conflict but retains its pending projection and old digests', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    await f.persist(store);
    const original = await f.storage.readAgentMetadata('locode-plan-binding-session-1');
    expect(original?.binding).toMatchObject({ state: 'conflict', pendingPlanSync: {} });
    const session = f.create().guardSession({
      id: 'session-1',
      async *send() {
        yield { type: 'review-existing-conflict' };
      },
    } as never);
    const iterator = session.send('review')[Symbol.asyncIterator]();
    expect((await iterator.next()).done).toBe(false);
    await iterator.return?.();
    expect(await f.storage.readAgentMetadata('locode-plan-binding-session-1')).toEqual(original);
    expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
    expect(f.service.commitStage).not.toHaveBeenCalled();
  });

  it.each([
    ['Read', { workspace: 'read' }],
    ['Skill', { workspace: 'none' }],
    ['ToolSearch', { workspace: 'none' }],
    ['mcp__locode_plan__read', { workspace: 'none', external: 'read' }],
  ])('allows %s observation while a reviewed bind is still required', async (name, effects) => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    await expect(store.prepareContinuation('session-1')).rejects.toThrow(/intent changed/);
    const writes = vi.spyOn(f.storage, 'writeAgentMetadata');
    const observed = vi.fn();
    const tool = withLocodePlanCheckpoint(
      {
        name,
        description: 'Observer',
        inputSchema: {},
        effects,
        async *execute() {
          observed();
          return { content: 'read result' };
        },
      } as never,
      store,
    );
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    expect((await runTool(tool, {}, container)).result.isError).toBeUndefined();
    expect(observed).toHaveBeenCalledOnce();
    expect(writes).not.toHaveBeenCalled();
  });

  it('leaves read-only managed delegation available when the Markdown context changed', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    const delegated = vi.fn();
    const tool = withLocodePlanCheckpoint(
      {
        name: 'mcp__locode_page__delegate',
        description: 'Delegate',
        inputSchema: {},
        managedDelegation: true,
        effects: { workspace: 'none', external: 'read' },
        async *execute() {
          delegated();
          return { content: 'Native delegation admitted' };
        },
      },
      store,
    );
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    expect((await runTool(tool, {}, container)).result.isError).toBeUndefined();
    expect(delegated).toHaveBeenCalledOnce();
  });

  it.each([
    ['CreateDirectory', { workspace: 'write' }],
    ['Delete', { workspace: 'write' }],
    ['Move', { workspace: 'write' }],
    ['mcp__locode_db__save_draft', { workspace: 'none', external: 'write' }],
    ['mcp__locode_menu__commit', { workspace: 'none', external: 'write' }],
    ['Agent', { workspace: 'none' }],
    ['UnclassifiedCustomTool', undefined],
  ])('does not add a global SOP gate to independent %s execution', async (name, effects) => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    const executed = vi.fn();
    const tool = withLocodePlanCheckpoint(
      {
        name,
        description: 'Potential mutation',
        inputSchema: { type: 'object' },
        effects,
        async *execute() {
          executed();
          return { content: 'Independent operation admitted' };
        },
      } as never,
      store,
    );
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    expect((await runTool(tool, {}, container)).result.isError).toBeUndefined();
    expect(executed).toHaveBeenCalledOnce();
    expect(f.service.commitStage).not.toHaveBeenCalled();
  });

  it.each(['todos', 'checkpoint'])(
    'allows durable TodoWrite %s while preserving list/inspect as pure observations',
    async (field) => {
      const f = fixture();
      const store = f.create();
      await store.bind('session-1', await f.baseline(), batch());
      f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
      const executed = vi.fn();
      const raw = {
        name: 'TodoWrite',
        description: 'Ledger fixture',
        inputSchema: { type: 'object' },
        effects: { workspace: 'none' as const },
        async *execute() {
          executed();
          return { content: 'observed' };
        },
      };
      const container = createTestContainer({ cwd: process.cwd() });
      container.sessionId = 'session-1';
      container.appState.set((state) => ({ ...state, batchProgress: batch() }));
      const tool = withLocodePlanCheckpoint(raw, store);
      expect((await runTool(tool, { [field]: {} }, container)).result.isError).toBeUndefined();
      expect(executed).toHaveBeenCalledOnce();
      expect(await store.status('session-1')).toMatchObject({ state: 'conflict' });
      expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(
        batch(),
      );
      executed.mockClear();
      const metadataWrites = vi.spyOn(f.storage, 'writeAgentMetadata');
      for (const input of [{ inspect: 'orders.api.json' }, { list: { kind: 'targets' } }]) {
        expect((await runTool(tool, input, container)).result.isError).toBeUndefined();
      }
      expect(executed).toHaveBeenCalledTimes(2);
      expect(metadataWrites).not.toHaveBeenCalled();
      expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
    },
  );

  it('keeps status/inspect and receipt previews read-only even with an unknown operation', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.persist(store);
    f.service.recoverArtifactStageReceipt.mockRejectedValue(
      new Error('Original plan write receipt remains unknown.'),
    );
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    container.appState.set((state) => ({ ...state, batchProgress: batch() }));
    const writes = vi.spyOn(f.storage, 'writeAgentMetadata');
    const statusTool = withLocodePlanCheckpoint(createLocodePlanHostTools(store)[0]!, store);
    expect(
      (await runTool(statusTool, { action: 'status' }, container)).result.isError,
    ).toBeUndefined();
    const observed = vi.fn();
    const preview = withLocodePlanCheckpoint(
      {
        name: 'mcp__locode_artifact__resolve_uncertain',
        description: 'Receipt preview',
        inputSchema: { type: 'object' },
        effects: {
          workspace: 'none',
          external: 'write',
          observationOnly: (input: unknown) =>
            (input as { confirmResolve?: boolean }).confirmResolve !== true,
        },
        async *execute() {
          observed();
          return { content: 'original receipt observed' };
        },
      },
      store,
      async (_tool, input, _context, pending) => {
        const value = input as { stageId?: string; confirmResolve?: boolean };
        if (value.confirmResolve && value.stageId === pending.stageId)
          throw new Error('The original plan operation remains unknown; retain its receipt.');
      },
    );
    expect(
      (await runTool(preview, { stageId: 'stage-1', confirmResolve: false }, container)).result
        .isError,
    ).toBeUndefined();
    expect(observed).toHaveBeenCalledOnce();
    expect(writes).not.toHaveBeenCalled();
    expect(f.service.recoverArtifactStageReceipt).not.toHaveBeenCalled();
    expect(
      (await runTool(preview, { stageId: 'stage-1', confirmResolve: true }, container)).result
        .isError,
    ).toBe(true);
    expect(observed).toHaveBeenCalledOnce();
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });

  it('requires explicit binding permission before clearing a review conflict and preserves frozen work', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.items[0]!.expected = { frozen: 'original intent' };
    await store.bind('session-1', await f.baseline(), ledger);
    await f.persist(store, ledger);
    f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
    await expect(store.prepareContinuation('session-1')).rejects.toThrow(/intent changed/);
    const tool = withLocodePlanCheckpoint(createLocodePlanHostTools(store)[0]!, store);
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    container.appState.set((state) => ({ ...state, batchProgress: ledger }));
    container.permissionChannel.request = async function* () {
      return { behavior: 'deny' };
    };
    expect(
      (await runTool(tool, { action: 'bind', ...(await f.baseline()) }, container)).result.isError,
    ).toBe(true);
    expect(await store.status('session-1')).toMatchObject({ state: 'conflict' });
    // A declined explicit bind never detaches or resets the old binding implicitly.
    expect(await store.findPlanSession('plan-1')).toBe('session-1');
    container.permissionChannel.request = async function* () {
      return { behavior: 'allow' };
    };
    expect(
      (await runTool(tool, { action: 'bind', ...(await f.baseline()) }, container)).result.isError,
    ).toBeUndefined();
    expect(await store.status('session-1')).toMatchObject({ state: 'synchronized' });
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(ledger);
  });

  it.each([true, false])(
    'keeps child writes local to their original root identity (trace=%s)',
    async (hasTrace) => {
      const f = fixture();
      const store = f.create();
      await store.bind('session-1', await f.baseline(), batch());
      f.change(f.snapshot().source.replace('Save the orders API.', 'Changed intent.'));
      const executed = vi.fn();
      const tool = withLocodePlanCheckpoint(
        {
          name: 'Write',
          description: 'Child write',
          inputSchema: {},
          effects: { workspace: 'write' },
          async *execute() {
            executed();
            return { content: 'Independent child write admitted' };
          },
        },
        store,
      );
      const container = createTestContainer({ cwd: process.cwd() });
      container.sessionId = 'child-session';
      const iterator = tool.execute({}, {
        agentId: 'child-1',
        trace: hasTrace ? { rootSessionId: 'session-1' } : undefined,
        services: { sessionId: 'child-session' },
      } as never);
      const result = await iterator.next();
      expect(result.done).toBe(true);
      if (hasTrace) expect(result.done && result.value.isError).toBeUndefined();
      else expect(result.done && result.value.isError).toBe(true);
      expect(executed).toHaveBeenCalledTimes(hasTrace ? 1 : 0);
      expect(f.service.commitStage).not.toHaveBeenCalled();
    },
  );
});

async function runGuardedBatchUpdate(store: LocodeBusinessProgressStore, executed: () => void) {
  const tool = withLocodePlanCheckpoint(
    {
      name: 'TodoWrite',
      description: 'Protected batch update fixture',
      inputSchema: { type: 'object' },
      async *execute() {
        executed();
        return { content: 'The protected operation ran; no acceptance evidence was created.' };
      },
    },
    store,
  );
  const container = createTestContainer({ cwd: process.cwd() });
  container.sessionId = 'session-1';
  container.appState.set((state) => ({ ...state, batchProgress: batch() }));
  return (
    await runTool(
      tool,
      { updates: [{ path: 'orders.api.json', status: 'in_progress' }] },
      container,
    )
  ).result;
}
