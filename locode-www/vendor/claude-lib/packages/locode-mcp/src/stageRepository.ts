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
  findUncertainWrites(query: UncertainWriteQuery): Promise<UncertainWriteScope[]>;
  withLease<T>(stageId: string, work: () => Promise<T>): Promise<T>;
}

export interface UncertainWriteQuery {
  applicationId: string;
  fileIds?: readonly string[];
  nodeIds?: readonly string[];
  paths?: readonly string[];
}

/** Frozen identity metadata only. Never includes artifact content or credentials. */
export interface UncertainWriteScope {
  stageId: string;
  kind: LocodeStageKind;
  applicationId: string;
  authContextHash: string;
  fileIds: string[];
  nodeIds: string[];
  paths: string[];
}

export function uncertainWriteScope(record: LocodeStageRecord): UncertainWriteScope | undefined {
  if (
    !['artifact', 'file-operation'].includes(record.kind) ||
    (record.workspaceCommitPending !== true && record.workspaceResolutionPending !== true) ||
    record.state === 'closed-not-committed' ||
    record.state === 'completed'
  )
    return;
  return stagedWriteScope(record);
}

export function stagedWriteScope(
  record: LocodeStageRecord,
  includeParents = true,
): UncertainWriteScope {
  const fileIds = new Set<string>();
  const nodeIds = new Set<string>();
  const paths = new Set<string>();
  const add = (values: Set<string>, value: unknown) => {
    if (typeof value === 'string' && value.trim()) values.add(value);
  };
  // Both the reviewed payload and prepared native request are retained by the
  // existing stage contract. Inspect identity fields, never draft/source bodies.
  if (record.kind === 'artifact' && Array.isArray(record.payload)) {
    for (const artifact of record.payload)
      if (object(artifact)) {
        add(fileIds, artifact.fileId);
        add(paths, artifact.path);
      }
  }
  if (record.kind === 'file-operation' && object(record.payload)) {
    for (const item of Array.isArray(record.payload.preview) ? record.payload.preview : []) {
      if (object(item) && !['copy', 'mkdir'].includes(String(item.action)))
        add(nodeIds, item.nodeId);
    }
    for (const item of Array.isArray(record.payload.operations) ? record.payload.operations : []) {
      if (object(item) && !['copy', 'mkdir'].includes(String(item.action))) add(paths, item.path);
    }
    // A frozen directory mutation also affects its descendants. Use the native
    // prepared manifest, never plan text or a second source of target identities.
    const manifest = record.payload.preparedManifest;
    const nodes =
      object(manifest) && Array.isArray(manifest.nodes) ? manifest.nodes.filter(object) : [];
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const roots = new Set(nodeIds);
    for (const node of nodes) {
      let ancestor = node;
      const visited = new Set<unknown>();
      while (ancestor && !visited.has(ancestor.id)) {
        visited.add(ancestor.id);
        if (roots.has(String(ancestor.id))) {
          add(nodeIds, node.id);
          if (node.type === 'file') add(fileIds, node.remoteId);
          break;
        }
        ancestor = byId.get(ancestor.parentId)!;
      }
    }
  }
  for (const operation of Array.isArray(record.preparedRequest?.operations)
    ? record.preparedRequest.operations
    : []) {
    if (!object(operation)) continue;
    add(fileIds, operation.remoteId);
    add(nodeIds, operation.nodeId);
    if (object(operation.node)) {
      add(fileIds, operation.node.remoteId);
      add(nodeIds, operation.node.id);
      if (includeParents && record.kind === 'artifact') add(nodeIds, operation.node.parentId);
    }
  }
  return {
    stageId: record.id,
    kind: record.kind,
    applicationId: record.applicationId,
    authContextHash: record.authContextHash,
    fileIds: [...fileIds],
    nodeIds: [...nodeIds],
    paths: [...paths],
  };
}

export function matchesUncertainWrite(
  scope: UncertainWriteScope,
  query: UncertainWriteQuery,
): boolean {
  if (scope.applicationId !== query.applicationId) return false;
  if (!query.fileIds && !query.nodeIds && !query.paths) return true;
  const normalize = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '');
  return !!(
    query.fileIds?.some((id) => scope.fileIds.includes(id)) ||
    query.nodeIds?.some((id) => scope.nodeIds.includes(id)) ||
    query.paths?.some((path) =>
      scope.paths.some((other) => {
        const a = normalize(path),
          b = normalize(other);
        return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
      }),
    )
  );
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export class MemoryStageRepository implements StageRepository {
  private readonly records = new Map<string, LocodeStageRecord>();
  private readonly leases = new Map<string, Promise<unknown>>();
  private readonly uncertainByApplication = new Map<string, Set<string>>();

  async get<TPayload, TResult>(
    stageId: string,
  ): Promise<LocodeStageRecord<TPayload, TResult> | undefined> {
    const record = this.records.get(stageId);
    return record ? (structuredClone(record) as LocodeStageRecord<TPayload, TResult>) : undefined;
  }

  async put(record: LocodeStageRecord): Promise<void> {
    const previous = this.records.get(record.id);
    if (previous) this.uncertainByApplication.get(previous.applicationId)?.delete(record.id);
    this.records.set(record.id, structuredClone(record));
    if (uncertainWriteScope(record)) {
      let ids = this.uncertainByApplication.get(record.applicationId);
      if (!ids) this.uncertainByApplication.set(record.applicationId, (ids = new Set()));
      ids.add(record.id);
    }
  }

  async update(record: LocodeStageRecord): Promise<void> {
    await this.put(record);
  }

  async delete(stageId: string): Promise<void> {
    const record = this.records.get(stageId);
    if (record) this.uncertainByApplication.get(record.applicationId)?.delete(stageId);
    this.records.delete(stageId);
  }

  async findUncertainWrites(query: UncertainWriteQuery): Promise<UncertainWriteScope[]> {
    const scopes: UncertainWriteScope[] = [];
    for (const id of this.uncertainByApplication.get(query.applicationId) ?? []) {
      const record = this.records.get(id);
      const scope = record && uncertainWriteScope(record);
      if (scope && matchesUncertainWrite(scope, query)) scopes.push(scope);
    }
    return structuredClone(scopes);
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
        await this.delete(stageId);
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
