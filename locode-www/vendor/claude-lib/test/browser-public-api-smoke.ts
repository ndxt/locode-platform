import {
  createClaudeCodeAgentRuntime,
  createManualPermissionAdapter,
  createMemoryStorageAdapter,
  createOpenAICompatibleModelAdapter,
  ASK_USER_QUESTION_TOOL_NAME,
  parseAskUserQuestionInput,
  type AskUserQuestionInput,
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
  type SessionStateAdapter,
  type UserInput,
  type WorkspaceAdapter,
} from '../packages/core/src/browser.js'

// @ts-expect-error The browser entrypoint must not expose Node workspace helpers.
import { createNodeWorkspaceAdapter } from '../packages/core/src/browser.js'

void createClaudeCodeAgentRuntime
void createManualPermissionAdapter
void createMemoryStorageAdapter
void createOpenAICompatibleModelAdapter
void ASK_USER_QUESTION_TOOL_NAME
void parseAskUserQuestionInput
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
  sessionState?: SessionStateAdapter<{ messages: string[] }>
  input: UserInput
  message: RuntimeMessage
  event: AgentStreamEvent
  decision: PermissionDecision
  askUserQuestion: AskUserQuestionInput
}

const api: RecommendedBrowserApi | undefined = undefined
void api
