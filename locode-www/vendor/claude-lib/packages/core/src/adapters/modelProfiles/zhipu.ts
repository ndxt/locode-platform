import type { ModelProviderProfile } from './types.js'

export const zhipuProfile: ModelProviderProfile = {
  id: 'zhipu',
  match: {
    providers: ['zhipu', 'zai'],
    baseURLPatterns: [/open\.bigmodel\.cn/i, /api\.z\.ai/i],
    modelPatterns: [/^glm-/i],
  },
}
