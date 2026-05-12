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
import type {
  RuntimeAttachmentService,
  RuntimeMemoryService,
  RuntimeWebFetchService,
} from './services.js'
import type { RuntimeTool } from '../tools/types.js'
import { FileStateCache } from './fileState.js'
import { PermissionChannel } from './permissionChannel.js'
import { RuntimeAppStateStore } from './RuntimeAppState.js'
import { RuntimeEventBus } from './RuntimeEventBus.js'

export interface RuntimeContainer {
  sessionId: string
  cwd: string
  currentDirectory: string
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
  attachmentStore?: RuntimeAttachmentService
  memory?: MemoryRuntimeOptions
  memoryLoader?: RuntimeMemoryService
  webFetch?: WebFetchRuntimeOptions
  webFetchClient?: RuntimeWebFetchService
  planMode: ResolvedPlanModeRuntimeOptions
  agents: AgentDefinition[]
  skills: SkillDefinition[]
  createToolsForSession: (container: RuntimeContainer) => RuntimeTool[]
  metadata?: Record<string, unknown>
}
