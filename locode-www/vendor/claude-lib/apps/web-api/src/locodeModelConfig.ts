import { tenantModelPresets } from '@shenbi/schema';
import type { ModelOptionsResponse } from './modelOptions.js';

export class LocodeModelConfigError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Source = 'TENANT' | 'PLATFORM';
type ApiFormat = 'openai' | 'anthropic';

export interface LocodeModelConnection {
  source: Source;
  provider: string;
  baseURL: string;
  apiFormat: ApiFormat;
  model: string;
  models: string[];
  apiKey: string | undefined;
}

interface BridgeRequest {
  endpoint: string;
  bridgeToken: string | undefined;
  headers: Headers;
  signal: AbortSignal;
}

interface CatalogRow {
  source: Source;
  provider: string;
  baseUrl: string;
  apiFormat: ApiFormat;
  defaultModel?: string;
  models?: string[];
  modelLabels?: Record<string, string>;
  managed?: boolean;
  defaultConfig?: boolean;
}

export async function requestLocodeLlmBridge<T>(
  input: BridgeRequest,
  url: URL,
  body?: object,
): Promise<T> {
  if (!input.bridgeToken) {
    throw new LocodeModelConfigError(
      'LLM_BRIDGE_NOT_CONFIGURED',
      'The Locode model bridge is not configured.',
    );
  }
  const headers = new Headers(input.headers);
  headers.set('X-Locode-Llm-Bridge', input.bridgeToken);
  if (body) headers.set('Content-Type', 'application/json');
  let response: Response;
  let payload: { code?: unknown; data?: T; message?: unknown };
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.any([input.signal, AbortSignal.timeout(10_000)]),
      redirect: 'error',
    });
    payload = await response.json();
  } catch {
    throw new LocodeModelConfigError(
      'LLM_BRIDGE_UNAVAILABLE',
      'The Locode model configuration could not be loaded.',
    );
  }
  const code = Number(payload?.code);
  const details = payload?.data as { object?: { code?: unknown }; code?: unknown } | undefined;
  const reason = details?.object?.code ?? details?.code;
  if (reason === 'LLM_PROVIDER_UNAVAILABLE') {
    throw new LocodeModelConfigError(
      reason,
      'The selected provider is unavailable. Choose another model.',
    );
  }
  if (code === 712 && (!reason || reason === 'LLM_SERVICE_UNCONFIGURED')) {
    throw new LocodeModelConfigError(
      'LLM_SERVICE_UNCONFIGURED',
      'No usable tenant or platform model configuration is available.',
    );
  }
  if (response.status === 401 || response.status === 403 || code === 401 || code === 403) {
    throw new LocodeModelConfigError(
      'LLM_CONFIG_FORBIDDEN',
      'Model configuration is unavailable for this session.',
    );
  }
  if (reason === 'LLM_DISCOVERY_KEY_ENDPOINT_CHANGED') {
    throw new LocodeModelConfigError(
      reason,
      'The service address or format changed. Enter the key again.',
    );
  }
  if (!response.ok || code !== 0 || !payload.data) {
    throw new LocodeModelConfigError(
      'LLM_BRIDGE_UNAVAILABLE',
      'The Locode model configuration could not be loaded.',
    );
  }
  return payload.data;
}

const presetOrigins = tenantModelPresets.map(({ baseUrl }) => new URL(baseUrl).origin);

export function assertModelOrigin(
  baseUrl: string,
  requireAllowlist: boolean,
  extraOrigins: string | undefined,
): URL {
  const url = URL.parse(baseUrl);
  const approved = [
    ...presetOrigins,
    ...(extraOrigins?.split(',').map((origin) => origin.trim()) ?? []),
  ];
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    (requireAllowlist && !approved.includes(url.origin))
  ) {
    throw new LocodeModelConfigError(
      'LLM_UPSTREAM_NOT_ALLOWED',
      'The model service address is not allowed by the Agent server.',
    );
  }
  return url;
}

function validateRow(row: CatalogRow | null | undefined): row is CatalogRow {
  return Boolean(
    row &&
    (row.source === 'TENANT' || (row.source === 'PLATFORM' && row.managed !== true)) &&
    typeof row.provider === 'string' &&
    typeof row.baseUrl === 'string' &&
    (row.apiFormat === 'openai' || row.apiFormat === 'anthropic'),
  );
}

function rowModels(row: CatalogRow): string[] {
  const models = Array.isArray(row.models)
    ? row.models.filter((model): model is string => typeof model === 'string' && Boolean(model))
    : [];
  return [
    ...new Set(
      typeof row.defaultModel === 'string' && row.defaultModel
        ? [row.defaultModel, ...models]
        : models,
    ),
  ];
}

/** Use the metadata-only Java endpoint after normal application admission resolves its tenant. */
export async function loadRuntimeModelOptions(input: {
  endpoint: string;
  topUnit: string;
  headers: Headers;
  signal: AbortSignal;
  tenantOrigins?: string | undefined;
}): Promise<ModelOptionsResponse> {
  const url = new URL(input.endpoint);
  url.searchParams.set('topUnit', input.topUnit);
  const response = await fetch(url, {
    headers: input.headers,
    redirect: 'error',
    signal: AbortSignal.any([input.signal, AbortSignal.timeout(10_000)]),
  });
  const payload = await response.json() as { code?: number; data?: CatalogRow };
  if (!response.ok || payload.code !== 0 || !validateRow(payload.data)) {
    throw new LocodeModelConfigError('LLM_CONFIG_UNAVAILABLE', 'Application model options are unavailable.');
  }
  const config = payload.data;
  assertModelOrigin(config.baseUrl, config.source === 'TENANT' || config.managed === true, input.tenantOrigins);
  const models = rowModels(config);
  const defaultModel = models[0];
  if (!defaultModel) throw new LocodeModelConfigError('LLM_CONFIG_INVALID', 'Application model options are empty.');
  return {
    defaultProvider: config.provider,
    defaultModel,
    providers: [{ provider: config.provider, apiFormat: config.apiFormat, models, defaultModel }],
  };
}

function selectedProvider(selection: string | undefined) {
  if (!selection) return undefined;
  const parsed = /^(tenant|deployment):([A-Za-z0-9][A-Za-z0-9._-]{0,63})$/.exec(selection);
  if (!parsed) {
    if (!selection.includes(':')) return undefined;
    throw new LocodeModelConfigError(
      'LLM_PROVIDER_UNAVAILABLE',
      'The selected provider is unavailable. Choose another model.',
    );
  }
  return { source: parsed[1]!.toUpperCase(), provider: parsed[2]! };
}

export async function resolveLocodeModelConnection(
  input: BridgeRequest & {
    applicationId: string;
    tenantOrigins: string | undefined;
    requestedModel: string | undefined;
    selectedProvider?: string | undefined;
    runtime: boolean;
  },
): Promise<LocodeModelConnection> {
  const url = new URL(input.endpoint);
  url.searchParams.set('applicationId', input.applicationId);
  if (input.runtime) url.searchParams.set('runtime', 'true');
  const selection = input.runtime ? undefined : selectedProvider(input.selectedProvider);
  if (selection) {
    url.searchParams.set('source', selection.source);
    url.searchParams.set('provider', selection.provider);
  }
  const { config, apiKey } = await requestLocodeLlmBridge<{ config: CatalogRow; apiKey?: unknown }>(
    input,
    url,
  );
  if (!validateRow(config)) {
    throw new LocodeModelConfigError(
      'LLM_CONFIG_INVALID',
      'The resolved model configuration is invalid.',
    );
  }
  if (selection) {
    const source = config.source === 'PLATFORM' ? 'DEPLOYMENT' : config.source;
    if (source !== selection.source || config.provider !== selection.provider) {
      throw new LocodeModelConfigError(
        'LLM_PROVIDER_UNAVAILABLE',
        'The selected provider is unavailable. Choose another model.',
      );
    }
  }
  assertModelOrigin(config.baseUrl, config.source === 'TENANT', input.tenantOrigins);
  const models = rowModels(config);
  if (selection && (!input.requestedModel || !models.includes(input.requestedModel))) {
    throw new LocodeModelConfigError(
      'LLM_MODEL_UNAVAILABLE',
      'The selected model is unavailable. Choose another model.',
    );
  }
  if (
    input.runtime &&
    input.selectedProvider &&
    (input.selectedProvider !== config.provider ||
      !input.requestedModel ||
      !models.includes(input.requestedModel))
  ) {
    throw new LocodeModelConfigError(
      'LLM_MODEL_UNAVAILABLE',
      'Application model settings changed. Refresh the model selection.',
    );
  }
  const model =
    input.requestedModel && models.includes(input.requestedModel)
      ? input.requestedModel
      : models[0] || input.requestedModel;
  if (!model) {
    throw new LocodeModelConfigError(
      'LLM_CONFIG_INVALID',
      'The resolved model configuration has no default model.',
    );
  }
  return {
    source: config.source,
    provider: config.provider,
    baseURL: config.baseUrl,
    apiFormat: config.apiFormat,
    model,
    models: [...new Set([model, ...models])],
    apiKey: typeof apiKey === 'string' ? apiKey : undefined,
  };
}

export async function loadApplicationModelCatalog(
  input: BridgeRequest & {
    applicationId: string;
    tenantOrigins: string | undefined;
  },
) {
  const url = new URL(input.endpoint);
  url.searchParams.set('applicationId', input.applicationId);
  const data = await requestLocodeLlmBridge<{
    tenant?: CatalogRow[];
    platform?: CatalogRow;
  }>(input, url);
  const tenants = Array.isArray(data.tenant)
    ? data.tenant.filter((row) => validateRow(row) && row.source === 'TENANT')
    : [];
  const platform =
    validateRow(data.platform) && data.platform.source === 'PLATFORM' ? data.platform : undefined;
  const tenantDefault = tenants.find((row) => row.defaultConfig);
  const defaultRow = tenantDefault ?? platform;
  const rows = platform ? [...tenants, platform] : tenants;
  const providers = rows.flatMap((row) => {
    const models = rowModels(row);
    if (!models.length) return [];
    try {
      assertModelOrigin(row.baseUrl, row.source === 'TENANT', input.tenantOrigins);
    } catch {
      return [];
    }
    const label =
      tenantModelPresets.find((preset) => preset.provider === row.provider)?.label ?? row.provider;
    const source = row.source === 'PLATFORM' ? 'DEPLOYMENT' : 'TENANT';
    const modelLabels = Object.fromEntries(
      models.flatMap((id) => {
        const name = row.modelLabels?.[id];
        return typeof name === 'string' && name.trim() ? [[id, name]] : [];
      }),
    );
    return [
      {
        provider: `${source.toLowerCase()}:${row.provider}`,
        upstreamProvider: row.provider,
        label,
        source,
        apiFormat: row.apiFormat,
        models,
        ...(Object.keys(modelLabels).length ? { modelLabels } : {}),
        defaultModel: models[0]!,
        isDefault: row === defaultRow,
      },
    ];
  });
  if (!providers.length) {
    throw new LocodeModelConfigError(
      'LLM_SERVICE_UNCONFIGURED',
      'No usable tenant or platform model configuration is available.',
    );
  }
  const defaultProvider = providers.find((provider) => provider.isDefault);
  return {
    providers,
    defaultProvider: defaultProvider?.provider ?? '',
    defaultModel: defaultProvider?.defaultModel ?? '',
  };
}
