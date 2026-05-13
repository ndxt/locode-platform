export interface ModelProviderOption {
  provider: string
  models: string[]
  defaultModel: string
}

export interface ModelOptions {
  defaultProvider: string
  defaultModel: string
  providers: ModelProviderOption[]
}

export interface ModelSelection {
  provider: string
  model: string
}

export async function loadModelOptions(): Promise<ModelOptions> {
  const response = await fetch('/api/model/options')
  if (!response.ok) throw new Error(`Failed to load model options: ${response.status}`)
  return normalizeModelOptions(await response.json())
}

export function normalizeModelOptions(value: unknown): ModelOptions {
  const input = asRecord(value)
  const providers = Array.isArray(input?.providers)
    ? input.providers.map(normalizeProviderOption).filter((option): option is ModelProviderOption => Boolean(option))
    : []
  const defaultProvider = stringValue(input?.defaultProvider) ?? providers[0]?.provider ?? 'openai'
  const defaultModel = stringValue(input?.defaultModel) ??
    providers.find(option => option.provider === defaultProvider)?.defaultModel ??
    providers[0]?.defaultModel ??
    'gpt-4.1-mini'
  if (!providers.some(option => option.provider === defaultProvider)) {
    providers.unshift({ provider: defaultProvider, models: [defaultModel], defaultModel })
  }
  return { defaultProvider, defaultModel, providers }
}

export function providerModels(options: ModelOptions, provider: string): string[] {
  return options.providers.find(option => option.provider === provider)?.models ?? []
}

export function normalizeSelection(selection: Partial<ModelSelection>, options: ModelOptions): ModelSelection {
  const provider = selection.provider?.trim() || options.defaultProvider
  const models = providerModels(options, provider)
  return {
    provider,
    model: selection.model?.trim() || models[0] || options.defaultModel,
  }
}

function normalizeProviderOption(value: unknown): ModelProviderOption | undefined {
  const input = asRecord(value)
  const provider = stringValue(input?.provider)
  if (!provider) return undefined
  const models = Array.isArray(input?.models)
    ? unique(input.models.map(stringValue))
    : []
  const defaultModel = stringValue(input?.defaultModel) ?? models[0] ?? 'gpt-4.1-mini'
  return {
    provider,
    models: models.length > 0 ? models : [defaultModel],
    defaultModel,
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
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
