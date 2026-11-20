import {
  createStructuredModelError,
  type ModelAdapter,
  type ModelStreamEvent,
} from '@local/claude-code-agent-runtime/browser';
import { createProxyModelAdapter, type ProxyModelAdapterOptions } from './proxyModel.js';

/** Browser agent calls the Node sidecar on port 3100, which proxies to the LLM. */
export const LLM_ROUTE_VIA_3100 = 'via-3100' as const;
/** Future local/desktop proxy. Keys stay in that process; this slice does not open it. */
export const LLM_ROUTE_DIRECT = 'direct' as const;

export const DIRECT_LLM_PROVIDER_NOT_READY = 'DIRECT_LLM_PROVIDER_NOT_READY';
export const PERSONAL_LLM_KEY_REJECTED = 'PERSONAL_LLM_KEY_REJECTED';
export const PERSONAL_DIRECT_CONFIG_INVALID = 'PERSONAL_DIRECT_CONFIG_INVALID';

const SECRET_FIELDS = new Set(['apiKey', 'api_key', 'token', 'secret', 'password', 'credential']);

/**
 * Loopback origin of a future desktop proxy. Provider keys are not part of this object.
 * An absent value keeps the current 3100 path.
 */
export interface PersonalDirectLlmConfig {
  proxyOrigin: string;
}

export interface PersonalModelTransport {
  baseUrl: string;
  endpoint: string;
  provider: string;
  apiFormat: 'openai' | 'anthropic';
  model: string;
  fetch: typeof fetch;
}

export function createPersonalModelAdapter(
  transport: PersonalModelTransport | null,
  options: ProxyModelAdapterOptions = {},
): ModelAdapter {
  if (!transport) {
    return {
      async *stream() {
        yield {
          type: 'error',
          error: createStructuredModelError({
            code: 'PERSONAL_MODEL_UNAVAILABLE',
            message: 'Unlock personal model settings or select an available model.',
            source: 'transport',
            retryable: false,
          }),
        };
      },
    };
  }
  return createProxyModelAdapter({
    ...options,
    endpoint: transport.endpoint,
    provider: transport.provider,
    apiFormat: transport.apiFormat,
    model: transport.model,
    fetchImpl: transport.fetch,
  });
}

export interface LlmRouteInput {
  personalDirect?: PersonalDirectLlmConfig | null;
}

export type LlmRoute = typeof LLM_ROUTE_VIA_3100 | typeof LLM_ROUTE_DIRECT;

export interface LlmRouteDecision {
  route: LlmRoute;
  reason: 'personal-direct' | 'via-3100-default';
}

export class LlmRouteError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'LlmRouteError';
    this.code = code;
  }
}

export interface LlmProvider {
  readonly route: LlmRoute;
  createModelAdapter(options?: ProxyModelAdapterOptions): ModelAdapter;
}

/** Personal direct, when present and valid, wins. Otherwise the call stays on 3100. */
export function selectLlmRoute(input: LlmRouteInput = {}): LlmRouteDecision {
  if (input.personalDirect == null) {
    return { route: LLM_ROUTE_VIA_3100, reason: 'via-3100-default' };
  }
  assertNoPersonalSecret(input.personalDirect);
  if (!isLoopbackProxyOrigin(input.personalDirect.proxyOrigin)) {
    throw new LlmRouteError(PERSONAL_DIRECT_CONFIG_INVALID);
  }
  return { route: LLM_ROUTE_DIRECT, reason: 'personal-direct' };
}

export function createLlmProvider(input: LlmRouteInput = {}): LlmProvider {
  const decision = selectLlmRoute(input);
  if (decision.route === LLM_ROUTE_DIRECT && input.personalDirect) {
    return createDirectLlmProvider(input.personalDirect);
  }
  return createVia3100Provider();
}

/** Current production path: browser -> 3100 `/api/agent/model/stream` (or the given endpoint). */
export function createVia3100Provider(): LlmProvider {
  return {
    route: LLM_ROUTE_VIA_3100,
    createModelAdapter(options: ProxyModelAdapterOptions = {}) {
      return createProxyModelAdapter(options);
    },
  };
}

/**
 * Seam for a later desktop proxy. Streaming fails closed and does not call 3100 or a provider.
 */
export function createDirectLlmProvider(config: PersonalDirectLlmConfig): LlmProvider {
  assertNoPersonalSecret(config);
  if (!isLoopbackProxyOrigin(config.proxyOrigin)) {
    throw new LlmRouteError(PERSONAL_DIRECT_CONFIG_INVALID);
  }
  return {
    route: LLM_ROUTE_DIRECT,
    createModelAdapter(options: ProxyModelAdapterOptions = {}) {
      const projection = createProxyModelAdapter(options).contextProjection;
      return {
        ...(projection ? { contextProjection: projection } : {}),
        stream(): AsyncIterable<ModelStreamEvent> {
          return directUnavailable();
        },
      };
    },
  };
}

export function createAgentModelAdapter(
  options: ProxyModelAdapterOptions & LlmRouteInput = {},
): ModelAdapter {
  const { personalDirect, ...proxyOptions } = options;
  return createLlmProvider({ personalDirect }).createModelAdapter(proxyOptions);
}

/** Endpoint used when the route is Via3100. Direct mode does not fall back to this URL. */
export function resolveLlmStreamEndpoint(
  input: LlmRouteInput & { via3100Endpoint?: string } = {},
): string {
  const decision = selectLlmRoute(input);
  if (decision.route === LLM_ROUTE_DIRECT) {
    throw new LlmRouteError(DIRECT_LLM_PROVIDER_NOT_READY);
  }
  const endpoint = input.via3100Endpoint?.trim();
  return endpoint ? endpoint : '/api/model/stream';
}

function assertNoPersonalSecret(value: object): void {
  for (const key of Object.keys(value)) {
    if (SECRET_FIELDS.has(key)) {
      throw new LlmRouteError(PERSONAL_LLM_KEY_REJECTED);
    }
  }
}

export function isLoopbackProxyOrigin(value: string | undefined): boolean {
  const text = value?.trim();
  if (!text) return false;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  for (const key of url.searchParams.keys()) {
    if (SECRET_FIELDS.has(key)) return false;
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

async function* directUnavailable(): AsyncIterable<ModelStreamEvent> {
  yield {
    type: 'error',
    error: createStructuredModelError({
      code: DIRECT_LLM_PROVIDER_NOT_READY,
      message:
        'Direct LLM transport is not implemented. This request was not sent to the platform agent proxy.',
      source: 'transport',
      retryable: false,
      details: { code: DIRECT_LLM_PROVIDER_NOT_READY },
    }),
  };
}
