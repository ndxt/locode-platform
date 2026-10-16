import { sha256Hex } from './sha256.js';
import type { LocodeWorkspaceNotCommittedProof } from './types.js';

export type LocodeStageKind =
  | 'artifact'
  | 'menu'
  | 'file-operation'
  | 'permission'
  | 'design-document-slot';
export type LocodeStageState =
  | 'pending'
  | 'running'
  | 'failed'
  | 'completed'
  | 'cancelled'
  | 'closed-not-committed';

export interface LocodeStageStep {
  id: string;
  state: 'pending' | 'completed';
  result?: unknown;
  completedAt?: string;
}

export interface LocodeStageRecord<TPayload = unknown, TResult = unknown> {
  id: string;
  kind: LocodeStageKind;
  applicationId: string;
  authContextHash: string;
  payload: TPayload;
  state: LocodeStageState;
  steps: LocodeStageStep[];
  result?: TResult;
  /** Persist the exact atomic request before sending; uncertain outcomes are read back, never replayed. */
  preparedRequest?: Record<string, unknown>;
  /** Persisted before dispatch; a later invocation must read the native receipt, never replay.
   * An observed rejection/completion explicitly clears the in-memory marker to undefined. */
  workspaceCommitPending?: true | undefined;
  /** Native owner for the first-design create slot; never supplied by a model. */
  designDocumentOwnerFingerprint?: string;
  /** Persist before resolver IO; retries may only read the original operation outcome. */
  workspaceResolutionPending?: true;
  /** Permission PUT was dispatched; retries only read the original role/application state.
   * Verified completion or rejection explicitly clears the in-memory marker. */
  permissionWritePending?: true | undefined;
  /** Menu batch PUT may have been dispatched; retries only reread the frozen application menu.
   * Verified completion or rejection explicitly clears the in-memory marker. */
  menuWritePending?: true | undefined;
  /** Retained proof also binds later GET readback to the exact originally observed fence. */
  workspaceNotCommittedProof?: LocodeWorkspaceNotCommittedProof;
  /** Retried stages explicitly clear the previous error, preserving the captured record shape. */
  error?: string | undefined;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface StageRepository {
  get<TPayload = unknown, TResult = unknown>(
    stageId: string,
  ): Promise<LocodeStageRecord<TPayload, TResult> | undefined>;
  put(record: LocodeStageRecord): Promise<void>;
  update(record: LocodeStageRecord): Promise<void>;
  delete(stageId: string): Promise<void>;
  cleanup(now?: number): Promise<void>;
  withLease<T>(stageId: string, work: () => Promise<T>): Promise<T>;
}

export class MemoryStageRepository implements StageRepository {
  private readonly records = new Map<string, LocodeStageRecord>();
  private readonly leases = new Map<string, Promise<unknown>>();

  async get<TPayload, TResult>(
    stageId: string,
  ): Promise<LocodeStageRecord<TPayload, TResult> | undefined> {
    const record = this.records.get(stageId);
    return record ? (structuredClone(record) as LocodeStageRecord<TPayload, TResult>) : undefined;
  }

  async put(record: LocodeStageRecord): Promise<void> {
    this.records.set(record.id, structuredClone(record));
  }

  async update(record: LocodeStageRecord): Promise<void> {
    this.records.set(record.id, structuredClone(record));
  }

  async delete(stageId: string): Promise<void> {
    this.records.delete(stageId);
  }

  async cleanup(now = Date.now()): Promise<void> {
    for (const [stageId, record] of this.records) {
      // Uncertain writes and fenced closures retain their original request/proof beyond normal TTL.
      if (
        record.kind !== 'design-document-slot' &&
        record.preparedRequest?.expectedNoDesignDocuments !== true &&
        record.workspaceCommitPending !== true &&
        record.permissionWritePending !== true &&
        record.menuWritePending !== true &&
        Date.parse(record.expiresAt) <= now
      )
        this.records.delete(stageId);
    }
  }

  async withLease<T>(stageId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.leases.get(stageId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queued = previous.then(() => current);
    this.leases.set(stageId, queued);
    await previous;
    try {
      return await work();
    } finally {
      release();
      if (this.leases.get(stageId) === queued) this.leases.delete(stageId);
    }
  }
}

export function createStageRecord<TPayload>(
  input: {
    id: string;
    kind: LocodeStageKind;
    applicationId: string;
    authContextHash?: string;
    payload: TPayload;
    stepIds?: string[];
  },
  now = Date.now(),
): LocodeStageRecord<TPayload> {
  const timestamp = new Date(now).toISOString();
  return {
    id: input.id,
    kind: input.kind,
    applicationId: input.applicationId,
    authContextHash: input.authContextHash ?? createStageAuthContextHash(input.applicationId),
    payload: input.payload,
    state: 'pending',
    steps: (input.stepIds ?? []).map((id) => ({ id, state: 'pending' })),
    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
  };
}

export function createStageAuthContextHash(
  applicationId: string,
  authToken?: string,
  statusScope?: string,
  authKind: 'session' | 'bearer' = 'session',
): string {
  const authIdentity =
    authKind === 'bearer'
      ? ['bearer', authToken?.trim() || 'bearer-auth'].join('\0')
      : authToken?.trim() || 'session-auth';
  return sha256Hex(
    [applicationId, authIdentity, statusScope?.trim() || 'default-scope'].join('\0'),
  );
}
