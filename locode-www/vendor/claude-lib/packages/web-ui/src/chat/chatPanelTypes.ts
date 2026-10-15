import type {
  AgentCapabilities,
  AgentEngineId,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser';
import type { AtSuggestion } from './atSuggestions.js';
import type { CommandSuggestion } from './commands/commandTypes.js';
import type { ModelOptions, ModelSelection } from './modelOptions.js';
import type {
  ContextUsageDetails,
  PermissionRequestEvent,
  RuntimeEventRecord,
  TimelineItem,
} from './types.js';
import type { ChatModeOption, ThinkingEffortOption } from '../protocol.js';

export interface ChatSnapshot {
  engineId: AgentEngineId;
  engineOptions: ChatEngineOption[];
  capabilities: AgentCapabilities;
  items: TimelineItem[];
  rawEvents: RuntimeEventRecord[];
  /** Concurrent permission queue. */
  pendingPermissions?: PermissionRequestEvent[];
  /** @deprecated Compatibility with single-run hosts. */
  pendingPermission?: PermissionRequestEvent;
  running: boolean;
  runStartedAt?: number;
  runElapsedOffsetMs?: number;
  hostStatus: 'loading' | 'ready' | 'error';
  modelOptions: ModelOptions;
  modelOptionsStatus?: 'loading' | 'ready' | 'error';
  modelSelection: ModelSelection;
  modelSelectorFocusToken: number;
  chatMode: ChatModeOption;
  subagentsEnabled: boolean;
  subagentSquad?: AgentSubagentSquadSnapshot;
  thinkingEnabled: boolean;
  thinkingEffort: ThinkingEffortOption;
  prompt: string;
  attachments: RuntimeAttachment[];
  atQuery?: string;
  atSuggestions: AtSuggestion[];
  commandQuery?: string;
  commandSuggestions: CommandSuggestion[];
  commandArgumentHint?: string;
  commandCompletion?: string;
  commandPaletteTitle?: string;
  statusItems: string[];
  contextUsage?: ChatContextUsage;
  canSend: boolean;
  canQueueUserInput?: boolean;
  userInputQueue?: {
    pendingCount: number;
    submitting: boolean;
    unconfirmedDraft?: boolean;
    error?: string;
  };
  canRetryLastError?: boolean;
  canClearSessionHistory: boolean;
  currentSessionId?: string;
  currentSessionTitle: string;
  sessions: ChatSessionSummary[];
  canManageSessions: boolean;
  agentDebug?: AgentDebugSnapshot;
}

export type AgentSubagentRole =
  | 'explore'
  | 'review'
  | 'test'
  | 'writer'
  | 'plan'
  | 'general-purpose';

export type AgentSubagentRunState =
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

export interface AgentSubagentRunView {
  runId: string;
  rootRunId: string;
  traceId: string;
  agentId: string;
  displayName: string;
  colorIndex: number;
  role: string;
  description: string;
  access: 'read' | 'write';
  writeScopes: string[];
  state: AgentSubagentRunState;
  background: boolean;
  model?: string;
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
  latestActivity?: string;
  retryAt?: string;
  retryReason?: 'network';
  schedulerRequestId?: string;
  limitingDimension?: string;
  attempt?: number;
  queueWaitMs?: number;
  summary?: string;
  errorCode?: string;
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

export interface AgentSubagentThreadMessageView {
  id: string;
  role: string;
  text: string;
  createdAt?: string;
}

export interface AgentSubagentThreadView {
  runId: string;
  displayName: string;
  role: string;
  loading?: boolean;
  error?: string;
  messages: AgentSubagentThreadMessageView[];
}

export interface AgentSubagentSquadSnapshot {
  runs: AgentSubagentRunView[];
  availableModels: string[];
  primaryModel: string;
  roleModels: Partial<Record<AgentSubagentRole, string>>;
  thread?: AgentSubagentThreadView;
}

export type AgentTraceCaptureLevel = 'off' | 'metadata' | 'detailed';

export interface AgentTraceRunView {
  traceId: string;
  runId: string;
  rootRunId?: string;
  parentRunId?: string;
  sessionId?: string;
  rootSessionId?: string;
  agentId?: string;
  displayName?: string;
  role?: string;
  subagentState?: AgentSubagentRunState;
  engineId?: AgentEngineId;
  provider?: string;
  model?: string;
  durationMs?: number;
  modelDurationMs?: number;
  firstTokenLatencyMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  transportEnd?: string;
  protocolOutcome?: string;
  errorCode?: string;
  startedAt: string;
  endedAt?: string;
  status: 'running' | 'success' | 'incomplete' | 'error' | 'aborted' | 'timeout';
}

export interface AgentTraceEventView {
  eventId: string;
  traceId: string;
  runId: string;
  parentRunId?: string;
  timestamp: string;
  source: string;
  sourceSequence: number;
  level: 'debug' | 'info' | 'warn' | 'error';
  type: string;
  phase?: 'start' | 'progress' | 'end';
  outcome?: string;
  agentId?: string;
  turnId?: string;
  modelRequestId?: string;
  toolUseId?: string;
  spanId?: string;
  parentSpanId?: string;
  toolName?: string;
  model?: string;
  data?: Record<string, unknown>;
}

export interface AgentDebugSnapshot {
  openToken: number;
  level: AgentTraceCaptureLevel;
  consoleMirror: boolean;
  activeTraceId?: string;
  selectedTraceId?: string;
  selectedRunId?: string;
  runs: AgentTraceRunView[];
  events: AgentTraceEventView[];
  loading?: boolean;
  exporting?: boolean;
  warning?: string;
  mirror?: {
    localEvents: number;
    serverAcceptedEvents: number;
    pendingEvents: number;
    lastSuccessAt?: string;
    lastError?: string;
    lastErrorCode?: string;
    droppedEvents: number;
    backoffUntil?: string;
  };
  runtime?: {
    clientBuildId: string;
    hostInstanceId: string;
    pageWorkflowProtocolVersion: string;
    toolRegistryFingerprint: string;
    serverBuildId?: string;
    versionMismatch?: boolean;
  };
}

export interface ChatContextUsage extends ContextUsageDetails {
  status: string;
  messageCount: number;
  inputTokensEstimate: number;
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
  mode: string;
}

export interface ChatSessionSummary {
  sessionId: string;
  engineId?: AgentEngineId;
  title: string;
  updatedAt: string;
  messageCount: number;
  active: boolean;
}

export interface ChatEngineOption {
  id: AgentEngineId;
  label: string;
  description?: string;
}
