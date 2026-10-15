import { i18n } from '@shenbi/i18n/core';
export type {
  AgentTraceCategory,
  AgentTraceContext,
  AgentTraceError,
  AgentTraceEvent,
  AgentTraceEventInput,
  AgentTraceEventLevel,
  AgentTraceLevel,
  AgentTraceSink,
  AgentTraceSinkLike,
  AgentCapabilities,
  AgentEngineId,
  AgentRuntime,
  AgentSession,
  AgentSessionMode,
  SubagentAccess,
  SubagentAttentionRequired,
  SubagentContextPack,
  SubagentCoordinatorOptions,
  SubagentControl,
  SubagentExecutorContext,
  SubagentFileActivity,
  SubagentResult,
  SubagentRun,
  SubagentRunSummary,
  SubagentRunListener,
  SubagentRunState,
  SubagentStore,
  SubagentRuntimeOptions,
  AgentStreamEvent,
  CompactSessionOptions,
  ContextRuntimeOptions,
  CreateRuntimeOptions,
  CreateSessionOptions,
  LoadedSkill,
  ModelAdapter,
  ModelProtocolOutcome,
  ModelRequest,
  ModelStreamDiagnostics,
  ModelStreamEvent,
  ModelStreamTransportEnd,
  PermissionAdapter,
  PermissionDecision,
  RuntimeAdapters,
  RuntimeAttachment,
  RuntimeMessage,
  RuntimeServiceFactories,
  RuntimeTool,
  SkillDefinition,
  SkillDefinitionView,
  SkillProvider,
  SkillResource,
  SkillResourceProvider,
  SkillResourceReadResult,
  StorageAdapter,
  ThinkingRuntimeOptions,
  ToolExecutionResult,
  ToolRegistry,
  UserInput,
  EnqueueUserInput,
  QueuedUserInput,
  UserInputStatusEvent,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';

export {
  MODEL_PROVIDER_FAILED_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_STREAM_PARSE_ERROR_CODE,
  UNSUPPORTED_STREAM_FORMAT_CODE,
  createAgentTraceContext,
  createChildAgentTraceContext,
  createStructuredModelError,
  emitAgentTrace,
  flushAgentTrace,
  isStructuredModelError,
  toAgentTraceError,
  SubagentCoordinator,
  SubagentError,
  isTerminalSubagentState,
  createScopedWorkspaceAdapter,
  resolveSubagentWriteScopes,
  resolveWorkspaceWriterScopes,
  subagentDelegationGuidance,
  toolAllowedForWorkspaceCapabilities,
  createSubagentFileActivity,
  formatSubagentResultsForParent,
  formatSubagentRunsForTool,
  recordSubagentFileActivity,
  summarizeSubagentRuns,
} from '@local/claude-code-agent-runtime/browser';

import type {
  AgentCapabilities,
  AgentEngineId,
  AgentRuntime,
  CreateRuntimeOptions,
} from '@local/claude-code-agent-runtime/browser';

export interface AgentEngineDescriptor {
  id: AgentEngineId;
  label: string;
  description: string;
  capabilities: AgentCapabilities;
}

export type AgentRuntimeDependencies = CreateRuntimeOptions;

export interface AgentEngineFactory {
  readonly descriptor: AgentEngineDescriptor;
  createRuntime(options: AgentRuntimeDependencies): Promise<AgentRuntime>;
}

export interface AgentEngineRegistration {
  readonly descriptor: AgentEngineDescriptor;
  loadFactory(): Promise<AgentEngineFactory>;
}

export const CLAUDE_AGENT_CAPABILITIES: AgentCapabilities = Object.freeze({
  mcp: true,
  skills: true,
  forkSkills: true,
  subagents: true,
  planMode: true,
  designMode: true,
  thinking: true,
  attachments: true,
  permissions: true,
  compaction: true,
  lsp: true,
  webFetch: true,
});

export const PI_AGENT_CAPABILITIES: AgentCapabilities = Object.freeze({
  mcp: false,
  skills: true,
  forkSkills: true,
  subagents: true,
  planMode: true,
  designMode: true,
  thinking: true,
  attachments: true,
  permissions: true,
  compaction: true,
  lsp: true,
  webFetch: true,
});

export const CLAUDE_AGENT_DESCRIPTOR: AgentEngineDescriptor = Object.freeze({
  id: 'claude',
  label: 'ShenBi Max',
  get description() {
    return i18n.t('engine.claudeDescription', { ns: 'agentChat' });
  },
  capabilities: CLAUDE_AGENT_CAPABILITIES,
});

export const PI_AGENT_DESCRIPTOR: AgentEngineDescriptor = Object.freeze({
  id: 'pi',
  label: 'ShenBi Mini',
  get description() {
    return i18n.t('engine.piDescription', { ns: 'agentChat' });
  },
  capabilities: PI_AGENT_CAPABILITIES,
});

export const DEFAULT_AGENT_ENGINE_ID: AgentEngineId = 'claude';

export const CLAUDE_AGENT_REGISTRATION: AgentEngineRegistration = Object.freeze({
  descriptor: CLAUDE_AGENT_DESCRIPTOR,
  async loadFactory() {
    const { createClaudeCodeAgentRuntime } =
      await import('@local/claude-code-agent-runtime/browser');
    return {
      descriptor: CLAUDE_AGENT_DESCRIPTOR,
      createRuntime: createClaudeCodeAgentRuntime,
    };
  },
});

export function defineAgentEngineRegistration(
  descriptor: AgentEngineDescriptor,
  loadFactory: () => Promise<AgentEngineFactory>,
): AgentEngineRegistration {
  return Object.freeze({ descriptor, loadFactory });
}

export function isAgentEngineId(value: unknown): value is AgentEngineId {
  return value === 'claude' || value === 'pi';
}

export function descriptorForAgentEngine(engineId: AgentEngineId): AgentEngineDescriptor {
  return engineId === 'pi' ? PI_AGENT_DESCRIPTOR : CLAUDE_AGENT_DESCRIPTOR;
}
