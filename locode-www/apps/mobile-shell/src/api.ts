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

export interface LoginInput {
  username: string;
  password: string;
  checkCode?: string;
}

export interface LoginResult {
  token: string;
  userCode: string;
}

export interface SlideChallenge {
  checkCode: string;
  sessionToken?: string;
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
  const login = await requestJson(apiBaseUrl, '/sys/auth/login', {
    method: 'POST',
    token: sessionToken,
    body: {
      username: input.username,
      password: input.password,
      checkCode: input.checkCode ?? '',
      autoLogin: true,
      loginSource: MOBILE_SHELL_LOGIN_SOURCE,
    },
  });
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
      username: credential.userCode,
      accessToken: credential.accessToken,
      loginSource: credential.loginSource,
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
  const userCode =
    readUserCode(loginInfo.data) ?? readUserCode(currentUser.data) ?? fallbackUserCode;
  if (!token || !userCode) throw shellMessage('tokenMissing');
  return { token, userCode };
}

export async function fetchCurrentUser(apiBaseUrl: string, token: string): Promise<void> {
  await requestJson(apiBaseUrl, '/sys/auth/currentUser', { token });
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

interface RequestOptions {
  method?: string;
  token?: string;
  body?: unknown;
}

async function requestJson(
  baseUrl: string,
  path: string,
  options: RequestOptions = {},
): Promise<{ data: unknown; token?: string }> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers['x-auth-token'] = options.token;
  if (options.body !== undefined && method !== 'GET') headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let response: Response;
  try {
    response = await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, {
      method,
      headers,
      body:
        options.body !== undefined && method !== 'GET' ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) throw shellMessage('requestTimeout');
    throw error;
  } finally {
    clearTimeout(timer);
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
  const userCode = data.userCode;
  return typeof userCode === 'string' && userCode.trim() ? userCode.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
