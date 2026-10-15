import Dexie, { type Table } from 'dexie';

const CLAUDE_WEB_DATABASE_V4_STORES = {
  workspaces: 'id, root, updatedAt',
  entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
  blobs: 'key, workspaceId, path',
  sessions:
    'sessionId, engineId, cwd, parentSessionId, visibility, updatedAt, [cwd+updatedAt], [cwd+engineId+updatedAt]',
  sidechains: 'agentId, sessionId, updatedAt',
  agentMetadata: 'agentId, sessionId, updatedAt',
  attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
  aiRequestLogs:
    'id, engineId, startedAt, [provider+model+startedAt], [projectId+startedAt], [sessionId+startedAt], [status+startedAt]',
  piSessionEntries: 'id, sessionId, parentSessionId, sequence, [sessionId+sequence]',
} as const;

export interface WebWorkspaceRecord {
  id: string;
  name: string;
  root: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebWorkspaceEntryRecord {
  key: string;
  workspaceId: string;
  path: string;
  parentPath: string;
  name: string;
  kind: 'file' | 'directory';
  size: number;
  mtimeMs: number;
  version: string;
  encoding?: 'utf8' | 'utf16le';
  lineEndings?: 'LF' | 'CRLF';
  contentHash?: string;
  mimeType?: string;
}

export interface WebBlobRecord {
  key: string;
  workspaceId: string;
  path: string;
  text?: string;
  bytes?: Blob;
  mimeType?: string;
}

export interface WebSessionRecord {
  sessionId: string;
  engineId?: 'claude' | 'pi';
  parentSessionId?: string;
  visibility?: 'visible' | 'internal';
  cwd?: string;
  createdAt: string;
  updatedAt: string;
  firstPrompt?: string;
  lastPrompt?: string;
  messageCount: number;
  model?: string;
  provider?: string;
  metadata?: Record<string, unknown>;
  messages: unknown[];
}

export type WebSessionInfoPatch = Partial<
  Pick<WebSessionRecord, 'engineId' | 'provider' | 'model' | 'updatedAt' | 'metadata'>
>;

export interface WebPiSessionEntryRecord {
  id: string;
  sessionId: string;
  parentSessionId?: string;
  sequence: number;
  createdAt: string;
  kind: 'message' | 'compaction' | 'fork';
  payload: unknown;
}

export interface WebSidechainRecord {
  agentId: string;
  sessionId?: string;
  parentUuid?: string | null;
  updatedAt: string;
  messages: unknown[];
}

export interface WebAgentMetadataRecord {
  agentId: string;
  sessionId?: string;
  updatedAt: string;
  metadata: Record<string, unknown>;
}

export type WebSubagentRunState =
  | 'queued'
  | 'waiting_rate_limit'
  | 'waiting_writer'
  | 'starting'
  | 'running'
  | 'waiting_permission'
  | 'completed'
  | 'incomplete'
  | 'failed'
  | 'conflicted'
  | 'canceling'
  | 'canceled'
  | 'interrupted';

/**
 * Durable, compact task ledger for child agents. Full transcripts stay in the
 * sidechain/session stores and verbose diagnostics stay in Trace.
 */
export interface WebSubagentRunRecord {
  id: string;
  runId: string;
  rootRunId: string;
  parentRunId?: string;
  traceId: string;
  projectId?: string;
  sessionId?: string;
  rootSessionId?: string;
  agentId: string;
  engineId?: 'claude' | 'pi';
  displayName: string;
  colorIndex: number;
  role: string;
  description: string;
  access: 'read' | 'write';
  writeScopes: string[];
  background: boolean;
  model?: string;
  provider?: string;
  clientBuildId?: string;
  hostInstanceId?: string;
  pageWorkflowProtocolVersion?: string;
  toolRegistryFingerprint?: string;
  historicalRuntime?: boolean;
  terminalSource?: string;
  activeMs?: number;
  permissionWaitMs?: number;
  writerWaitMs?: number;
  lastMilestone?: string;
  state: WebSubagentRunState;
  latestActivity?: string;
  retryAt?: string;
  retryReason?: 'network';
  schedulerRequestId?: string;
  limitingDimension?: string;
  attempt?: number;
  queueWaitMs?: number;
  schedulerPoolId?: string;
  schedulerErrorCode?: string;
  summary?: string;
  errorCode?: string;
  errorMessage?: string;
  inputTokens?: number;
  inputCacheTokens?: number;
  outputTokens?: number;
  phase?: string;
  turns?: number;
  modelRequests?: number;
  modelDurationMs?: number;
  resourceReads?: number;
  uniqueResourceReads?: number;
  duplicateResourceReads?: number;
  contextPackResources?: number;
  contextLoads?: number;
  writeCalls?: number;
  editCalls?: number;
  submitAttempts?: number;
  submitRejected?: number;
  submitSucceeded?: number;
  schemaIssueCount?: number;
  validateCalls?: number;
  validateSucceeded?: number;
  diffCalls?: number;
  diffSucceeded?: number;
  firstWriteAfterMs?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface WebAttachmentRecord {
  id: string;
  sessionId: string;
  hash: string;
  type: 'image' | 'file' | 'document';
  name: string;
  mimeType?: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  sourceUri?: string;
  blobPath: string;
  textPath?: string;
  textChars: number;
  textExtracted: boolean;
  extractionError?: string;
  sessions: string[];
  summary: string;
  text?: string;
  bytes?: Blob;
}

export type WebAiRequestStatus = 'success' | 'incomplete' | 'error' | 'aborted' | 'timeout';

export type WebAgentTraceLevel = 'off' | 'metadata' | 'detailed';
export type WebAgentTraceSeverity = 'debug' | 'info' | 'warn' | 'error';

export interface WebAgentTraceRunRecord {
  /** Stable IndexedDB key. A trace can contain multiple (sub-)agent runs. */
  id: string;
  traceId: string;
  runId: string;
  rootRunId: string;
  parentRunId?: string;
  projectId?: string;
  sessionId?: string;
  rootSessionId?: string;
  agentId?: string;
  engineId?: 'claude' | 'pi';
  level: WebAgentTraceLevel;
  status: 'running' | 'completed' | 'incomplete' | 'error' | 'aborted' | 'timeout';
  startedAt: string;
  endedAt?: string;
  updatedAt: string;
  eventCount: number;
  errorCode?: string;
  /** Evidence for the current status; request diagnostics are not an engine run terminal. */
  statusBasis?: {
    kind: 'observation' | 'engine-terminal' | 'subagent-terminal' | 'preflight-terminal';
    event: string;
    source: string;
    sourceSequence: number;
    timestamp: string;
  };
}

export interface WebAgentTraceEventRecord {
  id: string;
  traceId: string;
  runId: string;
  projectId?: string;
  sessionId?: string;
  rootSessionId?: string;
  rootRunId?: string;
  parentRunId?: string;
  agentId?: string;
  turnId?: string;
  modelRequestId?: string;
  toolUseId?: string;
  spanId?: string;
  parentSpanId?: string;
  timestamp: string;
  source: string;
  sourceSequence: number;
  level: WebAgentTraceSeverity;
  event: string;
  terminal?: boolean;
  detail?: boolean;
  data?: Record<string, unknown>;
  /** Approximate serialized bytes, used for deterministic retention. */
  sizeBytes: number;
}

export interface WebAiRequestLogRecord {
  id: string;
  traceId?: string;
  runId?: string;
  rootRunId?: string;
  parentRunId?: string;
  turnId?: string;
  agentId?: string;
  modelRequestId?: string;
  sessionId?: string;
  projectId?: string;
  applicationId?: string;
  applicationName?: string;
  userCode?: string;
  userName?: string;
  cwd?: string;
  provider?: string;
  model?: string;
  engineId?: 'claude' | 'pi';
  startedAt: string;
  firstTokenAt?: string;
  endedAt: string;
  durationMs: number;
  firstTokenLatencyMs?: number;
  streamed: boolean;
  status: WebAiRequestStatus;
  errorMessage?: string;
  inputTokens: number;
  inputMissTokens?: number;
  outputTokens: number;
  inputCacheTokens: number;
  totalTokens: number;
  systemPromptTokensEstimate?: number;
  toolSchemaTokensEstimate?: number;
  historyTokensEstimate?: number;
  toolResultTokensEstimate?: number;
  compactionCount?: number;
  creditMultiplier: number;
  credits: number;
  inputMissCost?: number;
  inputCacheCost?: number;
  outputCost?: number;
  totalCost?: number;
  currency?: string;
  pricingMatchedModel?: string;
  stopReason?: string | null;
  transportEnd?: string;
  protocolOutcome?: string;
  terminalObserved?: boolean;
  errorCode?: string;
}

export class ClaudeWebDatabase extends Dexie {
  workspaces!: Table<WebWorkspaceRecord, string>;
  entries!: Table<WebWorkspaceEntryRecord, string>;
  blobs!: Table<WebBlobRecord, string>;
  sessions!: Table<WebSessionRecord, string>;
  sidechains!: Table<WebSidechainRecord, string>;
  agentMetadata!: Table<WebAgentMetadataRecord, string>;
  attachments!: Table<WebAttachmentRecord, string>;
  aiRequestLogs!: Table<WebAiRequestLogRecord, string>;
  piSessionEntries!: Table<WebPiSessionEntryRecord, string>;
  agentTraceRuns!: Table<WebAgentTraceRunRecord, string>;
  agentTraceEvents!: Table<WebAgentTraceEventRecord, string>;
  subagentRuns!: Table<WebSubagentRunRecord, string>;

  constructor(name = 'claude-code-agent-web') {
    super(name);
    this.version(1).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions: 'sessionId, cwd, updatedAt, [cwd+updatedAt]',
      sidechains: 'agentId, updatedAt',
      agentMetadata: 'agentId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
    });
    this.version(2).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions: 'sessionId, cwd, updatedAt, [cwd+updatedAt]',
      sidechains: 'agentId, sessionId, updatedAt',
      agentMetadata: 'agentId, sessionId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
    });
    this.version(3).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions: 'sessionId, cwd, updatedAt, [cwd+updatedAt]',
      sidechains: 'agentId, sessionId, updatedAt',
      agentMetadata: 'agentId, sessionId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
      aiRequestLogs:
        'id, startedAt, [provider+model+startedAt], [projectId+startedAt], [sessionId+startedAt], [status+startedAt]',
    });
    this.version(4)
      .stores(CLAUDE_WEB_DATABASE_V4_STORES)
      .upgrade(async (transaction) => {
        await transaction
          .table<WebSessionRecord, string>('sessions')
          .toCollection()
          .modify((session) => {
            session.engineId ??= 'claude';
            session.visibility ??= 'visible';
            session.metadata = {
              ...(session.metadata ?? {}),
              engineId: session.engineId,
              visibility: session.visibility,
            };
          });
      });
    this.version(5).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions:
        'sessionId, engineId, cwd, parentSessionId, visibility, updatedAt, [cwd+updatedAt], [cwd+engineId+updatedAt]',
      sidechains: 'agentId, sessionId, updatedAt',
      agentMetadata: 'agentId, sessionId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
      aiRequestLogs:
        'id, engineId, traceId, runId, modelRequestId, startedAt, [provider+model+startedAt], [projectId+startedAt], [sessionId+startedAt], [status+startedAt], [traceId+startedAt], [runId+startedAt]',
      piSessionEntries: 'id, sessionId, parentSessionId, sequence, [sessionId+sequence]',
      agentTraceRuns:
        'id, traceId, runId, rootRunId, parentRunId, projectId, sessionId, agentId, status, startedAt, updatedAt, [traceId+startedAt], [projectId+startedAt], [sessionId+startedAt], [parentRunId+startedAt]',
      agentTraceEvents:
        'id, traceId, runId, projectId, sessionId, agentId, modelRequestId, source, level, event, timestamp, [traceId+timestamp], [runId+timestamp], [projectId+timestamp], [sessionId+timestamp], [source+timestamp], [level+timestamp], [event+timestamp]',
    });
    this.version(6).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions:
        'sessionId, engineId, cwd, parentSessionId, visibility, updatedAt, [cwd+updatedAt], [cwd+engineId+updatedAt]',
      sidechains: 'agentId, sessionId, updatedAt',
      agentMetadata: 'agentId, sessionId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
      aiRequestLogs:
        'id, engineId, traceId, runId, modelRequestId, startedAt, [provider+model+startedAt], [projectId+startedAt], [sessionId+startedAt], [status+startedAt], [traceId+startedAt], [runId+startedAt]',
      piSessionEntries: 'id, sessionId, parentSessionId, sequence, [sessionId+sequence]',
      agentTraceRuns:
        'id, traceId, runId, rootRunId, parentRunId, projectId, sessionId, agentId, status, startedAt, updatedAt, [traceId+startedAt], [projectId+startedAt], [sessionId+startedAt], [parentRunId+startedAt]',
      agentTraceEvents:
        'id, traceId, runId, projectId, sessionId, agentId, modelRequestId, source, level, event, timestamp, [traceId+timestamp], [runId+timestamp], [projectId+timestamp], [sessionId+timestamp], [source+timestamp], [level+timestamp], [event+timestamp]',
      subagentRuns:
        'id, runId, rootRunId, parentRunId, traceId, projectId, sessionId, rootSessionId, agentId, engineId, role, state, createdAt, updatedAt, [projectId+updatedAt], [sessionId+updatedAt], [rootSessionId+updatedAt], [traceId+updatedAt], [state+updatedAt]',
    });
  }

  /** Preserve structured transcript values; Dexie update/modify deep-clones Error as {}. */
  async updateSessionInfo(
    sessionId: string,
    update:
      | WebSessionInfoPatch
      | ((current: Readonly<WebSessionRecord>) => WebSessionInfoPatch | undefined),
  ): Promise<boolean> {
    return this.transaction('rw', this.sessions, async () => {
      const current = await this.sessions.get(sessionId);
      if (!current) return false;
      const patch = typeof update === 'function' ? update(current) : update;
      if (!patch) return false;
      await this.sessions.put({
        ...current,
        ...patch,
        metadata: { ...current.metadata, ...patch.metadata },
      });
      return true;
    });
  }

  async deleteSessionTree(rootSessionId: string): Promise<string[]> {
    return this.transaction(
      'rw',
      [
        this.sessions,
        this.sidechains,
        this.agentMetadata,
        this.attachments,
        this.piSessionEntries,
        this.aiRequestLogs,
        this.agentTraceRuns,
        this.agentTraceEvents,
        this.subagentRuns,
      ],
      async () => {
        const sessionIds = new Set<string>([rootSessionId]);
        let frontier = [rootSessionId];
        while (frontier.length > 0) {
          const children = await this.sessions
            .where('parentSessionId')
            .anyOf(frontier)
            .primaryKeys();
          frontier = children.filter((sessionId) => !sessionIds.has(sessionId));
          for (const sessionId of frontier) sessionIds.add(sessionId);
        }
        const ids = [...sessionIds];
        await Promise.all([
          this.sessions.bulkDelete(ids),
          this.sidechains.where('sessionId').anyOf(ids).delete(),
          this.agentMetadata.where('sessionId').anyOf(ids).delete(),
          this.attachments.where('sessionId').anyOf(ids).delete(),
          this.piSessionEntries.where('sessionId').anyOf(ids).delete(),
          this.piSessionEntries.where('parentSessionId').anyOf(ids).delete(),
          this.aiRequestLogs.where('sessionId').anyOf(ids).delete(),
          this.agentTraceRuns.where('sessionId').anyOf(ids).delete(),
          this.agentTraceEvents.where('sessionId').anyOf(ids).delete(),
          this.subagentRuns.where('sessionId').anyOf(ids).delete(),
          this.subagentRuns.where('rootSessionId').anyOf(ids).delete(),
        ]);
        return ids;
      },
    );
  }
}

export { ClaudeWebDatabase as AgentWebDatabase };

/** @internal Creates the exact legacy schema used by the v4-to-v5 migration fixture. */
export function createClaudeWebDatabaseV4MigrationFixture(name: string): Dexie {
  const database = new Dexie(name);
  database.version(4).stores(CLAUDE_WEB_DATABASE_V4_STORES);
  return database;
}

let defaultDb: ClaudeWebDatabase | undefined;

export function getDefaultClaudeWebDatabase(): ClaudeWebDatabase {
  defaultDb ??= new ClaudeWebDatabase();
  return defaultDb;
}

export function getDefaultAgentWebDatabase(): ClaudeWebDatabase {
  return getDefaultClaudeWebDatabase();
}
