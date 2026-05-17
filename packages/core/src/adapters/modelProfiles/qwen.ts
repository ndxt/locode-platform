import type { ModelProviderProfile } from './types.js'

export const qwenProfile: ModelProviderProfile = {
  id: 'qwen',
  match: {
    providers: ['qwen', 'dashscope'],
    baseURLPatterns: [/dashscope/i, /aliyuncs/i],
    modelPatterns: [/qwen/i, /^qwq$/i],
  },
  reasoning: {
    outputFields: ['reasoning_content', 'reasoning', 'thinking'],
    replay: 'never',
  },
  webSearch: {
    chatEnableSearchModelPatterns: [/^qwen3\.5-plus/i],
    responsesWebSearchModelPatterns: [/^qwen3\.6-plus/i],
    autoBaseURLPatterns: [/dashscope/i, /aliyuncs/i],
  },
}
