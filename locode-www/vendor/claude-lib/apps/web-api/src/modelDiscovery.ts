import {
  assertModelOrigin,
  LocodeModelConfigError,
  requestLocodeLlmBridge,
} from './locodeModelConfig.js';

export interface DiscoveredModel {
  id: string;
  name?: string;
}

const CATALOG_BYTES = 4 * 1024 * 1024;
const MAX_MODELS = 2000;
const MAX_PAGES = 20;

interface TenantModelRequest {
  endpoint: string;
  bridgeToken: string | undefined;
  tenantOrigins: string | undefined;
  headers: Headers;
  signal: AbortSignal;
  body: unknown;
}

function discoveryError(code: string, message: string): LocodeModelConfigError {
  return new LocodeModelConfigError(`LLM_DISCOVERY_${code}`, message);
}

function catalogRequest(value: unknown, maxKeyLength = 200) {
  if (!value || typeof value !== 'object') {
    throw discoveryError('INVALID', 'Enter the service address and API format first.');
  }
  const { provider, baseUrl, apiFormat, credential, apiKey } = value as Record<string, unknown>;
  if (
    typeof provider !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(provider) ||
    typeof baseUrl !== 'string' ||
    baseUrl.length > 512 ||
    (apiFormat !== 'openai' && apiFormat !== 'anthropic') ||
    (credential !== 'draft' && credential !== 'stored' && credential !== 'none') ||
    (credential === 'draft'
      ? typeof apiKey !== 'string' || apiKey.length > maxKeyLength || !/^[\x21-\x7E]+$/.test(apiKey)
      : apiKey !== undefined)
  ) {
    throw discoveryError('INVALID', 'Enter a valid provider, service address and API key.');
  }
  return {
    provider,
    baseUrl,
    apiFormat: apiFormat as 'openai' | 'anthropic',
    credential,
    apiKey: typeof apiKey === 'string' ? apiKey : undefined,
  };
}

async function authorizedModelTarget(input: TenantModelRequest) {
  const draft = catalogRequest(input.body);
  const url = assertModelOrigin(draft.baseUrl, true, input.tenantOrigins);
  const auth = await requestLocodeLlmBridge<{ apiKey?: string }>(input, new URL(input.endpoint), {
    provider: draft.provider,
    baseUrl: draft.baseUrl,
    apiFormat: draft.apiFormat,
    useStoredKey: draft.credential === 'stored',
  });
  const key = draft.credential === 'stored' ? auth.apiKey : draft.apiKey;
  return modelTarget(url, draft.apiFormat === 'anthropic', key);
}

function modelTarget(url: URL, anthropic: boolean, key?: string) {
  const headers = new Headers({ Accept: 'application/json' });
  if (anthropic) {
    headers.set('anthropic-version', '2023-06-01');
    if (key) headers.set('x-api-key', key);
  } else if (key) {
    headers.set('Authorization', `Bearer ${key}`);
  }
  return { url, headers, anthropic };
}

export function parsePersonalModelTarget(value: unknown, tenantOrigins: string | undefined) {
  const body = value as { apiKey?: unknown } | null;
  const draft = catalogRequest(
    { ...body, credential: body?.apiKey === undefined ? 'none' : 'draft' },
    512,
  );
  const url = assertModelOrigin(draft.baseUrl, true, tenantOrigins);
  if (url.protocol !== 'https:' || url.pathname.includes('%') || url.pathname.includes('//')) {
    throw new LocodeModelConfigError(
      'LLM_UPSTREAM_NOT_ALLOWED',
      'Use an approved HTTPS model service address.',
    );
  }
  return {
    provider: draft.provider,
    baseURL: url.href.replace(/\/+$/, ''),
    apiFormat: draft.apiFormat,
    apiKey: draft.apiKey,
    target: modelTarget(url, draft.apiFormat === 'anthropic', draft.apiKey),
  };
}

export async function discoverTenantModels(
  input: TenantModelRequest,
): Promise<{ models: DiscoveredModel[]; truncated: boolean }> {
  return discoverModels(await authorizedModelTarget(input), input.signal);
}

export async function discoverModels(
  { url, headers, anthropic }: ReturnType<typeof modelTarget>,
  requestSignal: AbortSignal,
): Promise<{ models: DiscoveredModel[]; truncated: boolean }> {
  const prefix = url.pathname.replace(/\/+$/, '');
  if (anthropic) {
    url.pathname = `${prefix.replace(/\/v1$/, '')}/v1/models`;
    url.searchParams.set('limit', '100');
  } else if (url.origin === 'https://api.modelarts-maas.com' && prefix === '/openai/v1') {
    url.pathname = '/v2/models';
  } else {
    url.pathname = `${prefix}/models`;
  }
  const timeout = AbortSignal.timeout(12_000);
  const signal = AbortSignal.any([requestSignal, timeout]);
  const models = new Map<string, DiscoveredModel>();
  let remainingBytes = CATALOG_BYTES;
  let truncated = false;
  const cursors = new Set<string>();
  for (let page = 0; page < MAX_PAGES; page++) {
    let response;
    let catalog;
    try {
      response = await fetch(url, { headers, redirect: 'error', signal });
      if (!response.ok) {
        await response.body?.cancel();
        if ([401, 403].includes(response.status))
          throw discoveryError('AUTH', 'The provider rejected the API key.');
        if ([404, 405, 501].includes(response.status))
          throw discoveryError(
            'UNSUPPORTED',
            'The provider has no compatible model list. Add models manually.',
          );
        if (response.status === 429)
          throw discoveryError('RATE_LIMIT', 'The provider is limiting requests. Try again later.');
        throw discoveryError('UNREACHABLE', `The provider returned HTTP ${response.status}.`);
      }
      const result = await readModelJson(response, remainingBytes);
      remainingBytes -= result.size;
      catalog = result.data as { data?: unknown[]; has_more?: unknown; last_id?: unknown };
      if (!Array.isArray(catalog?.data))
        throw discoveryError('FORMAT', 'The provider did not return a compatible model list.');
    } catch (error) {
      if (error instanceof LocodeModelConfigError) throw error;
      if (timeout.aborted) throw discoveryError('TIMEOUT', 'The provider did not respond in time.');
      throw discoveryError('UNREACHABLE', 'The provider could not be reached.');
    }
    for (const item of catalog.data) {
      if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string')
        continue;
      const id = item.id.trim();
      if (!id || id.length > 128 || /\p{Cc}/u.test(id) || models.has(id)) continue;
      if (models.size >= MAX_MODELS) {
        truncated = true;
        break;
      }
      const nameKey = anthropic ? 'display_name' : 'name';
      const rawName = (item as Record<string, unknown>)[nameKey];
      const name =
        typeof rawName === 'string'
          ? rawName
              .replace(/\p{Cc}+/gu, ' ')
              .trim()
              .slice(0, 160)
          : '';
      models.set(id, { id, ...(name ? { name } : {}) });
    }
    if (truncated || !anthropic || catalog.has_more !== true) break;
    if (page === MAX_PAGES - 1) {
      truncated = true;
      break;
    }
    const cursor = catalog.last_id;
    if (typeof cursor !== 'string' || !cursor || cursor.length > 160 || cursors.has(cursor)) {
      throw discoveryError('FORMAT', 'The provider returned invalid model pagination.');
    }
    cursors.add(cursor);
    url.searchParams.set('after_id', cursor);
  }
  return { models: [...models.values()], truncated };
}

export async function testTenantModel(input: TenantModelRequest): Promise<{ ok: true }> {
  const model = validateDiscoveryModel((input.body as { model?: unknown } | null)?.model);
  return testModel(await authorizedModelTarget(input), model, input.signal);
}

export function validateDiscoveryModel(model: unknown): string {
  if (typeof model !== 'string' || !model.trim() || model.length > 128 || /\p{Cc}/u.test(model))
    throw discoveryError('INVALID', 'Enter a valid model ID.');
  return model.trim();
}

export async function testModel(
  { url, headers, anthropic }: ReturnType<typeof modelTarget>,
  model: string,
  signal: AbortSignal,
): Promise<{ ok: true }> {
  const prefix = url.pathname.replace(/\/+$/, '');
  url.pathname = anthropic
    ? prefix.endsWith('/messages')
      ? prefix
      : `${prefix.replace(/\/v1$/, '')}/v1/messages`
    : `${prefix}/chat/completions`;
  headers.set('Content-Type', 'application/json');
  const tokenLimit =
    url.origin === 'https://api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
  const timeout = AbortSignal.timeout(20_000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.any([signal, timeout]),
      body: JSON.stringify({
        model: model.trim(),
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        [anthropic ? 'max_tokens' : tokenLimit]: 32,
        stream: false,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status))
        throw discoveryError('AUTH', 'The provider rejected the API key or model access.');
      if (response.status === 429)
        throw discoveryError('RATE_LIMIT', 'The provider is limiting requests. Try again later.');
      throw new LocodeModelConfigError('LLM_MODEL_CHECK_REJECTED', String(response.status));
    }
    const { data } = await readModelJson(response, 256 * 1024);
    const result = data as { content?: unknown; choices?: { message?: unknown }[] } | null;
    if (
      anthropic
        ? !Array.isArray(result?.content) || !result.content.length
        : !Array.isArray(result?.choices) || !result.choices[0]?.message
    ) {
      throw new LocodeModelConfigError('LLM_MODEL_CHECK_FORMAT', 'No chat response was returned.');
    }
    return { ok: true };
  } catch (error) {
    if (
      error instanceof LocodeModelConfigError &&
      ['LLM_DISCOVERY_FORMAT', 'LLM_DISCOVERY_TOO_LARGE'].includes(error.code)
    ) {
      throw new LocodeModelConfigError(
        'LLM_MODEL_CHECK_FORMAT',
        'No valid chat response was returned.',
      );
    }
    if (error instanceof LocodeModelConfigError) throw error;
    if (timeout.aborted) throw discoveryError('TIMEOUT', 'The provider did not respond in time.');
    throw discoveryError('UNREACHABLE', 'The provider could not be reached.');
  }
}

async function readModelJson(response: Response, budget: number) {
  const reader = response.body?.getReader();
  const oversized = () =>
    discoveryError('TOO_LARGE', 'The provider model list is too large. Add models manually.');
  if (Number(response.headers.get('content-length')) > budget) {
    await reader?.cancel();
    throw oversized();
  }
  const decoder = new TextDecoder();
  let raw = '';
  let size = 0;
  while (reader) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > budget) {
      await reader.cancel();
      throw oversized();
    }
    raw += decoder.decode(value, { stream: true });
  }
  try {
    return { data: JSON.parse(raw + decoder.decode()) as unknown, size };
  } catch {
    // Upstream content may include sensitive information. Only return a local error code.
  }
  throw discoveryError('FORMAT', 'The provider did not return a compatible model list.');
}
