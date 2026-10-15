export interface HeaderSource {
  get(name: string): string | null;
}

export interface UnwrapSuccess {
  ok: true;
  data: unknown;
}

export interface UnwrapFailure {
  ok: false;
  authRequired: boolean;
  message?: string;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

export function readHeaderToken(headers: HeaderSource): string | undefined {
  const headerToken = headers.get('x-auth-token')?.trim() || headers.get('X-Auth-Token')?.trim();
  if (headerToken) return headerToken;
  const authorization = headers
    .get('authorization')
    ?.replace(/^Bearer\s+/i, '')
    .trim();
  return authorization || undefined;
}

export function unwrapData(payload: unknown): UnwrapSuccess | UnwrapFailure {
  if (!isRecord(payload) || !Object.prototype.hasOwnProperty.call(payload, 'code')) {
    return { ok: true, data: payload };
  }
  const code = Number(payload.code);
  if (Number.isFinite(code) && code !== 0) {
    const message = readErrorMessage(payload);
    return {
      ok: false,
      authRequired: code === 401 || code === 302,
      ...(message ? { message } : {}),
    };
  }
  return { ok: true, data: payload.data };
}

export function readPayloadToken(payload: unknown): string | undefined {
  const unwrapped = unwrapData(payload);
  if (!unwrapped.ok || !isRecord(unwrapped.data)) return undefined;
  return firstString(unwrapped.data, ['accessToken', 'token', 'authToken']);
}

export function readErrorMessage(payload: unknown): string | undefined {
  if (!isRecord(payload)) return undefined;
  const data = isRecord(payload.data) ? payload.data : undefined;
  return (
    firstString(data ?? {}, ['originMessage', 'message', 'error']) ??
    firstString(payload, ['message', 'error'])
  );
}

export function encodeBase64(bytes: Uint8Array): string {
  let result = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = index + 1 < bytes.length ? bytes[index + 1] : undefined;
    const third = index + 2 < bytes.length ? bytes[index + 2] : undefined;
    const chunk = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    result += BASE64_ALPHABET[(chunk >> 18) & 63];
    result += BASE64_ALPHABET[(chunk >> 12) & 63];
    result += second === undefined ? '=' : BASE64_ALPHABET[(chunk >> 6) & 63];
    result += third === undefined ? '=' : BASE64_ALPHABET[chunk & 63];
  }
  return result;
}

export function toImageDataUri(contentType: string, bytes: Uint8Array): string {
  const type = /^image\/[a-z0-9.+-]+$/i.test(contentType) ? contentType : 'image/png';
  return `data:${type};base64,${encodeBase64(bytes)}`;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
