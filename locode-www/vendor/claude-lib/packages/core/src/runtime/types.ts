import type { AgentDefinitionView, PermissionMode } from '../protocol/agents.js';
import type {
  AgentStreamEvent,
  EnqueueUserInput,
  QueuedUserInput,
  RuntimeMessage,
  UserInput,
} from '../protocol/events.js';
import type { PermissionDecision } from '../protocol/permissions.js';
import type { SkillDefinitionView } from '../protocol/skills.js';
import type { RuntimeAdapters, ThinkingRuntimeOptions } from '../adapters/types.js';
import type { RuntimeServiceFactories } from './services.js';
import type { ToolRegistry } from '../tools/types.js';
import type { SubagentRun, SubagentRunListener, SubagentAccess } from '../protocol/subagents.js';

export type ContextBudgetMode = 'observe' | 'compact' | 'block';

export interface ToolResultBudgetOptions {
  maxModelChars?: number;
  preserveFullResult?: boolean;
}

export interface CompactSessionOptions {
  reason?: 'manual' | 'auto';
  /** Desired complete request input size after compaction. */
  targetInputTokens?: number;
  keepLastMessages?: number;
  summaryMaxChars?: number;
  summaryMode?: 'model-first' | 'local';
}

export interface ContextRuntimeOptions {
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
  mode?: ContextBudgetMode;
  compact?: Omit<CompactSessionOptions, 'reason'>;
  toolResultBudget?: ToolResultBudgetOptions;
}

export interface AttachmentRuntimeOptions {
  enabled?: boolean;
  cacheDir?: string;
  maxSingleBytes?: number;
  maxTotalBytesPerTurn?: number;
  maxModelCharsPerAttachment?: number;
  maxModelCharsTotal?: number;
  inlineImageMaxBytes?: number;
}

export interface MemoryRuntimeOptions {
  enabled?: boolean;
  includeUser?: boolean;
  includeProject?: boolean;
  includeLocal?: boolean;
  includeRules?: boolean;
  includeExternalIncludes?: boolean;
  maxFileChars?: number;
  maxIncludeDepth?: number;
}

export interface WebFetchRuntimeOptions {
  enabled?: boolean;
  cacheTtlMs?: number;
  maxCacheBytes?: number;
  maxContentBytes?: number;
  timeoutMs?: number;
  maxMarkdownChars?: number;
  summaryModel?: string;
}

export interface PlanModeRuntimeOptions {
  enabled?: boolean;
  plansDirectory?: string;
  planFilePath?: string;
}

export interface SubagentRuntimeOptions {
  enabled?: boolean;
  delegationMode?: 'explicit' | 'assist' | 'auto';
  maxConcurrent?: number;
  maxQueued?: number;
  maxTotalPerRoot?: number;
  maxDepth?: number;
  maxRunMs?: number;
  defaultAccess?: SubagentAccess;
  roleModels?: Partial<
    Record<'explore' | 'review' | 'test' | 'writer' | 'plan' | 'general-purpose', string>
  >;
  availableModels?: string[];
}

export interface ResolvedPlanModeRuntimeOptions {
  enabled: boolean;
  plansDirectory: string;
  planFilePath: string;
}

export interface CreateRuntimeOptions {
  adapters: RuntimeAdapters;
  services?: RuntimeServiceFactories;
  toolRegistry?: ToolRegistry;
  thinking?: ThinkingRuntimeOptions;
  maxTurns?: number;
  includePartialMessages?: boolean;
  defaultModel?: string;
  permissionMode?: PermissionMode;
  context?: ContextRuntimeOptions;
  attachments?: AttachmentRuntimeOptions;
  memory?: MemoryRuntimeOptions;
  webFetch?: WebFetchRuntimeOptions;
  planMode?: PlanModeRuntimeOptions;
  subagents?: SubagentRuntimeOptions;
}

export interface CreateSessionOptions {
  sessionId?: string;
  cwd: string;
  currentDirectory?: string;
  maxTurns?: number;
  model?: string;
  permissionMode?: PermissionMode;
  metadata?: Record<string, unknown>;
  resume?: boolean;
  planMode?: PlanModeRuntimeOptions;
}

export type AgentEngineId = 'claude' | 'pi';
export type AgentSessionMode = 'assistant' | 'design';

export interface AgentCapabilities {
  mcp: boolean;
  skills: boolean;
  forkSkills: boolean;
  subagents: boolean;
  planMode: boolean;
  designMode: boolean;
  thinking: boolean;
  attachments: boolean;
  permissions: boolean;
  compaction: boolean;
  lsp: boolean;
  webFetch: boolean;
}

export interface AgentRuntime {
  readonly engineId: AgentEngineId;
  readonly capabilities: AgentCapabilities;
  createSession(options: CreateSessionOptions): Promise<AgentSession>;
  listAgents(cwd?: string): Promise<AgentDefinitionView[]>;
  listSkills(cwd?: string): Promise<SkillDefinitionView[]>;
  resolvePermission(requestId: string, decision: PermissionDecision): Promise<void>;
  dispose(): Promise<void>;
}

export interface AgentSession {
  readonly id: string;
  readonly engineId: AgentEngineId;
  readonly capabilities: AgentCapabilities;
  setMode(mode: AgentSessionMode): Promise<void>;
  enterPlanMode(): void;
  updatePlanFilePath(planFilePath: string): Promise<string>;
  send(input: string | UserInput): AsyncIterable<AgentStreamEvent>;
  enqueueUserInput(input: EnqueueUserInput): Promise<QueuedUserInput>;
  listUserInputQueue(): Promise<QueuedUserInput[]>;
  compact(options?: CompactSessionOptions): Promise<AgentStreamEvent>;
  interrupt(reason?: string): void;
  getMessages(): Promise<RuntimeMessage[]>;
  refreshSkills(): Promise<void>;
  resolvePermission(requestId: string, decision: PermissionDecision): Promise<void>;
  listSubagents(rootRunId?: string): SubagentRun[];
  cancelSubagent(runId: string, reason?: string): boolean;
  cancelAllSubagents(rootRunId?: string, reason?: string): number;
  subscribeSubagents(listener: SubagentRunListener): () => void;
  readSubagentTranscript(agentId: string): Promise<RuntimeMessage[]>;
  dispose(): Promise<void>;
}

/**
 * Compatibility aliases retained for existing Claude integrations. New hosts
 * should consume AgentRuntime and AgentSession.
 */
export type ClaudeCodeAgentRuntime = AgentRuntime;
export type ClaudeCodeAgentSession = AgentSession;
