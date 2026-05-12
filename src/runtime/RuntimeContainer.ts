import type { AgentDefinition } from '../protocol/agents.js'
import type { SkillDefinition } from '../protocol/skills.js'
import type { RuntimeAdapters, ThinkingRuntimeOptions } from '../adapters/types.js'
import type {
  AttachmentRuntimeOptions,
  ContextRuntimeOptions,
  MemoryRuntimeOptions,
  ResolvedPlanModeRuntimeOptions,
  WebFetchRuntimeOptions,
} from './types.js'
import type { RuntimeAttachmentStore } from './attachments.js'
import type { RuntimeMemoryLoader } from './memory.js'
import type { RuntimeWebFetchClient } from './webFetch.js'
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
  attachments?: AttachmentRuntimeOptions
  attachmentStore?: RuntimeAttachmentStore
  memory?: MemoryRuntimeOptions
  memoryLoader?: RuntimeMemoryLoader
  webFetch?: WebFetchRuntimeOptions
  webFetchClient?: RuntimeWebFetchClient
  planMode: ResolvedPlanModeRuntimeOptions
  agents: AgentDefinition[]
  skills: SkillDefinition[]
  metadata?: Record<string, unknown>
}
