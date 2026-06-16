import { isRecord } from './utils.js';

export interface LocodeBackendClientOptions {
  baseUrl?: string;
  apiPrefix?: string;
  authToken?: string;
  fetchImpl?: typeof fetch;
  credentials?: RequestCredentials;
}

export interface LocodeRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export class LocodeBackendError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly payload?: unknown,
  ) {
    super(message);
    this.name = 'LocodeBackendError';
  }
}

export class LocodeBackendClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: LocodeBackendClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async request<T>(path: string, options: LocodeRequestOptions = {}): Promise<T> {
    const method = (options.method ?? 'GET').toUpperCase();
    const url = new URL(this.resolvePath(path));
    appendQuery(url, options.query);

    const headers = new Headers({ Accept: 'application/json' });
    if (this.options.authToken?.trim()) headers.set('x-auth-token', this.options.authToken.trim());
    if (options.body !== undefined && method !== 'GET') {
      headers.set('Content-Type', 'application/json');
    }

    const response = await this.fetchImpl(url, {
      method,
      headers,
      ...(this.options.credentials ? { credentials: this.options.credentials } : {}),
      ...(options.body !== undefined && method !== 'GET'
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
    const payload = await readResponsePayload(response);
    if (!response.ok) {
      throw new LocodeBackendError(
        extractErrorMessage(payload, response.status),
        response.status,
        payload,
      );
    }
    return unwrapResponseBody(payload) as T;
  }

  private resolvePath(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const baseUrl = this.options.baseUrl?.trim() || 'http://127.0.0.1';
    const apiPrefix = this.options.apiPrefix?.trim() || '/apis/locode';
    if (path.startsWith('/apis/') || path.startsWith('/locode/')) {
      return new URL(path, baseUrl).toString();
    }
    return new URL(`${apiPrefix}${path.startsWith('/') ? path : `/${path}`}`, baseUrl).toString();
  }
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

function unwrapResponseBody(payload: unknown): unknown {
  if (!isRecord(payload) || !hasOwnCode(payload)) return payload;
  const code = normalizeResponseCode(payload.code);
  if (code !== 0) {
    throw new LocodeBackendError(extractErrorMessage(payload, code), code, payload);
  }
  return payload.data;
}

function extractErrorMessage(payload: unknown, fallbackStatus?: number): string {
  if (isRecord(payload)) {
    const data = isRecord(payload.data) ? payload.data : undefined;
    if (typeof data?.originMessage === 'string' && data.originMessage.trim()) {
      return data.originMessage.trim();
    }
    if (typeof payload.message === 'string' && payload.message.trim()) {
      return payload.message.trim();
    }
    if (typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error.trim();
    }
  }
  return fallbackStatus ? `后台接口调用失败：${fallbackStatus}` : '后台接口调用失败';
}
