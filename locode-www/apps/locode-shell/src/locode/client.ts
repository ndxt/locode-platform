function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    PROD?: boolean;
  };
};

interface LocodeBootstrapAuthInfo {
  topUnit?: string;
  applicationId?: string;
}

export function isLocodeProductionEnvironment(): boolean {
  return (import.meta as ImportMetaWithOptionalEnv).env?.PROD === true;
}

export function resolveLocodeApiPrefix(isProduction = isLocodeProductionEnvironment()): string {
  return isProduction ? '/locode/shenbi/api/locode' : '/apis/locode';
}

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';

export function getLocodeCache(): Record<string, unknown> {
  if (typeof localStorage === 'undefined') {
    return {};
  }
  try {
    return JSON.parse(localStorage.getItem('locode2_store') || '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function setLocodeCache(patch: Record<string, unknown>): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const cache = getLocodeCache();
  localStorage.setItem('locode2_store', JSON.stringify({ ...cache, ...patch }));
}

export function clearLocodeAuthCache(): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const cache = getLocodeCache();
  delete cache.accessToken;
  delete cache.user;
  delete cache.loginInfo;
  delete cache.currentApplication;
  delete cache.bootstrapAuth;
  localStorage.setItem('locode2_store', JSON.stringify(cache));
}

export function setAccessToken(token: string): void {
  if (!token || typeof localStorage === 'undefined') {
    return;
  }
  setLocodeCache({ accessToken: token });
}

export function getAccessToken(): string | undefined {
  const accessToken = getLocodeCache().accessToken;
  return typeof accessToken === 'string' && accessToken ? accessToken : undefined;
}

function normalizeBootstrapAuthInfo(payload: unknown): LocodeBootstrapAuthInfo | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  const topUnit =
    typeof payload.topUnit === 'string' && payload.topUnit.trim()
      ? payload.topUnit.trim()
      : undefined;
  const applicationId =
    typeof payload.applicationId === 'string' && payload.applicationId.trim()
      ? payload.applicationId.trim()
      : undefined;
  if (!topUnit && !applicationId) {
    return undefined;
  }
  return {
    ...(topUnit ? { topUnit } : {}),
    ...(applicationId ? { applicationId } : {}),
  };
}

export function getLocodeBootstrapAuth(): LocodeBootstrapAuthInfo | undefined {
  return normalizeBootstrapAuthInfo(getLocodeCache().bootstrapAuth);
}

export function setLocodeBootstrapAuth(input: {
  accessToken?: string;
  topUnit?: string;
  applicationId?: string;
}): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const patch: Record<string, unknown> = {};
  if (typeof input.accessToken === 'string' && input.accessToken.trim()) {
    patch.accessToken = input.accessToken.trim();
  }
  const bootstrapAuth = normalizeBootstrapAuthInfo({
    topUnit: input.topUnit,
    applicationId: input.applicationId,
  });
  if (bootstrapAuth) {
    patch.bootstrapAuth = bootstrapAuth;
  }
  if (Object.keys(patch).length > 0) {
    setLocodeCache(patch);
  }
}

export function clearLocodeBootstrapAuth(options: { clearAccessToken?: boolean } = {}): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const cache = getLocodeCache();
  delete cache.bootstrapAuth;
  if (options.clearAccessToken) {
    delete cache.accessToken;
  }
  localStorage.setItem('locode2_store', JSON.stringify(cache));
}

function appendQuery(url: URL, query?: Record<string, unknown>): void {
  if (!query) {
    return;
  }
  for (const [key, rawValue] of Object.entries(query)) {
    if (rawValue === undefined || rawValue === null || rawValue === '') {
      continue;
    }
    if (Array.isArray(rawValue)) {
      for (const value of rawValue) {
        url.searchParams.append(key, String(value));
      }
      continue;
    }
    url.searchParams.set(key, String(rawValue));
  }
}

function extractErrorMessage(payload: unknown): string {
  if (!isRecord(payload)) {
    return '后台接口调用失败';
  }
  const data = isRecord(payload.data) ? payload.data : undefined;
  if (data && typeof data.originMessage === 'string' && data.originMessage.trim()) {
    return data.originMessage.trim();
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  return '后台接口调用失败';
}

function unwrapResponseBody(payload: unknown): unknown {
  if (isRecord(payload) && typeof payload.code === 'number') {
    if (payload.code !== 0) {
      const error = new Error(extractErrorMessage(payload)) as Error & { status?: number };
      error.status = Number(payload.code);
      throw error;
    }
    return payload.data;
  }
  return payload;
}

export interface LocodeRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export class LocodeApiClient {
  constructor(private readonly apiPrefix: string = resolveLocodeApiPrefix()) {}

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
    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(this.resolvePath(path), window.location.origin);
    appendQuery(url, options.query);

    const headers = new Headers({
      Accept: 'application/json',
    });
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (options.body !== undefined && method !== 'GET' && method !== 'DELETE') {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(url.toString(), {
      method,
      credentials: 'include',
      headers,
      ...(options.body !== undefined && method !== 'GET' && method !== 'DELETE'
        ? { body: JSON.stringify(options.body) }
        : {}),
    });

    const nextToken = response.headers.get('x-auth-token');
    if (nextToken) {
      setAccessToken(nextToken);
    }

    const text = await response.text();
    let payload: unknown = undefined;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    const data = unwrapResponseBody(payload);

    if (!response.ok) {
      const error = new Error(
        isRecord(payload) ? extractErrorMessage(payload) : `请求失败：${response.status}`,
      ) as Error & { status?: number };
      error.status = response.status;
      if (response.status === 401) {
        clearLocodeAuthCache();
        window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      }
      throw error;
    }

    return data as T;
  }

  async createObjectUrl(path: string): Promise<string> {
    const url = new URL(this.resolvePath(path), window.location.origin);
    const headers = new Headers();
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    const response = await fetch(url.toString(), {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!response.ok) {
      if (response.status === 401) {
        clearLocodeAuthCache();
        window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      }
      throw new Error(`请求失败：${response.status}`);
    }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }
}
