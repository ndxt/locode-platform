import { shellText } from './i18n';
import {
  LocodeApiClient,
  LocodeApiError,
  clearLocodeAuthCache,
  clearLocodeAutoLoginCredential,
  getAccessToken,
  getLocodeAutoLoginCredential,
  getLocodeCache,
  resolveLocodeApiPrefix,
  setLocodeAutoLoginCredential,
  setLocodeCache,
} from './client';
import type { LocodeShellContext } from './context';

export interface LocodeSessionUser {
  displayName: string;
  loginName: string;
  userCode?: string;
  avatarUrl?: string;
  raw: Record<string, unknown>;
}

export interface LocodeSessionInfo {
  accessToken?: string;
  topUnit?: string;
  tenantName?: string;
  applicationId?: string;
  loginSource?: string;
  loginType?: string;
  raw: Record<string, unknown>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

export function normalizeUser(payload: unknown): LocodeSessionUser {
  const raw = isRecord(payload) ? payload : {};
  const displayName = firstString(raw, [
    'userName',
    'displayName',
    'name',
    'username',
    'loginName',
    'userCode',
  ]);
  const loginName =
    firstString(raw, ['loginName', 'username', 'userCode', 'email', 'phoneNumber']) ??
    displayName ??
    '未命名用户';
  const userCode = firstString(raw, ['userCode', 'loginName', 'username']);
  const avatarUrl = firstString(raw, ['avatarImage', 'avatarUrl', 'headImage', 'iconUri', 'photo']);
  return {
    get displayName() {
      return displayName ?? shellText('messages.unnamedUser');
    },
    loginName,
    ...(userCode ? { userCode } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    raw,
  };
}

/**
 * Resolve the session user's avatar to a displayable URL.
 * `currentUser.avatarImage` stores a file id; the IDE title bar and admin
 * pages render it through the file preview endpoint.
 */
export function resolveLocodeUserAvatarUrl(
  user: Pick<LocodeSessionUser, 'avatarUrl'> | undefined | null,
): string | undefined {
  const avatarFileId = user?.avatarUrl?.trim();
  return avatarFileId
    ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(avatarFileId)}`
    : undefined;
}

export function normalizeLoginInfo(payload: unknown): LocodeSessionInfo {
  const raw = isRecord(payload) ? payload : {};
  const accessToken = firstString(raw, ['accessToken']);
  const topUnit = firstString(raw, ['topUnit']);
  const tenantName = firstString(raw, ['tenantName', 'topUnitName', 'unitName']);
  const applicationId = firstString(raw, ['applicationId']);
  const loginSource = firstString(raw, ['loginSource']);
  const loginType = firstString(raw, ['loginType']);
  return {
    ...(accessToken ? { accessToken } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(loginSource ? { loginSource } : {}),
    ...(loginType ? { loginType } : {}),
    raw,
  };
}

export function persistAuthenticatedSession(
  user: LocodeSessionUser,
  loginInfo: LocodeSessionInfo,
): void {
  setLocodeCache({
    ...(loginInfo.accessToken ? { accessToken: loginInfo.accessToken } : {}),
    user,
    loginInfo,
  });
  persistAutoLoginCredential(user, loginInfo);
}

/**
 * autoLogin 凭证与主缓存分离存放：主缓存会在任意 401 时被清空、
 * 也可能被响应头里的匿名 session id 覆盖，凭证必须不受这两个路径影响，
 * 仅在显式登出时清除。
 */
function persistAutoLoginCredential(user: LocodeSessionUser, loginInfo: LocodeSessionInfo): void {
  const accessToken = loginInfo.accessToken;
  if (!accessToken) {
    return;
  }
  if (user.userCode) setLocodeAutoLoginCredential({ userCode: user.userCode, accessToken });
}

export function isUnauthorizedError(error: unknown): boolean {
  return (
    error instanceof LocodeApiError &&
    [error.httpStatus, error.businessCode].some((code) => code === 401 || code === 302)
  );
}

function getNestedRecord(record: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = record[key];
  return isRecord(value) ? value : {};
}

function buildAutoLoginBody(): { userCode: string; accessToken: string } | undefined {
  const credential = getLocodeAutoLoginCredential();
  if (credential) return credential;
  const cache = getLocodeCache();
  const cachedUser = getNestedRecord(cache, 'user');
  const cachedLogin = getNestedRecord(cache, 'loginInfo');
  const userCode =
    firstString(cachedUser, ['userCode']) ??
    firstString(getNestedRecord(cachedUser, 'raw'), ['userCode']);
  const accessToken =
    firstString(cache, ['accessToken']) ??
    firstString(cachedLogin, ['accessToken']) ??
    firstString(getNestedRecord(cachedLogin, 'raw'), ['accessToken']);
  return userCode && accessToken ? { userCode, accessToken } : undefined;
}

export function hasRestorableLocodeSession(context: LocodeShellContext | null): boolean {
  return Boolean(
    getAccessToken() ||
    getLocodeCache().user ||
    context?.bootstrapToken ||
    getLocodeAutoLoginCredential(),
  );
}

export async function logoutLocodeSession(
  client: LocodeApiClient,
  options?: { localOnly?: boolean },
) {
  try {
    if (!options?.localOnly) await client.request('/sys/auth/logout', { method: 'POST' });
  } finally {
    clearLocodeAutoLoginCredential();
    clearLocodeAuthCache();
  }
}

export async function readLocodeSession(client: LocodeApiClient, signal?: AbortSignal) {
  const options = { unauthorizedMode: 'throw' as const, signal };
  const currentUser = () => client.request('/sys/auth/currentUser', options);
  let userResponse: unknown;
  try {
    userResponse = await currentUser();
  } catch (error) {
    if (!isUnauthorizedError(error)) throw error;
    const body = buildAutoLoginBody();
    if (!body) throw error;
    try {
      await client.request('/sys/auth/autoLogin', { ...options, method: 'POST', body });
    } catch (autoLoginError) {
      if (
        autoLoginError instanceof LocodeApiError &&
        autoLoginError.httpStatus === 200 &&
        autoLoginError.category === 'validation'
      ) {
        return null;
      }
      throw autoLoginError;
    }
    userResponse = await currentUser();
  }
  const loginInfo = await client.request('/sys/auth/loginInfo', options);
  return {
    user: normalizeUser(userResponse),
    loginInfo: normalizeLoginInfo(loginInfo),
  };
}
