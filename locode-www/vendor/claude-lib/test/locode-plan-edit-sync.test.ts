import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryStorageAdapter,
  projectBusinessProgress,
  type BatchProgress,
} from '../packages/core/src/browser.js';
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js';
import { createEditTool } from '../packages/core/src/tools/file/createEditTool.js';
import { executeToolCall } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { parseMarkdownPlan } from '../packages/locode-mcp/src/planMarkdown.js';
import { renderBusinessPlan } from '../packages/locode-mcp/src/businessProgressService.js';
import {
  LocodeBusinessProgressStore,
  withLocodePlanCheckpoint,
} from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import { createTestContainer, runTool } from './helpers.js';

async function fixture() {
  const storage = createMemoryStorageAdapter();
  let source =
    '# Orders plan\n\n## Goal\nBuild orders.\n\n## Tasks\n### T01 Orders\nResult: Save orders.\n- Status: Not started\n';
  let revision = 1;
  let stagedSource = '';
  let loseReply = false;
  const onSyncError = vi.fn();
  const identity = () => ({
    applicationId: 'app-1',
    planDocId: 'plan-1',
    generation: '1',
    nodeRevision: String(revision),
    contentRevision: String(revision),
  });
  const service = {
    readBusinessProgressRecord: vi.fn(async () => ({
      snapshot: { identity: identity(), name: 'Plan', source },
      plan: await parseMarkdownPlan(source),
      digest: await artifactDiffDigest(source),
    })),
    stageBusinessProgressFromBatch: vi.fn(async (_baseline, batch, evidence, _signal, taskIds) => {
      stagedSource = renderBusinessPlan(
        source,
        projectBusinessProgress(batch, { identity: identity(), evidence }),
        taskIds,
      );
      return {
        ok: true,
        stageId: 'stage-' + service.stageBusinessProgressFromBatch.mock.calls.length,
      };
    }),
    commitStage: vi.fn(async () => {
      source = stagedSource;
      revision++;
      if (loseReply) throw new Error('Native plan commit receipt lost');
      return { committed: [{ fileId: 'plan-1' }] };
    }),
    readArtifactStageDispatchState: vi.fn(async () => 'uncertain'),
    recoverArtifactStageReceipt: vi.fn(async () => {
      throw new Error('Original plan write receipt remains unknown.');
    }),
  };
  const store = new LocodeBusinessProgressStore({
    storage,
    service: service as never,
    owner: { applicationId: 'app-1', topUnit: 'tenant-1', userCode: 'developer' },
    onSyncError,
  });
  const batch: BatchProgress = {
    id: 'T01',
    objective: 'Build orders',
    scopes: [{ id: 'T01', objective: 'Build orders', targets: ['docs/plan.md'] }],
    items: [
      {
        path: 'docs/plan.md',
        status: 'completed',
        reviewed: true,
        checks: [{ pointer: '', contains: '# Orders plan' }],
        expected: source,
        verification: {
          saved: true,
          valid: true,
          checksPassed: true,
          readback: 'matched',
          fingerprint: 'observed-source',
          checkedAt: 1,
        },
      },
    ],
  };
  await store.bind(
    'session-1',
    {
      planDocId: 'plan-1',
      selectedTaskIds: ['T01'],
      expectedGeneration: '1',
      expectedNodeRevision: '1',
      expectedContentRevision: '1',
      expectedDigest: await artifactDiffDigest(source),
    },
    batch,
  );
  await store.storage.writeAgentMetadata(
    'batch-progress-session-1',
    { version: 1, batch },
    'session-1',
  );
  const container = createTestContainer({ cwd: '/workspace' });
  container.sessionId = 'session-1';
  container.appState.set((state) => ({ ...state, batchProgress: batch }));
  container.adapters.storage = store.storage;
  const beforeAtomic = vi.fn(async () => undefined);
  const atomicWrites = vi.fn(async (_path, content, options) => {
    await beforeAtomic();
    if (options.expectedVersion !== String(revision))
      throw Object.assign(new Error('File has changed since it was read.'), {
        code: 'AGENT_WRITE_CONFLICT',
      });
    source = content;
    revision++;
    return { version: String(revision) };
  });
  container.adapters.workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path) => (path.startsWith('/') ? path : '/workspace/' + path),
    readTextWithMetadata: async () => ({
      exists: true,
      content: source,
      version: String(revision),
      encoding: 'utf8',
      lineEndings: 'lf',
    }),
    readTextRange: async () => ({
      content: source,
      startLine: 1,
      numLines: source.split('\n').length,
      totalLines: source.split('\n').length,
      version: String(revision),
      truncated: false,
    }),
    writeTextAtomic: atomicWrites,
  } as never;
  container.subagentCoordinator = { acquireWriter: async () => () => undefined } as never;
  const edit = withLocodePlanCheckpoint(
    {
      ...createEditTool(),
      taskEffect: 'save',
      effects: { workspace: 'write', workspaceLease: 'manual' },
    },
    store,
  );
  const runEdit = async () => {
    await runTool(createReadTool(), { file_path: 'docs/plan.md' }, container);
    const iterator = executeToolCall({
      toolCall: {
        id: 'edit-1',
        name: 'Edit',
        input: {
          file_path: 'docs/plan.md',
          old_string: '- Status: Not started',
          new_string: '- Status: In progress',
        },
      },
      tools: [edit],
      verificationTools: [edit],
      container,
      runSubagent: async function* () {
        return '';
      },
    });
    while (true) {
      const step = await iterator.next();
      if (step.done) return step.value;
    }
  };
  return {
    storage,
    store,
    service,
    batch,
    container,
    onSyncError,
    runEdit,
    beforeAtomic,
    atomicWrites,
    source: () => source,
    change: (content: string) => {
      source = content;
      revision++;
    },
    loseReply: () => {
      loseReply = true;
    },
  };
}

describe('bound plan Edit and automatic progress synchronization', () => {
  it('persists the new intent before CAS without changing that same file from the checkpoint hook', async () => {
    const f = await fixture();
    let syncCommitsBeforeAtomic = 0;
    f.beforeAtomic.mockImplementationOnce(async () => {
      const saved = await f.storage.readAgentMetadata('batch-progress-session-1');
      expect((saved?.batch as BatchProgress).items[0]!.expected).toContain('- Status: In progress');
      syncCommitsBeforeAtomic = f.service.commitStage.mock.calls.length;
    });
    const result = await f.runEdit();
    expect(result, JSON.stringify(result)).not.toHaveProperty('isError', true);
    expect(syncCommitsBeforeAtomic).toBe(1);
    expect(f.source()).toContain('- Status: In progress');
    expect(f.atomicWrites).toHaveBeenCalledOnce();
    expect(f.service.commitStage).toHaveBeenCalledTimes(2);
    expect(await f.store.status('session-1')).toMatchObject({ state: 'synchronized' });
  });

  it('still rejects a real external edit after the intent checkpoint and preserves both original intent and external content', async () => {
    const f = await fixture();
    const original = f.source();
    f.beforeAtomic.mockImplementationOnce(async () => {
      f.change(original + '\nHuman changed the approved constraint.\n');
    });
    const result = await f.runEdit();
    expect(result).toMatchObject({
      isError: true,
      errorCode: 'AGENT_WRITE_CONFLICT',
      content: 'File has changed since it was read.',
    });
    expect(f.source()).toContain('Human changed the approved constraint.');
    expect(f.source()).toContain('- Status: Not started');
    const saved = await f.storage.readAgentMetadata('batch-progress-session-1');
    expect((saved?.batch as BatchProgress).items[0]!.expected).toContain('- Status: In progress');
    expect(await f.store.status('session-1')).toMatchObject({ state: 'conflict' });
    expect(f.atomicWrites).toHaveBeenCalledOnce();
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });

  it.each(['write failure', 'abort'])(
    'retains durable write-ahead intent and the actual %s when progress flush also fails',
    async (failure) => {
      const f = await fixture();
      const originalRead = f.storage.readAgentMetadata.bind(f.storage);
      f.beforeAtomic.mockImplementationOnce(async () => {
        vi.spyOn(f.storage, 'readAgentMetadata').mockImplementationOnce(async () => {
          throw new Error('Projection read unavailable');
        });
        if (failure === 'abort') throw new DOMException('Original write aborted', 'AbortError');
        throw new Error('Original disk write failed');
      });
      const result = await f.runEdit();
      expect(result).toMatchObject({
        isError: true,
        content: failure === 'abort' ? 'Original write aborted' : 'Original disk write failed',
      });
      const saved = await originalRead('batch-progress-session-1');
      expect((saved?.batch as BatchProgress).items[0]!.expected).toContain('- Status: In progress');
      expect(f.source()).toContain('- Status: Not started');
      expect(f.onSyncError).toHaveBeenCalledWith('session-1', 'Projection read unavailable');
      expect(f.service.commitStage).toHaveBeenCalledTimes(1);
      await f.store.prepareContinuation('session-1');
      expect(f.service.commitStage).toHaveBeenCalledTimes(2);
      expect(f.source()).toContain('- Status: Not started');
    },
  );

  it('does not misreport a committed edit as failed when the deferred native plan receipt becomes unknown', async () => {
    const f = await fixture();
    f.loseReply();
    const result = await f.runEdit();
    expect(result.isError).toBeUndefined();
    expect(f.source()).toContain('- Status: In progress');
    expect(await f.store.status('session-1')).toMatchObject({
      state: 'unknown',
      pendingStageId: 'stage-2',
    });
    expect(f.service.commitStage).toHaveBeenCalledTimes(2);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(2);
    expect(f.service.recoverArtifactStageReceipt).toHaveBeenCalledWith('stage-2');
    await expect(f.store.prepareContinuation('session-1')).rejects.toThrow(/unknown/);
    expect(f.service.commitStage).toHaveBeenCalledTimes(2);
    expect(f.service.stageBusinessProgressFromBatch).toHaveBeenCalledTimes(2);
  });

  it('flushes only the latest durable projection after the outermost overlapping mutation releases', async () => {
    const f = await fixture();
    const first = await f.store.deferPlanSynchronization('session-1');
    const second = await f.store.deferPlanSynchronization('session-1');
    const older = structuredClone(f.batch);
    older.objective = 'Older observed phase';
    older.scopes[0]!.objective = older.objective;
    const latest = structuredClone(older);
    latest.objective = 'Latest durable phase';
    latest.scopes[0]!.objective = latest.objective;
    await f.store.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: older },
      'session-1',
    );
    await f.store.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: latest },
      'session-1',
    );
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    await first();
    await first();
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
    await second();
    expect(f.service.commitStage).toHaveBeenCalledTimes(2);
    expect(f.source()).toContain('Latest durable phase');
    expect(f.source()).not.toContain('Older observed phase');
    expect((await f.storage.readAgentMetadata('batch-progress-session-1'))?.batch).toEqual(latest);
  });

  it('does not mutate intent or synchronize a new projection after permission is declined', async () => {
    const f = await fixture();
    f.container.permissionChannel.request = async function* () {
      return { behavior: 'deny', message: 'Developer declined' };
    };
    const before = await f.storage.readAgentMetadata('batch-progress-session-1');
    const result = await f.runEdit();
    expect(result).toMatchObject({ isError: true, content: 'Developer declined' });
    expect(f.atomicWrites).not.toHaveBeenCalled();
    expect(await f.storage.readAgentMetadata('batch-progress-session-1')).toEqual(before);
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });

  it('refuses the actual write when the local intent cannot be made durable', async () => {
    const f = await fixture();
    const write = f.storage.writeAgentMetadata.bind(f.storage);
    vi.spyOn(f.storage, 'writeAgentMetadata').mockImplementation(async (id, ...args) => {
      if (id === 'batch-progress-session-1') throw new Error('Local intent unavailable');
      return write(id, ...args);
    });
    const result = await f.runEdit();
    expect(result).toMatchObject({ isError: true, content: 'Local intent unavailable' });
    expect(f.atomicWrites).not.toHaveBeenCalled();
    expect(f.service.commitStage).toHaveBeenCalledTimes(1);
  });
});
