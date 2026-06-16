import type { AgentDefinitionView, PermissionMode } from '../protocol/agents.js';
import type { AgentStreamEvent, RuntimeMessage, UserInput } from '../protocol/events.js';
import type { PermissionDecision } from '../protocol/permissions.js';
import type { SkillDefinitionView } from '../protocol/skills.js';
import type { RuntimeAdapters, ThinkingRuntimeOptions } from '../adapters/types.js';
import type { RuntimeServiceFactories } from './services.js';
import type { ToolRegistry } from '../tools/types.js';

export type ContextBudgetMode = 'observe' | 'compact' | 'block';

export interface ToolResultBudgetOptions {
  maxModelChars?: number;
  preserveFullResult?: boolean;
}

export interface CompactSessionOptions {
  reason?: 'manual' | 'auto';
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

export interface ClaudeCodeAgentRuntime {
  createSession(options: CreateSessionOptions): Promise<ClaudeCodeAgentSession>;
  listAgents(cwd?: string): Promise<AgentDefinitionView[]>;
  listSkills(cwd?: string): Promise<SkillDefinitionView[]>;
  resolvePermission(requestId: string, decision: PermissionDecision): Promise<void>;
  dispose(): Promise<void>;
}

export interface ClaudeCodeAgentSession {
  id: string;
  enterPlanMode(): void;
  updatePlanFilePath(planFilePath: string): Promise<string>;
  send(input: string | UserInput): AsyncIterable<AgentStreamEvent>;
  compact(options?: CompactSessionOptions): Promise<AgentStreamEvent>;
  interrupt(reason?: string): void;
  getMessages(): Promise<RuntimeMessage[]>;
  refreshSkills(): Promise<void>;
  resolvePermission(requestId: string, decision: PermissionDecision): Promise<void>;
  dispose(): Promise<void>;
}
