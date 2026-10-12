import { deepSeekProfile } from './deepseek.js'
import { mimoProfile } from './mimo.js'
import { openAICompatibleProfile } from './openai.js'
import { qwenProfile } from './qwen.js'
import { zhipuProfile } from './zhipu.js'
import type { ModelProviderProfile, ModelProviderProfileInput } from './types.js'

const BUILT_IN_PROFILES = [deepSeekProfile, qwenProfile, zhipuProfile, mimoProfile]

export function resolveModelProviderProfile(input: ModelProviderProfileInput): ModelProviderProfile {
  const explicit = resolveExplicitProfile(input.profile)
  if (explicit) return mergeProfiles(openAICompatibleProfile, explicit)

  const provider = input.provider?.toLowerCase()
  const matched = BUILT_IN_PROFILES.find(profile => {
    if (provider && profile.match?.providers?.some(candidate => candidate.toLowerCase() === provider)) {
      return true
    }
    if (profile.match?.baseURLPatterns?.some(pattern => pattern.test(input.baseURL))) return true
    if (profile.match?.modelPatterns?.some(pattern => pattern.test(input.model))) return true
    return false
  })

  return matched ? mergeProfiles(openAICompatibleProfile, matched) : openAICompatibleProfile
}

export function mergeProfiles(
  base: ModelProviderProfile,
  override: ModelProviderProfile,
): ModelProviderProfile {
  return {
    ...base,
    ...override,
    request: {
      ...(base.request ?? {}),
      ...(override.request ?? {}),
    },
    reasoning: {
      ...(base.reasoning ?? {}),
      ...(override.reasoning ?? {}),
      outputFields:
        override.reasoning?.outputFields ??
        base.reasoning?.outputFields,
    },
    webSearch: {
      ...(base.webSearch ?? {}),
      ...(override.webSearch ?? {}),
      chatEnableSearchModelPatterns:
        override.webSearch?.chatEnableSearchModelPatterns ??
        base.webSearch?.chatEnableSearchModelPatterns,
      responsesWebSearchModelPatterns:
        override.webSearch?.responsesWebSearchModelPatterns ??
        base.webSearch?.responsesWebSearchModelPatterns,
      autoBaseURLPatterns:
        override.webSearch?.autoBaseURLPatterns ??
        base.webSearch?.autoBaseURLPatterns,
    },
    thinking: {
      ...(base.thinking ?? {}),
      ...(override.thinking ?? {}),
      chat:
        override.thinking?.chat ??
        base.thinking?.chat,
      responses:
        override.thinking?.responses ??
        base.thinking?.responses,
    },
  }
}

function resolveExplicitProfile(profile: string | ModelProviderProfile | undefined): ModelProviderProfile | undefined {
  if (!profile) return undefined
  if (typeof profile !== 'string') return profile
  if (profile === openAICompatibleProfile.id) return openAICompatibleProfile
  return BUILT_IN_PROFILES.find(candidate => candidate.id === profile)
}

export type { ModelProviderProfile, ModelProviderProfileInput } from './types.js'
