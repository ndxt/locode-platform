import type { AgentDefinition } from '../protocol/agents.js'
import type { SkillDefinition } from '../protocol/skills.js'
import type { RuntimeAdapters, ThinkingRuntimeOptions } from '../adapters/types.js'
import type { ContextRuntimeOptions } from './types.js'
import { FileStateCache } from './fileState.js'
import { PermissionChannel } from './permissionChannel.js'
import { RuntimeAppStateStore } from './RuntimeAppState.js'
import { RuntimeEventBus } from './RuntimeEventBus.js'

export interface RuntimeContainer {
  sessionId: string
  cwd: string
  model?: string
  maxTurns: number
  adapters: RuntimeAdapters
  appState: RuntimeAppStateStore
  eventBus: RuntimeEventBus
  permissionChannel: PermissionChannel
  fileState: FileStateCache
  abortController: AbortController
  thinking?: ThinkingRuntimeOptions
  context?: ContextRuntimeOptions
  agents: AgentDefinition[]
  skills: SkillDefinition[]
  metadata?: Record<string, unknown>
}
