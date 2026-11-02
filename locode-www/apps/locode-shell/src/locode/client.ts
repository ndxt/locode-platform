import { shellText, shellError } from './i18n';
import {
  captureDatabaseProjectGenerations,
  databaseProjectWriteHeaders,
  freezeDatabaseProjectEpoch,
  trackDatabaseResourceIdentities,
} from './database-project-generations';

export const LOCODE_USER_PROFILE_UPDATED_EVENT = 'locode-user-profile-updated';
export const LOCODE_REQUEST_SUCCEEDED_EVENT = 'locode-request-succeeded';
export function locodeRequestIdentity(path: string | URL, method = 'GET'): string {
  const url = new URL(path, window.location.origin);
  return `${method.toUpperCase()}:${url.pathname}${url.search}`;
}
export function emitLocodeRequestSucceeded(path: string | URL, method = 'GET'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(LOCODE_REQUEST_SUCCEEDED_EVENT, {
      detail: { requestKey: locodeRequestIdentity(path, method) },
    }),
  );
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    PROD?: boolean;
    VITE_LOCODE_API_PREFIX?: string;
    VITE_LOCODE_REQUEST_TIMEOUT_MS?: string;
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

export function resolveLocodeRequestTimeoutMs(
  configuredValue = (import.meta as ImportMetaWithOptionalEnv).env?.VITE_LOCODE_REQUEST_TIMEOUT_MS,
): number {
  const configured = Number(configuredValue);
  return Number.isFinite(configured) && configured > 0 && configured <= 2_147_483_647
    ? configured
    : 120_000;
}

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const LOCODE_CACHE_KEY = 'locode2_store';
// 独立存放 autoLogin 凭证（userCode/username/accessToken 三元组）：
// 不能放进 locode2_store —— 任何 401 清缓存、以及响应头里的匿名 session id
// 都不允许触碰它，否则 session 过期后无法再自动登录。
const LOCODE_AUTO_LOGIN_KEY = 'locode2_autologin';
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
  get tenantOwner() {
    return shellText('messages.tenantOwner');
  },
  get tenantAdmin() {
    return shellText('messages.tenantAdministrator');
  },
  get orgAdmin() {
    return shellText('messages.organizationAdministrator');
  },
  get resourceAdmin() {
    return shellText('messages.resourceAdministrator');
  },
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

export interface LocodeAutoLoginCredential {
  userCode: string;
  username: string;
  accessToken: string;
  loginSource?: string;
  topUnit?: string;
  applicationId?: string;
}

function pickCredentialString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function getLocodeAutoLoginCredential(): LocodeAutoLoginCredential | undefined {
  if (typeof localStorage === 'undefined') {
    return undefined;
  }
  try {
    const raw = JSON.parse(localStorage.getItem(LOCODE_AUTO_LOGIN_KEY) || '{}') as Record<
      string,
      unknown
    >;
    const userCode = pickCredentialString(raw, 'userCode');
    const username = pickCredentialString(raw, 'username');
    const accessToken = pickCredentialString(raw, 'accessToken');
    if (!userCode || !username || !accessToken) {
      return undefined;
    }
    const loginSource = pickCredentialString(raw, 'loginSource');
    const topUnit = pickCredentialString(raw, 'topUnit');
    const applicationId = pickCredentialString(raw, 'applicationId');
    return {
      userCode,
      username,
      accessToken,
      ...(loginSource ? { loginSource } : {}),
      ...(topUnit ? { topUnit } : {}),
      ...(applicationId ? { applicationId } : {}),
    };
  } catch {
    return undefined;
  }
}

export function setLocodeAutoLoginCredential(credential: LocodeAutoLoginCredential): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const userCode = credential.userCode.trim();
  const username = credential.username.trim();
  const accessToken = credential.accessToken.trim();
  if (!userCode || !username || !accessToken) {
    return;
  }
  const payload: Record<string, string> = { userCode, username, accessToken };
  if (credential.loginSource?.trim()) {
    payload.loginSource = credential.loginSource.trim();
  }
  if (credential.topUnit?.trim()) {
    payload.topUnit = credential.topUnit.trim();
  }
  if (credential.applicationId?.trim()) {
    payload.applicationId = credential.applicationId.trim();
  }
  try {
    localStorage.setItem(LOCODE_AUTO_LOGIN_KEY, JSON.stringify(payload));
  } catch {
    // 凭证很小，写失败（如配额）时静默放弃，不影响正常请求
  }
}

export function clearLocodeAutoLoginCredential(): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.removeItem(LOCODE_AUTO_LOGIN_KEY);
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
      if (!roleCode && !roleName) {
        return undefined;
      }
      return {
        ...(roleCode ? { roleCode } : {}),
        get roleName() {
          return roleName ?? (roleCode ? LOCODE_TENANT_ROLE_NAME_BY_CODE[roleCode] : undefined);
        },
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
    return shellText('messages.backendRequestFailed');
  }
  const data = isRecord(payload.data) ? payload.data : undefined;
  if (data && typeof data.originMessage === 'string' && data.originMessage.trim()) {
    return data.originMessage.trim();
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  return shellText('messages.backendRequestFailed');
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
  /** Only initial resource/editor reads may establish the shared project write baseline. */
  captureDatabaseGeneration?: string | 'resource-list' | undefined;
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  unauthorizedMode?: 'emit' | 'throw';
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  headers?: Record<string, string> | undefined;
  cache?: RequestCache | undefined;
  allowNotModified?: boolean | undefined;
}

export class LocodeApiError extends Error {
  /** Compatibility field. Use httpStatus/businessCode for recovery decisions. */
  readonly status: number;
  readonly payload: unknown;
  readonly httpStatus: number | undefined;
  readonly businessCode: number | undefined;
  readonly category: 'conflict' | 'auth' | 'validation' | 'transient' | 'unknown';
  readonly retryable: boolean;

  constructor(
    message: string,
    status: number,
    payload?: unknown,
    codes?: { httpStatus?: number | undefined; businessCode?: number | undefined },
  ) {
    super(message);
    this.name = 'LocodeApiError';
    this.status = status;
    this.payload = payload;
    this.httpStatus = codes
      ? codes.httpStatus
      : status >= 100 && status <= 599
        ? status
        : undefined;
    this.businessCode = codes?.businessCode ?? (status >= 600 ? status : undefined);
    const code = this.businessCode ?? this.httpStatus;
    this.category =
      code === 409
        ? 'conflict'
        : code === 401 || code === 403
          ? 'auth'
          : this.businessCode !== undefined
            ? [408, 425, 429, 500, 502, 503, 504].includes(this.businessCode)
              ? 'transient'
              : 'validation'
            : this.httpStatus !== undefined &&
                ([408, 425, 429].includes(this.httpStatus) || this.httpStatus >= 500)
              ? 'transient'
              : this.httpStatus !== undefined && this.httpStatus >= 400
                ? 'validation'
                : 'unknown';
    this.retryable = this.category === 'transient' || this.category === 'unknown';
  }
}

/** An unclassified transport/local-ack failure may follow a committed request: replay it exactly. */
export function getLocodeSyncErrorKind(
  error: unknown,
): 'conflict' | 'retryable' | 'permanent' | 'auth' | 'unknown' {
  if (!(error instanceof LocodeApiError)) return 'unknown';
  if (error.category === 'conflict' || error.category === 'auth') return error.category;
  if (error.category === 'validation') return 'permanent';
  return error.category === 'transient' ? 'retryable' : 'unknown';
}

/** Backend business exceptions retain their recovery details inside data.object. */
export function getLocodeErrorDetails(error: unknown): Record<string, unknown> | undefined {
  if (!(error instanceof LocodeApiError) || !isRecord(error.payload)) return undefined;
  const data = isRecord(error.payload.data) ? error.payload.data : error.payload;
  return isRecord(data.object) ? data.object : data;
}

function createRequestSignal(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const abortFromExternal = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) {
    abortFromExternal();
  } else {
    externalSignal?.addEventListener('abort', abortFromExternal, { once: true });
  }
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException(shellText('messages.requestTimedOut'), 'TimeoutError')),
    Math.max(1, timeoutMs),
  );
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', abortFromExternal);
    },
  };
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
  constructor(
    private readonly apiPrefix: string = resolveLocodeApiPrefix(),
    private readonly unauthorizedMode: 'emit' | 'throw' = 'emit',
  ) {}

  getApiScope(): string {
    const url = new URL(this.apiPrefix, window.location.origin);
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  }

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
    if (options.captureDatabaseGeneration && method !== 'GET')
      throw shellError(() =>
        shellText('messages.establishTheSharedProjectBaselineWhenLoadingTheResourceForEditing'),
      );
    if (options.captureDatabaseGeneration) await freezeDatabaseProjectEpoch(this);
    if (
      options.captureDatabaseGeneration &&
      !['resource-list', 'table-owner'].includes(options.captureDatabaseGeneration)
    )
      await captureDatabaseProjectGenerations(this, options.captureDatabaseGeneration);
    const databaseHeaders = databaseProjectWriteHeaders(this, path, options);
    const url = new URL(this.resolvePath(path), window.location.origin);
    appendQuery(url, options.query);
    const hasRequestBody = options.body !== undefined && method !== 'GET';
    let requestBody: BodyInit | undefined;
    if (hasRequestBody) {
      requestBody = isFormDataBody(options.body) ? options.body : JSON.stringify(options.body);
    }

    const headers = new Headers({
      Accept: 'application/json',
      ...options.headers,
      ...databaseHeaders,
    });
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (hasRequestBody && !isFormDataBody(options.body)) {
      headers.set('Content-Type', 'application/json');
    }

    const requestSignal = createRequestSignal(
      options.signal,
      options.timeoutMs ?? resolveLocodeRequestTimeoutMs(),
    );
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method,
        credentials: 'include',
        headers,
        signal: requestSignal.signal,
        cache: options.cache ?? 'default',
        ...(requestBody !== undefined ? { body: requestBody } : {}),
      });
    } catch (error) {
      requestSignal.cleanup();
      throw error;
    }

    if (response.status === 304 && options.allowNotModified) {
      requestSignal.cleanup();
      return undefined as T;
    }

    // 仅在成功响应上采纳轮换后的 session id：401 等错误响应若伴随新匿名 session，
    // 其 x-auth-token 是无价值的一次性 id，采纳会覆盖 autoLogin 凭证
    const nextToken = response.headers.get('x-auth-token');
    if (nextToken && response.ok) {
      setAccessToken(nextToken);
    }

    let text: string;
    try {
      text = await response.text();
    } finally {
      requestSignal.cleanup();
    }
    let payload: unknown = undefined;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    if (!response.ok) {
      const errorPayload =
        isRecord(payload) && hasOwnCode(payload) && normalizeResponseCode(payload.code) === 0
          ? payload.data
          : payload;
      const error = new LocodeApiError(
        isRecord(errorPayload)
          ? extractErrorMessage(errorPayload)
          : shellText('messages.requestFailedParameter', { value1: response.status }),
        response.status,
        errorPayload,
        { httpStatus: response.status },
      );
      if (
        response.status === 401 &&
        (options.unauthorizedMode ?? this.unauthorizedMode) !== 'throw'
      ) {
        clearLocodeAuthCache();
        window.dispatchEvent(
          new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT, {
            detail: { requestKey: locodeRequestIdentity(url, method) },
          }),
        );
      }
      throw error;
    }

    try {
      const value = unwrapResponseBody(payload);
      trackDatabaseResourceIdentities(this, path, value);
      if (options.captureDatabaseGeneration === 'resource-list') {
        const rows = Array.isArray(value)
          ? value
          : isRecord(value) && Array.isArray(value.objList)
            ? value.objList
            : [];
        await Promise.all(
          rows
            .filter(isRecord)
            .filter((row) => row.serviceType === 'D')
            .map((row) => captureDatabaseProjectGenerations(this, String(row.serviceId ?? ''))),
        );
      }
      if (options.captureDatabaseGeneration === 'table-owner' && value != null) {
        if (!isRecord(value) || typeof value.serviceId !== 'string')
          throw shellError(() => shellText('messages.theTableStructureHasNoResourceOwner'));
        await captureDatabaseProjectGenerations(this, value.serviceId);
      }
      emitLocodeRequestSucceeded(url, method);
      return value as T;
    } catch (error) {
      const responseCode =
        error instanceof Error && typeof (error as Error & { status?: unknown }).status === 'number'
          ? (error as Error & { status: number }).status
          : 400;
      if (
        [401, 302].includes(responseCode) &&
        (options.unauthorizedMode ?? this.unauthorizedMode) !== 'throw'
      ) {
        clearLocodeAuthCache();
        window.dispatchEvent(
          new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT, {
            detail: { requestKey: locodeRequestIdentity(url, method) },
          }),
        );
      }
      throw new LocodeApiError(
        error instanceof Error ? error.message : extractErrorMessage(payload),
        responseCode >= 400 ? responseCode : 400,
        payload,
        { httpStatus: response.status, businessCode: responseCode },
      );
    }
  }

  /** 项目归档必须是经过摘要校验的ZIP；不能把业务错误JSON保存成下载文件。 */
  async readProjectArchive(path: string): Promise<Blob> {
    const headers = new Headers({ Accept: 'application/zip' });
    const token = getAccessToken();
    if (token) headers.set('x-auth-token', token);
    const requestSignal = createRequestSignal(undefined, resolveLocodeRequestTimeoutMs());
    const maximum = 64 * 1024 * 1024;
    try {
      const response = await fetch(new URL(this.resolvePath(path), window.location.origin), {
        credentials: 'include',
        headers,
        signal: requestSignal.signal,
        cache: 'no-store',
      });
      if (response.status === 401 && this.unauthorizedMode !== 'throw') {
        clearLocodeAuthCache();
        window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      }
      if (
        !response.ok ||
        response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/zip'
      ) {
        let payload: unknown;
        try {
          payload = JSON.parse(await response.text());
        } catch {
          payload = undefined;
        }
        throw new LocodeApiError(
          isRecord(payload)
            ? extractErrorMessage(payload)
            : shellText('messages.projectArchiveDownloadFailed'),
          response.ok ? 400 : response.status,
          payload,
        );
      }
      const nextToken = response.headers.get('x-auth-token');
      if (nextToken) setAccessToken(nextToken);
      const digest = response.headers.get('X-Archive-SHA256');
      if (!digest || !/^[0-9a-f]{64}$/.test(digest) || !response.body)
        throw shellError(() => shellText('messages.theProjectArchiveHasNoIntegrityProof'));
      const length = response.headers.get('content-length');
      if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum))
        throw shellError(() => shellText('messages.theProjectArchiveExceedsTheDownloadSizeLimit'));
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maximum)
            throw shellError(() =>
              shellText('messages.theProjectArchiveExceedsTheDownloadSizeLimit'),
            );
          chunks.push(new Uint8Array(value));
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }
      if (length !== null && Number(length) !== size)
        throw shellError(() => shellText('messages.theProjectArchiveDownloadIsIncomplete'));
      const blob = new Blob(chunks, { type: 'application/zip' });
      if (!globalThis.crypto?.subtle)
        throw shellError(() =>
          shellText('messages.thisConnectionCannotVerifyTheArchiveDigestUseASecureConnection'),
        );
      const actual = Array.from(
        new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
      )
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('');
      if (actual !== digest)
        throw shellError(() =>
          shellText('messages.theProjectArchiveDigestDoesNotMatchDownloadItAgain'),
        );
      return blob;
    } finally {
      requestSignal.cleanup();
    }
  }

  async createObjectUrl(path: string, options: LocodeRequestOptions = {}): Promise<string> {
    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(this.resolvePath(path), window.location.origin);
    appendQuery(url, options.query);
    const headers = new Headers(options.headers);
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (options.body !== undefined && method !== 'GET') {
      headers.set('Content-Type', 'application/json');
    }
    const requestSignal = createRequestSignal(options.signal, options.timeoutMs ?? 60_000);
    try {
      const response = await fetch(url.toString(), {
        method,
        credentials: 'include',
        headers,
        signal: requestSignal.signal,
        cache: options.cache ?? 'default',
        ...(options.body !== undefined && method !== 'GET'
          ? { body: JSON.stringify(options.body) }
          : {}),
      });
      if (!response.ok) {
        let message = shellText('messages.requestFailedParameter', { value1: response.status });
        try {
          const text = await response.text();
          if (text) {
            const payload = JSON.parse(text) as unknown;
            message = isRecord(payload) ? extractErrorMessage(payload) : message;
          }
        } catch {
          // Keep the status-based fallback when the file endpoint does not return JSON.
        }
        if (
          response.status === 401 &&
          (options.unauthorizedMode ?? this.unauthorizedMode) !== 'throw'
        ) {
          clearLocodeAuthCache();
          window.dispatchEvent(
            new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT, {
              detail: { requestKey: locodeRequestIdentity(url, method) },
            }),
          );
        }
        throw new LocodeApiError(message, response.status);
      }
      emitLocodeRequestSucceeded(url, method);
      const blob = await response.blob();
      return URL.createObjectURL(blob);
    } finally {
      requestSignal.cleanup();
    }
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
