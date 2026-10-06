import { MobileUiError } from './i18n';
import type { LocodeLoginResult, MobileAgentQrPayload, PairingClaimResponse } from './types';

export interface LoginInput {
  username: string;
  password: string;
  checkCode?: string;
}

export function parseQrPayload(value: string): MobileAgentQrPayload {
  const payload = JSON.parse(value) as Partial<MobileAgentQrPayload>;
  if (
    payload.type !== 'locode-agent-pair' ||
    payload.version !== 1 ||
    !payload.baseUrl ||
    !payload.pairingId ||
    !payload.pairingCode ||
    !payload.expiresAt ||
    !payload.projectId ||
    !payload.sessionId
  ) {
    throw new MobileUiError('qrInvalid');
  }
  return payload as MobileAgentQrPayload;
}

export async function loginWithPassword(
  qrPayload: MobileAgentQrPayload,
  input: LoginInput,
): Promise<LocodeLoginResult> {
  const baseUrl = normalizeBaseUrl(qrPayload.locodeApiBaseUrl ?? qrPayload.baseUrl);
  const login = await requestJson(baseUrl, '/sys/auth/login', {
    method: 'POST',
    body: {
      username: input.username,
      password: input.password,
      checkCode: input.checkCode ?? '',
      autoLogin: true,
      loginSource: 'mobile-agent',
    },
  });
  const loginToken = tokenFromResponse(login.response) ?? tokenFromPayload(login.payload);
  const loginInfo = await requestJson(baseUrl, '/sys/auth/loginInfo', { token: loginToken });
  const token =
    loginToken ?? tokenFromResponse(loginInfo.response) ?? tokenFromPayload(loginInfo.payload);
  if (!token) {
    throw new MobileUiError('tokenMissing');
  }
  const currentUser = await requestJson(baseUrl, '/sys/auth/currentUser', { token });
  return {
    token,
    loginInfo: recordOrUndefined(unwrapPayload(loginInfo.payload)),
    user: recordOrUndefined(unwrapPayload(currentUser.payload)),
  };
}

export async function claimPairing(
  qrPayload: MobileAgentQrPayload,
  token: string,
): Promise<PairingClaimResponse> {
  const response = await requestJson(
    qrPayload.baseUrl,
    `/api/agent/mobile/pairings/${qrPayload.pairingId}/claim`,
    {
      method: 'POST',
      token,
      body: { pairingCode: qrPayload.pairingCode },
    },
  );
  return unwrapPayload(response.payload) as PairingClaimResponse;
}

export function buildMobileSocketUrl(claim: PairingClaimResponse): string {
  const url = new URL(claim.wsUrl);
  url.searchParams.set('role', 'mobile');
  url.searchParams.set('pairingId', claim.pairingId);
  url.searchParams.set('token', claim.connectToken);
  return url.toString();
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
): Promise<{ response: Response; payload: unknown }> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers['x-auth-token'] = options.token;
  if (options.body !== undefined && method !== 'GET') headers['Content-Type'] = 'application/json';
  const response = await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, {
    method,
    headers,
    body: options.body !== undefined && method !== 'GET' ? JSON.stringify(options.body) : undefined,
  });
  const payload = await readJson(response);
  if (!response.ok) {
    const message = errorMessageFromPayload(payload);
    if (message) throw new Error(message);
    throw new MobileUiError('requestFailed', { status: response.status });
  }
  const unwrapped = unwrapPayload(payload);
  return { response, payload: unwrapped };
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

function unwrapPayload(payload: unknown): unknown {
  if (!isRecord(payload) || !Object.prototype.hasOwnProperty.call(payload, 'code')) {
    return payload;
  }
  const code = Number(payload.code);
  if (Number.isFinite(code) && code !== 0) {
    const message = errorMessageFromPayload(payload);
    if (message) throw new Error(message);
    throw new MobileUiError('backendRequestFailed');
  }
  return payload.data;
}

function tokenFromResponse(response: Response): string | undefined {
  return (
    response.headers.get('x-auth-token')?.trim() ||
    response.headers.get('X-Auth-Token')?.trim() ||
    response.headers
      .get('authorization')
      ?.replace(/^Bearer\s+/i, '')
      .trim() ||
    undefined
  );
}

function tokenFromPayload(payload: unknown): string | undefined {
  const unwrapped = unwrapPayload(payload);
  if (!isRecord(unwrapped)) return undefined;
  return firstString(unwrapped, ['accessToken', 'token', 'authToken']);
}

function errorMessageFromPayload(payload: unknown): string | undefined {
  if (!isRecord(payload)) return undefined;
  const data = isRecord(payload.data) ? payload.data : undefined;
  return (
    firstString(data ?? {}, ['originMessage', 'message', 'error']) ??
    firstString(payload, ['message', 'error'])
  );
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function recordOrUndefined(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}
