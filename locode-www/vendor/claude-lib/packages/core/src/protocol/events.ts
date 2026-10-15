import type { AgentDefinitionView, PermissionMode } from './agents.js';
import type { PermissionDecision, PermissionSuggestion } from './permissions.js';
import type { RuntimeToolCall, StructuredPatchHunk } from './tools.js';
import type { SkillDefinitionView } from './skills.js';
import type { AgentTraceContext } from './trace.js';

export interface RuntimeAttachment {
  type: 'image' | 'file' | 'document';
  name?: string;
  mimeType?: string;
  data?: Uint8Array;
  uri?: string;
  metadata?: Record<string, unknown>;
}

/** Per-send runtime guard. It is applied only for the current user turn. */
export interface AgentExecutionPolicy {
  preloadSkills?: string[];
  allowedTools?: string[];
  /** Hard cap on successful ordinary model requests, including tool-choice retries. */
  maxCompletedModelRequests?: number;
  /** Wall-clock deadline for this send only, including model and permission waits. */
  maxRunMs?: number;
  /** Retain the first output-limit response and stop instead of requesting recovery. */
  stopOnOutputTokenLimit?: boolean;
  /** Stop after this many provably unchanged repeated Skill/typed Read results. */
  maxConsecutiveUnchangedToolResults?: number;
}

export type RuntimeContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType?: string; data: string; uri?: string };

export type UserInput =
  | string
  | {
      text: string;
      createdAt?: number;
      attachments?: RuntimeAttachment[];
      metadata?: Record<string, unknown>;
      trace?: AgentTraceContext;
      executionPolicy?: AgentExecutionPolicy;
    };

/** A user-authored supplement; it cannot change the active run's execution policy. */
export interface EnqueueUserInput {
  clientMessageId: string;
  text: string;
  createdAt?: number;
  attachments?: RuntimeAttachment[];
  metadata?: Record<string, unknown>;
}

export interface QueuedUserInput {
  id: string;
  sessionId: string;
  engineId: 'claude' | 'pi';
  status: 'queued' | 'applied';
  queuedAt: number;
  message: RuntimeMessage;
  appliedAt?: number;
  appliedRunId?: string;
  appliedModelRequestId?: string;
}

export interface UserInputStatusEvent extends QueuedUserInput {
  type: 'user_input_status';
}

export type RuntimeMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface RuntimeMessage {
  id: string;
  /** Original creation time in epoch milliseconds; absent on legacy transcripts. */
  createdAt?: number;
  engineId?: 'claude' | 'pi';
  role: RuntimeMessageRole;
  content: string;
  contentBlocks?: RuntimeContentBlock[];
  toolCalls?: RuntimeToolCall[];
  toolCallId?: string;
  name?: string;
  metadata?: Record<string, unknown>;
}

export type AgentStreamEvent =
  | SessionInitEvent
  | UserInputStatusEvent
  | ContextUsageEvent
  | SchedulerStatusEvent
  | AssistantTextDeltaEvent
  | AssistantMessageEvent
  | ThinkingDeltaEvent
  | ToolUseStartEvent
  | ToolProgressEvent
  | ToolResultEvent
  | ToolPreviewEvent
  | PermissionRequestEvent
  | PermissionResolvedEvent
  | FileReadEvent
  | FileWriteStreamEvent
  | FileEditPreviewEvent
  | FileEditAppliedEvent
  | FileWriteAppliedEvent
  | FileDeleteAppliedEvent
  | FileMoveAppliedEvent
  | DirectoryCreateAppliedEvent
  | SkillStartEvent
  | SkillResultEvent
  | SubagentStartEvent
  | SubagentEvent
  | SubagentResultEvent
  | TaskUpdateEvent
  | CompactBoundaryEvent
  | RuntimeErrorEvent
  | FinalResultEvent;

export interface SessionInitEvent {
  type: 'session_init';
  sessionId: string;
  engineId?: 'claude' | 'pi';
  model?: string;
  tools: string[];
  agents: AgentDefinitionView[];
  skills: SkillDefinitionView[];
  permissionMode: PermissionMode;
}

export interface ContextUsageEvent {
  type: 'context_usage';
  sessionId: string;
  messageCount: number;
  bodyChars: number;
  toolResultChars: number;
  inputTokensEstimate: number;
  /** Mutually exclusive estimates whose sum is inputTokensEstimate. */
  breakdown?: {
    systemTokens: number;
    toolSchemaTokens: number;
    messageTokens: number;
    toolResultTokens: number;
    reasoningTokens: number;
    imageTokens: number;
  };
  /**
   * Attribution of the messageTokens + toolResultTokens estimates only. The integer
   * fields sum to those two parent buckets; these are not provider-reported tokens.
   * Missing provenance and standalone serialization overhead remain unattributed.
   */
  sourceBreakdown?: {
    skillEntryTokens: number;
    skillReferenceTokens: number;
    toolResultTokens: number;
    historyTokens: number;
    unattributedTokens: number;
  };
  /** Largest 12 provider-visible results, ranked by estimate; includes full denominator.
   * Child estimates + omitted + unattributed equal breakdown.toolResultTokens.
   * Fingerprints describe exact serialized inputs, not semantic equivalence or security.
   * No arguments, paths, result bodies, or runtime-only metadata are retained here.
   */
  toolResultBreakdown?: {
    resultCount: number;
    projectedChars: number;
    projectedBytes: number;
    omittedResultCount: number;
    omittedTokensEstimate: number;
    unattributedTokensEstimate: number;
    largestResults: Record<
      string,
      {
        toolName: string | null;
        toolCallIdHash: string | null;
        inputHash: string | null;
        inputChars: number | null;
        inputBytes: number | null;
        inputHashBudgetExceeded: boolean;
        projectedChars: number;
        projectedBytes: number;
        tokensEstimate: number;
      }
    >;
  };
  estimateSource?: 'local' | 'adapter';
  /** Observed input usage for modelRequestId; never added to the local estimate. */
  providerInputTokens?: number;
  measuredAt?: number;
  modelRequestId?: string;
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
  status: 'ok' | 'warning' | 'compact' | 'blocked';
  mode: 'observe' | 'compact' | 'block';
  compacted?: boolean;
  agentId?: string;
}

export interface AssistantTextDeltaEvent {
  createdAt?: number;
  type: 'assistant_text_delta';
  messageId: string;
  text: string;
  agentId?: string;
  parentToolUseId?: string;
}

export interface AssistantMessageEvent {
  createdAt?: number;
  type: 'assistant_message';
  messageId: string;
  text: string;
  content: unknown[];
  agentId?: string;
}

export interface ThinkingDeltaEvent {
  type: 'thinking_delta';
  messageId: string;
  text?: string;
  redacted?: boolean;
  agentId?: string;
}

export interface ToolUseStartEvent {
  type: 'tool_use_start';
  toolUseId: string;
  toolName: string;
  input: unknown;
  agentId?: string;
  rootRunId?: string;
}

export interface ToolProgressEvent {
  type: 'tool_progress';
  toolUseId: string;
  toolName?: string;
  progress: unknown;
  agentId?: string;
}

export interface ToolResultEvent {
  type: 'tool_result';
  toolUseId: string;
  toolName?: string;
  result: unknown;
  isError?: boolean;
  agentId?: string;
  rootRunId?: string;
  errorCode?: string;
}

export interface ToolPreviewEvent {
  type: 'tool_preview';
  toolUseId: string;
  toolName: string;
  preview: unknown;
  agentId?: string;
}

export interface PermissionRequestEvent {
  type: 'permission_request';
  requestId: string;
  toolUseId?: string;
  toolName: string;
  input: unknown;
  message: string;
  preview?: unknown;
  suggestions?: PermissionSuggestion[];
  agentId?: string;
  runId?: string;
  displayName?: string;
}

export interface SchedulerStatusEvent {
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
  agentId?: string;
}

export interface PermissionResolvedEvent {
  type: 'permission_resolved';
  requestId: string;
  decision: PermissionDecision;
}

export interface FileReadEvent {
  type: 'file_read';
  toolUseId: string;
  filePath: string;
  startLine: number;
  numLines: number;
  totalLines: number;
  truncated?: boolean;
}

export interface FileWriteStreamEvent {
  type: 'file_write_stream';
  toolUseId: string;
  filePath: string;
  content: string;
  complete: boolean;
  agentId?: string;
}

export interface FileEditPreviewEvent {
  type: 'file_edit_preview';
  toolUseId: string;
  filePath: string;
  oldString: string;
  newString: string;
  replaceAll: boolean;
  structuredPatch: StructuredPatchHunk[];
}

export interface FileEditAppliedEvent {
  type: 'file_edit_applied';
  toolUseId: string;
  filePath: string;
  structuredPatch: StructuredPatchHunk[];
  userModified: boolean;
}

export interface FileWriteAppliedEvent {
  type: 'file_write_applied';
  toolUseId: string;
  filePath: string;
  mode: 'create' | 'update';
  structuredPatch: StructuredPatchHunk[];
}

export interface FileDeleteAppliedEvent {
  type: 'file_delete_applied';
  toolUseId: string;
  filePath: string;
  recursive: boolean;
  isDirectory: boolean;
}

export interface FileMoveAppliedEvent {
  type: 'file_move_applied';
  toolUseId: string;
  sourcePath: string;
  destinationPath: string;
  sourceIsDirectory: boolean;
}

export interface DirectoryCreateAppliedEvent {
  type: 'directory_create_applied';
  toolUseId: string;
  path: string;
  recursive: boolean;
}

export interface SkillStartEvent {
  type: 'skill_start';
  skill: string;
  args?: string;
  agentId?: string;
  parentSessionId?: string;
}

export interface SkillResultEvent {
  type: 'skill_result';
  skill: string;
  result: unknown;
  isError?: boolean;
  agentId?: string;
  parentSessionId?: string;
}

export interface SubagentStartEvent {
  type: 'subagent_start';
  agentId: string;
  agentType: string;
  description: string;
  async: boolean;
  parentToolUseId?: string;
  runId?: string;
  rootRunId?: string;
  traceId?: string;
  displayName?: string;
  state?: import('./subagents.js').SubagentRunState;
  model?: string;
  background?: boolean;
  access?: import('./subagents.js').SubagentAccess;
  writeScopes?: string[];
}

export interface SubagentEvent {
  type: 'subagent_event';
  agentId: string;
  event: AgentStreamEvent;
}

export interface SubagentResultEvent {
  type: 'subagent_result';
  agentId: string;
  result: unknown;
  isError?: boolean;
  runId?: string;
  rootRunId?: string;
  traceId?: string;
  displayName?: string;
  state?: import('./subagents.js').SubagentRunState;
  errorCode?: string;
}

export interface TaskUpdateEvent {
  type: 'task_update';
  taskId: string;
  status: 'running' | 'completed' | 'failed' | 'killed';
  summary?: string;
  outputFile?: string;
}

export interface CompactBoundaryEvent {
  type: 'compact_boundary';
  metadata: unknown;
}

export interface RuntimeErrorEvent {
  type: 'runtime_error';
  message: string;
  code?: string;
  error?: unknown;
  agentId?: string;
  traceId?: string;
  runId?: string;
  modelRequestId?: string;
}

export interface FinalResultEvent {
  type: 'result';
  sessionId: string;
  text: string;
  isError: boolean;
  stopReason?: string | null;
  usage?: unknown;
  costUsd?: number;
  durationMs?: number;
  errors?: string[];
  traceId?: string;
  runId?: string;
  modelRequestId?: string;
}
