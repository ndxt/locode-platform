import type {
  WorkspaceConflictRecord,
  WorkspaceFileSyncStatus,
  WorkspaceFileSyncState,
  WorkspaceOutboxRecord,
  WorkspaceSyncPersistenceCapability,
  WorkspaceSyncSummary,
} from '@shenbi/editor-core';
import {
  readOutboxMetadata,
  readOutboxRecord,
  readConflictMetadata,
  type WorkspaceOutboxMetadata,
} from '@shenbi/editor-core';
import { LocodeApiError, getLocodeSyncErrorKind, getLocodeErrorDetails } from './client';
import {
  LocodeWorkspaceSyncClient,
  isProjectCounter,
  requireProjectVersion,
  type WorkspaceSyncCommitCommand,
  type WorkspaceSyncCommitResponse,
} from './workspace-sync-protocol';

const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;
const fallbackOutboxLocks = new Map<string, Promise<void>>();

export interface WorkspaceOutboxCallbacks {
  /** A local identity conflict may block sending without rewriting the durable operation. */
  canSend?: (record: WorkspaceOutboxRecord) => Promise<boolean> | boolean;
  onCommitted?: (
    record: WorkspaceOutboxRecord,
    response: WorkspaceSyncCommitResponse,
  ) => Promise<void> | void;
  onChanged?: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

function nextRetryAt(attempts: number): number {
  const base =
    RETRY_DELAYS_MS[Math.min(Math.max(0, attempts - 1), RETRY_DELAYS_MS.length - 1)] ?? 30_000;
  const jitter = base * (Math.random() * 0.3 - 0.15);
  return Date.now() + Math.max(250, Math.round(base + jitter));
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function compareRevision(left: string, right: string): number {
  try {
    const leftValue = BigInt(left);
    const rightValue = BigInt(right);
    return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
  } catch {
    return left.localeCompare(right, undefined, { numeric: true });
  }
}

function waitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
  });
}

async function withCrossTabOutboxLock<T>(
  projectId: string,
  task: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const lockManager =
    typeof navigator !== 'undefined'
      ? (
          navigator as Navigator & {
            locks?: LockManager;
          }
        ).locks
      : undefined;
  if (lockManager)
    return signal
      ? await lockManager.request(`locode-workspace-outbox:${projectId}`, { signal }, task)
      : await lockManager.request(`locode-workspace-outbox:${projectId}`, task);
  return await withModuleOutboxLock(projectId, task, signal);
}

async function withModuleOutboxLock<T>(
  projectId: string,
  task: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const previous = fallbackOutboxLocks.get(projectId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.catch(() => undefined).then(() => gate);
  fallbackOutboxLocks.set(projectId, tail);
  try {
    await waitWithSignal(
      previous.catch(() => undefined),
      signal,
    );
    signal?.throwIfAborted();
    return await task();
  } finally {
    release();
    void tail.then(() => {
      if (fallbackOutboxLocks.get(projectId) === tail) fallbackOutboxLocks.delete(projectId);
    });
  }
}

export class WorkspaceSyncOutbox {
  private timer: ReturnType<typeof setTimeout> | undefined;

  private flushPromise: Promise<void> | undefined;

  private abortController = new AbortController();

  private disposed = false;

  private revision = '0';
  private generation: string | undefined;
  private generationBlock: { code: string; message: string } | undefined;

  private paused = true;
  private recoveryDepth = 0;
  private pausedBeforeRecovery = true;

  private lastPulledAt: number | undefined;

  private lastPushedAt: number | undefined;

  private lastError: string | undefined;

  constructor(
    private readonly projectId: string,
    private readonly persistence: WorkspaceSyncPersistenceCapability,
    private readonly client: LocodeWorkspaceSyncClient,
    private readonly callbacks: WorkspaceOutboxCallbacks = {},
  ) {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
  }

  configure(revision: string, pulledAt = Date.now(), paused = false, schedule = true): void {
    if (compareRevision(revision, this.revision) >= 0) {
      this.revision = revision;
    }
    this.paused = paused || this.recoveryDepth > 0;
    this.lastPulledAt = pulledAt;
    if (!paused && schedule) this.schedule(0);
  }

  getRevision(): string {
    return this.revision;
  }

  /** Session identity remains readable when sending is blocked; it is never re-adopted. */
  getEstablishedGeneration(): string | undefined {
    return this.generation;
  }

  /** Establish once per editor lifetime. A remote reset never relabels its queued requests. */
  configureGeneration(generation: string): void {
    if (!isProjectCounter(generation)) {
      this.blockGeneration('PROJECT_GENERATION_REQUIRED');
    } else if (this.generation !== undefined && this.generation !== generation) {
      this.blockGeneration('PROJECT_GENERATION_CHANGED');
    } else {
      this.generation = generation;
    }
  }

  getGeneration(): string {
    if (this.generationBlock)
      throw Object.assign(new Error(this.generationBlock.message), {
        code: this.generationBlock.code,
      });
    if (!this.generation)
      throw Object.assign(new Error('项目代数尚未初始化，请完成工作区刷新后保存'), {
        code: 'PROJECT_GENERATION_REQUIRED',
      });
    return this.generation;
  }

  rejectGeneration(code: 'PROJECT_GENERATION_REQUIRED' | 'PROJECT_GENERATION_CHANGED'): never {
    const block = this.blockGeneration(code);
    throw Object.assign(new Error(block.message), { code: block.code });
  }

  private blockGeneration(code: string): { code: string; message: string } {
    this.generationBlock ??= {
      code,
      message:
        code === 'PROJECT_GENERATION_CHANGED'
          ? '项目已恢复或导入，旧编辑内容和同步请求已保留；请先处理本地副本，再重新载入项目'
          : '同步请求缺少原项目代数，已保留本地内容与队列；请核对并处理后重新载入项目',
    };
    this.callbacks.onChanged?.();
    return this.generationBlock;
  }

  /** Called only after the confirmed recovery transaction committed under the send lock. */
  adoptRecoveryRevision(revision: string): void {
    if (this.recoveryDepth === 0) throw new Error('恢复基线只能在恢复发送锁内更新');
    this.revision = revision;
  }

  /** Only a committed clean-cache replacement may establish a new editor epoch. */
  adoptReplacementGeneration(
    expectedGeneration: string,
    generation: string,
    revision: string,
  ): void {
    if (
      this.recoveryDepth === 0 ||
      this.generation !== expectedGeneration ||
      !isProjectCounter(generation) ||
      BigInt(generation) <= BigInt(expectedGeneration)
    )
      throw new Error('项目代数只能在干净工作区替换提交后更新');
    this.generation = generation;
    this.generationBlock = undefined;
    this.revision = revision;
  }

  async enqueue(record: WorkspaceOutboxRecord, alreadyPersisted = false): Promise<void> {
    if (!alreadyPersisted) await this.persistence.putOutboxRecord(this.projectId, record);
    this.callbacks.onChanged?.();
    if (!this.paused) this.schedule(500);
  }

  async retry(operationId: string): Promise<void> {
    const record = await readOutboxRecord(this.persistence, this.projectId, operationId);
    if (!record || !['failed', 'retry'].includes(record.state)) return;
    const retrying: WorkspaceOutboxRecord = {
      ...record,
      state: 'retry',
      nextAttemptAt: Date.now(),
      updatedAt: Date.now(),
    };
    delete retrying.lastError;
    await this.persistence.putOutboxRecord(this.projectId, retrying);
    await this.markAggregateStates(retrying, 'pending');
    this.lastError = undefined;
    this.callbacks.onChanged?.();
    this.schedule(0);
  }

  async discard(operationId: string): Promise<void> {
    const record = await readOutboxRecord(this.persistence, this.projectId, operationId);
    if (!record || record.state !== 'failed') return;
    await this.persistence.deleteOutboxRecord(this.projectId, operationId);
    await this.markAggregateStates(record, 'error', '该同步任务已由用户放弃');
    this.lastError = undefined;
    this.callbacks.onChanged?.();
    this.schedule(0);
  }

  async flush(): Promise<void> {
    if (this.disposed || this.paused || !isOnline()) return;
    if (this.flushPromise) return await this.flushPromise;
    this.flushPromise = withCrossTabOutboxLock(this.projectId, () =>
      this.flushReadyRecords(),
    ).finally(() => {
      this.flushPromise = undefined;
    });
    return await this.flushPromise;
  }

  /** Serialize recovery with sends in every tab; original request IDs settle uncertain sends. */
  async recover<T>(
    task: () => Promise<T>,
    options: { resumeSchedule?: boolean; interrupt?: boolean; signal?: AbortSignal } = {},
  ): Promise<T> {
    options.signal?.throwIfAborted();
    if (this.recoveryDepth++ === 0) this.pausedBeforeRecovery = this.paused;
    this.paused = true;
    const interrupted = options.interrupt ? this.abortController : undefined;
    try {
      // Whole-workspace recovery archives uncertain requests instead of waiting for HTTP.
      interrupted?.abort();
      await waitWithSignal(this.flushPromise ?? Promise.resolve(), options.signal);
      if (options.interrupt) this.abortController = new AbortController();
      return await withCrossTabOutboxLock(this.projectId, task, options.signal);
    } finally {
      if (interrupted && this.abortController === interrupted)
        this.abortController = new AbortController();
      if (--this.recoveryDepth === 0) {
        this.paused = this.pausedBeforeRecovery;
        if (!this.paused && options.resumeSchedule !== false) this.schedule(0);
      }
    }
  }

  async settleUncertain(aggregateIds: string[]): Promise<void> {
    for (const metadata of await readOutboxMetadata(this.persistence, this.projectId)) {
      if (
        !metadata.aggregateIds.some((id) => aggregateIds.includes(id)) ||
        !(metadata.state === 'sending' || (metadata.state === 'retry' && metadata.attempts > 0))
      )
        continue;
      const record = await readOutboxRecord(this.persistence, this.projectId, metadata.id);
      if (!record) continue;
      if (this.client.getOperationReceipt) {
        try {
          const receipt = await this.client.getOperationReceipt(record.id);
          if (receipt.status === 'committed' && receipt.result) {
            requireProjectVersion(receipt.result);
            this.assertRecordGeneration(record);
            if (receipt.result.generation !== record.expectedGeneration)
              this.rejectGeneration('PROJECT_GENERATION_CHANGED');
            await this.callbacks.onCommitted?.(record, receipt.result);
            await this.persistence.deleteOutboxRecord(this.projectId, record.id);
            continue;
          }
        } catch (error) {
          if (this.generationBlock) throw error;
          throw Object.assign(new Error('无法确认上次同步结果，请恢复连接后重试'), {
            code: 'WORKSPACE_RECOVERY_UNKNOWN_OUTCOME',
          });
        }
      }
      this.assertRecordGeneration(record);
      await this.sendRecord(record);
      const after = await readOutboxRecord(this.persistence, this.projectId, metadata.id);
      if (after && ['sending', 'retry'].includes(after.state))
        throw Object.assign(
          new Error('上次同步结果尚未确认，已保留本地和远端版本。请恢复连接后重试，可先导出备份。'),
          { code: 'WORKSPACE_RECOVERY_UNKNOWN_OUTCOME' },
        );
    }
  }

  async getSummary(metadata?: WorkspaceOutboxMetadata[]): Promise<WorkspaceSyncSummary> {
    const records = metadata ?? (await readOutboxMetadata(this.persistence, this.projectId));
    const activeErrorRecords = records
      .filter((record) => ['retry', 'failed', 'conflict'].includes(record.state))
      .sort((left, right) => right.updatedAt - left.updatedAt || right.id.localeCompare(left.id));
    const hasActiveError = activeErrorRecords.length > 0;
    if (!hasActiveError) {
      this.lastError = undefined;
    }
    const activeErrorMessage = this.lastError ?? activeErrorRecords[0]?.lastError;
    const blocker = [...records].sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
    )[0];
    return {
      mode: 'v2',
      revision: this.revision,
      pending: records.filter((record) => ['preparing', 'pending', 'retry'].includes(record.state))
        .length,
      syncing: records.filter((record) => record.state === 'sending').length,
      conflicts: records.filter((record) => record.state === 'conflict').length,
      failed: records.filter((record) => record.state === 'failed').length,
      online: isOnline(),
      ...(this.lastPulledAt !== undefined ? { lastPulledAt: this.lastPulledAt } : {}),
      ...(this.lastPushedAt !== undefined ? { lastPushedAt: this.lastPushedAt } : {}),
      ...(activeErrorMessage ? { lastError: activeErrorMessage } : {}),
      ...(blocker && ['failed', 'conflict', 'preparing'].includes(blocker.state)
        ? {
            blocked: {
              code:
                blocker.blockedCode ??
                (blocker.state === 'preparing'
                  ? 'LOCAL_TRANSACTION_PENDING'
                  : blocker.state === 'conflict'
                    ? 'WORKSPACE_CONFLICT'
                    : 'SYNC_VALIDATION_FAILED'),
              message: blocker.lastError ?? '同步任务尚未完成，请在同步详情处理',
              operationId: blocker.id,
              fileIds: blocker.blockedFileIds ?? blocker.aggregateIds,
            },
          }
        : {}),
      ...(this.generationBlock
        ? {
            lastError: this.generationBlock.message,
            blocked: {
              ...this.generationBlock,
              fileIds: [...new Set(records.flatMap((record) => record.aggregateIds))],
            },
          }
        : {}),
    };
  }

  dispose(): void {
    this.disposed = true;
    this.abortController.abort();
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
  }

  private readonly handleOnline = () => this.schedule(0);

  private schedule(delayMs: number): void {
    if (this.disposed || this.paused) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        void this.flush();
      },
      Math.max(0, delayMs),
    );
  }

  private async flushReadyRecords(): Promise<void> {
    if (this.disposed || this.paused || this.generationBlock) return;
    const storedGeneration = await this.persistence.getWorkspaceMeta<string>(
      this.projectId,
      'workspace-sync:generation',
    );
    if (storedGeneration !== undefined && storedGeneration !== this.generation) {
      this.blockGeneration('PROJECT_GENERATION_CHANGED');
      return;
    }
    const storedRevision = await this.persistence.getWorkspaceMeta<string>(
      this.projectId,
      'workspace-sync:revision',
    );
    if (this.disposed || this.paused) return;
    // Durable writes are monotonic except a confirmed recovery. Other tabs must
    // adopt that decision before sending its replacement instead of reviving an old baseline.
    if (storedRevision !== undefined) {
      this.revision = storedRevision;
    }
    const records = (await readOutboxMetadata(this.persistence, this.projectId)).sort(
      (left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id),
    );
    for (const metadata of records) {
      if (this.disposed || this.paused || !isOnline()) return;
      const record = await readOutboxRecord(this.persistence, this.projectId, metadata.id);
      if (!record) continue;
      const payload = record.payload as Partial<WorkspaceSyncCommitCommand> | undefined;
      if (
        !isProjectCounter(record.expectedGeneration) ||
        !isProjectCounter(payload?.expectedGeneration) ||
        record.expectedGeneration !== payload.expectedGeneration ||
        !isProjectCounter(this.generation) ||
        payload.expectedGeneration !== this.generation
      ) {
        const block = this.blockGeneration(
          isProjectCounter(record.expectedGeneration) &&
            isProjectCounter(payload?.expectedGeneration) &&
            isProjectCounter(this.generation)
            ? 'PROJECT_GENERATION_CHANGED'
            : 'PROJECT_GENERATION_REQUIRED',
        );
        await this.persistence.putOutboxRecord(this.projectId, {
          ...record,
          blockedCode: block.code,
          lastError: block.message,
          updatedAt: Date.now(),
        });
        return;
      }
      if (record.state === 'failed' && (await this.replaceRejectedDraft(record, records))) continue;
      // The outbox is strictly ordered. A permanent failure, conflict, or unfinished
      // local transaction must be resolved before a newer mutation may reach the server.
      if (['preparing', 'failed', 'conflict'].includes(record.state)) return;
      if (!['pending', 'retry', 'sending'].includes(record.state)) continue;
      if (this.callbacks.canSend && !(await this.callbacks.canSend(record))) return;
      if (record.nextAttemptAt > Date.now()) {
        this.schedule(record.nextAttemptAt - Date.now());
        return;
      }
      if (!(await this.sendRecord(record))) break;
    }
    if (this.disposed || this.paused) return;
    const remaining = await readOutboxMetadata(this.persistence, this.projectId);
    const next = remaining.sort(
      (left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id),
    )[0];
    if (next && ['pending', 'retry', 'sending'].includes(next.state))
      this.schedule(Math.max(0, next.nextAttemptAt - Date.now()));
  }

  /** Retire only a known rolled-back draft rejection covered by newer unsent full drafts. */
  private async replaceRejectedDraft(
    rejected: WorkspaceOutboxRecord,
    metadata: WorkspaceOutboxMetadata[],
  ): Promise<boolean> {
    if (
      rejected.blockedCode !== 'WORKSPACE_ARTIFACT_VALIDATION_FAILED' ||
      !this.persistence.applyWorkspaceRecovery ||
      !rejected.aggregateIds.length
    )
      return false;
    const ids = new Set(rejected.aggregateIds);
    const related = metadata.filter((record) => record.aggregateIds.some((id) => ids.has(id)));
    if (
      related.length < 2 ||
      related[0]?.id !== rejected.id ||
      related.some(
        (record, index) =>
          record.aggregateIds.length !== ids.size ||
          record.aggregateIds.some((id) => !ids.has(id)) ||
          (index > 0 && (record.state !== 'pending' || record.attempts !== 0)),
      )
    )
      return false;
    if (
      (await readConflictMetadata(this.persistence, this.projectId)).some((record) =>
        ids.has(record.fileId),
      )
    )
      return false;
    const records: WorkspaceOutboxRecord[] = [];
    for (const item of related) {
      const record = await readOutboxRecord(this.persistence, this.projectId, item.id);
      if (!record) return false;
      records.push(record);
    }
    const latest = records.at(-1)!;
    const operations = (record: WorkspaceOutboxRecord) =>
      (record.payload as WorkspaceSyncCommitCommand).operations;
    const initial = operations(rejected);
    if (!Array.isArray(initial) || initial.length !== ids.size) return false;
    const identity = (operation: WorkspaceSyncCommitCommand['operations'][number]) =>
      JSON.stringify([
        operation.nodeId,
        operation.remoteId,
        operation.fileType,
        operation.expectedNodeRevision,
        operation.expectedContentRevision,
        operation.node?.id,
        operation.node?.type,
        operation.node?.fileType,
        operation.node?.name,
        operation.node?.parentId,
        operation.node?.path,
      ]);
    const identities = new Map(initial.map((operation) => [operation.nodeId, identity(operation)]));
    for (const [index, record] of records.entries()) {
      if (
        record.projectId !== this.projectId ||
        Object.keys(record.localRevisions).length !== ids.size ||
        (index === 0
          ? record.state !== 'failed' || record.blockedCode !== rejected.blockedCode
          : record.state !== 'pending' || record.attempts !== 0)
      )
        return false;
      const items = operations(record);
      if (
        !Array.isArray(items) ||
        items.length !== ids.size ||
        new Set(items.map((item) => item.nodeId)).size !== ids.size ||
        items.some(
          (item) =>
            !ids.has(item.nodeId) ||
            item.kind !== 'upsert' ||
            item.publish ||
            !item.draft ||
            identity(item) !== identities.get(item.nodeId),
        )
      )
        return false;
      if (
        [...ids].some(
          (id) =>
            !Number.isInteger(record.localRevisions[id]) ||
            record.localRevisions[id]! > latest.localRevisions[id]!,
        )
      )
        return false;
    }
    if (![...ids].some((id) => latest.localRevisions[id]! > rejected.localRevisions[id]!))
      return false;
    const states: WorkspaceFileSyncState[] = [];
    for (const id of ids) {
      const state = await this.persistence.getFileSyncState(this.projectId, id);
      const operation = operations(latest).find((item) => item.nodeId === id)!;
      if (
        !state ||
        state.localRevision !== latest.localRevisions[id] ||
        !['pending', 'error'].includes(state.status) ||
        (state.remoteId && state.remoteId !== operation.remoteId) ||
        state.remoteNodeRevision !== operation.expectedNodeRevision ||
        state.remoteContentRevision !== operation.expectedContentRevision
      )
        return false;
      states.push(state);
    }
    // The enclosing cross-tab send lock prevents concurrent sends. The transaction
    // separately checks local revisions, the complete affected queue and conflicts.
    await this.persistence.applyWorkspaceRecovery(this.projectId, {
      expectedLocalRevisions: latest.localRevisions,
      expectedOutbox: records,
      expectedFileStates: states,
      expectedConflicts: [],
      backup: {
        id: `rejected:${rejected.id}:${latest.id}`,
        createdAt: Date.now(),
        resolution: 'keep-local',
        reason: 'rejected-replaced',
        outbox: records,
        files: [...ids].map((fileId) => ({ fileId })),
      },
      files: [],
      replacementOutbox: [latest],
    });
    this.lastError = undefined;
    this.callbacks.onChanged?.();
    return true;
  }

  private assertRecordGeneration(record: WorkspaceOutboxRecord): void {
    const payload = record.payload as Partial<WorkspaceSyncCommitCommand> | undefined;
    if (
      !isProjectCounter(record.expectedGeneration) ||
      !isProjectCounter(payload?.expectedGeneration)
    )
      this.rejectGeneration('PROJECT_GENERATION_REQUIRED');
    if (
      record.expectedGeneration !== payload.expectedGeneration ||
      payload.expectedGeneration !== this.getGeneration()
    )
      this.rejectGeneration('PROJECT_GENERATION_CHANGED');
  }

  private async sendRecord(record: WorkspaceOutboxRecord): Promise<boolean> {
    this.assertRecordGeneration(record);
    const payload = record.payload as WorkspaceSyncCommitCommand;
    const firstAttemptPayload =
      record.attempts === 0 && record.state !== 'sending'
        ? {
            ...payload,
            baseRevision:
              compareRevision(payload.baseRevision, this.revision) >= 0
                ? payload.baseRevision
                : this.revision,
          }
        : payload;
    const sending: WorkspaceOutboxRecord = {
      ...record,
      state: 'sending',
      payload: firstAttemptPayload,
      updatedAt: Date.now(),
    };
    await this.persistence.putOutboxRecord(this.projectId, sending);
    await this.markAggregateStates(sending, 'syncing');
    this.callbacks.onChanged?.();
    const signal = this.abortController.signal;
    try {
      const command = sending.payload as WorkspaceSyncCommitCommand;
      const response = await this.client.commit(command, signal);
      requireProjectVersion(response);
      if (response.generation !== command.expectedGeneration)
        throw Object.assign(new Error(this.blockGeneration('PROJECT_GENERATION_CHANGED').message), {
          code: 'PROJECT_GENERATION_CHANGED',
        });
      if (compareRevision(response.revision, this.revision) >= 0) {
        this.revision = response.revision;
      }
      this.lastPushedAt = Date.now();
      this.lastError = undefined;
      await this.callbacks.onCommitted?.(sending, response);
      await this.persistence.deleteOutboxRecord(this.projectId, sending.id);
      this.callbacks.onChanged?.();
      return true;
    } catch (error) {
      if (this.disposed || signal.aborted) return false;
      const kind = getLocodeSyncErrorKind(error);
      const projectDetails = getLocodeErrorDetails(error);
      const projectCode =
        typeof projectDetails?.code === 'string'
          ? projectDetails.code
          : (error as { code?: string })?.code;
      if (
        projectCode &&
        [
          'PROJECT_GENERATION_REQUIRED',
          'PROJECT_GENERATION_CHANGED',
          'PROJECT_WRITE_REQUEST_INVALID',
          'PROJECT_WRITE_SCOPE_CONFLICT',
          'PROJECT_REVISION_CHANGED',
        ].includes(projectCode)
      ) {
        const message = errorMessage(error);
        await this.persistence.putOutboxRecord(this.projectId, {
          ...sending,
          state: 'failed',
          nextAttemptAt: Number.MAX_SAFE_INTEGER,
          blockedCode: projectCode,
          lastError: message,
          updatedAt: Date.now(),
        });
        await this.markAggregateStates(sending, 'error', message);
        this.lastError = message;
        if (
          projectCode === 'PROJECT_GENERATION_REQUIRED' ||
          projectCode === 'PROJECT_GENERATION_CHANGED'
        )
          this.blockGeneration(projectCode);
        this.callbacks.onChanged?.();
        return false;
      }
      if (kind === 'conflict') {
        const details = getLocodeErrorDetails(error);
        const payload =
          error instanceof LocodeApiError && error.payload && typeof error.payload === 'object'
            ? (error.payload as Record<string, unknown>)
            : undefined;
        const conflict: WorkspaceConflictRecord = {
          id: `conflict:${sending.id}`,
          projectId: this.projectId,
          fileId:
            typeof details?.nodeId === 'string'
              ? details.nodeId
              : (sending.aggregateIds[0] ?? sending.id),
          operationId: sending.id,
          reason: typeof payload?.message === 'string' ? payload.message : '远端工作区版本冲突',
          createdAt: Date.now(),
        };
        await this.persistence.putWorkspaceConflict(this.projectId, conflict);
        await this.persistence.putOutboxRecord(this.projectId, {
          ...sending,
          state: 'conflict',
          ...(typeof details?.code === 'string' ? { blockedCode: details.code } : {}),
          ...(typeof details?.nodeId === 'string' ? { blockedFileIds: [details.nodeId] } : {}),
          updatedAt: Date.now(),
          lastError: conflict.reason,
        });
        await this.markAggregateStates(sending, 'conflict', conflict.reason);
        this.lastError = conflict.reason;
        this.callbacks.onChanged?.();
        return false;
      }
      const attempts = sending.attempts + 1;
      const permanent = kind === 'permanent' || kind === 'auth';
      const message = errorMessage(error);
      const details = getLocodeErrorDetails(error);
      await this.persistence.putOutboxRecord(this.projectId, {
        ...sending,
        state: permanent ? 'failed' : 'retry',
        attempts,
        nextAttemptAt: permanent ? Number.MAX_SAFE_INTEGER : nextRetryAt(attempts),
        updatedAt: Date.now(),
        lastError: message,
        ...(typeof details?.code === 'string' ? { blockedCode: details.code } : {}),
        ...(typeof details?.nodeId === 'string' ? { blockedFileIds: [details.nodeId] } : {}),
      });
      await this.markAggregateStates(
        sending,
        permanent ? 'error' : 'pending',
        permanent ? message : undefined,
      );
      this.lastError = message;
      this.callbacks.onChanged?.();
      return false;
    }
  }

  private async markAggregateStates(
    record: WorkspaceOutboxRecord,
    status: WorkspaceFileSyncStatus,
    lastError?: string,
  ): Promise<void> {
    await Promise.all(
      record.aggregateIds.map(async (fileId) => {
        if (this.persistence.setFileSyncStatusIfRevision) {
          const expected = record.localRevisions[fileId];
          if (expected !== undefined)
            await this.persistence.setFileSyncStatusIfRevision(
              this.projectId,
              fileId,
              expected,
              status,
              lastError,
            );
          return;
        }
        const state = await this.persistence.getFileSyncState(this.projectId, fileId);
        if (!state || state.localRevision !== record.localRevisions[fileId]) return;
        const nextState = { ...state, status, updatedAt: Date.now() };
        if (lastError) {
          nextState.lastError = lastError;
        } else {
          delete nextState.lastError;
        }
        await this.persistence.putFileSyncState(this.projectId, nextState);
      }),
    );
  }
}
