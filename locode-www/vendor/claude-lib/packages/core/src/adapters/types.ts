import type { AgentDefinition } from '../protocol/agents.js';
import type { RuntimeMessage } from '../protocol/events.js';
import type { ToolPermissionRequest, PermissionDecision } from '../protocol/permissions.js';
import type { LoadedSkill, SkillDefinition } from '../protocol/skills.js';
import type { RuntimeToolSchema } from '../protocol/tools.js';
import type { AgentTraceContext, AgentTraceSinkLike } from '../protocol/trace.js';
import type { ModelStreamDiagnostics } from './modelErrors.js';
import type { ToolCallInputMode, ToolCallInputSource } from './toolCallAccumulator.js';

export interface RuntimeAdapters {
  model: ModelAdapter;
  workspace: WorkspaceAdapter;
  permissions: PermissionAdapter;
  storage?: StorageAdapter;
  agents?: AgentDefinitionProvider;
  skills?: SkillProvider;
  mcp?: McpAdapter;
  lsp?: LspAdapter;
  telemetry?: TelemetryAdapter;
  trace?: AgentTraceSinkLike;
}

export type ModelThinkingEffort = 'low' | 'medium' | 'high' | 'max';
export type ModelThinkingRequestType = 'adaptive' | 'enabled' | 'disabled';

export interface ThinkingRuntimeOptions {
  mode?: 'none' | 'status' | 'provider-blocks';
  enabled?: boolean;
  type?: ModelThinkingRequestType;
  budgetTokens?: number;
  effort?: ModelThinkingEffort;
}

export interface ModelRequest {
  model?: string;
  system: string;
  messages: RuntimeMessage[];
  tools: RuntimeToolSchema[];
  toolChoice?: unknown;
  thinking?: ThinkingRuntimeOptions;
  /** The IDE proxy owns continuous network waits; upstream adapters must not nest network retries. */
  networkRetryPolicy?: 'continuous-5-10-20';
  signal?: AbortSignal;
  metadata?: Record<string, unknown>;
  trace?: AgentTraceContext;
}

export interface WebSearchSource {
  title?: string;
  url: string;
  snippet?: string;
  siteName?: string;
  index?: number;
}

export type ModelStreamEvent =
  | {
      type: 'scheduler_status';
      phase:
        | 'queued'
        | 'admitted'
        | 'waiting_rate_limit'
        | 'retrying'
        | 'resumed'
        | 'released'
        | 'failed';
      state: 'queued' | 'waiting_rate_limit' | 'running';
      attempt?: number;
      retryAt?: string;
      limitingDimension?: string;
      queueWaitMs?: number;
      limit?: number;
      poolId?: string;
      errorCode?: string;
      retryReason?: 'network';
      requestId?: string;
    }
  | { type: 'message_start'; messageId: string; raw?: unknown }
  | { type: 'text_delta'; text: string; raw?: unknown }
  | { type: 'thinking_delta'; text?: string; redacted?: boolean; raw?: unknown }
  | {
      type: 'tool_use_delta';
      index?: number;
      toolUseId?: string;
      name?: string;
      inputDelta?: string;
      /** Whether inputDelta extends prior text or is a complete provider snapshot. */
      inputMode?: ToolCallInputMode;
      /** Provider location used to derive inputMode and diagnose duplicated snapshots. */
      source?: ToolCallInputSource;
      raw?: unknown;
    }
  | {
      type: 'web_search_start';
      webSearchId: string;
      query?: string;
      provider?: string;
      raw?: unknown;
    }
  | {
      type: 'web_search_progress';
      webSearchId: string;
      query?: string;
      resultCount?: number;
      sources?: WebSearchSource[];
      raw?: unknown;
    }
  | {
      type: 'web_search_end';
      webSearchId: string;
      query?: string;
      resultCount?: number;
      sources?: WebSearchSource[];
      raw?: unknown;
    }
  | {
      type: 'message_stop';
      stopReason?: string | null;
      usage?: unknown;
      reasoning?: string;
      diagnostics?: ModelStreamDiagnostics;
      raw?: unknown;
    }
  | { type: 'error'; error: unknown; diagnostics?: ModelStreamDiagnostics; raw?: unknown };

export interface ModelAdapter {
  stream(request: ModelRequest): AsyncIterable<ModelStreamEvent>;
  countTokens?(request: { text: string; model?: string }): Promise<number>;
  /** The provider-visible payload, before transport and runtime-only metadata are added. */
  contextProjection?(request: ModelRequest): ModelContextProjection;
}

export interface ModelContextProjection {
  system: unknown;
  messages: unknown[];
  tools: unknown[];
  reasoningFields?: string[];
  /** Measurement-only provenance, aligned with messages; never sent to the provider. */
  messageSources?: ModelContextMessageSource[];
}

export type ModelContextSource =
  | 'skill_entry'
  | 'skill_reference'
  | 'tool_result'
  | 'history'
  | 'unattributed';

export interface ModelContextMessageSource {
  source: ModelContextSource;
  /** Per-block provenance for providers that merge multiple tool results. */
  contentSources?: ModelContextSource[];
}

export interface FileStat {
  exists: boolean;
  isFile: boolean;
  isDirectory: boolean;
  size: number;
  mtimeMs?: number;
  mode?: number;
  version?: string;
}

export interface WorkspaceTextRange {
  persistence?: WorkspacePersistenceEvidence;
  /** Trusted adapter provenance, never inferred from file contents by the model. */
  contextSource?: 'skill_reference';
  content: string;
  startLine: number;
  numLines: number;
  totalLines: number;
  totalBytes: number;
  readBytes: number;
  mtimeMs?: number;
  /** Hash of the complete normalized file, not just content's selected range. */
  contentHash?: string;
  /** Adapter identity of the complete file snapshot; must not be inferred from mtime alone. */
  version?: string;
  truncated?: boolean;
}

export type WorkspaceTextEncoding = 'utf8' | 'utf16le';

export interface WorkspaceTextFile {
  persistence?: WorkspacePersistenceEvidence;
  contextSource?: 'skill_reference';
  exists: boolean;
  content: string;
  encoding: WorkspaceTextEncoding;
  lineEndings: 'LF' | 'CRLF';
  mtimeMs?: number;
  mode?: number;
  contentHash?: string;
  version?: string;
}

/** One host snapshot of existing synchronization facts, not a second commit protocol. */
export interface WorkspacePersistenceEvidence {
  syncStatus: string;
  fileId: string;
  remoteId?: string;
  remoteNodeRevision?: string;
  remoteContentRevision?: string;
  nativeSaved: boolean;
  operations: Array<{ id: string; state: string; attempts: number }>;
  errorCode?: string;
  guidance: string;
}

export interface DirEntry {
  name: string;
  path: string;
  isFile: boolean;
  isDirectory: boolean;
}

export interface GrepMatch {
  path: string;
  line: number;
  text: string;
}

export interface WorkspaceAdapter {
  /** Optional read-only host identity lookup, preserved by scoped workspace adapters. */
  resolveFileIdentity?(path: string): Promise<{ id: string; path: string } | undefined>;
  readonly capabilities?: Readonly<{
    atomicWriteCas?: boolean;
    atomicCreateDirectoryCas?: boolean;
    atomicDeleteCas?: boolean;
    atomicMoveCas?: boolean;
  }>;
  cwd(): string;
  resolvePath(path: string, cwd?: string): Promise<string>;
  isSamePath?(a: string, b: string): boolean;
  stat(path: string): Promise<FileStat>;
  readTextRange(
    path: string,
    options: {
      offsetLine?: number;
      limitLines?: number;
      maxBytes?: number;
      signal?: AbortSignal;
    },
  ): Promise<WorkspaceTextRange>;
  readTextWithMetadata(path: string): Promise<WorkspaceTextFile>;
  writeTextAtomic(
    path: string,
    content: string,
    options: {
      encoding?: WorkspaceTextEncoding;
      lineEndings?: 'LF' | 'CRLF';
      preserveMode?: boolean;
      expectedMtimeMs?: number;
      expectedContentHash?: string;
      expectedVersion?: string;
      expectedExists?: boolean;
      createDirs?: boolean;
    },
  ): Promise<{
    mtimeMs?: number;
    contentHash?: string;
    version?: string;
    persistence?: WorkspacePersistenceEvidence;
  }>;
  listDir(path: string): Promise<DirEntry[]>;
  createDirectory?(path: string, options?: { recursive?: boolean }): Promise<void>;
  glob(
    pattern: string,
    options?: { cwd?: string; maxResults?: number; signal?: AbortSignal },
  ): Promise<string[]>;
  grep(
    pattern: string,
    options?: { cwd?: string; include?: string; maxMatches?: number; signal?: AbortSignal },
  ): Promise<GrepMatch[]>;
  deleteFile?(
    path: string,
    options?: {
      recursive?: boolean;
      expectedExists?: boolean;
      expectedMtimeMs?: number;
      expectedContentHash?: string;
      expectedVersion?: string;
    },
  ): Promise<void>;
  movePath?(
    sourcePath: string,
    destinationPath: string,
    options?: {
      expectedSourceExists?: boolean;
      expectedSourceMtimeMs?: number;
      expectedSourceContentHash?: string;
      expectedSourceVersion?: string;
      expectedDestinationExists?: boolean;
    },
  ): Promise<void>;
}

export interface PermissionAdapter {
  decide(request: ToolPermissionRequest): Promise<PermissionDecision>;
}

export interface TranscriptMetadata {
  cwd?: string;
  model?: string;
  provider?: string;
  engineId?: 'claude' | 'pi';
  parentSessionId?: string;
  visibility?: 'visible' | 'internal';
  [key: string]: unknown;
}

export interface StoredSessionSummary {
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
  metadata?: TranscriptMetadata;
}

export interface ListSessionsOptions {
  cwd?: string;
  engineId?: 'claude' | 'pi';
  includeInternal?: boolean;
}

export interface StorageAdapter {
  writeTranscript?(
    sessionId: string,
    messages: RuntimeMessage[],
    metadata?: TranscriptMetadata,
  ): Promise<void>;
  appendTranscript(sessionId: string, messages: RuntimeMessage[]): Promise<void>;
  readTranscript(sessionId: string): Promise<RuntimeMessage[]>;
  listSessions?(options?: ListSessionsOptions): Promise<StoredSessionSummary[]>;
  getLatestSession?(options?: ListSessionsOptions): Promise<StoredSessionSummary | undefined>;
  appendSidechainTranscript(
    agentId: string,
    messages: RuntimeMessage[],
    parentUuid?: string | null,
    sessionId?: string,
  ): Promise<void>;
  readSidechainTranscript(agentId: string): Promise<RuntimeMessage[]>;
  writeAgentMetadata(
    agentId: string,
    metadata: Record<string, unknown>,
    sessionId?: string,
  ): Promise<void>;
  readAgentMetadata(agentId: string): Promise<Record<string, unknown> | undefined>;
}

/** A request-scoped adapter for atomically persisted conversation state. */
export interface SessionStateAdapter<TState> {
  list(
    applicationId: string,
    page?: { limit: number; beforeTime?: number; beforeId?: string },
  ): Promise<
    Array<{
      sessionId: string;
      title: string;
      revision: string;
      profileId?: string;
      cursorTime?: number;
    }>
  >;
  load(sessionId: string): Promise<{ state: TState; revision: string }>;
  save(sessionId: string, applicationId: string, state: TState, revision?: string): Promise<string>;
  delete(sessionId: string, revision: string): Promise<void>;
}

export interface AgentDefinitionProvider {
  listAgents(context: { cwd: string; workspace: WorkspaceAdapter }): Promise<AgentDefinition[]>;
}

export interface SkillProvider {
  listSkills(context: { cwd: string; workspace: WorkspaceAdapter }): Promise<SkillDefinition[]>;
  loadSkill(
    name: string,
    context: { cwd: string; args?: string; workspace: WorkspaceAdapter; sessionId?: string },
  ): Promise<LoadedSkill | undefined>;
  activateForPaths?(
    paths: string[],
    context: { cwd: string; workspace: WorkspaceAdapter },
  ): Promise<void>;
  clearCache?(): void;
}

export interface SkillResource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
}

export interface SkillResourceReadResult {
  uri: string;
  resource?: unknown;
  suggestions?: Array<{ uri: string; reason?: string }>;
}

export interface SkillResourceProvider {
  listResources(): Promise<SkillResource[]>;
  readResource(uri: string): Promise<SkillResourceReadResult>;
}

export interface McpResource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  server?: string;
}

export interface McpAdapter {
  listResources(options?: { server?: string }): Promise<McpResource[]>;
  readResource(uri: string, options?: { server?: string }): Promise<unknown>;
  listSkills?(context: { cwd: string; workspace: WorkspaceAdapter }): Promise<SkillDefinition[]>;
  loadSkill?(
    name: string,
    context: { cwd: string; args?: string; workspace: WorkspaceAdapter; sessionId?: string },
  ): Promise<LoadedSkill | undefined>;
}

export interface LspDiagnostic {
  filePath: string;
  line: number;
  column?: number;
  severity?: 'error' | 'warning' | 'information' | 'hint';
  message: string;
  source?: string;
}

export interface LspSymbol {
  name: string;
  kind?: string;
  filePath: string;
  line: number;
  column?: number;
  containerName?: string;
}

export interface LspAdapter {
  diagnostics(options?: { filePath?: string }): Promise<LspDiagnostic[]>;
  symbols(options?: { query?: string; filePath?: string }): Promise<LspSymbol[]>;
}

export interface TelemetryAdapter {
  event(name: string, data?: Record<string, unknown>): void;
  error(error: unknown, data?: Record<string, unknown>): void;
  debug(message: string, data?: Record<string, unknown>): void;
}
