export interface ModelContextMetadata {
  contextWindowTokens?: number;
  outputReserveTokens?: number;
  autoCompactBufferTokens?: number;
  creditMultiplier?: number;
  pricing?: ModelPricingMetadata;
  modalities?: string[];
}

export interface ModelPricingRate {
  inputMissPerMillion: number;
  inputHitPerMillion: number;
  outputPerMillion: number;
}

export interface ModelPricingTier extends ModelPricingRate {
  maxInputTokens?: number;
}

export interface ModelPricingMetadata extends Partial<ModelPricingRate> {
  currency: string;
  matchedModel?: string;
  tiers?: ModelPricingTier[];
}

export interface ModelProviderOption {
  provider: string;
  apiFormat?: 'openai' | 'anthropic';
  models: string[];
  defaultModel: string;
  contextWindowTokens?: number;
  outputReserveTokens?: number;
  autoCompactBufferTokens?: number;
  modelContexts?: Record<string, ModelContextMetadata>;
}

export interface ModelOptionsResponse {
  defaultProvider: string;
  defaultModel: string;
  providers: ModelProviderOption[];
}

const DEFAULT_CONTEXT_WINDOW_TOKENS = 256_000;
const DEFAULT_OUTPUT_RESERVE_TOKENS = 20_000;
const DEFAULT_AUTO_COMPACT_BUFFER_TOKENS = 13_000;

export function resolveModelOptions(env: Record<string, string | undefined>): ModelOptionsResponse {
  const configuredProviders = parseCsv(env.AI_PROVIDERS);
  const defaultProvider = clean(env.AI_PROVIDER) ?? configuredProviders[0] ?? 'openai';
  const providers = unique([...configuredProviders, defaultProvider]);
  const providerOptions = providers.map((provider) =>
    resolveProviderOption(env, provider, defaultProvider),
  );
  const defaultOption =
    providerOptions.find((option) => option.provider === defaultProvider) ?? providerOptions[0];
  return {
    defaultProvider,
    defaultModel: defaultOption?.defaultModel ?? 'gpt-4.1-mini',
    providers: providerOptions,
  };
}

function resolveProviderOption(
  env: Record<string, string | undefined>,
  provider: string,
  defaultProvider: string,
): ModelProviderOption {
  const prefix = providerPrefix(provider);
  const apiFormat = (
    clean(env[`${prefix}_API_FORMAT`]) ?? clean(env.MODEL_API_FORMAT)
  )?.toLowerCase();
  const fallbackModel = apiFormat === 'anthropic' ? 'claude-sonnet-4-20250514' : 'gpt-4.1-mini';
  const providerModels = uniqueModelEntries([
    ...(provider === defaultProvider ? [clean(env.AGENT_RUNTIME_MODEL), clean(env.MODEL)] : []),
    clean(env[`${prefix}_BLOCK_MODEL`]),
    clean(env[`${prefix}_PLANNER_MODEL`]),
    clean(env[`${prefix}_MODEL`]),
    ...parseCsv(env[`${prefix}_MODELS`]),
    provider === 'openai' ? clean(env.OPENAI_MODEL) : undefined,
  ]);
  const modelEntries =
    providerModels.length > 0 ? providerModels : [parseModelEntry(fallbackModel)];
  const models = modelEntries.map((entry) => entry.model);
  const providerContext = resolveProviderContext(env, prefix);
  const modelConfig = {
    ...parseContextConfig(env.MODEL_CONTEXT_CONFIG),
    ...parseContextConfig(env.MODEL_CONTEXT_CONFIG_JSON),
    ...parseContextConfig(env[`${prefix}_MODEL_CONTEXT_CONFIG`]),
    ...parseContextConfig(env[`${prefix}_MODEL_CONTEXT_CONFIG_JSON`]),
  };
  const pricingConfig = parsePricingConfig(env.MODEL_PRICING_JSON);
  return {
    provider,
    apiFormat: apiFormat === 'anthropic' ? 'anthropic' : 'openai',
    models,
    defaultModel: models[0],
    ...providerContext,
    modelContexts: Object.fromEntries(
      modelEntries.map((entry) => {
        const modelContext = {
          ...providerContext,
          creditMultiplier: entry.creditMultiplier,
          ...contextForModelConfig(modelConfig, provider, entry.model),
        };
        const pricing = pricingForModel(pricingConfig, entry.model);
        return [
          entry.model,
          {
            ...modelContext,
            ...(pricing ? { pricing } : {}),
          },
        ] as const;
      }),
    ),
  };
}

export interface ModelEntry {
  model: string;
  creditMultiplier: number;
}

export function parseModelEntry(value: string): ModelEntry {
  const trimmed = value.trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return { model: trimmed, creditMultiplier: 1 };
  const multiplierText = trimmed.slice(at + 1);
  const multiplier = Number(multiplierText);
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    return { model: trimmed, creditMultiplier: 1 };
  }
  return {
    model: trimmed.slice(0, at),
    creditMultiplier: multiplier,
  };
}

function providerPrefix(provider: string): string {
  return provider.replace(/[^A-Za-z0-9]/g, '_').toUpperCase();
}

function parseCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function resolveProviderContext(
  env: Record<string, string | undefined>,
  prefix: string,
): Required<
  Pick<
    ModelContextMetadata,
    'contextWindowTokens' | 'outputReserveTokens' | 'autoCompactBufferTokens'
  >
> {
  return {
    contextWindowTokens:
      positiveInteger(env[`${prefix}_CONTEXT_WINDOW_TOKENS`]) ??
      positiveInteger(env.MODEL_CONTEXT_WINDOW_TOKENS) ??
      DEFAULT_CONTEXT_WINDOW_TOKENS,
    outputReserveTokens:
      positiveInteger(env[`${prefix}_OUTPUT_RESERVE_TOKENS`]) ??
      positiveInteger(env.MODEL_OUTPUT_RESERVE_TOKENS) ??
      DEFAULT_OUTPUT_RESERVE_TOKENS,
    autoCompactBufferTokens:
      positiveInteger(env[`${prefix}_AUTO_COMPACT_BUFFER_TOKENS`]) ??
      positiveInteger(env.MODEL_AUTO_COMPACT_BUFFER_TOKENS) ??
      DEFAULT_AUTO_COMPACT_BUFFER_TOKENS,
  };
}

function contextForModelConfig(
  config: Record<string, unknown>,
  provider: string,
  model: string,
): ModelContextMetadata {
  return normalizeContextMetadata(
    asRecord(config[`${provider}/${model}`]) ??
      asRecord(config[model]) ??
      asRecord(config[providerPrefix(model)]),
  );
}

function parseContextConfig(value: string | undefined): Record<string, unknown> {
  const text = clean(value);
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parsePricingConfig(value: string | undefined): Record<string, ModelPricingMetadata> {
  const text = clean(value);
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    const input =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    const out: Record<string, ModelPricingMetadata> = {};
    for (const [model, raw] of Object.entries(input)) {
      const pricing = normalizePricingMetadata(asRecord(raw), model);
      if (pricing) out[model] = pricing;
    }
    return out;
  } catch {
    return {};
  }
}

function normalizePricingMetadata(
  value: Record<string, unknown> | undefined,
  matchedModel: string,
): ModelPricingMetadata | undefined {
  if (!value) return undefined;
  const currency = stringValue(value.currency) ?? 'CNY';
  const pricingMatchedModel = stringValue(value.matchedModel) ?? matchedModel;
  const tiers = Array.isArray(value.tiers)
    ? value.tiers
        .map((tier) => normalizePricingTier(asRecord(tier)))
        .filter((tier): tier is ModelPricingTier => Boolean(tier))
        .sort((left, right) => {
          const leftMax = left.maxInputTokens ?? Number.POSITIVE_INFINITY;
          const rightMax = right.maxInputTokens ?? Number.POSITIVE_INFINITY;
          return leftMax - rightMax;
        })
    : [];
  if (tiers.length > 0) {
    return {
      currency,
      ...(pricingMatchedModel ? { matchedModel: pricingMatchedModel } : {}),
      tiers,
    };
  }

  const rate = normalizePricingRate(value);
  return rate
    ? {
        currency,
        ...(pricingMatchedModel ? { matchedModel: pricingMatchedModel } : {}),
        ...rate,
      }
    : undefined;
}

function normalizePricingTier(
  value: Record<string, unknown> | undefined,
): ModelPricingTier | undefined {
  const rate = normalizePricingRate(value);
  if (!rate) return undefined;
  const maxInputTokens = positiveIntegerFromUnknown(value?.maxInputTokens);
  return {
    ...rate,
    ...(maxInputTokens !== undefined ? { maxInputTokens } : {}),
  };
}

function normalizePricingRate(
  value: Record<string, unknown> | undefined,
): ModelPricingRate | undefined {
  const inputMissPerMillion = nonNegativeNumber(value?.inputMissPerMillion);
  const inputHitPerMillion = nonNegativeNumber(value?.inputHitPerMillion);
  const outputPerMillion = nonNegativeNumber(value?.outputPerMillion);
  if (
    inputMissPerMillion === undefined ||
    inputHitPerMillion === undefined ||
    outputPerMillion === undefined
  ) {
    return undefined;
  }
  return { inputMissPerMillion, inputHitPerMillion, outputPerMillion };
}

function pricingForModel(
  config: Record<string, ModelPricingMetadata>,
  model: string,
): ModelPricingMetadata | undefined {
  return (
    config[model] ??
    config[model.toLowerCase()] ??
    Object.entries(config).find(([key]) => key.toLowerCase() === model.toLowerCase())?.[1]
  );
}

function normalizeContextMetadata(
  value: Record<string, unknown> | undefined,
): ModelContextMetadata {
  const out: ModelContextMetadata = {};
  const contextWindowTokens = numberValue(value?.contextWindowTokens);
  const outputReserveTokens = numberValue(value?.outputReserveTokens);
  const autoCompactBufferTokens = numberValue(value?.autoCompactBufferTokens);
  const creditMultiplier = numberValue(value?.creditMultiplier);
  const pricing = normalizePricingMetadata(asRecord(value?.pricing), '');
  const modalities = stringArray(value?.modalities);
  if (contextWindowTokens !== undefined) out.contextWindowTokens = contextWindowTokens;
  if (outputReserveTokens !== undefined) out.outputReserveTokens = outputReserveTokens;
  if (autoCompactBufferTokens !== undefined) out.autoCompactBufferTokens = autoCompactBufferTokens;
  if (creditMultiplier !== undefined) out.creditMultiplier = creditMultiplier;
  if (pricing !== undefined) out.pricing = pricing;
  if (modalities.length > 0) out.modalities = modalities;
  return out;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function positiveInteger(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function positiveIntegerFromUnknown(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return unique(value.map((item) => (typeof item === 'string' ? item.trim() : undefined)));
  }
  if (typeof value === 'string') {
    return unique(value.split(',').map((item) => item.trim()));
  }
  return [];
}

function uniqueModelEntries(values: Array<string | undefined>): ModelEntry[] {
  const out: ModelEntry[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    const entry = parseModelEntry(value);
    if (!entry.model || seen.has(entry.model)) continue;
    seen.add(entry.model);
    out.push(entry);
  }
  return out;
}

function unique(values: Array<string | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}
