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
