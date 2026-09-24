import type { ModelProviderProfile } from './types.js';

export const deepSeekProfile: ModelProviderProfile = {
  id: 'deepseek',
  match: {
    providers: ['deepseek'],
    baseURLPatterns: [/deepseek/i],
    modelPatterns: [/deepseek/i],
  },
  reasoning: {
    outputFields: ['reasoning_content'],
    replayField: 'reasoning_content',
    replay: 'assistant_tool_calls',
  },
  webSearch: {
    chatEnableSearchModelPatterns: [/^deepseek-v4-(pro|flash)$/i],
    autoBaseURLPatterns: [/dashscope/i, /aliyuncs/i],
  },
  thinking: {
    chat: [
      {
        mode: 'enable_thinking',
        modelPatterns: [/^deepseek-v4-(pro|flash)$/i],
        baseURLPatterns: [/dashscope/i, /aliyuncs/i],
      },
      {
        mode: 'deepseek_thinking',
        modelPatterns: [/^deepseek-(v4-(pro|flash)|flash)$/i],
        baseURLPatterns: [/deepseek/i, /opencode/i],
        effortLevels: ['high', 'max'],
      },
    ],
  },
};
