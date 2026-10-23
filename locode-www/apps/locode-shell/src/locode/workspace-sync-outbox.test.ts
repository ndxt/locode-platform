import type {
  WorkspaceConflictRecord,
  WorkspaceFileSyncState,
  WorkspaceOutboxRecord,
  WorkspaceSyncPersistenceCapability,
} from '@shenbi/editor-core';
import { outboxMetadata } from '@shenbi/editor-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError } from './client';
import { WorkspaceSyncOutbox } from './workspace-sync-outbox';
import type {
  LocodeWorkspaceSyncClient,
  WorkspaceSyncCommitCommand,
  WorkspaceSyncCommitResponse,
} from './workspace-sync-protocol';

function createPersistence() {
  const records = new Map<string, WorkspaceOutboxRecord>();
  const states = new Map<string, WorkspaceFileSyncState>();
  const conflicts = new Map<string, WorkspaceConflictRecord>();
  const persistence = {
    listOutboxRecords: vi.fn(async () => [...records.values()]),
    putOutboxRecord: vi.fn(async (_projectId: string, record: WorkspaceOutboxRecord) => {
      records.set(record.id, structuredClone(record));
    }),
    deleteOutboxRecord: vi.fn(async (_projectId: string, operationId: string) => {
      records.delete(operationId);
    }),
    getFileSyncState: vi.fn(async (_projectId: string, fileId: string) => states.get(fileId)),
    putFileSyncState: vi.fn(async (_projectId: string, state: WorkspaceFileSyncState) => {
      states.set(state.fileId, structuredClone(state));
    }),
    putWorkspaceConflict: vi.fn(async (_projectId: string, conflict: WorkspaceConflictRecord) => {
      conflicts.set(conflict.id, structuredClone(conflict));
    }),
    getWorkspaceMeta: vi.fn(async () => undefined),
  } as unknown as WorkspaceSyncPersistenceCapability;
  return { conflicts, persistence, records, states };
}

function createRecord(id: string, fileId: string, createdAt: number): WorkspaceOutboxRecord {
  return {
    id,
    projectId: 'project-1',
    transactionId: `transaction-${id}`,
    aggregateIds: [fileId],
    state: 'pending',
    expectedGeneration: '0',
    payload: {
      operationId: id,
      transactionId: `transaction-${id}`,
      clientId: 'client-1',
      baseRevision: '1',
      expectedGeneration: '0',
      operations: [{ kind: 'metadata', nodeId: fileId }],
    } satisfies WorkspaceSyncCommitCommand,
    localRevisions: { [fileId]: 1 },
    attempts: 0,
    nextAttemptAt: 0,
    createdAt,
    updatedAt: createdAt,
  };
}

function committed(
  command: WorkspaceSyncCommitCommand,
  revision: string,
): WorkspaceSyncCommitResponse {
  return {
    status: 'committed',
    generation: command.expectedGeneration,
    projectRevision: revision,
    applicationId: 'app-1',
    operationId: command.operationId,
    transactionId: command.transactionId,
    revision,
  };
}

function createQueuedWebLocks() {
  const queue: Array<{
    run: () => Promise<void>;
    abort: () => void;
  }> = [];
  let held = false;
  const next = () => {
    if (held) return;
    const request = queue.shift();
    if (!request) return;
    held = true;
    void request.run().finally(() => {
      held = false;
      next();
    });
  };
  return {
    get pending() {
      return queue.length;
    },
    request<T>(
      _name: string,
      optionsOrTask: { signal?: AbortSignal } | (() => Promise<T>),
      callback?: () => Promise<T>,
    ): Promise<T> {
      const task = typeof optionsOrTask === 'function' ? optionsOrTask : callback!;
      const signal = typeof optionsOrTask === 'function' ? undefined : optionsOrTask.signal;
      return new Promise<T>((resolve, reject) => {
        const request = {
          run: async () => {
            signal?.removeEventListener('abort', request.abort);
            try {
              signal?.throwIfAborted();
              resolve(await task());
            } catch (error) {
              reject(error);
            }
          },
          abort: () => {
            const index = queue.indexOf(request);
            if (index !== -1) queue.splice(index, 1);
            signal?.removeEventListener('abort', request.abort);
            reject(signal?.reason);
          },
        };
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        signal?.addEventListener('abort', request.abort, { once: true });
        queue.push(request);
        next();
      });
    },
  };
}

describe('WorkspaceSyncOutbox', () => {
  it.each(['pending', 'sending', 'retry'] as const)(
    'blocks an unproven %s queue without relabeling the original payload',
    async (state) => {
      const { persistence, records } = createPersistence();
      const record = createRecord('old-queue', 'page-1', 1);
      record.state = state;
      record.attempts = state === 'pending' ? 0 : 1;
      delete record.expectedGeneration;
      delete (record.payload as Partial<WorkspaceSyncCommitCommand>).expectedGeneration;
      const original = structuredClone(record);
      records.set(record.id, record);
      const commit = vi.fn();
      const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
        commit,
      } as unknown as LocodeWorkspaceSyncClient);
      outbox.configureGeneration('7');
      outbox.configure('5', Date.now(), false, false);
      await outbox.flush();
      await outbox.flush();
      expect(commit).not.toHaveBeenCalled();
      expect(records.get(record.id)).toMatchObject({
        state,
        attempts: original.attempts,
        payload: original.payload,
        blockedCode: 'PROJECT_GENERATION_REQUIRED',
      });
      expect(records.get(record.id)?.expectedGeneration).toBeUndefined();
      expect((await outbox.getSummary()).blocked?.code).toBe('PROJECT_GENERATION_REQUIRED');
      outbox.dispose();
    },
  );

  it('blocks a known old generation after another tab establishes a new durable epoch', async () => {
    const { persistence, records } = createPersistence();
    const record = createRecord('generation-0', 'page-1', 1);
    records.set(record.id, structuredClone(record));
    vi.mocked(persistence.getWorkspaceMeta).mockImplementation(async (_projectId, key) =>
      key === 'workspace-sync:generation' ? '1' : undefined,
    );
    const commit = vi.fn();
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit,
    } as unknown as LocodeWorkspaceSyncClient);
    outbox.configureGeneration('0');
    outbox.configure('5', Date.now(), false, false);
    await outbox.flush();
    expect(commit).not.toHaveBeenCalled();
    expect(records.get(record.id)).toEqual(record);
    expect((await outbox.getSummary()).blocked?.code).toBe('PROJECT_GENERATION_CHANGED');
    expect(() => outbox.getGeneration()).toThrow();
    outbox.dispose();
  });

  it.each([
    'PROJECT_GENERATION_REQUIRED',
    'PROJECT_GENERATION_CHANGED',
    'PROJECT_WRITE_REQUEST_INVALID',
    'PROJECT_WRITE_SCOPE_CONFLICT',
    'PROJECT_REVISION_CHANGED',
  ])('never network-retries gate rejection %s', async (code) => {
    const { persistence, records } = createPersistence();
    const record = createRecord('gate-rejected', 'page-1', 1);
    records.set(record.id, record);
    const commit = vi.fn(async () => {
      throw new LocodeApiError('project gate rejected', 611, {
        code: 611,
        data: { object: { code, status: 'rejected', retryable: false } },
      });
    });
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit,
    } as unknown as LocodeWorkspaceSyncClient);
    outbox.configureGeneration('0');
    outbox.configure('5', Date.now(), false, false);
    await outbox.flush();
    await outbox.flush();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(records.get(record.id)).toMatchObject({
      state: 'failed',
      blockedCode: code,
      payload: { expectedGeneration: '0' },
      nextAttemptAt: Number.MAX_SAFE_INTEGER,
    });
    outbox.dispose();
  });

  it('permits clean first initialization after an early save was refused without an epoch', () => {
    const { persistence } = createPersistence();
    const outbox = new WorkspaceSyncOutbox(
      'project-1',
      persistence,
      {} as LocodeWorkspaceSyncClient,
    );
    expect(() => outbox.getGeneration()).toThrow();
    outbox.configureGeneration('9007199254740993');
    expect(outbox.getGeneration()).toBe('9007199254740993');
    outbox.dispose();
  });

  it('allows read-only lookup of an unproven original receipt without relabeling or locally acknowledging it', async () => {
    const { persistence, records } = createPersistence();
    const record = createRecord('original-uncertain', 'page-1', 1);
    record.state = 'sending';
    record.attempts = 1;
    const receiptResult = committed(record.payload as WorkspaceSyncCommitCommand, '5');
    delete record.expectedGeneration;
    delete (record.payload as Partial<WorkspaceSyncCommitCommand>).expectedGeneration;
    const original = structuredClone(record);
    records.set(record.id, record);
    const getOperationReceipt = vi.fn(async () => ({ status: 'committed', result: receiptResult }));
    const commit = vi.fn(),
      onCommitted = vi.fn();
    const outbox = new WorkspaceSyncOutbox(
      'project-1',
      persistence,
      { getOperationReceipt, commit } as unknown as LocodeWorkspaceSyncClient,
      { onCommitted },
    );
    outbox.configureGeneration('7');
    await expect(outbox.settleUncertain(['page-1'])).rejects.toMatchObject({
      code: 'PROJECT_GENERATION_REQUIRED',
    });
    expect(getOperationReceipt).toHaveBeenCalledWith(record.id);
    expect(commit).not.toHaveBeenCalled();
    expect(onCommitted).not.toHaveBeenCalled();
    expect(records.get(record.id)).toEqual(original);
    outbox.dispose();
  });

  it('uses the durable confirmed recovery baseline when an older tab sends its replacement', async () => {
    const { persistence, records } = createPersistence();
    const replacement = createRecord('confirmed-recovery', 'page-1', 1);
    records.set(replacement.id, replacement);
    vi.mocked(persistence.getWorkspaceMeta).mockImplementation(async (_projectId, key) =>
      key === 'workspace-sync:revision' ? '1' : undefined,
    );
    const commit = vi.fn(async (command: WorkspaceSyncCommitCommand) => committed(command, '2'));
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit,
    } as unknown as LocodeWorkspaceSyncClient);
    outbox.configureGeneration('0');
    outbox.configure('5', Date.now(), false, false);
    outbox.configureGeneration('0');
    outbox.configure('1', Date.now(), false, false);
    expect(outbox.getRevision()).toBe('5');
    await outbox.flush();
    expect(commit.mock.calls[0]?.[0].baseRevision).toBe('1');
    expect(records.size).toBe(0);
    outbox.dispose();
  });

  it.each(['sending', 'retry'] as const)(
    'preserves an uncertain %s request when the durable recovery baseline is lower',
    async (state) => {
      const { persistence, records } = createPersistence();
      const original = createRecord('uncertain-request', 'page-1', 1);
      original.state = state;
      original.attempts = 1;
      (original.payload as WorkspaceSyncCommitCommand).baseRevision = '5';
      records.set(original.id, original);
      vi.mocked(persistence.getWorkspaceMeta).mockImplementation(async (_projectId, key) =>
        key === 'workspace-sync:revision' ? '1' : undefined,
      );
      const commit = vi.fn(async (command: WorkspaceSyncCommitCommand) => committed(command, '6'));
      const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
        commit,
      } as unknown as LocodeWorkspaceSyncClient);
      outbox.configureGeneration('0');
      outbox.configure('5', Date.now(), false, false);
      await outbox.flush();
      expect(commit.mock.calls[0]?.[0]).toEqual(original.payload);
      expect(commit.mock.calls[0]?.[0].operationId).toBe(original.id);
      expect(commit.mock.calls[0]?.[0].transactionId).toBe(original.transactionId);
      expect(commit.mock.calls[0]?.[0].baseRevision).toBe('5');
      outbox.dispose();
    },
  );

  it('blocks business validation 611 once and identifies the actual artifact instead of retrying forever', async () => {
    const { persistence, records } = createPersistence();
    const record = createRecord('operation-module', 'page-1', 1);
    record.aggregateIds.push('bad-api');
    records.set(record.id, record);
    const commit = vi.fn(async () => {
      throw new LocodeApiError('内部文件模块已停用，请选择业务模块', 611, {
        code: 611,
        data: { object: { code: 'WORKSPACE_ARTIFACT_VALIDATION_FAILED', nodeId: 'bad-api' } },
      });
    });
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit,
    } as unknown as LocodeWorkspaceSyncClient);
    outbox.configureGeneration('0');
    outbox.configure('1', Date.now(), false, false);
    await outbox.flush();
    await outbox.flush();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(await outbox.getSummary()).toMatchObject({
      pending: 0,
      failed: 1,
      blocked: {
        code: 'WORKSPACE_ARTIFACT_VALIDATION_FAILED',
        fileIds: ['bad-api'],
        operationId: record.id,
      },
    });
    outbox.dispose();
  });
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([false, true])(
    'cancels recovery behind another tab without changing queues (own flush queued: %s)',
    async (queueOwnFlush) => {
      const locks = createQueuedWebLocks();
      vi.stubGlobal('navigator', { locks, onLine: true });
      const { persistence, records, states } = createPersistence();
      const record = createRecord('other-tab-send', 'file-1', 1);
      records.set(record.id, record);
      let finishSend!: (response: WorkspaceSyncCommitResponse) => void;
      const commit = vi.fn(
        () => new Promise<WorkspaceSyncCommitResponse>((resolve) => (finishSend = resolve)),
      );
      const other = new WorkspaceSyncOutbox('project-1', persistence, {
        commit,
      } as unknown as LocodeWorkspaceSyncClient);
      const localCommit = vi.fn(async (command: WorkspaceSyncCommitCommand) =>
        committed(command, '7'),
      );
      const local = new WorkspaceSyncOutbox('project-1', persistence, {
        commit: localCommit,
      } as unknown as LocodeWorkspaceSyncClient);
      for (const outbox of [other, local]) {
        outbox.configureGeneration('0');
        outbox.configure('5', Date.now(), false, false);
      }
      const sending = other.flush();
      let localFlush: Promise<void> | undefined;
      const controller = new AbortController();
      const recoveryTask = vi.fn(async () => 'recovered');
      let outcome: unknown;
      try {
        await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
        const originalRecords = structuredClone([...records.values()]);
        const originalStates = structuredClone([...states.values()]);
        if (queueOwnFlush) localFlush = local.flush();
        const recovery = local.recover(recoveryTask, {
          interrupt: true,
          resumeSchedule: false,
          signal: controller.signal,
        });
        void recovery.then(
          (result) => (outcome = result),
          (error) => (outcome = error),
        );
        await vi.waitFor(() => expect(locks.pending).toBeGreaterThan(0));
        controller.abort();
        await vi.waitFor(() => expect(outcome).toMatchObject({ name: 'AbortError' }), {
          timeout: 100,
          interval: 5,
        });
        expect(recoveryTask).not.toHaveBeenCalled();
        expect([...records.values()]).toEqual(originalRecords);
        expect([...states.values()]).toEqual(originalStates);
        expect(localCommit).not.toHaveBeenCalled();
        finishSend(committed(record.payload as WorkspaceSyncCommitCommand, '6'));
        await sending;
        await localFlush;
        await expect(
          local.recover(recoveryTask, { interrupt: true, resumeSchedule: false }),
        ).resolves.toBe('recovered');
        const retry = createRecord('after-cancel', 'file-2', 2);
        records.set(retry.id, retry);
        await local.flush();
        expect(localCommit).toHaveBeenCalledOnce();
        expect(records.size).toBe(0);
      } finally {
        finishSend?.(committed(record.payload as WorkspaceSyncCommitCommand, '6'));
        await sending;
        await localFlush;
        other.dispose();
        local.dispose();
        vi.unstubAllGlobals();
      }
    },
  );

  it('keeps later fallback lock users behind the holder after a queued recovery is cancelled', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const { persistence } = createPersistence();
    const outboxes = Array.from(
      { length: 3 },
      () =>
        new WorkspaceSyncOutbox('module-lock-cancel', persistence, {} as LocodeWorkspaceSyncClient),
    );
    let release!: () => void;
    let holding = false;
    const first = outboxes[0]!.recover(
      () =>
        new Promise<void>((resolve) => {
          holding = true;
          release = resolve;
        }),
    );
    let last: Promise<unknown> | undefined;
    try {
      await vi.waitFor(() => expect(holding).toBe(true));
      const controller = new AbortController();
      const middle = outboxes[1]!.recover(vi.fn(), { signal: controller.signal });
      await vi.advanceTimersByTimeAsync(0);
      controller.abort();
      await expect(middle).rejects.toMatchObject({ name: 'AbortError' });
      const task = vi.fn(async () => 'last');
      last = outboxes[2]!.recover(task);
      await vi.advanceTimersByTimeAsync(10);
      expect(task).not.toHaveBeenCalled();
      release();
      await first;
      await expect(last).resolves.toBe('last');
    } finally {
      release?.();
      await first;
      await last;
      for (const outbox of outboxes) outbox.dispose();
      vi.unstubAllGlobals();
    }
  });

  it('interrupts an active HTTP request for recovery without rewriting its uncertain sending record', async () => {
    const { persistence, records, states } = createPersistence();
    const record = createRecord('interrupted-operation', 'file-1', 1);
    records.set(record.id, record);
    states.set('file-1', { fileId: 'file-1', status: 'pending', localRevision: 1, updatedAt: 1 });
    let started!: () => void;
    const sendingStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    let sendSignal: AbortSignal | undefined;
    const commit = vi
      .fn<LocodeWorkspaceSyncClient['commit']>()
      .mockImplementation((_command, signal) => {
        sendSignal = signal;
        return new Promise<never>((_resolve, reject) => {
          signal!.addEventListener('abort', () => reject(signal!.reason), { once: true });
          started();
        });
      });
    const onCommitted = vi.fn();
    const outbox = new WorkspaceSyncOutbox(
      'project-1',
      persistence,
      { commit } as unknown as LocodeWorkspaceSyncClient,
      { onCommitted },
    );
    outbox.configureGeneration('0');
    outbox.configure('5', Date.now(), false, false);
    const sending = outbox.flush();
    await sendingStarted;
    const originalSending = structuredClone(records.get(record.id)!);
    const archived = await outbox.recover(
      async () => {
        expect(sendSignal?.aborted).toBe(true);
        expect(records.get(record.id)).toEqual(originalSending);
        records.clear();
        return originalSending;
      },
      { interrupt: true, resumeSchedule: false },
    );
    await sending;
    expect(archived).toMatchObject({
      id: record.id,
      transactionId: record.transactionId,
      state: 'sending',
      attempts: 0,
      payload: { operationId: record.id, expectedGeneration: '0', baseRevision: '5' },
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(onCommitted).not.toHaveBeenCalled();
    expect(persistence.deleteOutboxRecord).not.toHaveBeenCalled();
    expect(persistence.putOutboxRecord).toHaveBeenCalledTimes(1);
    expect(states.get('file-1')?.status).toBe('syncing');
    expect(vi.getTimerCount()).toBe(0);
    outbox.dispose();
  });

  it('keeps the exact uncertain request after recovery fails and uses a fresh signal for an explicit retry', async () => {
    const { persistence, records } = createPersistence();
    const record = createRecord('unchanged-operation', 'file-1', 1);
    records.set(record.id, record);
    let started!: () => void;
    const sendingStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const signals: AbortSignal[] = [];
    const commit = vi
      .fn<LocodeWorkspaceSyncClient['commit']>()
      .mockImplementation((command, signal) => {
        signals.push(signal!);
        if (signals.length > 1) return Promise.resolve(committed(command, '6'));
        return new Promise<never>((_resolve, reject) => {
          signal!.addEventListener('abort', () => reject(signal!.reason), { once: true });
          started();
        });
      });
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit,
    } as unknown as LocodeWorkspaceSyncClient);
    outbox.configureGeneration('0');
    outbox.configure('5', Date.now(), false, false);
    const sending = outbox.flush();
    await sendingStarted;
    const originalSending = structuredClone(records.get(record.id)!);
    await expect(
      outbox.recover(
        async () => {
          throw new Error('recovery decision rejected');
        },
        { interrupt: true, resumeSchedule: false },
      ),
    ).rejects.toThrow('recovery decision rejected');
    await sending;
    expect(records.get(record.id)).toEqual(originalSending);
    expect(signals[0]!.aborted).toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await outbox.flush();
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit.mock.calls[1]![0]).toEqual(originalSending.payload);
    expect(signals[1]).not.toBe(signals[0]);
    expect(signals[1]!.aborted).toBe(false);
    expect(records.size).toBe(0);
    outbox.dispose();
  });

  it('waits for an active send in ordinary recovery without interrupting it', async () => {
    const { persistence, records } = createPersistence();
    const record = createRecord('ordinary-operation', 'file-1', 1);
    records.set(record.id, record);
    let started!: () => void;
    const sendingStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    let finish!: (response: WorkspaceSyncCommitResponse) => void;
    const commit = vi.fn<LocodeWorkspaceSyncClient['commit']>().mockImplementation(() => {
      started();
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit,
    } as unknown as LocodeWorkspaceSyncClient);
    outbox.configureGeneration('0');
    outbox.configure('5', Date.now(), false, false);
    const sending = outbox.flush();
    await sendingStarted;
    const decision = vi.fn(async () => {
      expect(records.size).toBe(0);
    });
    const recovering = outbox.recover(decision, { resumeSchedule: false });
    expect(decision).not.toHaveBeenCalled();
    expect(commit.mock.calls[0]![1]!.aborted).toBe(false);
    finish(committed(commit.mock.calls[0]![0], '6'));
    await Promise.all([sending, recovering]);
    expect(decision).toHaveBeenCalledTimes(1);
    expect(persistence.deleteOutboxRecord).toHaveBeenCalledWith('project-1', record.id);
    outbox.dispose();
  });

  it.each([100, 1000])(
    'reads %i queued payloads one at a time and no payload for summaries',
    async (count) => {
      const { persistence, records } = createPersistence();
      for (let i = 0; i < count; i++) {
        const record = createRecord(`op-${i}`, `file-${i}`, i);
        (record.payload as Record<string, unknown>).large = 'x'.repeat(65536);
        records.set(record.id, record);
      }
      let inFlight = false;
      persistence.listOutboxRecords = vi.fn(async () => {
        throw new Error('Bulk payload read');
      });
      persistence.listOutboxMetadata = vi.fn(async () => [...records.values()].map(outboxMetadata));
      persistence.getOutboxRecord = vi.fn(async (_project, id) => {
        expect(inFlight).toBe(false);
        inFlight = true;
        return records.get(id);
      });
      const client = {
        commit: vi.fn(async (command: WorkspaceSyncCommitCommand) => {
          expect(inFlight).toBe(true);
          inFlight = false;
          return committed(command, '2');
        }),
      } as unknown as LocodeWorkspaceSyncClient;
      const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
      expect((await outbox.getSummary()).pending).toBe(count);
      expect(persistence.getOutboxRecord).not.toHaveBeenCalled();
      outbox.configureGeneration('0');
      outbox.configure('1');
      await outbox.flush();
      expect(client.commit).toHaveBeenCalledTimes(count);
      expect(persistence.listOutboxRecords).not.toHaveBeenCalled();
      expect(records.size).toBe(0);
      outbox.dispose();
    },
  );

  it('serializes records and rebases each first attempt onto the last committed revision', async () => {
    const { persistence, records, states } = createPersistence();
    states.set('file-1', {
      fileId: 'file-1',
      status: 'pending',
      localRevision: 1,
      updatedAt: 1,
    });
    states.set('file-2', {
      fileId: 'file-2',
      status: 'pending',
      localRevision: 1,
      updatedAt: 1,
    });
    const commands: WorkspaceSyncCommitCommand[] = [];
    const client = {
      commit: vi.fn(async (command: WorkspaceSyncCommitCommand) => {
        commands.push(structuredClone(command));
        return committed(command, String(6 + commands.length - 1));
      }),
    } as unknown as LocodeWorkspaceSyncClient;
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
    await outbox.enqueue(createRecord('operation-1', 'file-1', 1));
    await outbox.enqueue(createRecord('operation-2', 'file-2', 2));
    outbox.configureGeneration('0');
    outbox.configure('5');

    await outbox.flush();

    expect(commands.map((command) => command.baseRevision)).toEqual(['5', '6']);
    expect(records.size).toBe(0);
    expect(outbox.getRevision()).toBe('7');
    outbox.dispose();
  });

  it('does not overtake an older record while it is waiting for a network retry', async () => {
    const { persistence, records, states } = createPersistence();
    for (const fileId of ['file-1', 'file-2']) {
      states.set(fileId, {
        fileId,
        status: 'pending',
        localRevision: 1,
        updatedAt: 1,
      });
    }
    const client = {
      commit: vi.fn(async () => {
        throw new Error('network unavailable');
      }),
    } as unknown as LocodeWorkspaceSyncClient;
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
    await outbox.enqueue(createRecord('operation-1', 'file-1', 1));
    await outbox.enqueue(createRecord('operation-2', 'file-2', 2));
    outbox.configureGeneration('0');
    outbox.configure('5');

    await outbox.flush();
    await outbox.flush();

    expect(client.commit).toHaveBeenCalledTimes(1);
    expect(records.get('operation-1')).toEqual(
      expect.objectContaining({ state: 'retry', attempts: 1 }),
    );
    expect(records.get('operation-1')!.nextAttemptAt - Date.now()).toBe(1_000);
    expect(records.get('operation-2')?.state).toBe('pending');
    expect(states.get('file-1')?.status).toBe('pending');
    outbox.dispose();
  });

  it('records a stable conflict and blocks subsequent operations until resolution', async () => {
    const { conflicts, persistence, records, states } = createPersistence();
    for (const fileId of ['file-1', 'file-2']) {
      states.set(fileId, {
        fileId,
        status: 'pending',
        localRevision: 1,
        updatedAt: 1,
      });
    }
    const client = {
      commit: vi.fn(async () => {
        throw new LocodeApiError('远端版本冲突', 409, {
          message: '远端版本冲突',
          currentRevision: '9',
        });
      }),
    } as unknown as LocodeWorkspaceSyncClient;
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
    await outbox.enqueue(createRecord('operation-1', 'file-1', 1));
    await outbox.enqueue(createRecord('operation-2', 'file-2', 2));
    outbox.configureGeneration('0');
    outbox.configure('5');

    await outbox.flush();
    await outbox.flush();

    expect(client.commit).toHaveBeenCalledTimes(1);
    expect(records.get('operation-1')?.state).toBe('conflict');
    expect(records.get('operation-2')?.state).toBe('pending');
    expect(states.get('file-1')?.status).toBe('conflict');
    expect(conflicts.get('conflict:operation-1')).toEqual(
      expect.objectContaining({ fileId: 'file-1', reason: '远端版本冲突' }),
    );
    outbox.dispose();
  });

  it('clears an in-memory error after its outbox record no longer exists', async () => {
    const { persistence, records, states } = createPersistence();
    states.set('file-1', {
      fileId: 'file-1',
      status: 'pending',
      localRevision: 1,
      updatedAt: 1,
    });
    const client = {
      commit: vi.fn(async () => {
        throw new LocodeApiError('参数错误', 400);
      }),
    } as unknown as LocodeWorkspaceSyncClient;
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
    await outbox.enqueue(createRecord('operation-1', 'file-1', 1));
    outbox.configureGeneration('0');
    outbox.configure('5');

    await outbox.flush();
    await expect(outbox.getSummary()).resolves.toEqual(
      expect.objectContaining({ failed: 1, lastError: '参数错误' }),
    );

    records.clear();
    const recovered = await outbox.getSummary();
    expect(recovered.failed).toBe(0);
    expect(recovered).not.toHaveProperty('lastError');
    outbox.dispose();
  });

  it('restores the summary error from a durable failed outbox record', async () => {
    const { persistence, records } = createPersistence();
    records.set('operation-1', {
      ...createRecord('operation-1', 'file-1', 1),
      state: 'failed',
      lastError: '持久化同步错误',
      updatedAt: 2,
    });
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, {
      commit: vi.fn(),
    } as unknown as LocodeWorkspaceSyncClient);

    await expect(outbox.getSummary()).resolves.toEqual(
      expect.objectContaining({ failed: 1, lastError: '持久化同步错误' }),
    );
    outbox.dispose();
  });

  it('rebases the first pending operation onto a newer revision committed by another instance', async () => {
    const { persistence, states } = createPersistence();
    states.set('file-1', {
      fileId: 'file-1',
      status: 'pending',
      localRevision: 1,
      updatedAt: 1,
    });
    vi.mocked(persistence.getWorkspaceMeta).mockImplementation(async (_projectId, key) =>
      key === 'workspace-sync:revision' ? '9' : undefined,
    );
    const client = {
      commit: vi.fn(async (command: WorkspaceSyncCommitCommand) => committed(command, '10')),
    } as unknown as LocodeWorkspaceSyncClient;
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
    await outbox.enqueue(createRecord('operation-1', 'file-1', 1));
    outbox.configureGeneration('0');
    outbox.configure('5');

    await outbox.flush();

    expect(client.commit).toHaveBeenCalledWith(
      expect.objectContaining({ baseRevision: '9' }),
      expect.any(AbortSignal),
    );
    expect(outbox.getRevision()).toBe('10');
    outbox.dispose();
  });

  it('keeps strict order after a permanent validation failure until it is discarded', async () => {
    const { persistence, records, states } = createPersistence();
    for (const fileId of ['file-1', 'file-2']) {
      states.set(fileId, {
        fileId,
        status: 'pending',
        localRevision: 1,
        updatedAt: 1,
      });
    }
    const client = {
      commit: vi
        .fn<LocodeWorkspaceSyncClient['commit']>()
        .mockRejectedValueOnce(new LocodeApiError('参数错误', 400))
        .mockImplementation(async (command) => committed(command, '6')),
    } as unknown as LocodeWorkspaceSyncClient;
    const outbox = new WorkspaceSyncOutbox('project-1', persistence, client);
    await outbox.enqueue(createRecord('operation-1', 'file-1', 1));
    await outbox.enqueue(createRecord('operation-2', 'file-2', 2));
    outbox.configureGeneration('0');
    outbox.configure('5');

    await outbox.flush();
    await outbox.flush();

    expect(client.commit).toHaveBeenCalledTimes(1);
    expect(records.get('operation-1')).toEqual(
      expect.objectContaining({ state: 'failed', lastError: '参数错误' }),
    );
    expect(records.get('operation-2')?.state).toBe('pending');

    await outbox.discard('operation-1');
    await outbox.flush();

    expect(client.commit).toHaveBeenCalledTimes(2);
    expect(records.size).toBe(0);
    outbox.dispose();
  });
});
