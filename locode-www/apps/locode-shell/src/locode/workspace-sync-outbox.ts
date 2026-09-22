import type {
  WorkspaceConflictRecord,
  WorkspaceFileSyncStatus,
  WorkspaceOutboxRecord,
  WorkspaceSyncPersistenceCapability,
  WorkspaceSyncSummary,
} from '@shenbi/editor-core';
import {
  readOutboxMetadata,
  readOutboxRecord,
  type WorkspaceOutboxMetadata,
} from '@shenbi/editor-core';
import { LocodeApiError } from './client';
import {
  LocodeWorkspaceSyncClient,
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

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

async function withCrossTabOutboxLock<T>(projectId: string, task: () => Promise<T>): Promise<T> {
  const lockManager =
    typeof navigator !== 'undefined'
      ? (
          navigator as Navigator & {
            locks?: { request: <R>(name: string, callback: () => Promise<R>) => Promise<R> };
          }
        ).locks
      : undefined;
  return lockManager
    ? await lockManager.request(`locode-workspace-outbox:${projectId}`, task)
    : await withModuleOutboxLock(projectId, task);
}

async function withModuleOutboxLock<T>(projectId: string, task: () => Promise<T>): Promise<T> {
  const previous = fallbackOutboxLocks.get(projectId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.catch(() => undefined).then(() => gate);
  fallbackOutboxLocks.set(projectId, tail);
  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (fallbackOutboxLocks.get(projectId) === tail) {
      fallbackOutboxLocks.delete(projectId);
    }
  }
}

export class WorkspaceSyncOutbox {
  private timer: ReturnType<typeof setTimeout> | undefined;

  private flushPromise: Promise<void> | undefined;

  private abortController = new AbortController();

  private disposed = false;

  private revision = '0';

  private paused = true;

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
    this.paused = paused;
    this.lastPulledAt = pulledAt;
    if (!paused && schedule) this.schedule(0);
  }

  getRevision(): string {
    return this.revision;
  }

  async enqueue(record: WorkspaceOutboxRecord): Promise<void> {
    await this.persistence.putOutboxRecord(this.projectId, record);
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
    if (this.disposed || this.paused) return;
    const storedRevision = await this.persistence.getWorkspaceMeta<string>(
      this.projectId,
      'workspace-sync:revision',
    );
    if (this.disposed || this.paused) return;
    if (storedRevision && compareRevision(storedRevision, this.revision) > 0) {
      this.revision = storedRevision;
    }
    const records = (await readOutboxMetadata(this.persistence, this.projectId)).sort(
      (left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id),
    );
    for (const metadata of records) {
      if (this.disposed || this.paused || !isOnline()) return;
      const record = await readOutboxRecord(this.persistence, this.projectId, metadata.id);
      if (!record) continue;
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

  private async sendRecord(record: WorkspaceOutboxRecord): Promise<boolean> {
    const payload = record.payload as WorkspaceSyncCommitCommand;
    const firstAttemptPayload =
      record.attempts === 0 && record.state !== 'sending'
        ? { ...payload, baseRevision: this.revision }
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
    try {
      const command = sending.payload as WorkspaceSyncCommitCommand;
      const response = await this.client.commit(command, this.abortController.signal);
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
      if (this.disposed || this.abortController.signal.aborted) return false;
      if (error instanceof LocodeApiError && error.status === 409) {
        const payload =
          error.payload && typeof error.payload === 'object'
            ? (error.payload as Record<string, unknown>)
            : undefined;
        const conflict: WorkspaceConflictRecord = {
          id: `conflict:${sending.id}`,
          projectId: this.projectId,
          fileId: sending.aggregateIds[0] ?? sending.id,
          operationId: sending.id,
          reason: typeof payload?.message === 'string' ? payload.message : '远端工作区版本冲突',
          createdAt: Date.now(),
        };
        await this.persistence.putWorkspaceConflict(this.projectId, conflict);
        await this.persistence.putOutboxRecord(this.projectId, {
          ...sending,
          state: 'conflict',
          updatedAt: Date.now(),
          lastError: conflict.reason,
        });
        await this.markAggregateStates(sending, 'conflict', conflict.reason);
        this.lastError = conflict.reason;
        this.callbacks.onChanged?.();
        return false;
      }
      const attempts = sending.attempts + 1;
      const permanent =
        error instanceof LocodeApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        !isRetryableStatus(error.status);
      const message = errorMessage(error);
      await this.persistence.putOutboxRecord(this.projectId, {
        ...sending,
        state: permanent ? 'failed' : 'retry',
        attempts,
        nextAttemptAt: permanent ? Number.MAX_SAFE_INTEGER : nextRetryAt(attempts),
        updatedAt: Date.now(),
        lastError: message,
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
