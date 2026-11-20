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
  label?: string;
  source?: 'TENANT' | 'PLATFORM' | 'DEPLOYMENT' | 'PERSONAL';
  apiFormat?: 'openai' | 'anthropic';
  models: string[];
  modelLabels?: Record<string, string>;
  defaultModel: string;
  contextWindowTokens?: number;
  outputReserveTokens?: number;
  autoCompactBufferTokens?: number;
  modelContexts?: Record<string, ModelContextMetadata>;
}

export interface ModelOptions {
  defaultProvider: string;
  defaultModel: string;
  providers: ModelProviderOption[];
  scoped?: boolean;
}

export interface ModelSelection {
  provider: string;
  model: string;
}

export function normalizeModelOptions(value: unknown): ModelOptions {
  const input = asRecord(value);
  const providers = Array.isArray(input?.providers)
    ? input.providers
        .map(normalizeProviderOption)
        .filter((option): option is ModelProviderOption => Boolean(option))
    : [];
  if (input?.scoped === true && input.defaultProvider === '' && input.defaultModel === '') {
    return { defaultProvider: '', defaultModel: '', providers, scoped: true };
  }
  const defaultProvider = stringValue(input?.defaultProvider) ?? providers[0]?.provider ?? 'openai';
  const defaultModel =
    stringValue(input?.defaultModel) ??
    providers.find((option) => option.provider === defaultProvider)?.defaultModel ??
    providers[0]?.defaultModel ??
    'gpt-4.1-mini';
  if (!providers.some((option) => option.provider === defaultProvider)) {
    providers.unshift({ provider: defaultProvider, models: [defaultModel], defaultModel });
  }
  return {
    defaultProvider,
    defaultModel,
    providers,
    ...(input?.scoped === true ? { scoped: true } : {}),
  };
}

export function providerModels(options: ModelOptions, provider: string): string[] {
  return options.providers.find((option) => option.provider === provider)?.models ?? [];
}

export function modelContextForSelection(
  options: ModelOptions,
  selection: ModelSelection,
): ModelContextMetadata | undefined {
  const provider = options.providers.find((option) => option.provider === selection.provider);
  if (!provider) return undefined;
  return {
    contextWindowTokens:
      provider.modelContexts?.[selection.model]?.contextWindowTokens ??
      provider.contextWindowTokens,
    outputReserveTokens:
      provider.modelContexts?.[selection.model]?.outputReserveTokens ??
      provider.outputReserveTokens,
    autoCompactBufferTokens:
      provider.modelContexts?.[selection.model]?.autoCompactBufferTokens ??
      provider.autoCompactBufferTokens,
    creditMultiplier: provider.modelContexts?.[selection.model]?.creditMultiplier,
    pricing: provider.modelContexts?.[selection.model]?.pricing,
    modalities: provider.modelContexts?.[selection.model]?.modalities,
  };
}

export function normalizeSelection(
  selection: Partial<ModelSelection>,
  options: ModelOptions,
): ModelSelection {
  const requestedProvider = selection.provider?.trim();
  const provider =
    requestedProvider && providerModels(options, requestedProvider).length > 0
      ? requestedProvider
      : options.defaultProvider;
  const models = providerModels(options, provider);
  const providerDefault = options.providers.find(
    (option) => option.provider === provider,
  )?.defaultModel;
  const requestedModel = selection.model?.trim();
  return {
    provider,
    model:
      requestedModel && models.includes(requestedModel)
        ? requestedModel
        : providerDefault || models[0] || options.defaultModel,
  };
}

function normalizeProviderOption(value: unknown): ModelProviderOption | undefined {
  const input = asRecord(value);
  const provider = stringValue(input?.provider);
  if (!provider) return undefined;
  const models = Array.isArray(input?.models) ? unique(input.models.map(stringValue)) : [];
  const defaultModel = stringValue(input?.defaultModel) ?? models[0] ?? 'gpt-4.1-mini';
  const label = stringValue(input?.label);
  const labels = asRecord(input?.modelLabels);
  const modelLabels = Object.fromEntries(
    models.flatMap((id) => {
      const name = stringValue(labels?.[id]);
      return name ? [[id, name]] : [];
    }),
  );
  return {
    provider,
    ...(label ? { label } : {}),
    ...(input?.source === 'TENANT' || input?.source === 'PLATFORM' || input?.source === 'DEPLOYMENT'
      ? { source: input.source }
      : {}),
    ...(input?.apiFormat === 'openai' || input?.apiFormat === 'anthropic'
      ? { apiFormat: input.apiFormat }
      : {}),
    models: models.length > 0 ? models : [defaultModel],
    ...(Object.keys(modelLabels).length ? { modelLabels } : {}),
    defaultModel,
    ...normalizeContextMetadata(input),
    modelContexts: normalizeModelContexts(input?.modelContexts),
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function normalizeContextMetadata(
  input: Record<string, unknown> | undefined,
): ModelContextMetadata {
  const out: ModelContextMetadata = {};
  const contextWindowTokens = numberValue(input?.contextWindowTokens);
  const outputReserveTokens = numberValue(input?.outputReserveTokens);
  const autoCompactBufferTokens = numberValue(input?.autoCompactBufferTokens);
  const creditMultiplier = numberValue(input?.creditMultiplier);
  const pricing = normalizePricingMetadata(asRecord(input?.pricing));
  const modalities = stringArray(input?.modalities);
  if (contextWindowTokens !== undefined) out.contextWindowTokens = contextWindowTokens;
  if (outputReserveTokens !== undefined) out.outputReserveTokens = outputReserveTokens;
  if (autoCompactBufferTokens !== undefined) out.autoCompactBufferTokens = autoCompactBufferTokens;
  if (creditMultiplier !== undefined) out.creditMultiplier = creditMultiplier;
  if (pricing !== undefined) out.pricing = pricing;
  if (modalities.length > 0) out.modalities = modalities;
  return out;
}

function normalizePricingMetadata(
  input: Record<string, unknown> | undefined,
): ModelPricingMetadata | undefined {
  if (!input) return undefined;
  const currency = stringValue(input.currency) ?? 'CNY';
  const matchedModel = stringValue(input.matchedModel);
  const tiers = Array.isArray(input.tiers)
    ? input.tiers
        .map((tier) => normalizePricingTier(asRecord(tier)))
        .filter((tier): tier is ModelPricingTier => Boolean(tier))
    : [];
  if (tiers.length > 0) {
    return {
      currency,
      ...(matchedModel ? { matchedModel } : {}),
      tiers,
    };
  }
  const rate = normalizePricingRate(input);
  return rate
    ? {
        currency,
        ...(matchedModel ? { matchedModel } : {}),
        ...rate,
      }
    : undefined;
}

function normalizePricingTier(
  input: Record<string, unknown> | undefined,
): ModelPricingTier | undefined {
  const rate = normalizePricingRate(input);
  if (!rate) return undefined;
  const maxInputTokens = numberValue(input?.maxInputTokens);
  return {
    ...rate,
    ...(maxInputTokens !== undefined ? { maxInputTokens } : {}),
  };
}

function normalizePricingRate(
  input: Record<string, unknown> | undefined,
): ModelPricingRate | undefined {
  const inputMissPerMillion = nonNegativeNumber(input?.inputMissPerMillion);
  const inputHitPerMillion = nonNegativeNumber(input?.inputHitPerMillion);
  const outputPerMillion = nonNegativeNumber(input?.outputPerMillion);
  if (
    inputMissPerMillion === undefined ||
    inputHitPerMillion === undefined ||
    outputPerMillion === undefined
  ) {
    return undefined;
  }
  return { inputMissPerMillion, inputHitPerMillion, outputPerMillion };
}

function normalizeModelContexts(value: unknown): Record<string, ModelContextMetadata> | undefined {
  const input = asRecord(value);
  if (!input) return undefined;
  const out: Record<string, ModelContextMetadata> = {};
  for (const [model, metadata] of Object.entries(input)) {
    const normalized = normalizeContextMetadata(asRecord(metadata));
    if (
      normalized.contextWindowTokens !== undefined ||
      normalized.outputReserveTokens !== undefined ||
      normalized.autoCompactBufferTokens !== undefined ||
      normalized.creditMultiplier !== undefined ||
      normalized.pricing !== undefined ||
      normalized.modalities !== undefined
    ) {
      out[model] = normalized;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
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
