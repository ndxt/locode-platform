import { MOBILE_SHELL_LOGIN_SOURCE, type AutoLoginCredential } from './auto-login';
import { shellMessage } from './i18n';
import {
  normalizeBaseUrl,
  readErrorMessage,
  readHeaderToken,
  readPayloadToken,
  unwrapData,
} from './http';
import { encodeSlideTimestamp, readSlideCode } from './slide';

export type LoginMode = 'password' | 'ldap';

export interface LdapDirectoryOption {
  directoryId: string;
  directoryName: string;
}

export interface LoginInput {
  username: string;
  password: string;
  checkCode?: string;
  mode?: LoginMode;
  directoryId?: string;
}

export interface LoginResult {
  token: string;
  userCode: string;
  userName?: string;
  loginName?: string;
}

export interface CurrentUserProfile {
  userCode: string;
  userName: string;
  loginName: string;
}

export interface SlideChallenge {
  checkCode: string;
  sessionToken?: string;
}

export function parseCurrentUserProfile(payload: unknown): CurrentUserProfile | undefined {
  if (!isRecord(payload)) return undefined;
  const nested = isRecord(payload.userInfo) ? payload.userInfo : payload;
  const userCode =
    readNonEmptyString(nested.userCode) ?? readNonEmptyString(payload.userCode) ?? '';
  const loginName =
    readNonEmptyString(nested.loginName) ??
    readNonEmptyString(nested.userName) ??
    readNonEmptyString(payload.loginName) ??
    userCode;
  const userName =
    readNonEmptyString(nested.userName) ??
    readNonEmptyString(payload.userName) ??
    loginName ??
    userCode;
  if (!userCode && !loginName && !userName) return undefined;
  return {
    userCode: userCode || loginName || userName,
    userName: userName || loginName || userCode,
    loginName: loginName || userCode || userName,
  };
}

export function parseLdapDirectories(payload: unknown): LdapDirectoryOption[] {
  if (!Array.isArray(payload)) return [];
  const directories: LdapDirectoryOption[] = [];
  for (const item of payload) {
    if (!isRecord(item)) continue;
    const directoryId = readNonEmptyString(item.directoryId);
    if (!directoryId) continue;
    if (!isCanLoginEnabled(item.canLogin)) continue;
    const directoryType = readNonEmptyString(item.directoryType);
    if (directoryType && directoryType.toUpperCase() !== 'LDAP') continue;
    directories.push({
      directoryId,
      directoryName: readNonEmptyString(item.directoryName) ?? directoryId,
    });
  }
  return directories;
}

export async function loadLdapDirectories(apiBaseUrl: string): Promise<LdapDirectoryOption[]> {
  const { data } = await requestJson(apiBaseUrl, '/sys/user-directory/listCanLogin/LDAP');
  return parseLdapDirectories(data);
}

export async function loadLoginConfig(apiBaseUrl: string): Promise<{ captchaEnabled: boolean }> {
  try {
    const { data } = await requestJson(apiBaseUrl, '/sys/auth/loginConfig');
    const captchaEnabled = isRecord(data) ? data.captchaEnabled : undefined;
    return { captchaEnabled: captchaEnabled !== false };
  } catch {
    return { captchaEnabled: true };
  }
}

export async function beginSlide(
  apiBaseUrl: string,
  sessionToken?: string,
  now = new Date(),
): Promise<SlideChallenge> {
  const response = await requestJson(apiBaseUrl, '/sys/auth/beginSlide', {
    method: 'POST',
    token: sessionToken,
    body: encodeSlideTimestamp(now),
  });
  const checkCode = readSlideCode(response.data);
  if (!checkCode) throw shellMessage('captchaFailed');
  const nextToken = response.token ?? sessionToken;
  return { checkCode, ...(nextToken ? { sessionToken: nextToken } : {}) };
}

export async function loginWithPassword(
  apiBaseUrl: string,
  input: LoginInput,
  sessionToken?: string,
): Promise<LoginResult> {
  const mode: LoginMode = input.mode === 'ldap' ? 'ldap' : 'password';
  const directoryId = input.directoryId?.trim();
  const login = await requestJson(
    apiBaseUrl,
    mode === 'ldap' ? '/sys/ldap/login' : '/sys/auth/login',
    {
      method: 'POST',
      token: sessionToken,
      body: {
        username: input.username,
        password: input.password,
        checkCode: input.checkCode ?? '',
        autoLogin: true,
        loginSource: MOBILE_SHELL_LOGIN_SOURCE,
        ...(mode === 'ldap' && directoryId ? { directoryId } : {}),
      },
    },
  );
  return finishLogin(apiBaseUrl, login.token ?? readPayloadToken(login.data) ?? sessionToken, '');
}

export async function loginWithAutoCredential(
  apiBaseUrl: string,
  credential: AutoLoginCredential,
): Promise<LoginResult> {
  const login = await requestJson(apiBaseUrl, '/sys/auth/autoLogin', {
    method: 'POST',
    body: {
      userCode: credential.userCode,
      accessToken: credential.accessToken,
    },
  });
  return finishLogin(apiBaseUrl, login.token ?? readPayloadToken(login.data), credential.userCode);
}

export async function logoutSession(apiBaseUrl: string, token: string): Promise<void> {
  await requestJson(apiBaseUrl, '/sys/auth/logout', { method: 'POST', token });
}

async function finishLogin(
  apiBaseUrl: string,
  sessionToken: string | undefined,
  fallbackUserCode: string,
): Promise<LoginResult> {
  const loginInfo = await requestJson(apiBaseUrl, '/sys/auth/loginInfo', { token: sessionToken });
  const token = sessionToken ?? loginInfo.token ?? readPayloadToken(loginInfo.data);
  const currentUser = await requestJson(apiBaseUrl, '/sys/auth/currentUser', { token });
  const profile =
    parseCurrentUserProfile(currentUser.data) ?? parseCurrentUserProfile(loginInfo.data);
  const userCode =
    readUserCode(loginInfo.data) ??
    readUserCode(currentUser.data) ??
    profile?.userCode ??
    fallbackUserCode;
  if (!token || !userCode) throw shellMessage('tokenMissing');
  return {
    token,
    userCode,
    ...(profile?.userName ? { userName: profile.userName } : {}),
    ...(profile?.loginName ? { loginName: profile.loginName } : {}),
  };
}

export async function fetchCurrentUser(
  apiBaseUrl: string,
  token: string,
): Promise<CurrentUserProfile | undefined> {
  const response = await requestJson(apiBaseUrl, '/sys/auth/currentUser', { token });
  return parseCurrentUserProfile(response.data);
}

export async function fetchApplicationName(
  apiBaseUrl: string,
  applicationId: string,
  token: string,
): Promise<string | undefined> {
  try {
    const response = await requestJson(
      apiBaseUrl,
      `/app/application/${encodeURIComponent(applicationId)}`,
      { token },
    );
    if (!isRecord(response.data)) return undefined;
    return (
      readNonEmptyString(response.data.applicationName) ??
      readNonEmptyString(response.data.appName) ??
      readNonEmptyString(response.data.optName)
    );
  } catch {
    return undefined;
  }
}

export async function fetchRuntimeMenus(
  apiBaseUrl: string,
  applicationId: string,
  token: string,
): Promise<unknown> {
  const response = await requestJson(
    apiBaseUrl,
    `/app/runtime/${encodeURIComponent(applicationId)}/menus`,
    { token },
  );
  return response.data;
}

export interface RequestOptions {
  method?: string;
  token?: string;
  body?: unknown;
  query?: Record<string, unknown>;
  signal?: AbortSignal;
}

export async function requestJson(
  baseUrl: string,
  path: string,
  options: RequestOptions = {},
): Promise<{ data: unknown; token?: string }> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers['x-auth-token'] = options.token;
  const multipart = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && method !== 'GET' && !multipart)
    headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort);
  if (options.signal?.aborted) controller.abort();
  const timer = setTimeout(() => controller.abort(), multipart ? 120000 : 12000);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null) query.set(key, String(value));
  }
  const queryString = query.toString();
  let response: Response;
  try {
    response = await fetch(
      `${normalizeBaseUrl(baseUrl)}${path}${queryString ? `?${queryString}` : ''}`,
      {
        method,
        headers,
        body:
          options.body !== undefined && method !== 'GET'
            ? multipart
              ? (options.body as FormData)
              : JSON.stringify(options.body)
            : undefined,
        signal: controller.signal,
      },
    );
  } catch {
    if (options.signal?.aborted)
      throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    if (controller.signal.aborted) throw shellMessage('requestTimeout');
    throw shellMessage('connectionFailed');
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
  const payload = await readJson(response);
  if (response.status === 401) throw shellMessage('sessionExpired', undefined, true);
  const unwrapped = unwrapData(payload);
  if (!unwrapped.ok) {
    if (unwrapped.authRequired) throw shellMessage('sessionExpired', undefined, true);
    if (unwrapped.message) throw new Error(unwrapped.message);
    throw shellMessage('backendRequestFailed');
  }
  if (!response.ok) {
    const message = readErrorMessage(payload);
    if (message) throw new Error(message);
    throw shellMessage('requestFailed', { status: response.status });
  }
  const token = readHeaderToken(response.headers);
  return { data: unwrapped.data, ...(token ? { token } : {}) };
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function readUserCode(data: unknown): string | undefined {
  if (!isRecord(data)) return undefined;
  return readNonEmptyString(data.userCode);
}

function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function isCanLoginEnabled(value: unknown): boolean {
  if (value === false) return false;
  if (typeof value === 'string' && value.trim().toUpperCase() === 'F') return false;
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
