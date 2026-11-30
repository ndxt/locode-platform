import { isRecord } from './utils.js';
import { validateProjectGeneration, validateProjectGenerations } from './projectGeneration.js';
import { isGatewayBinaryResponse, readGatewayBinaryResponse } from './gatewayBinaryResponse.js';
import { ResponseByteLimitError } from './boundedResponse.js';
import type { LocodeGatewayFile } from './types.js';
import {
  createLocodeDebugLogger,
  summarizeForLog,
  type LocodeDebugLogger,
  type LocodeDebugLoggerOptions,
} from './debugLog.js';

export interface LocodeBackendClientOptions {
  baseUrl?: string;
  apiPrefix?: string;
  auth?: LocodeAuthCredential;
  /** @deprecated Use auth: { kind: 'session', token } instead. */
  authToken?: string;
  fetchImpl?: typeof fetch;
  credentials?: RequestCredentials;
  debug?: LocodeDebugLoggerOptions;
  /** Bounds transport and response-body waits; never authorizes a write retry. */
  requestTimeoutMs?: number;
  signal?: AbortSignal;
}

export type LocodeAuthKind = 'session' | 'bearer';

export interface LocodeAuthCredential {
  kind: LocodeAuthKind;
  token: string;
}

export interface LocodeRequestOptions {
  /** Native Gateway executions may deliver bounded file bytes; ordinary service calls use JSON/text. */
  responseFormat?: 'gateway';
  /** Original reviewed project epoch; supplying it never performs a baseline read. */
  expectedGeneration?: string;
  /** Frozen epochs of every project affected by a shared resource write. */
  expectedGenerations?: Record<string, string>;
  /** Reserved resource scope, kept separate from business query/body. */
  resourceScope?: { applicationId: string; kind: 'node' | 'resource' | 'legacy' };
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function resolveLocodeFetch(fetchImpl?: typeof fetch): typeof fetch {
  if (fetchImpl) return fetchImpl;
  const globalFetch = globalThis.fetch;
  if (typeof globalFetch !== 'function') {
    throw new Error('fetch is not available in this runtime.');
  }
  return globalFetch.bind(globalThis) as typeof fetch;
}

export class LocodeBackendError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly payload?: unknown,
    readonly businessCode?: number,
    readonly failureKind: 'http' | 'business' | 'protocol' = 'http',
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'LocodeBackendError';
  }
}

export interface LocodeBackendResponse<T> {
  status: number;
  businessCode?: number;
  data: T;
  payload: unknown;
  file?: LocodeGatewayFile;
}

export class LocodeBackendClient {
  private readonly fetchImpl: typeof fetch;
  private readonly logger: LocodeDebugLogger;
  private readonly auth: LocodeAuthCredential | undefined;

  constructor(private readonly options: LocodeBackendClientOptions = {}) {
    this.fetchImpl = resolveLocodeFetch(options.fetchImpl);
    this.logger = createLocodeDebugLogger(options.debug);
    this.auth = resolveLocodeAuthCredential(options);
  }

  get requestSignal(): AbortSignal | undefined {
    return this.options.signal;
  }

  withRequestSignal(signal: AbortSignal): LocodeBackendClient {
    return new LocodeBackendClient({
      ...this.options,
      signal: this.options.signal ? AbortSignal.any([this.options.signal, signal]) : signal,
    });
  }

  async request<T>(path: string, options: LocodeRequestOptions = {}): Promise<T> {
    return (await this.requestWithResponse<T>(path, options)).data;
  }

  async requestWithResponse<T>(
    path: string,
    options: LocodeRequestOptions = {},
  ): Promise<LocodeBackendResponse<T>> {
    const timeoutMs = options.timeoutMs ?? this.options.requestTimeoutMs ?? 120_000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1)
      throw new Error('Locode request timeout must be a positive integer.');
    const controller = new AbortController();
    const signals = [controller.signal, this.options.signal, options.signal].filter(
      (signal): signal is AbortSignal => signal !== undefined,
    );
    const signal = AbortSignal.any(signals);
    signal.throwIfAborted();
    const method = (options.method ?? 'GET').toUpperCase();
    const url = new URL(this.resolvePath(path));
    appendQuery(url, options.query);

    const headers = new Headers({
      Accept: options.responseFormat === 'gateway' ? '*/*' : 'application/json',
    });
    if (options.expectedGeneration !== undefined) {
      headers.set('X-Project-Generation', validateProjectGeneration(options.expectedGeneration));
    }
    if (options.expectedGenerations !== undefined) {
      headers.set(
        'X-Project-Generations',
        JSON.stringify(validateProjectGenerations(options.expectedGenerations)),
      );
    }
    if (this.auth?.kind === 'session') {
      headers.set('x-auth-token', this.auth.token);
    } else if (this.auth?.kind === 'bearer') {
      headers.set('Authorization', `Bearer ${this.auth.token}`);
    }
    if (options.resourceScope) {
      headers.set('X-Locode-Application-Id', options.resourceScope.applicationId);
      headers.set('X-Locode-Reference-Kind', options.resourceScope.kind);
    }
    if (options.body !== undefined && method !== 'GET') {
      headers.set('Content-Type', 'application/json');
    }

    const startedAt = Date.now();
    this.logger.log('request:start', {
      method,
      url: redactUrl(url),
      ...(options.query ? { query: summarizeForLog(options.query) } : {}),
      ...(options.body !== undefined ? { body: summarizeForLog(options.body) } : {}),
    });
    const timer = setTimeout(
      () => controller.abort(new DOMException('Locode request timed out.', 'TimeoutError')),
      timeoutMs,
    );
    try {
      const response = await abortableRequest(
        () =>
          this.fetchImpl(url, {
            method,
            headers,
            signal,
            ...(this.options.credentials ? { credentials: this.options.credentials } : {}),
            ...(options.body !== undefined && method !== 'GET'
              ? { body: JSON.stringify(options.body) }
              : {}),
          }),
        signal,
      );
      let payload: unknown;
      let file: LocodeGatewayFile | undefined;
      try {
        if (options.responseFormat === 'gateway' && isGatewayBinaryResponse(response)) {
          ({ payload, file } = await abortableRequest(
            () =>
              readGatewayBinaryResponse(
                response,
                signal,
                (value) =>
                  isRecord(value) && hasOwnCode(value) && normalizeResponseCode(value.code) !== 0,
              ),
            signal,
          ));
        } else payload = await abortableRequest(() => readResponsePayload(response), signal);
      } catch (error) {
        if (error instanceof ResponseByteLimitError)
          throw new LocodeBackendError(
            'Gateway binary response exceeds 1048576 raw bytes. Execution may have completed; do not retry it.',
            response.status,
            {
              code: 'GATEWAY_RESPONSE_TOO_LARGE',
              maxBytes: error.maxBytes,
              receivedBytesAtLeast: error.receivedBytesAtLeast,
              ...(error.declaredByteLength !== undefined
                ? { declaredByteLength: error.declaredByteLength }
                : {}),
            },
            undefined,
            response.ok ? 'protocol' : 'http',
          );
        throw error;
      }
      signal.throwIfAborted();
      this.logger.log('request:done', {
        method,
        url: redactUrl(url),
        status: response.status,
        durationMs: Date.now() - startedAt,
        payload: summarizeForLog(payload),
        ...(file
          ? {
              file: {
                fileName: file.fileName,
                mimeType: file.mimeType,
                byteLength: file.byteLength,
                sha256: file.sha256,
              },
            }
          : {}),
      });
      if (!response.ok) {
        throw new LocodeBackendError(
          extractErrorMessage(payload, response.status),
          response.status,
          payload,
          isRecord(payload) ? normalizeResponseCode(payload.code) : undefined,
          'http',
          retryAfterDelay(response.headers.get('retry-after')),
        );
      }
      const data = unwrapResponseBody(payload, response.status) as T;
      const businessCode =
        isRecord(payload) && hasOwnCode(payload) ? normalizeResponseCode(payload.code) : undefined;
      return {
        status: response.status,
        ...(businessCode !== undefined ? { businessCode } : {}),
        data,
        payload,
        ...(file ? { file } : {}),
      };
    } catch (error) {
      this.logger.log('request:error', {
        method,
        url: redactUrl(url),
        durationMs: Date.now() - startedAt,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private resolvePath(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const baseUrl = this.options.baseUrl?.trim() || 'http://127.0.0.1';
    const apiPrefix = this.options.apiPrefix?.trim() || '/locode2/api';
    if (path.startsWith('/apis/') || path.startsWith('/locode/') || path.startsWith('/locode2/')) {
      return new URL(path, baseUrl).toString();
    }
    return new URL(`${apiPrefix}${path.startsWith('/') ? path : `/${path}`}`, baseUrl).toString();
  }
}

/** Also releases callers of host transports which do not settle promptly on abort. */
function abortableRequest<T>(request: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      signal.throwIfAborted();
      request()
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', onAbort));
    } catch (error) {
      signal.removeEventListener('abort', onAbort);
      reject(error);
    }
  });
}

function retryAfterDelay(value: string | null): number | undefined {
  if (!value?.trim()) return undefined;
  if (/^\d+(\.\d+)?$/.test(value.trim())) {
    const delay = Number(value) * 1000;
    return Number.isFinite(delay) ? delay : undefined;
  }
  if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /i.test(value.trim())) return undefined;
  const deadline = Date.parse(value);
  return Number.isFinite(deadline) ? Math.max(0, deadline - Date.now()) : undefined;
}

export function resolveLocodeAuthCredential(
  options: Pick<LocodeBackendClientOptions, 'auth' | 'authToken'>,
): LocodeAuthCredential | undefined {
  const legacyToken = options.authToken?.trim();
  const explicitToken = options.auth?.token?.trim();
  const explicitKind = options.auth?.kind;
  if (
    options.auth &&
    (!explicitToken || (explicitKind !== 'session' && explicitKind !== 'bearer'))
  ) {
    throw new Error('Locode auth credential is invalid.');
  }
  if (
    legacyToken &&
    explicitToken &&
    (explicitKind !== 'session' || legacyToken !== explicitToken)
  ) {
    throw new Error('Locode auth and deprecated authToken conflict.');
  }
  if (explicitToken && explicitKind) {
    return { kind: explicitKind, token: explicitToken };
  }
  return legacyToken ? { kind: 'session', token: legacyToken } : undefined;
}

export function resolveLocodeAuthFromEnv(
  env: Record<string, string | undefined>,
): LocodeAuthCredential | undefined {
  const token = env.LOCODE_AUTH_TOKEN?.trim();
  const rawMode = env.LOCODE_AUTH_MODE?.trim().toLowerCase();
  if (rawMode && rawMode !== 'session' && rawMode !== 'bearer') {
    throw new Error('LOCODE_AUTH_MODE must be session or bearer.');
  }
  if (!token) return undefined;
  return { kind: rawMode === 'bearer' ? 'bearer' : 'session', token };
}

function redactUrl(url: URL): string {
  const redacted = new URL(url.toString());
  for (const key of ['token', 'accessToken', 'authToken', 'x-auth-token']) {
    if (redacted.searchParams.has(key)) redacted.searchParams.set(key, '<redacted>');
  }
  return redacted.toString();
}

function appendQuery(url: URL, query?: Record<string, unknown>): void {
  if (!query) return;
  for (const [key, rawValue] of Object.entries(query)) {
    if (rawValue === undefined || rawValue === null || rawValue === '') continue;
    if (Array.isArray(rawValue)) {
      for (const value of rawValue) url.searchParams.append(key, String(value));
      continue;
    }
    url.searchParams.set(key, String(rawValue));
  }
}

async function readResponsePayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function hasOwnCode(payload: Record<string, unknown>): boolean {
  return Object.prototype.hasOwnProperty.call(payload, 'code');
}

function normalizeResponseCode(code: unknown): number | undefined {
  if (typeof code === 'number' && Number.isFinite(code)) return code;
  if (typeof code === 'string' && code.trim()) {
    const parsed = Number(code);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function unwrapResponseBody(payload: unknown, httpStatus: number): unknown {
  if (!isRecord(payload) || !hasOwnCode(payload)) return payload;
  const code = normalizeResponseCode(payload.code);
  if (code !== 0) {
    throw new LocodeBackendError(
      extractErrorMessage(payload, code),
      httpStatus,
      payload,
      code,
      code === undefined ? 'protocol' : 'business',
    );
  }
  return payload.data;
}

function extractErrorMessage(payload: unknown, fallbackStatus?: number): string {
  if (isRecord(payload)) {
    const data = isRecord(payload.data) ? payload.data : undefined;
    if (typeof data?.originMessage === 'string' && data.originMessage.trim()) {
      return data.originMessage.trim();
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof payload.message === 'string' && payload.message.trim()) {
      return payload.message.trim();
    }
    if (typeof payload.error === 'string' && payload.error.trim()) {
      if (typeof payload.error_description === 'string' && payload.error_description.trim()) {
        return payload.error_description.trim();
      }
      return payload.error.trim();
    }
  }
  return fallbackStatus ? `后台接口调用失败：${fallbackStatus}` : '后台接口调用失败';
}
