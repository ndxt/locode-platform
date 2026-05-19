import type { ModelRequest, ThinkingRuntimeOptions } from './types.js'
import type {
  ModelProviderProfile,
  ProviderChatThinkingConfig,
  ProviderResponsesThinkingConfig,
} from './modelProfiles/types.js'

export function applyChatThinkingOptions(
  body: Record<string, unknown>,
  input: {
    profile: ModelProviderProfile
    request: ModelRequest
    model: string
    baseURL: string
  },
): Record<string, unknown> {
  const config = resolveChatThinkingConfig(input.profile, input.model, input.baseURL)
  if (!config || !hasThinkingRequestControl(input.request.thinking)) return body
  if (config.mode === 'enable_thinking') {
    return applyEnableThinking(body, input.request.thinking, config)
  }
  return applyDeepSeekThinking(body, input.request.thinking, config)
}

export function applyResponsesThinkingOptions(
  body: Record<string, unknown>,
  input: {
    profile: ModelProviderProfile
    request: ModelRequest
    model: string
    baseURL: string
  },
): Record<string, unknown> {
  const config = resolveResponsesThinkingConfig(input.profile, input.model, input.baseURL)
  if (!config || !hasThinkingRequestControl(input.request.thinking)) return body
  const effort = responsesReasoningEffort(input.request.thinking, config)
  if (!effort) return body
  return {
    ...body,
    reasoning: {
      ...objectValue(body.reasoning),
      effort,
    },
  }
}

function applyEnableThinking(
  body: Record<string, unknown>,
  thinking: ThinkingRuntimeOptions | undefined,
  config: ProviderChatThinkingConfig,
): Record<string, unknown> {
  if (isThinkingDisabled(thinking)) {
    return { ...body, enable_thinking: false }
  }
  const budget = config.supportsBudget
    ? normalizeBudget(thinking?.budgetTokens, config.maxBudgetTokens)
    : undefined
  return {
    ...body,
    enable_thinking: true,
    ...(budget !== undefined ? { thinking_budget: budget } : {}),
  }
}

function applyDeepSeekThinking(
  body: Record<string, unknown>,
  thinking: ThinkingRuntimeOptions | undefined,
  config: ProviderChatThinkingConfig,
): Record<string, unknown> {
  const type = isThinkingDisabled(thinking) ? 'disabled' : 'enabled'
  const effort = deepSeekReasoningEffort(thinking, config)
  return {
    ...body,
    thinking: { type },
    ...(effort ? { reasoning_effort: effort } : {}),
  }
}

function responsesReasoningEffort(
  thinking: ThinkingRuntimeOptions | undefined,
  config: ProviderResponsesThinkingConfig,
): string | undefined {
  if (isThinkingDisabled(thinking)) return supportedEffort(config.effortLevels, 'none')
  const requested = thinking?.effort ?? 'medium'
  const effort = requested === 'max' ? 'high' : requested
  return supportedEffort(config.effortLevels, effort)
}

function deepSeekReasoningEffort(
  thinking: ThinkingRuntimeOptions | undefined,
  config: ProviderChatThinkingConfig,
): string | undefined {
  if (isThinkingDisabled(thinking)) return undefined
  const requested = thinking?.effort
  if (!requested) return undefined
  const effort = requested === 'max' ? 'max' : 'high'
  return supportedEffort(config.effortLevels, effort)
}

function hasThinkingRequestControl(thinking: ThinkingRuntimeOptions | undefined): boolean {
  if (!thinking) return false
  return thinking.mode === 'none' ||
    thinking.enabled !== undefined ||
    thinking.type !== undefined ||
    thinking.budgetTokens !== undefined ||
    thinking.effort !== undefined
}

function isThinkingDisabled(thinking: ThinkingRuntimeOptions | undefined): boolean {
  return thinking?.mode === 'none' ||
    thinking?.enabled === false ||
    thinking?.type === 'disabled'
}

function normalizeBudget(value: number | undefined, max: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined
  const budget = Math.floor(value)
  return max !== undefined ? Math.min(budget, max) : budget
}

function supportedEffort(levels: readonly string[] | undefined, value: string): string | undefined {
  if (!levels?.length || levels.includes(value)) return value
  return undefined
}

function resolveChatThinkingConfig(
  profile: ModelProviderProfile,
  model: string,
  baseURL: string,
): ProviderChatThinkingConfig | undefined {
  return profile.thinking?.chat?.find(config => matchesThinkingScope(config, model, baseURL))
}

function resolveResponsesThinkingConfig(
  profile: ModelProviderProfile,
  model: string,
  baseURL: string,
): ProviderResponsesThinkingConfig | undefined {
  return profile.thinking?.responses?.find(config => matchesThinkingScope(config, model, baseURL))
}

function matchesThinkingScope(
  config: {
    modelPatterns?: RegExp[]
    baseURLPatterns?: RegExp[]
  },
  model: string,
  baseURL: string,
): boolean {
  return matchesAny(config.modelPatterns, model) && matchesAny(config.baseURLPatterns, baseURL)
}

function matchesAny(patterns: RegExp[] | undefined, value: string): boolean {
  return !patterns?.length || patterns.some(pattern => pattern.test(value))
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
