export {
  createLocodeAgentPlugin,
  createLocodeRuntimeHost,
  createLocodeWorkspaceAdapter,
  runtimeAttachmentsFromFiles,
  type CreateLocodeAgentPluginOptions,
  type LocodeAgentContext,
  type LocodeRuntimeHost,
  type LocodeRuntimeHostOptions,
  type LocodeWorkspaceAdapter,
  type LocodeWorkspaceAdapterOptions,
  type LocodeWorkspaceChange,
} from '@local/claude-code-agent-locode-bridge';

export {
  CLAUDE_AGENT_DESCRIPTOR,
  CLAUDE_AGENT_REGISTRATION,
  DEFAULT_AGENT_ENGINE_ID,
  PI_AGENT_DESCRIPTOR,
  descriptorForAgentEngine,
  type AgentCapabilities,
  type AgentEngineId,
  type AgentRuntime,
  type AgentSession,
  type AgentEngineRegistration,
} from '@shenbi/agent-runtime';
