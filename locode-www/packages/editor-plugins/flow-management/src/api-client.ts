const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const LOCODE_STORE_KEY = 'locode2_store';

function resolveLocodeApiPrefix(): string {
  const isProduction = window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
  return isProduction ? '/locode/shenbi/api/locode' : '/apis/locode';
}

function getLocodeStore(): Record<string, unknown> | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }

  const store = (window as unknown as Record<string, unknown>)[LOCODE_STORE_KEY];
  if (isRecord(store)) {
    return store as Record<string, unknown>;
  }

  try {
    const raw = window.localStorage.getItem(LOCODE_STORE_KEY) || '{}';
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function getAccessToken(): string | undefined {
  const store = getLocodeStore();
  if (store && typeof store.accessToken === 'string' && store.accessToken) {
    return store.accessToken;
  }
  return undefined;
}

function setAccessToken(token: string): void {
  try {
    const store = getLocodeStore();
    if (store) {
      (store as Record<string, unknown>).accessToken = token;
    }
  } catch {
    // ignore
  }
}

function clearLocodeAuthCache(): void {
  try {
    const store = getLocodeStore();
    if (store && 'accessToken' in store) {
      delete (store as Record<string, unknown>).accessToken;
    }
  } catch {
    // ignore
  }
}

function readHeaders(
  input: RequestInfo | URL,
  init?: RequestInit,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const existingHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  if (existingHeaders instanceof Headers) {
    existingHeaders.forEach((value, key) => {
      headers[key] = value;
    });
  } else if (Array.isArray(existingHeaders)) {
    for (const [key, value] of existingHeaders) {
      headers[key] = value;
    }
  } else if (existingHeaders && typeof existingHeaders === 'object') {
    for (const [key, value] of Object.entries(existingHeaders)) {
      if (typeof value === 'string') {
        headers[key] = value;
      }
    }
  }
  return headers;
}

function resolveFetchUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

export interface LocodeRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export class FlowApiClient {
  private readonly apiPrefix: string;

  constructor(apiPrefix?: string) {
    this.apiPrefix = apiPrefix ?? resolveLocodeApiPrefix();
  }

  private resolvePath(path: string): string {
    if (/^https?:\/\//.test(path)) {
      return path;
    }
    if (path.startsWith('/apis/') || path.startsWith('/locode/')) {
      return path;
    }
    return `${this.apiPrefix}${path.startsWith('/') ? path : `/${path}`}`;
  }

  async request<T>(path: string, options: LocodeRequestOptions = {}): Promise<T> {
    const { method = 'GET', query, body } = options;
    const url = this.buildUrl(path, query);
    const headers = this.buildHeaders(method);

    const fetchOptions: RequestInit = {
      method,
      headers,
      credentials: 'include',
    };
    if (method !== 'GET' && method !== 'DELETE' && body !== undefined) {
      fetchOptions.body = JSON.stringify(body);
    }

    const response = await fetch(url, fetchOptions);

    const nextToken = response.headers.get('x-auth-token');
    if (nextToken) {
      setAccessToken(nextToken);
    }

    if (response.status === 401) {
      clearLocodeAuthCache();
      window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      throw new Error('认证已过期，请重新登录');
    }

    if (!response.ok) {
      throw new Error(`请求失败: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();
    if (!text) {
      return undefined as T;
    }

    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  private buildUrl(path: string, query?: Record<string, unknown>): string {
    const url = this.resolvePath(path);
    if (!query || Object.keys(query).length === 0) {
      return url;
    }
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    }
    const queryString = params.toString();
    return queryString ? `${url}?${queryString}` : url;
  }

  private buildHeaders(method: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Accept': 'application/json',
    };
    const token = getAccessToken();
    if (token) {
      headers['x-auth-token'] = token;
    }
    if (method !== 'GET' && method !== 'DELETE') {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }
}

function extractList<T>(response: unknown): T[] {
  if (Array.isArray(response)) {
    return response as T[];
  }
  if (response && typeof response === 'object') {
    const obj = response as Record<string, unknown>;
    if (Array.isArray(obj.objList)) {
      return obj.objList as T[];
    }
    if (Array.isArray(obj.list)) {
      return obj.list as T[];
    }
    if (Array.isArray(obj.data)) {
      return obj.data as T[];
    }
    if (isRecord(obj.data) && Array.isArray(obj.data.objList)) {
      return obj.data.objList as T[];
    }
  }
  return [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export { extractList };
