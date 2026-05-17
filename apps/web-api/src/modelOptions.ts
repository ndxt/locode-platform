export interface ModelProviderOption {
  provider: string
  models: string[]
  defaultModel: string
}

export interface ModelOptionsResponse {
  defaultProvider: string
  defaultModel: string
  providers: ModelProviderOption[]
}

export function resolveModelOptions(env: Record<string, string | undefined>): ModelOptionsResponse {
  const configuredProviders = parseCsv(env.AI_PROVIDERS)
  const defaultProvider = clean(env.AI_PROVIDER) ?? configuredProviders[0] ?? 'openai'
  const providers = unique([...configuredProviders, defaultProvider])
  const providerOptions = providers.map(provider => resolveProviderOption(env, provider))
  const defaultOption = providerOptions.find(option => option.provider === defaultProvider) ?? providerOptions[0]
  return {
    defaultProvider,
    defaultModel: defaultOption?.defaultModel ?? 'gpt-4.1-mini',
    providers: providerOptions,
  }
}

function resolveProviderOption(env: Record<string, string | undefined>, provider: string): ModelProviderOption {
  const prefix = providerPrefix(provider)
  const apiFormat = (clean(env[`${prefix}_API_FORMAT`]) ?? clean(env.MODEL_API_FORMAT))?.toLowerCase()
  const fallbackModel = apiFormat === 'anthropic' ? 'claude-sonnet-4-20250514' : 'gpt-4.1-mini'
  const providerModels = unique([
    clean(env[`${prefix}_BLOCK_MODEL`]),
    clean(env[`${prefix}_PLANNER_MODEL`]),
    clean(env[`${prefix}_MODEL`]),
    ...parseCsv(env[`${prefix}_MODELS`]),
    provider === 'openai' ? clean(env.OPENAI_MODEL) : undefined,
  ])
  const models = providerModels.length > 0 ? providerModels : [fallbackModel]
  return {
    provider,
    models,
    defaultModel: models[0],
  }
}

function providerPrefix(provider: string): string {
  return provider.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()
}

function parseCsv(value: string | undefined): string[] {
  if (!value) return []
  return value.split(',').map(item => item.trim()).filter(Boolean)
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

function unique(values: Array<string | undefined>): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    if (!value || seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out
}
