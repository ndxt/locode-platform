export type MaxTokensField = 'max_tokens' | 'max_completion_tokens'

export type ReasoningReplayMode = 'never' | 'always' | 'assistant_tool_calls'

export type ProviderWebSearchMode =
  | 'chat_enable_search'
  | 'chat_zhipu_web_search'
  | 'responses_web_search'

export type ProviderChatThinkingMode = 'enable_thinking' | 'deepseek_thinking'
export type ProviderResponsesThinkingMode = 'reasoning_effort'

export interface ProviderChatThinkingConfig {
  mode: ProviderChatThinkingMode
  modelPatterns?: RegExp[]
  baseURLPatterns?: RegExp[]
  supportsBudget?: boolean
  maxBudgetTokens?: number
  effortLevels?: readonly string[]
}

export interface ProviderResponsesThinkingConfig {
  mode: ProviderResponsesThinkingMode
  modelPatterns?: RegExp[]
  baseURLPatterns?: RegExp[]
  effortLevels?: readonly string[]
}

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
    supportsRequiredToolChoice?: boolean
    retryStatusCodes?: number[]
  }
  reasoning?: {
    outputFields?: string[]
    replayField?: string
    replay?: ReasoningReplayMode
    replayEmptyToolCallReasoning?: boolean
  }
  webSearch?: {
    chatEnableSearchModelPatterns?: RegExp[]
    responsesWebSearchModelPatterns?: RegExp[]
    autoBaseURLPatterns?: RegExp[]
  }
  thinking?: {
    chat?: ProviderChatThinkingConfig[]
    responses?: ProviderResponsesThinkingConfig[]
  }
}

export interface ModelProviderProfileInput {
  provider?: string
  baseURL: string
  model: string
  profile?: string | ModelProviderProfile
}
