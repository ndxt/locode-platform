import type { ModelProviderProfile } from './types.js'

export const mimoProfile: ModelProviderProfile = {
  id: 'mimo',
  match: {
    providers: ['mi', 'mimo', 'xiaomi'],
    baseURLPatterns: [/xiaomimimo/i],
    modelPatterns: [/mimo/i],
  },
  reasoning: {
    outputFields: ['reasoning_content'],
    replayField: 'reasoning_content',
    replay: 'assistant_tool_calls',
    replayEmptyToolCallReasoning: true,
  },
}
