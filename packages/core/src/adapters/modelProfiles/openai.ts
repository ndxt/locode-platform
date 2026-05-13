import type { ModelProviderProfile } from './types.js'

export const openAICompatibleProfile: ModelProviderProfile = {
  id: 'openai-compatible',
  request: {
    includeUsage: true,
    maxTokensField: 'max_tokens',
    toolChoice: 'auto',
    retryStatusCodes: [429, 500, 502, 503, 504, 529],
  },
  reasoning: {
    outputFields: ['reasoning_content', 'reasoning', 'thinking'],
    replay: 'never',
  },
}
