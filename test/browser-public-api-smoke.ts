import {
  createClaudeCodeAgentRuntime,
  createManualPermissionAdapter,
  createMemoryStorageAdapter,
  createOpenAICompatibleModelAdapter,
  resolveModelProviderProfile,
  type AgentStreamEvent,
  type CreateRuntimeOptions,
  type CreateSessionOptions,
  type ModelAdapter,
  type PermissionAdapter,
  type PermissionDecision,
  type RuntimeAdapters,
  type RuntimeMessage,
  type StorageAdapter,
  type UserInput,
  type WorkspaceAdapter,
} from '../packages/core/src/browser.js'

// @ts-expect-error The browser entrypoint must not expose Node workspace helpers.
import { createNodeWorkspaceAdapter } from '../packages/core/src/browser.js'

void createClaudeCodeAgentRuntime
void createManualPermissionAdapter
void createMemoryStorageAdapter
void createOpenAICompatibleModelAdapter
void resolveModelProviderProfile
void createNodeWorkspaceAdapter

type RecommendedBrowserApi = {
  runtimeOptions: CreateRuntimeOptions
  sessionOptions: CreateSessionOptions
  adapters: RuntimeAdapters
  workspace: WorkspaceAdapter
  model: ModelAdapter
  permissions: PermissionAdapter
  storage: StorageAdapter
  input: UserInput
  message: RuntimeMessage
  event: AgentStreamEvent
  decision: PermissionDecision
}

const api: RecommendedBrowserApi | undefined = undefined
void api
