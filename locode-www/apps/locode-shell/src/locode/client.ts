function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    PROD?: boolean;
    VITE_LOCODE_API_PREFIX?: string;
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
  const configuredPrefix = (import.meta as ImportMetaWithOptionalEnv).env?.VITE_LOCODE_API_PREFIX;
  if (configuredPrefix?.trim()) {
    return configuredPrefix.trim();
  }
  return isProduction ? '/locode2/api' : '/apis/locode';
}

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const LOCODE_CACHE_KEY = 'locode2_store';
const LOCODE_AUTH_CACHE_KEYS = ['accessToken', 'user', 'loginInfo', 'bootstrapAuth'] as const;
const LOCODE_CURRENT_APPLICATION_KEYS = [
  'applicationId',
  'appName',
  'topUnit',
  'tenantName',
  'appType',
  'appStatus',
] as const;
export interface LocodeTenantRoleInfo {
  roleCode?: string | undefined;
  roleName?: string | undefined;
}

const LOCODE_TENANT_ROLE_NAME_BY_CODE: Record<string, string> = {
  tenantOwner: '租户拥有者',
  tenantAdmin: '租户管理员',
  orgAdmin: '组织管理员',
  resourceAdmin: '资源管理员',
};

const tenantRoleRequests = new Map<string, Promise<LocodeTenantRoleInfo | undefined>>();

function pickDefinedFields(
  source: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const key of keys) {
    if (source[key] !== undefined) {
      picked[key] = source[key];
    }
  }
  return picked;
}

function compactCurrentApplication(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const compacted = pickDefinedFields(value, LOCODE_CURRENT_APPLICATION_KEYS);
  return Object.keys(compacted).length > 0 ? compacted : undefined;
}

function compactLocodeCache(cache: Record<string, unknown>): Record<string, unknown> {
  const compacted = pickDefinedFields(cache, LOCODE_AUTH_CACHE_KEYS);
  const currentApplication = compactCurrentApplication(cache.currentApplication);
  if (currentApplication) {
    compacted.currentApplication = currentApplication;
  }
  return compacted;
}

function buildAuthOnlyCache(cache: Record<string, unknown>): Record<string, unknown> {
  return pickDefinedFields(cache, ['accessToken', 'bootstrapAuth']);
}

function writeLocodeCache(cache: Record<string, unknown>): void {
  if (typeof localStorage === 'undefined') {
    return;
  }

  for (const candidate of [cache, compactLocodeCache(cache), buildAuthOnlyCache(cache)]) {
    try {
      localStorage.setItem(LOCODE_CACHE_KEY, JSON.stringify(candidate));
      return;
    } catch {
      // Try a smaller representation so auth bootstrap never fails on stale oversized cache data.
    }
  }
}

export function getLocodeCache(): Record<string, unknown> {
  if (typeof localStorage === 'undefined') {
    return {};
  }
  try {
    return JSON.parse(localStorage.getItem(LOCODE_CACHE_KEY) || '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function setLocodeCache(patch: Record<string, unknown>): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const cache = getLocodeCache();
  writeLocodeCache({ ...cache, ...patch });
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
  tenantRoleRequests.clear();
  writeLocodeCache(cache);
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

export async function resolveLocodeTenantRole(
  client: LocodeApiClient,
  input: {
    userCode?: string | undefined;
    topUnit?: string | undefined;
  },
): Promise<LocodeTenantRoleInfo | undefined> {
  const normalizedUserCode = input.userCode?.trim();
  const normalizedTopUnit = input.topUnit?.trim();
  if (!normalizedUserCode || !normalizedTopUnit) {
    return undefined;
  }

  const cacheKey = `${normalizedUserCode}::${normalizedTopUnit}`;

  const inflightRequest = tenantRoleRequests.get(cacheKey);
  if (inflightRequest) {
    return inflightRequest;
  }

  const request = client
    .request<{
      userGroupRoles?: Record<
        string,
        { roleCode?: string | undefined; roleName?: string | undefined } | undefined
      >;
    }>(`/sys/auth/userPower/${encodeURIComponent(normalizedTopUnit)}`)
    .then((payload) => {
      const role = payload?.userGroupRoles?.[normalizedTopUnit];
      const roleCode =
        typeof role?.roleCode === 'string' && role.roleCode.trim()
          ? role.roleCode.trim()
          : undefined;
      const roleName =
        typeof role?.roleName === 'string' && role.roleName.trim()
          ? role.roleName.trim()
          : undefined;
      const fallbackRoleName = roleCode ? LOCODE_TENANT_ROLE_NAME_BY_CODE[roleCode] : undefined;
      if (!roleCode && !roleName) {
        return undefined;
      }
      return {
        ...(roleCode ? { roleCode } : {}),
        ...((roleName ?? fallbackRoleName) ? { roleName: roleName ?? fallbackRoleName } : {}),
      };
    })
    .catch(() => undefined)
    .finally(() => {
      tenantRoleRequests.delete(cacheKey);
    });

  tenantRoleRequests.set(cacheKey, request);
  return request;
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
  writeLocodeCache(cache);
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

function hasOwnCode(payload: Record<string, unknown>): boolean {
  return Object.prototype.hasOwnProperty.call(payload, 'code');
}

function normalizeResponseCode(code: unknown): number | undefined {
  if (typeof code === 'number' && Number.isFinite(code)) {
    return code;
  }
  if (typeof code === 'string' && code.trim()) {
    const parsed = Number(code);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function unwrapResponseBody(payload: unknown): unknown {
  if (isRecord(payload) && hasOwnCode(payload)) {
    const code = normalizeResponseCode(payload.code);
    if (code !== 0) {
      const error = new Error(extractErrorMessage(payload)) as Error & { status?: number };
      error.status = code ?? 500;
      throw error;
    }
    return payload.data;
  }
  return payload;
}

function isFormDataBody(value: unknown): value is FormData {
  return typeof FormData !== 'undefined' && value instanceof FormData;
}

export interface LocodeRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  unauthorizedMode?: 'emit' | 'throw';
}

export interface LocodeMcpAccessTokenView {
  tokenId: string;
  tokenName: string;
  clientName: string;
  scopes: string[];
  status: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string | undefined;
  lastUsedAt?: string | undefined;
}

export interface LocodeMcpAccessTokenCreateResponse extends LocodeMcpAccessTokenView {
  token: string;
}

export class LocodeApiClient {
  constructor(private readonly apiPrefix: string = resolveLocodeApiPrefix()) {}

  private resolvePath(path: string): string {
    if (/^https?:\/\//.test(path)) {
      return path;
    }
    if (path.startsWith('/apis/') || path.startsWith('/locode/') || path.startsWith('/locode2/')) {
      return path;
    }
    return `${this.apiPrefix}${path.startsWith('/') ? path : `/${path}`}`;
  }

  async request<T>(path: string, options: LocodeRequestOptions = {}): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(this.resolvePath(path), window.location.origin);
    appendQuery(url, options.query);
    const hasRequestBody = options.body !== undefined && method !== 'GET';
    let requestBody: BodyInit | undefined;
    if (hasRequestBody) {
      requestBody = isFormDataBody(options.body) ? options.body : JSON.stringify(options.body);
    }

    const headers = new Headers({
      Accept: 'application/json',
    });
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (hasRequestBody && !isFormDataBody(options.body)) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(url.toString(), {
      method,
      credentials: 'include',
      headers,
      ...(requestBody !== undefined ? { body: requestBody } : {}),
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
    if (!response.ok) {
      const error = new Error(
        isRecord(payload) ? extractErrorMessage(payload) : `请求失败：${response.status}`,
      ) as Error & { status?: number };
      error.status = response.status;
      if (response.status === 401 && options.unauthorizedMode !== 'throw') {
        clearLocodeAuthCache();
        window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      }
      throw error;
    }

    const data = unwrapResponseBody(payload);
    return data as T;
  }

  async createObjectUrl(path: string, options: LocodeRequestOptions = {}): Promise<string> {
    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(this.resolvePath(path), window.location.origin);
    appendQuery(url, options.query);
    const headers = new Headers();
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (options.body !== undefined && method !== 'GET') {
      headers.set('Content-Type', 'application/json');
    }
    const response = await fetch(url.toString(), {
      method,
      credentials: 'include',
      headers,
      ...(options.body !== undefined && method !== 'GET'
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
    if (!response.ok) {
      let message = `请求失败：${response.status}`;
      try {
        const text = await response.text();
        if (text) {
          const payload = JSON.parse(text) as unknown;
          message = isRecord(payload) ? extractErrorMessage(payload) : message;
        }
      } catch {
        // Keep the status-based fallback when the file endpoint does not return JSON.
      }
      if (response.status === 401) {
        clearLocodeAuthCache();
        window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      }
      throw new Error(message);
    }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }
}

export async function createLocodeMcpAccessToken(
  client: LocodeApiClient,
  input: {
    tokenName?: string | undefined;
    clientName: string;
    expiresInDays?: number | undefined;
  },
): Promise<LocodeMcpAccessTokenCreateResponse> {
  return client.request<LocodeMcpAccessTokenCreateResponse>('/sys/mcp/tokens', {
    method: 'POST',
    body: input,
  });
}

export async function listLocodeMcpAccessTokens(
  client: LocodeApiClient,
): Promise<LocodeMcpAccessTokenView[]> {
  return client.request<LocodeMcpAccessTokenView[]>('/sys/mcp/tokens');
}

export async function revokeLocodeMcpAccessToken(
  client: LocodeApiClient,
  tokenId: string,
): Promise<void> {
  await client.request(`/sys/mcp/tokens/${encodeURIComponent(tokenId)}`, {
    method: 'DELETE',
  });
}
