import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryStorageAdapter,
  projectBusinessProgress,
  type BatchProgress,
} from '../packages/core/src/browser.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import {
  parseBusinessPlan,
  renderBusinessPlan,
} from '../packages/locode-mcp/src/businessProgressService.js';
import {
  LocodeBusinessProgressStore,
  mergeBusinessBatches,
  createLocodeProgressHostTools,
  withLocodeProgressCheckpoint,
} from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import { createTestContainer, runTool } from './helpers.js';

const owner = { applicationId: 'app-1', topUnit: 'tenant-1', userCode: 'developer' };
const batch = (): BatchProgress => ({
  id: 'phase-1',
  objective: 'Build orders',
  scopes: [{ id: 'phase-1', objective: 'Build orders', targets: ['orders.api.json'] }],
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
    source: '# Reviewed plan\n',
  };
  let stagedSource = '';
  let unknown = false;
  const service = {
    readBusinessProgressRecord: vi.fn(async () => ({
      snapshot: structuredClone(snapshot),
      progress: parseBusinessPlan(snapshot),
      digest: await artifactDiffDigest(snapshot.source),
    })),
    stageBusinessProgressFromBatch: vi.fn(async (_baseline, ledger, evidence) => {
      stagedSource = renderBusinessPlan(
        snapshot.source,
        projectBusinessProgress(ledger, { identity: snapshot.identity, evidence }),
      );
      return { ok: true, stageId: 'stage-1' };
    }),
    commitStage: vi.fn(async () => {
      snapshot = {
        ...snapshot,
        identity: { ...snapshot.identity, nodeRevision: '4', contentRevision: '5' },
        source: stagedSource,
      };
      if (unknown) throw new Error('Response lost after native commit');
      return { committed: [{ fileId: 'plan-1' }] };
    }),
    resolveUncertainStage: vi.fn(async () => ({ status: 'committed' })),
    readArtifactStageDispatchState: vi.fn(async () => 'uncertain'),
  };
  const prepareStage = vi.fn(async () => undefined);
  const refreshWorkspace = vi.fn(async () => undefined);
  const create = (boundOwner = owner) =>
    new LocodeBusinessProgressStore({
      storage,
      service: service as never,
      owner: boundOwner,
      prepareStage,
      refreshWorkspace,
    });
  const baseline = async () => ({
    planDocId: snapshot.identity.planDocId,
    expectedGeneration: snapshot.identity.generation,
    expectedNodeRevision: snapshot.identity.nodeRevision,
    expectedContentRevision: snapshot.identity.contentRevision,
    expectedDigest: await artifactDiffDigest(snapshot.source),
  });
  const checkpoint = (store: LocodeBusinessProgressStore, ledger = batch()) =>
    store.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: ledger },
      'session-1',
    );
  return {
    create,
    baseline,
    checkpoint,
    service,
    storage,
    prepareStage,
    refreshWorkspace,
    snapshot: () => snapshot,
    change: () => {
      snapshot = {
        ...snapshot,
        source: snapshot.source + '\nReviewed correction',
        identity: { ...snapshot.identity, contentRevision: '6' },
      };
    },
    loseReply: () => {
      unknown = true;
    },
  };
}

describe('selected shared plan checkpoint integration', () => {
  it('automatically persists current host evidence and restores it only as history', async () => {
    const f = fixture();
    const store = f.create();
    const ledger = batch();
    ledger.items[0]!.verification = {
      saved: true,
      valid: true,
      checksPassed: true,
      readback: 'matched',
      fingerprint: 'current-api',
      checkedAt: 100,
      details: [],
    };
    ledger.businessEvidence = [
      {
        target: 'orders.api.json',
        layer: 'runtime',
        source: 'test-run',
        evidenceId: 'actual-host-run-1',
        fingerprint: 'current-api',
        checkedAt: 110,
        state: 'passed',
      },
    ];
    await store.bind('session-1', await f.baseline(), ledger);
    await f.checkpoint(store, ledger);
    expect(parseBusinessPlan(f.snapshot())!.targets[0]!.layers.runtime).toBe('passed');
    expect(parseBusinessPlan(f.snapshot())!.targets[0]!.evidence).toEqual(ledger.businessEvidence);
    await f.storage.writeAgentMetadata('batch-progress-session-1', { version: 1 });
    const resumed = (await f.create().storage.readAgentMetadata('batch-progress-session-1'))!
      .batch as BatchProgress;
    expect(resumed.businessEvidence).toMatchObject([
      { evidenceId: 'actual-host-run-1', historical: true },
    ]);
    expect(
      projectBusinessProgress(resumed, { identity: f.snapshot().identity }).targets[0]!.layers
        .runtime,
    ).toBe('stale');
  });
  it('preserves the current local receipt over an imported observation for the same target and layer', async () => {
    const local = batch();
    const remote = batch();
    const proof = {
      target: 'orders.api.json',
      layer: 'runtime' as const,
      source: 'test-run' as const,
      evidenceId: 'current',
      fingerprint: 'current-api',
      checkedAt: 110,
      state: 'failed' as const,
    };
    local.businessEvidence = [proof];
    remote.businessEvidence = [{ ...proof, evidenceId: 'older', state: 'passed' }];
    expect((await mergeBusinessBatches(local, remote)).businessEvidence).toEqual([proof]);
  });
  it('keeps a proven commit recoverable when the current document read fails', async () => {
    const f = fixture();
    const original = f.create();
    await original.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.checkpoint(original);
    f.service.readBusinessProgressRecord.mockRejectedValueOnce(
      new Error('Current plan body is unavailable'),
    );
    const resumed = f.create();
    await f.checkpoint(resumed);
    expect(await resumed.status('session-1')).toMatchObject({
      state: 'conflict',
      lastOperation: { stageId: 'stage-1', status: 'committed' },
    });
    expect(await resumed.status('session-1')).not.toHaveProperty('pendingStageId');
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    await expect(resumed.bind('session-1', await f.baseline(), batch())).resolves.toBeDefined();
  });
  it('retains a proven commit as history when the plan changes before recovery, without replay', async () => {
    const f = fixture();
    const original = f.create();
    await original.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.checkpoint(original);
    f.change();
    const recovered = f.create();
    await f.checkpoint(recovered);
    const status = await recovered.status('session-1');
    expect(status).toMatchObject({
      state: 'conflict',
      lastOperation: { stageId: 'stage-1', status: 'committed' },
    });
    expect(status).not.toHaveProperty('pendingStageId');
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.service.resolveUncertainStage).toHaveBeenCalledWith('stage-1', false);
    await expect(recovered.bind('session-1', await f.baseline(), batch())).resolves.toBeDefined();
    expect(await recovered.status('session-1')).toMatchObject({
      state: 'ready',
      lastOperation: { stageId: 'stage-1', status: 'committed' },
    });
  });
  it('closes a proven undispatched/rejected operation without resending it and permits explicit rebinding', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.service.commitStage.mockRejectedValueOnce(new Error('Native CAS rejected the operation'));
    await f.checkpoint(store);
    f.service.readArtifactStageDispatchState.mockResolvedValueOnce('not-dispatched-or-rejected');
    await f.checkpoint(store);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.service.resolveUncertainStage).not.toHaveBeenCalled();
    expect(await store.status('session-1')).toMatchObject({
      state: 'conflict',
      lastOperation: { stageId: 'stage-1', status: 'not-dispatched-or-rejected' },
    });
    await expect(store.bind('session-1', await f.baseline(), batch())).resolves.toBeDefined();
  });
  it('does not resurrect a corrected predicate from an older shared checkpoint', async () => {
    const local = batch();
    const remote = batch();
    const previous = local.items[0]!.checks[0]!;
    const replacement = { pointer: '/name', equals: 'renamed-orders' };
    local.items[0]!.checks = [replacement];
    local.items[0]!.checkRevisions = [
      { at: 30, reason: 'Approved title changed', previous, replacement },
    ];
    expect((await mergeBusinessBatches(local, remote)).items[0]!.checks).toEqual([replacement]);
    const restored = await mergeBusinessBatches(remote, local);
    expect(restored.items[0]!.checks).toEqual([replacement]);
    expect(restored.items[0]!.checkRevisions).toEqual(local.items[0]!.checkRevisions);
  });
  it('never selects or writes a plan implicitly', async () => {
    const f = fixture();
    const store = f.create();
    await f.checkpoint(store);
    expect(f.service.readBusinessProgressRecord).not.toHaveBeenCalled();
    expect(await store.status('session-1')).toEqual({ bound: false });
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(batch());
  });
  it('uses exact native baselines and the existing stage/commit, then skips identical checkpoints', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    await f.checkpoint(store);
    await f.checkpoint(store);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(1);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.prepareStage).toHaveBeenCalledTimes(2);
    expect(f.refreshWorkspace).toHaveBeenCalledTimes(1);
    expect(f.snapshot().source).toContain('# Reviewed plan');
    expect(await store.status('session-1')).toMatchObject({
      state: 'synchronized',
      identity: { contentRevision: '5' },
    });
  });
  it('stops on a changed plan without overwriting or losing the local ledger', async () => {
    const f = fixture();
    const store = f.create();
    await store.bind('session-1', await f.baseline(), batch());
    f.change();
    await f.checkpoint(store);
    expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
    expect(await store.status('session-1')).toMatchObject({ state: 'conflict' });
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(batch());
  });
  it('preserves uncertain stage across reconstructed hosts and uses read-only recovery', async () => {
    const f = fixture();
    const first = f.create();
    await first.bind('session-1', await f.baseline(), batch());
    f.loseReply();
    await f.checkpoint(first);
    expect(await first.status('session-1')).toMatchObject({
      state: 'unknown',
      pendingStageId: 'stage-1',
    });
    await expect(first.detach('session-1')).rejects.toThrow(/uncertain/);
    const resumed = f.create();
    await f.checkpoint(resumed);
    expect(f.service.resolveUncertainStage).toHaveBeenCalledWith('stage-1', false);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(1);
    expect(await resumed.status('session-1')).toMatchObject({ state: 'synchronized' });
  });
  it('restores complete shared obligations as history without frozen intent or fresh completion', async () => {
    const f = fixture();
    const store = f.create();
    const original = batch();
    original.items[0]!.status = 'completed';
    original.items[0]!.verification = {
      saved: true,
      valid: true,
      checksPassed: true,
      readback: 'matched',
      fingerprint: 'fresh-before-close',
      checkedAt: 10,
      details: [],
      identity: { fileId: 'orders', fileType: 'api' },
    };
    original.items[0]!.expected = { privateFrozenIntent: true };
    await store.bind('session-1', await f.baseline(), original);
    await f.checkpoint(store, original);
    // Recreate a client with only the binding metadata and a fresh empty session ledger.
    await f.storage.writeAgentMetadata('batch-progress-session-1', { version: 1 });
    const restored = (await f.create().storage.readAgentMetadata('batch-progress-session-1'))!
      .batch as BatchProgress;
    expect(restored.items).toHaveLength(1);
    expect(restored.items[0]).toMatchObject({
      status: 'in_progress',
      lastSuccessfulVerification: { fingerprint: 'fresh-before-close' },
    });
    expect(restored.items[0]!.verification).toBeUndefined();
    expect(restored.items[0]!.expected).toBeUndefined();
  });
  it('retains both denominators and invalidates completion when shared acceptance adds obligations', async () => {
    const local = batch();
    local.items[0]!.status = 'completed';
    local.items[0]!.verification = {
      saved: true,
      valid: true,
      checksPassed: true,
      readback: 'matched',
      fingerprint: 'old',
      checkedAt: 10,
      details: [],
    };
    const remote = batch();
    remote.items[0]!.checks.push({ pointer: '/auth', equals: true });
    remote.scopes.push({ id: 'phase-2', objective: 'Add page', targets: ['orders.page.json'] });
    remote.items.push({
      path: 'orders.page.json',
      status: 'pending',
      checks: [{ pointer: '/name', equals: 'Page' }],
    });
    const restored = await mergeBusinessBatches(local, remote);
    expect(restored.items).toHaveLength(2);
    expect(restored.scopes).toHaveLength(2);
    expect(restored.items[0]!.checks).toHaveLength(2);
    expect(restored.items[0]!.status).toBe('in_progress');
    expect(restored.items[0]!.verification).toBeUndefined();
  });
  it('rejects binding reuse by a different tenant/user without native writes', async () => {
    const f = fixture();
    await f.create().bind('session-1', await f.baseline(), batch());
    const other = f.create({ ...owner, userCode: 'another-user' });
    await expect(other.bind('session-1', await f.baseline(), batch())).rejects.toThrow(
      /another application, tenant or user/,
    );
    await f.checkpoint(other);
    expect(f.service.stageBusinessProgressFromBatch).not.toHaveBeenCalled();
    expect(await other.status('session-1')).toMatchObject({ bound: false, state: 'conflict' });
  });
  it('binds through the real host tool, checkpoints the parent and reports sync disposition', async () => {
    const f = fixture();
    const store = f.create();
    const tool = withLocodeProgressCheckpoint(createLocodeProgressHostTools(store)[0]!, store);
    const container = createTestContainer({ cwd: process.cwd() });
    container.sessionId = 'session-1';
    container.appState.set((state) => ({ ...state, batchProgress: batch() }));
    const { result } = await runTool(tool, { action: 'bind', ...(await f.baseline()) }, container);
    expect(result.isError).toBeUndefined();
    expect(result.data).toMatchObject({
      businessProgressSynchronization: { state: 'synchronized' },
    });
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });
});
