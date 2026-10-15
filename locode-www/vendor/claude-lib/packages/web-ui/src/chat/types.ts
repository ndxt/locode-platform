import type {
  AgentStreamEvent,
  PermissionDecision,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser';

export type PermissionRequestEvent = Extract<AgentStreamEvent, { type: 'permission_request' }>;
export type PatchEvent = Extract<
  AgentStreamEvent,
  {
    type: 'file_edit_preview' | 'file_edit_applied' | 'file_write_applied';
  }
>;

export interface RuntimeEventRecord {
  id: string;
  event: AgentStreamEvent;
  createdAt: number;
}

export interface ModelSelectionView {
  provider: string;
  model: string;
}

export type TimelineItem =
  | UserTimelineItem
  | AssistantTimelineItem
  | ThinkingTimelineItem
  | ToolTimelineItem
  | FileReadTimelineItem
  | FileChangeTimelineItem
  | PermissionTimelineItem
  | SkillTimelineItem
  | SubagentTimelineItem
  | TaskTimelineItem
  | ContextTimelineItem
  | SystemTimelineItem
  | RuntimeErrorTimelineItem
  | ResultTimelineItem
  | CompactTimelineItem;

export interface BaseTimelineItem {
  id: string;
  createdAt: number;
  updatedAt: number;
  agentId?: string;
}

export interface UserTimelineItem extends BaseTimelineItem {
  type: 'user';
  text: string;
  attachments: RuntimeAttachment[];
  /** A continuation/reminder belongs to an existing root turn, not a new run boundary. */
  inputKind?: 'followup' | 'runtime';
  queuedUserInputId?: string;
  queuedStatus?: 'queued' | 'applied';
  appliedRunId?: string;
  appliedModelRequestId?: string;
}

export interface AssistantTimelineItem extends BaseTimelineItem {
  type: 'assistant';
  messageId: string;
  text: string;
  streaming: boolean;
}

export interface ThinkingTimelineItem extends BaseTimelineItem {
  type: 'thinking';
  messageId: string;
  text: string;
  redacted: boolean;
}

export interface ToolTimelineItem extends BaseTimelineItem {
  type: 'tool';
  toolUseId: string;
  toolName: string;
  input: unknown;
  status:
    | 'running'
    | 'preview'
    | 'waiting_permission'
    | 'succeeded'
    | 'error'
    | 'deferred'
    | 'incomplete';
  progress: unknown[];
  preview?: unknown;
  result?: unknown;
  isError?: boolean;
  permissionDecision?: PermissionDecision;
}

export interface FileReadTimelineItem extends BaseTimelineItem {
  type: 'file_read';
  toolUseId: string;
  filePath: string;
  startLine: number;
  numLines: number;
  totalLines: number;
  truncated?: boolean;
}

export interface FileChangeTimelineItem extends BaseTimelineItem {
  type: 'file_change';
  toolUseId: string;
  filePath: string;
  mode:
    | 'edit_preview'
    | 'edit_applied'
    | 'write_create'
    | 'write_update'
    | 'delete_file'
    | 'delete_directory'
    | 'create_directory'
    | 'move_file'
    | 'move_directory';
  sourcePath?: string;
  destinationPath?: string;
  structuredPatch?: PatchEvent['structuredPatch'];
  userModified?: boolean;
}

export interface PermissionTimelineItem extends BaseTimelineItem {
  type: 'permission';
  requestId: string;
  toolUseId?: string;
  toolName: string;
  input: unknown;
  message: string;
  preview?: unknown;
  status: 'pending' | PermissionDecision['behavior'];
  decision?: PermissionDecision;
  runId?: string;
  displayName?: string;
}

export interface SkillTimelineItem extends BaseTimelineItem {
  type: 'skill';
  skill: string;
  args?: string;
  status: 'running' | 'succeeded' | 'error';
  result?: unknown;
}

export interface SubagentTimelineItem extends BaseTimelineItem {
  type: 'subagent';
  agentId: string;
  runId?: string;
  displayName?: string;
  agentType: string;
  description: string;
  async: boolean;
  parentToolUseId?: string;
  status: 'running' | 'succeeded' | 'incomplete' | 'error';
  eventCount: number;
  latestEventType?: AgentStreamEvent['type'];
  latestActivity?: string;
  startedAt: number;
  completedAt?: number;
  durationMs?: number;
  result?: unknown;
  runState?: import('@local/claude-code-agent-runtime/browser').SubagentRunState;
  errorCode?: string;
  /** Internal dedupe key for session-level background run snapshots. */
  runUpdateFingerprint?: string;
}

export interface TaskTimelineItem extends BaseTimelineItem {
  type: 'task';
  taskId: string;
  status: Extract<AgentStreamEvent, { type: 'task_update' }>['status'];
  summary?: string;
  outputFile?: string;
}

export interface ContextUsageDetails extends Pick<
  Extract<AgentStreamEvent, { type: 'context_usage' }>,
  | 'breakdown'
  | 'sourceBreakdown'
  | 'estimateSource'
  | 'providerInputTokens'
  | 'measuredAt'
  | 'modelRequestId'
> {
  sessionId?: string;
}

export interface ContextTimelineItem extends BaseTimelineItem, ContextUsageDetails {
  type: 'context';
  /** A /context readout is historical and must never replace the live measurement. */
  snapshot?: boolean;
  status: Extract<AgentStreamEvent, { type: 'context_usage' }>['status'];
  messageCount: number;
  inputTokensEstimate: number;
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
  mode: Extract<AgentStreamEvent, { type: 'context_usage' }>['mode'];
}

export interface SystemTimelineItem extends BaseTimelineItem {
  type: 'system';
  title: string;
  detail?: string;
  titleI18nKey?: string;
  titleI18nOptions?: Record<string, unknown>;
  detailI18nKey?: string;
  detailI18nOptions?: Record<string, unknown>;
}

export interface RuntimeErrorTimelineItem extends BaseTimelineItem {
  type: 'runtime_error';
  message: string;
  code?: string;
  error?: unknown;
  traceId?: string;
  runId?: string;
  modelRequestId?: string;
}

export interface ResultTimelineItem extends BaseTimelineItem {
  type: 'result';
  text: string;
  isError: boolean;
  stopReason?: string | null;
  costUsd?: number;
  durationMs?: number;
  errors?: string[];
  traceId?: string;
  runId?: string;
  modelRequestId?: string;
}

export interface CompactTimelineItem extends BaseTimelineItem {
  type: 'compact';
  metadata: unknown;
}
