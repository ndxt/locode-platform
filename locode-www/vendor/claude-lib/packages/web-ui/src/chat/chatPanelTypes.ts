import type {
  AgentCapabilities,
  AgentEngineId,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser';
import type { AtSuggestion } from './atSuggestions.js';
import type { CommandSuggestion } from './commands/commandTypes.js';
import type { ModelOptions, ModelSelection } from './modelOptions.js';
import type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem } from './types.js';
import type { ChatModeOption, ThinkingEffortOption } from '../protocol.js';

export interface ChatSnapshot {
  engineId: AgentEngineId;
  engineOptions: ChatEngineOption[];
  capabilities: AgentCapabilities;
  items: TimelineItem[];
  rawEvents: RuntimeEventRecord[];
  pendingPermission?: PermissionRequestEvent;
  running: boolean;
  runStartedAt?: number;
  runElapsedOffsetMs?: number;
  hostStatus: 'loading' | 'ready' | 'error';
  modelOptions: ModelOptions;
  modelSelection: ModelSelection;
  modelSelectorFocusToken: number;
  chatMode: ChatModeOption;
  subagentsEnabled: boolean;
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
  canRetryLastError?: boolean;
  canClearSessionHistory: boolean;
  currentSessionId?: string;
  currentSessionTitle: string;
  sessions: ChatSessionSummary[];
  canManageSessions: boolean;
  agentDebug?: AgentDebugSnapshot;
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
  warning?: string;
}

export interface ChatContextUsage {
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
