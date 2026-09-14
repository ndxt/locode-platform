import type { ModelProviderProfile } from './types.js'

export const qwenProfile: ModelProviderProfile = {
  id: 'qwen',
  match: {
    providers: ['qwen', 'dashscope'],
    baseURLPatterns: [/dashscope/i, /aliyuncs/i],
    modelPatterns: [/qwen/i, /^qwq$/i],
  },
  request: {
    // DashScope Chat Completions accepts auto/none, not the required string.
    supportsRequiredToolChoice: false,
  },
  reasoning: {
    outputFields: ['reasoning_content', 'reasoning', 'thinking'],
    replay: 'never',
  },
  webSearch: {
    chatEnableSearchModelPatterns: [/^qwen3\.5-plus/i],
    responsesWebSearchModelPatterns: [/^qwen3\.6-plus/i],
    // Coding Plan shares the provider but does not expose the native search endpoint.
    autoBaseURLPatterns: [/^https:\/\/dashscope(?:-intl|-us)?\.aliyuncs\.com\//i],
  },
  thinking: {
    chat: [{
      mode: 'enable_thinking',
      modelPatterns: [
        /^qwen3\.\d+-(plus|flash)/i,
        /^qwen3-max/i,
        /^qwen-plus/i,
        /^qwen-flash/i,
        /^qwen-turbo/i,
        /^qwq/i,
      ],
      baseURLPatterns: [/dashscope/i, /aliyuncs/i],
      supportsBudget: true,
      maxBudgetTokens: 81920,
    }],
    responses: [{
      mode: 'reasoning_effort',
      modelPatterns: [
        /^qwen3\.\d+-(plus|flash)/i,
        /^qwen3-max/i,
      ],
      baseURLPatterns: [/dashscope/i, /aliyuncs/i],
      effortLevels: ['none', 'minimal', 'low', 'medium', 'high'],
    }],
  },
}
