export type MaxTokensField = 'max_tokens' | 'max_completion_tokens'

export type ReasoningReplayMode = 'never' | 'always' | 'assistant_tool_calls'

export interface ModelProviderProfile {
  id: string
  match?: {
    providers?: string[]
    baseURLPatterns?: RegExp[]
    modelPatterns?: RegExp[]
  }
  request?: {
    includeUsage?: boolean
    maxTokensField?: MaxTokensField
    toolChoice?: unknown
    retryStatusCodes?: number[]
  }
  reasoning?: {
    outputFields?: string[]
    replayField?: string
    replay?: ReasoningReplayMode
    replayEmptyToolCallReasoning?: boolean
  }
}

export interface ModelProviderProfileInput {
  provider?: string
  baseURL: string
  model: string
  profile?: string | ModelProviderProfile
}
