import type { AgentStreamEvent } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'
import type { RuntimeContainer } from '../runtime/RuntimeContainer.js'
import type {
  LspAdapter,
  McpAdapter,
  SkillProvider,
  WorkspaceAdapter,
} from '../adapters/types.js'
import type { PermissionChannel } from '../runtime/permissionChannel.js'
import type { RuntimeAppStateStore } from '../runtime/RuntimeAppState.js'
import type { FileStateCache } from '../runtime/fileState.js'
import type { ResolvedPlanModeRuntimeOptions, WebFetchRuntimeOptions } from '../runtime/types.js'
import type {
  RuntimeAttachmentService,
  RuntimeWebFetchService,
} from '../runtime/services.js'

export interface ToolExecutionResult {
  content: string
  isError?: boolean
  data?: unknown
  modelVisibleContent?: string
  fullResult?: unknown
}

export interface ToolExecutionContext {
  services: ToolServices
  toolUseId: string
  agentId?: string
  runSubagent(input: {
    agentType: string
    description: string
    prompt: string
    model?: string
    maxTurns?: number
    parentToolUseId?: string
  }): AsyncGenerator<AgentStreamEvent, string>
}

export interface ToolServices {
  sessionId: string
  cwd: string
  currentDirectory: string
  workspace: WorkspaceAdapter
  permissionChannel: PermissionChannel
  appState: RuntimeAppStateStore
  fileState: FileStateCache
  abortSignal: AbortSignal
  planMode: ResolvedPlanModeRuntimeOptions
  attachmentStore?: RuntimeAttachmentService
  webFetch?: WebFetchRuntimeOptions
  webFetchClient?: RuntimeWebFetchService
  skillsProvider?: SkillProvider
  mcp?: McpAdapter
  lsp?: LspAdapter
}

export interface RuntimeTool extends RuntimeToolSchema {
  execute(
    input: unknown,
    context: ToolExecutionContext,
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult>
}

export interface ToolRegistry {
  createTools(container: RuntimeContainer): RuntimeTool[]
}

export function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, data }
}

export function toolError(content: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, data }
}
