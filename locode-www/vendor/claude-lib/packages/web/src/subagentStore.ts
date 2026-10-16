import type { ClaudeWebDatabase, WebSubagentRunRecord, WebSubagentRunState } from './database.js';

const TERMINAL_STATES = new Set<WebSubagentRunState>([
  'completed',
  'incomplete',
  'failed',
  'conflicted',
  'canceled',
  'interrupted',
]);

const AGENT_NAMES = [
  'Curie',
  'Turing',
  'Noether',
  'Hopper',
  'Shannon',
  'Lovelace',
  'Euler',
  'Faraday',
  'Franklin',
  'Bohr',
  'Kepler',
  'Gauss',
  'Darwin',
  'Feynman',
  'Tesla',
  'Meitner',
] as const;

export interface SubagentRunSnapshotLike {
  runId: string;
  rootRunId: string;
  parentRunId?: string;
  traceId: string;
  agentId: string;
  sessionId?: string;
  rootSessionId?: string;
  agentType: string;
  displayName?: string;
  description: string;
  access?: 'read' | 'write';
  writeScopes?: string[];
  state: string;
  background?: boolean;
  model?: string;
  depth?: number;
  createdAt?: string | number;
  startedAt?: string | number;
  completedAt?: string | number;
  currentActivity?: string;
  retryAt?: string;
  retryReason?: 'network';
  schedulerRequestId?: string;
  limitingDimension?: string;
  attempt?: number;
  queueWaitMs?: number;
  schedulerPoolId?: string;
  schedulerErrorCode?: string;
  result?: unknown;
}

export interface RecordSubagentEventContext {
  projectId?: string;
  sessionId?: string;
  rootSessionId?: string;
  engineId?: 'claude' | 'pi';
  provider?: string;
  traceId?: string;
  rootRunId?: string;
  parentRunId?: string;
  clientBuildId?: string;
  hostInstanceId?: string;
  pageWorkflowProtocolVersion?: string;
  toolRegistryFingerprint?: string;
  now?: string;
}

export interface SubagentRunQuery {
  projectId?: string;
  sessionId?: string;
  rootSessionId?: string;
  traceId?: string;
  includeTerminal?: boolean;
  limit?: number;
  newestFirst?: boolean;
}

export interface BrowserSubagentRunStoreOptions {
  db: ClaudeWebDatabase;
  onError?: (error: unknown) => void;
}

export interface StableSubagentIdentity {
  displayName: string;
  colorIndex: number;
}

export class BrowserSubagentRunStore {
  readonly db: ClaudeWebDatabase;
  private readonly onError?: (error: unknown) => void;

  constructor(options: BrowserSubagentRunStoreOptions) {
    this.db = options.db;
    this.onError = options.onError;
  }

  async put(record: WebSubagentRunRecord): Promise<void> {
    await this.db.subagentRuns.put(record);
  }

  async get(runId: string): Promise<WebSubagentRunRecord | undefined> {
    return await this.db.subagentRuns.get(runId);
  }

  async list(query: SubagentRunQuery = {}): Promise<WebSubagentRunRecord[]> {
    let records = query.sessionId
      ? await this.db.subagentRuns.where('sessionId').equals(query.sessionId).toArray()
      : query.rootSessionId
        ? await this.db.subagentRuns.where('rootSessionId').equals(query.rootSessionId).toArray()
        : query.traceId
          ? await this.db.subagentRuns.where('traceId').equals(query.traceId).toArray()
          : query.projectId
            ? await this.db.subagentRuns.where('projectId').equals(query.projectId).toArray()
            : await this.db.subagentRuns.toArray();
    if (query.projectId) records = records.filter((record) => record.projectId === query.projectId);
    if (query.sessionId) records = records.filter((record) => record.sessionId === query.sessionId);
    if (query.rootSessionId) {
      records = records.filter((record) => record.rootSessionId === query.rootSessionId);
    }
    if (query.traceId) records = records.filter((record) => record.traceId === query.traceId);
    if (query.includeTerminal === false) {
      records = records.filter((record) => !TERMINAL_STATES.has(record.state));
    }
    records.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    if (query.newestFirst) records.reverse();
    return records.slice(0, Math.max(0, query.limit ?? records.length));
  }

  /** Pure display projection; this does not read or write IndexedDB. */
  projectSnapshot(
    snapshot: SubagentRunSnapshotLike,
    context: RecordSubagentEventContext = {},
  ): WebSubagentRunRecord {
    return projectSubagentRunRecord(snapshot, context);
  }

  async upsertSnapshot(
    snapshot: SubagentRunSnapshotLike,
    context: RecordSubagentEventContext = {},
  ): Promise<WebSubagentRunRecord> {
    return await this.persistSnapshot(snapshot, context, false);
  }

  private async persistSnapshot(
    snapshot: SubagentRunSnapshotLike,
    context: RecordSubagentEventContext,
    streamEvent: boolean,
  ): Promise<WebSubagentRunRecord> {
    return await this.db.transaction('rw', this.db.subagentRuns, async () => {
      const existing = await this.db.subagentRuns.get(snapshot.runId);
      const state = normalizeSubagentState(snapshot.state, asRecord(snapshot.result)?.status);
      // Recheck inside the write transaction: a stream fallback may have read
      // an active record before the coordinator's terminal snapshot was saved.
      if (
        existing &&
        TERMINAL_STATES.has(existing.state) &&
        (streamEvent || !TERMINAL_STATES.has(state))
      ) {
        return existing;
      }
      const record = projectSubagentRunRecord(snapshot, context, existing);
      await this.db.subagentRuns.put(record);
      return record;
    });
  }

  /**
   * Compatibility fallback for runtimes that only expose stream events. New
   * runtimes should use `subscribeSubagents()` snapshots as the source of truth.
   */
  async recordStreamEvent(
    event: unknown,
    context: RecordSubagentEventContext = {},
  ): Promise<WebSubagentRunRecord | undefined> {
    const input = asRecord(event);
    if (!input) return undefined;
    const type = stringValue(input.type);
    const agentId = stringValue(input.agentId);
    if (!type || !agentId || !type.startsWith('subagent_')) return undefined;
    try {
      if (type === 'subagent_start') {
        const runId = stringValue(input.runId) ?? agentId;
        return await this.persistSnapshot(
          {
            runId,
            rootRunId: stringValue(input.rootRunId) ?? context.rootRunId ?? runId,
            parentRunId: stringValue(input.parentRunId) ?? context.parentRunId,
            traceId: stringValue(input.traceId) ?? context.traceId ?? runId,
            agentId,
            sessionId: stringValue(input.sessionId),
            rootSessionId: stringValue(input.rootSessionId),
            agentType: stringValue(input.agentType) ?? 'general-purpose',
            displayName: stringValue(input.displayName),
            description: stringValue(input.description) ?? 'Subagent task',
            access:
              input.access === 'write' ? 'write' : input.access === 'read' ? 'read' : undefined,
            writeScopes: Array.isArray(input.writeScopes)
              ? stringArray(input.writeScopes)
              : undefined,
            state: stringValue(input.state) ?? 'running',
            background:
              typeof input.background === 'boolean'
                ? input.background
                : typeof input.async === 'boolean'
                  ? input.async
                  : undefined,
            model: stringValue(input.model),
            createdAt: dateValue(input.createdAt),
            startedAt: dateValue(input.startedAt),
          },
          context,
          true,
        );
      }

      const existing =
        (stringValue(input.runId) ? await this.get(stringValue(input.runId)!) : undefined) ??
        (await this.db.subagentRuns.where('agentId').equals(agentId).last());
      if (!existing) return undefined;

      if (type === 'subagent_result') {
        const result = input.result;
        const resultRecord = asRecord(result);
        const state =
          stringValue(input.state) ??
          stringValue(resultRecord?.status) ??
          (input.isError === true ? 'failed' : 'completed');
        return await this.persistSnapshot(
          {
            ...snapshotFromRecord(existing),
            state,
            completedAt: dateValue(input.completedAt) ?? context.now ?? new Date().toISOString(),
            currentActivity: stringValue(input.currentActivity) ?? existing.latestActivity,
            result,
          },
          context,
          true,
        );
      }

      if (type === 'subagent_event') {
        const nested = asRecord(input.event);
        const nextState = stateFromNestedEvent(nested) ?? existing.state;
        const activity = activityFromEvent(nested) ?? existing.latestActivity;
        const scheduler = nested?.type === 'scheduler_status';
        const networkWaiting =
          scheduler &&
          nested.retryReason === 'network' &&
          nested.phase === 'retrying' &&
          nextState === 'queued';
        return await this.persistSnapshot(
          {
            ...snapshotFromRecord(existing),
            state: nextState,
            currentActivity: activity,
            retryAt: scheduler
              ? networkWaiting || nextState === 'waiting_rate_limit'
                ? stringValue(nested?.retryAt)
                : undefined
              : existing.retryAt,
            retryReason: scheduler
              ? networkWaiting
                ? 'network'
                : undefined
              : existing.retryReason,
            schedulerRequestId: scheduler
              ? networkWaiting
                ? stringValue(nested?.requestId)
                : undefined
              : existing.schedulerRequestId,
            limitingDimension: scheduler
              ? nextState === 'waiting_rate_limit'
                ? stringValue(nested?.limitingDimension)
                : undefined
              : existing.limitingDimension,
            attempt: numberValue(nested?.attempt) ?? existing.attempt,
            queueWaitMs: numberValue(nested?.queueWaitMs) ?? existing.queueWaitMs,
            schedulerPoolId: stringValue(nested?.poolId) ?? existing.schedulerPoolId,
            schedulerErrorCode: stringValue(nested?.errorCode) ?? existing.schedulerErrorCode,
          },
          context,
          true,
        );
      }

      return undefined;
    } catch (error) {
      this.onError?.(error);
      return undefined;
    }
  }

  async recoverInterrupted(query: Pick<SubagentRunQuery, 'projectId' | 'sessionId'> = {}) {
    return await this.db.transaction('rw', this.db.subagentRuns, async () => {
      const records = await this.list({ ...query, includeTerminal: false });
      if (records.length === 0) return 0;
      const now = new Date().toISOString();
      await this.db.subagentRuns.bulkPut(
        records.map((record) => ({
          ...record,
          state: 'interrupted' as const,
          retryAt: undefined,
          retryReason: undefined,
          schedulerRequestId: undefined,
          limitingDimension: undefined,
          errorCode: 'AGENT_HOST_RESTARTED',
          errorMessage: 'The browser host restarted before this subagent completed.',
          completedAt: now,
          updatedAt: now,
        })),
      );
      return records.length;
    });
  }
}

function projectSubagentRunRecord(
  snapshot: SubagentRunSnapshotLike,
  context: RecordSubagentEventContext,
  existing?: WebSubagentRunRecord,
): WebSubagentRunRecord {
  const state = normalizeSubagentState(snapshot.state, asRecord(snapshot.result)?.status);
  const now = context.now ?? new Date().toISOString();
  const identity = stableSubagentIdentity(
    snapshot.runId,
    snapshot.displayName ?? existing?.displayName,
  );
  const result = asRecord(snapshot.result);
  const usage = asRecord(result?.usage);
  const metrics = asRecord(result?.metrics);
  const record: WebSubagentRunRecord = {
    id: snapshot.runId,
    runId: snapshot.runId,
    rootRunId: snapshot.rootRunId || existing?.rootRunId || snapshot.runId,
    parentRunId: snapshot.parentRunId ?? existing?.parentRunId,
    traceId: snapshot.traceId || existing?.traceId || context.traceId || snapshot.runId,
    projectId: context.projectId ?? existing?.projectId,
    sessionId: context.sessionId ?? snapshot.sessionId ?? existing?.sessionId,
    rootSessionId: context.rootSessionId ?? snapshot.rootSessionId ?? existing?.rootSessionId,
    agentId: snapshot.agentId || existing?.agentId || snapshot.runId,
    engineId: context.engineId ?? existing?.engineId,
    displayName: identity.displayName,
    colorIndex: identity.colorIndex,
    role: snapshot.agentType || existing?.role || 'general-purpose',
    description: snapshot.description || existing?.description || 'Subagent task',
    access: snapshot.access ?? existing?.access ?? 'read',
    writeScopes: snapshot.writeScopes ?? existing?.writeScopes ?? [],
    background: snapshot.background ?? existing?.background ?? false,
    model: snapshot.model ?? existing?.model,
    provider: context.provider ?? existing?.provider,
    clientBuildId: context.clientBuildId ?? existing?.clientBuildId,
    hostInstanceId: context.hostInstanceId ?? existing?.hostInstanceId,
    pageWorkflowProtocolVersion:
      context.pageWorkflowProtocolVersion ?? existing?.pageWorkflowProtocolVersion,
    toolRegistryFingerprint: context.toolRegistryFingerprint ?? existing?.toolRegistryFingerprint,
    historicalRuntime: existing?.historicalRuntime,
    terminalSource:
      terminalSource(result, state, snapshot.schedulerErrorCode) ?? existing?.terminalSource,
    activeMs:
      activeDurationMs(
        snapshot,
        existing,
        state,
        now,
        numberValue(metrics?.permissionWaitMs),
        numberValue(metrics?.writerWaitMs),
      ) ?? existing?.activeMs,
    permissionWaitMs: numberValue(metrics?.permissionWaitMs) ?? existing?.permissionWaitMs,
    writerWaitMs:
      numberValue(metrics?.writerWaitMs) ?? snapshot.queueWaitMs ?? existing?.writerWaitMs,
    lastMilestone:
      stringValue(metrics?.lastMilestone) ?? stringValue(metrics?.phase) ?? existing?.lastMilestone,
    state,
    latestActivity:
      snapshot.currentActivity ??
      (state === 'conflicted' ? stringArray(result?.blockers)[0] : undefined) ??
      existing?.latestActivity,
    retryAt:
      state === 'queued' && snapshot.retryReason === 'network'
        ? snapshot.retryAt
        : state === 'waiting_rate_limit'
          ? (snapshot.retryAt ?? existing?.retryAt)
          : undefined,
    retryReason: state === 'queued' && snapshot.retryReason === 'network' ? 'network' : undefined,
    schedulerRequestId:
      state === 'queued' && snapshot.retryReason === 'network'
        ? snapshot.schedulerRequestId
        : undefined,
    limitingDimension:
      state === 'waiting_rate_limit'
        ? (snapshot.limitingDimension ?? existing?.limitingDimension)
        : undefined,
    attempt: snapshot.attempt ?? existing?.attempt,
    queueWaitMs: snapshot.queueWaitMs ?? existing?.queueWaitMs,
    schedulerPoolId: snapshot.schedulerPoolId ?? existing?.schedulerPoolId,
    schedulerErrorCode: snapshot.schedulerErrorCode ?? existing?.schedulerErrorCode,
    summary: stringValue(result?.summary) ?? existing?.summary,
    errorCode: stringValue(result?.errorCode) ?? snapshot.schedulerErrorCode ?? existing?.errorCode,
    errorMessage: stringValue(result?.errorMessage) ?? existing?.errorMessage,
    inputTokens: numberValue(usage?.inputTokens) ?? existing?.inputTokens,
    inputCacheTokens: numberValue(usage?.inputCacheTokens) ?? existing?.inputCacheTokens,
    outputTokens: numberValue(usage?.outputTokens) ?? existing?.outputTokens,
    phase: stringValue(metrics?.phase) ?? existing?.phase,
    turns: numberValue(metrics?.turns) ?? existing?.turns,
    modelRequests: numberValue(metrics?.modelRequests) ?? existing?.modelRequests,
    modelDurationMs: numberValue(metrics?.modelDurationMs) ?? existing?.modelDurationMs,
    resourceReads: numberValue(metrics?.resourceReads) ?? existing?.resourceReads,
    uniqueResourceReads: numberValue(metrics?.uniqueResourceReads) ?? existing?.uniqueResourceReads,
    duplicateResourceReads:
      numberValue(metrics?.duplicateResourceReads) ?? existing?.duplicateResourceReads,
    contextPackResources:
      numberValue(metrics?.contextPackResources) ?? existing?.contextPackResources,
    contextLoads: numberValue(metrics?.contextLoads) ?? existing?.contextLoads,
    writeCalls: numberValue(metrics?.writeCalls) ?? existing?.writeCalls,
    editCalls: numberValue(metrics?.editCalls) ?? existing?.editCalls,
    submitAttempts: numberValue(metrics?.submitAttempts) ?? existing?.submitAttempts,
    submitRejected: numberValue(metrics?.submitRejected) ?? existing?.submitRejected,
    submitSucceeded: numberValue(metrics?.submitSucceeded) ?? existing?.submitSucceeded,
    schemaIssueCount: numberValue(metrics?.schemaIssueCount) ?? existing?.schemaIssueCount,
    validateCalls: numberValue(metrics?.validateCalls) ?? existing?.validateCalls,
    validateSucceeded: numberValue(metrics?.validateSucceeded) ?? existing?.validateSucceeded,
    diffCalls: numberValue(metrics?.diffCalls) ?? existing?.diffCalls,
    diffSucceeded: numberValue(metrics?.diffSucceeded) ?? existing?.diffSucceeded,
    firstWriteAfterMs: numberValue(metrics?.firstWriteAfterMs) ?? existing?.firstWriteAfterMs,
    createdAt: dateValue(snapshot.createdAt) ?? existing?.createdAt ?? now,
    startedAt:
      dateValue(snapshot.startedAt) ??
      existing?.startedAt ??
      (state === 'queued' || state === 'waiting_rate_limit' || state === 'waiting_writer'
        ? undefined
        : now),
    completedAt:
      dateValue(snapshot.completedAt) ??
      existing?.completedAt ??
      (TERMINAL_STATES.has(state) ? now : undefined),
    updatedAt: now,
  };
  return record;
}

export function createBrowserSubagentRunStore(
  options: BrowserSubagentRunStoreOptions,
): BrowserSubagentRunStore {
  return new BrowserSubagentRunStore(options);
}

export function stableSubagentIdentity(
  runId: string,
  preferredName?: string,
): StableSubagentIdentity {
  const hash = stableHash(runId);
  return {
    displayName: preferredName?.trim() || AGENT_NAMES[hash % AGENT_NAMES.length],
    colorIndex: hash % 10,
  };
}

function snapshotFromRecord(record: WebSubagentRunRecord): SubagentRunSnapshotLike {
  return {
    runId: record.runId,
    rootRunId: record.rootRunId,
    parentRunId: record.parentRunId,
    traceId: record.traceId,
    agentId: record.agentId,
    sessionId: record.sessionId,
    rootSessionId: record.rootSessionId,
    agentType: record.role,
    displayName: record.displayName,
    description: record.description,
    access: record.access,
    writeScopes: record.writeScopes,
    state: record.state,
    background: record.background,
    model: record.model,
    createdAt: record.createdAt,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    currentActivity: record.latestActivity,
    retryAt: record.retryAt,
    retryReason: record.retryReason,
    schedulerRequestId: record.schedulerRequestId,
    limitingDimension: record.limitingDimension,
    attempt: record.attempt,
    queueWaitMs: record.queueWaitMs,
    schedulerPoolId: record.schedulerPoolId,
    schedulerErrorCode: record.schedulerErrorCode,
  };
}

function normalizeSubagentState(state: unknown, resultStatus?: unknown): WebSubagentRunState {
  const value = stringValue(state) ?? stringValue(resultStatus) ?? 'running';
  switch (value) {
    case 'queued':
    case 'waiting_rate_limit':
    case 'waiting_writer':
    case 'starting':
    case 'running':
    case 'waiting_permission':
    case 'completed':
    case 'incomplete':
    case 'failed':
    case 'conflicted':
    case 'canceling':
    case 'canceled':
    case 'interrupted':
      return value;
    case 'succeeded':
    case 'success':
      return 'completed';
    case 'error':
      return 'failed';
    case 'aborted':
    case 'cancelled':
      return 'canceled';
    default:
      return 'running';
  }
}

function stateFromNestedEvent(event: Record<string, unknown> | undefined): string | undefined {
  switch (stringValue(event?.type)) {
    case 'permission_request':
      return 'waiting_permission';
    case 'permission_resolved':
      return 'running';
    case 'runtime_error':
      return stringValue(event?.code) === 'AGENT_WRITE_CONFLICT' ? 'conflicted' : 'failed';
    case 'model_rate_limit':
    case 'model_waiting_rate_limit':
      return 'waiting_rate_limit';
    case 'scheduler_status':
      return stringValue(event?.state);
    case 'writer_wait':
      return 'waiting_writer';
    default:
      return stringValue(event?.state);
  }
}

function activityFromEvent(event: Record<string, unknown> | undefined): string | undefined {
  const explicit = stringValue(event?.currentActivity) ?? stringValue(event?.message);
  if (explicit) return explicit;
  const type = stringValue(event?.type);
  if (!type) return undefined;
  if (type === 'tool_start') {
    return `正在运行 ${stringValue(event?.toolName) ?? '工具'}`;
  }
  if (type === 'permission_request') {
    return `等待 ${stringValue(event?.toolName) ?? '工具'} 权限`;
  }
  if (type === 'scheduler_status') {
    const phase = stringValue(event?.phase) ?? 'running';
    if (event?.retryReason === 'network' && phase === 'retrying') {
      return 'Waiting for network retry';
    }
    const dimension = stringValue(event?.limitingDimension);
    return dimension ? `${phase}: ${dimension}` : phase.replaceAll('_', ' ');
  }
  if (type === 'assistant_delta' || type === 'thinking_delta') return '正在分析';
  return type.replaceAll('_', ' ');
}

function terminalSource(
  result: Record<string, unknown> | undefined,
  state: WebSubagentRunState,
  schedulerErrorCode?: string,
): string | undefined {
  if (!TERMINAL_STATES.has(state)) return undefined;
  const explicit = stringValue(result?.terminalSource);
  if (explicit) return explicit;
  const errorCode = stringValue(result?.errorCode) ?? schedulerErrorCode;
  if (errorCode === 'AGENT_PERMISSION_TIMEOUT') return 'permission_timeout';
  if (errorCode === 'AGENT_TIMEOUT') return 'coordinator_timeout';
  if (state === 'canceled' || state === 'interrupted') return 'cancel';
  return 'executor';
}

function activeDurationMs(
  snapshot: SubagentRunSnapshotLike,
  existing: WebSubagentRunRecord | undefined,
  state: WebSubagentRunState,
  now: string,
  permissionWaitMs = 0,
  writerWaitMs = 0,
): number | undefined {
  if (!TERMINAL_STATES.has(state)) return existing?.activeMs;
  const startedAt = dateValue(snapshot.startedAt) ?? existing?.startedAt;
  const completedAt = dateValue(snapshot.completedAt) ?? existing?.completedAt ?? now;
  if (!startedAt) return existing?.activeMs;
  return Math.max(
    0,
    Date.parse(completedAt) - Date.parse(startedAt) - permissionWaitMs - writerWaitMs,
  );
}

function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [];
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function dateValue(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString();
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}
