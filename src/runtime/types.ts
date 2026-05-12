import type { AgentDefinitionView, PermissionMode } from '../protocol/agents.js'
import type { AgentStreamEvent, RuntimeMessage, UserInput } from '../protocol/events.js'
import type { PermissionDecision } from '../protocol/permissions.js'
import type { SkillDefinitionView } from '../protocol/skills.js'
import type { RuntimeAdapters, ThinkingRuntimeOptions } from '../adapters/types.js'

export interface CreateRuntimeOptions {
  adapters: RuntimeAdapters
  thinking?: ThinkingRuntimeOptions
  maxTurns?: number
  includePartialMessages?: boolean
  defaultModel?: string
  permissionMode?: PermissionMode
}

export interface CreateSessionOptions {
  sessionId?: string
  cwd: string
  maxTurns?: number
  model?: string
  permissionMode?: PermissionMode
  metadata?: Record<string, unknown>
  resume?: boolean
}

export interface ClaudeCodeAgentRuntime {
  createSession(options: CreateSessionOptions): Promise<ClaudeCodeAgentSession>
  listAgents(cwd?: string): Promise<AgentDefinitionView[]>
  listSkills(cwd?: string): Promise<SkillDefinitionView[]>
  resolvePermission(requestId: string, decision: PermissionDecision): Promise<void>
  dispose(): Promise<void>
}

export interface ClaudeCodeAgentSession {
  id: string
  send(input: string | UserInput): AsyncIterable<AgentStreamEvent>
  interrupt(reason?: string): void
  getMessages(): Promise<RuntimeMessage[]>
  resolvePermission(requestId: string, decision: PermissionDecision): Promise<void>
  dispose(): Promise<void>
}
