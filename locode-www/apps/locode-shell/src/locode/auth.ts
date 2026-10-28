import { shellText } from './i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocodeShellContext } from './context';
import { useLoginConfig } from './login-config';
import {
  LocodeApiClient,
  LocodeApiError,
  LOCODE_USER_PROFILE_UPDATED_EVENT,
  clearLocodeAuthCache,
  clearLocodeAutoLoginCredential,
  clearLocodeBootstrapAuth,
  getAccessToken,
  getLocodeAutoLoginCredential,
  getLocodeCache,
  resolveLocodeApiPrefix,
  setAccessToken,
  setLocodeAutoLoginCredential,
  setLocodeCache,
  setLocodeBootstrapAuth,
} from './client';

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const DEV_AUTH_BYPASS_KEY = 'locode.devAuthBypass';
const DEV_AUTH_USER_CODE_KEY = 'locode.devAuthUserCode';
const DEV_AUTH_TOP_UNIT_KEY = 'locode.devAuthTopUnit';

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

export interface LocodeAuthState {
  status: 'checking' | 'authenticated' | 'unauthenticated' | 'unavailable';
  error?: string;
  user?: LocodeSessionUser;
  loginInfo?: LocodeSessionInfo;
}

export interface LocodeLdapDirectory {
  directoryId: string;
  directoryName: string;
  directoryType?: string;
  canLogin?: boolean;
  topUnit?: string;
  raw: Record<string, unknown>;
}

export interface LocodeLoginPayload {
  username: string;
  password: string;
  checkCode?: string;
  autoLogin?: boolean;
  mode: 'password' | 'ldap';
  directoryId?: string;
}

export interface LocodeRegisterPayload {
  userName: string;
  loginName: string;
  loginCode: string;
  verifyCode: string;
  password: string;
}

export interface LocodeResetPasswordPayload {
  loginCode: string;
  verifyCode: string;
  newPassword: string;
}

export type LocodeLoginHostAction = 'changePassword';

export interface LocodeLoginHostChangePasswordPayload {
  username: string;
  password: string;
  newPassword: string;
  checkCode?: string;
}

export interface LocodeLoginHostInvokeResult {
  ok: boolean;
  reason?: string;
}

export interface LocodeSendVerifyCodePayload {
  verifyType: 'R' | 'F';
  loginCode: string;
  captchaCode: string;
  userCode?: string;
}

export interface UseLocodeAuthOptions {
  enabled?: boolean;
  listenUnauthorized?: boolean;
  loadDirectories?: boolean;
}

function getDeviceFingerprint(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'Unknown_server';
  }
  const ua = navigator.userAgent;
  let os = 'Other';
  if (/Windows/i.test(ua)) {
    os = 'Win';
  } else if (/HarmonyOS/i.test(ua)) {
    os = 'Harmony';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
  } else if (/iPhone/i.test(ua)) {
    os = 'iOS';
  } else if (/iPad/i.test(ua)) {
    os = 'iPadOS';
  } else if (/Mac OS X/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'Other';
  if (/Edg\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/Firefox/i.test(ua)) {
    browser = 'Firefox';
  } else if (/Chrome/i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari/i.test(ua)) {
    browser = 'Safari';
  } else if (/MSIE|Trident/i.test(ua)) {
    browser = 'IE';
  } else if (/MicroMessenger/i.test(ua)) {
    browser = 'WeChat';
  }

  const screenSize = typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : 'unknown';
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const data = [
    ua,
    screenSize,
    window.devicePixelRatio,
    timeZone,
    navigator.language,
    navigator.hardwareConcurrency,
    navigator.platform,
  ].join('|');
  let hash = 0;
  for (let i = 0; i < data.length; i += 1) {
    hash = ((hash << 5) - hash + data.charCodeAt(i)) | 0;
  }
  return `${os}_${browser}_${Math.abs(hash).toString(36)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function isTruthyFlag(value: string | null): boolean {
  return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

function isFalsyFlag(value: string | null): boolean {
  return value === '0' || value === 'false' || value === 'no' || value === 'off';
}

function readDevAuthBypass(context: LocodeShellContext | null): LocodeAuthState | undefined {
  const viteEnv = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  if (viteEnv?.DEV !== true || typeof window === 'undefined') {
    return undefined;
  }
  const params = new URLSearchParams(window.location.search);
  const bypassFlag = params.get('locodeDevAuth') ?? params.get('devAuth');
  if (isFalsyFlag(bypassFlag)) {
    window.localStorage.removeItem(DEV_AUTH_BYPASS_KEY);
    return undefined;
  }
  if (isTruthyFlag(bypassFlag)) {
    window.localStorage.setItem(DEV_AUTH_BYPASS_KEY, '1');
  }
  const userCode =
    params.get('devUser')?.trim() ||
    window.localStorage.getItem(DEV_AUTH_USER_CODE_KEY)?.trim() ||
    'admin';
  const topUnit =
    params.get('devTopUnit')?.trim() ||
    window.localStorage.getItem(DEV_AUTH_TOP_UNIT_KEY)?.trim() ||
    undefined;
  if (params.has('devUser')) {
    window.localStorage.setItem(DEV_AUTH_USER_CODE_KEY, userCode);
  }
  if (params.has('devTopUnit')) {
    if (topUnit) {
      window.localStorage.setItem(DEV_AUTH_TOP_UNIT_KEY, topUnit);
    } else {
      window.localStorage.removeItem(DEV_AUTH_TOP_UNIT_KEY);
    }
  }
  if (
    !isTruthyFlag(bypassFlag) &&
    !isTruthyFlag(window.localStorage.getItem(DEV_AUTH_BYPASS_KEY))
  ) {
    return undefined;
  }
  return {
    status: 'authenticated',
    user: {
      displayName: `Dev ${userCode}`,
      loginName: userCode,
      userCode,
      raw: {
        devAuthBypass: true,
        userCode,
      },
    },
    loginInfo: {
      ...(topUnit ? { topUnit } : {}),
      ...(context?.applicationId ? { applicationId: context.applicationId } : {}),
      loginType: 'dev-auth-bypass',
      raw: {
        devAuthBypass: true,
        ...(topUnit ? { topUnit } : {}),
        ...(context?.applicationId ? { applicationId: context.applicationId } : {}),
      },
    },
  };
}

function normalizeUser(payload: unknown): LocodeSessionUser {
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

function normalizeLoginInfo(payload: unknown): LocodeSessionInfo {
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

function mergeLoginInfoWithBootstrap(
  loginInfo: LocodeSessionInfo,
  context: LocodeShellContext | null,
): LocodeSessionInfo {
  const fallbackTopUnit = loginInfo.topUnit ?? context?.bootstrapTopUnit;
  const fallbackApplicationId = loginInfo.applicationId ?? context?.applicationId;
  return {
    ...loginInfo,
    ...(fallbackTopUnit ? { topUnit: fallbackTopUnit } : {}),
    ...(fallbackApplicationId ? { applicationId: fallbackApplicationId } : {}),
    raw: {
      ...loginInfo.raw,
      ...(fallbackTopUnit ? { topUnit: fallbackTopUnit } : {}),
      ...(fallbackApplicationId ? { applicationId: fallbackApplicationId } : {}),
    },
  };
}

function persistAuthenticatedSession(user: LocodeSessionUser, loginInfo: LocodeSessionInfo): void {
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
  const userCode = user.userCode ?? user.loginName;
  setLocodeAutoLoginCredential({
    userCode,
    username: user.loginName,
    accessToken,
    ...(loginInfo.loginSource ? { loginSource: loginInfo.loginSource } : {}),
    ...(loginInfo.topUnit ? { topUnit: loginInfo.topUnit } : {}),
    ...(loginInfo.applicationId ? { applicationId: loginInfo.applicationId } : {}),
  });
}

function isUnauthorizedError(error: unknown): boolean {
  return (
    error instanceof LocodeApiError &&
    [error.httpStatus, error.businessCode].some((code) => code === 401 || code === 302)
  );
}

function getNestedRecord(record: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = record[key];
  return isRecord(value) ? value : {};
}

function buildAutoLoginBody(
  context: LocodeShellContext | null,
): Record<string, string> | undefined {
  const credential = getLocodeAutoLoginCredential();
  const cache = getLocodeCache();
  const cachedUser = getNestedRecord(cache, 'user');
  const cachedUserRaw = getNestedRecord(cachedUser, 'raw');
  const cachedLoginInfo = getNestedRecord(cache, 'loginInfo');
  const cachedLoginInfoRaw = getNestedRecord(cachedLoginInfo, 'raw');
  const cachedBootstrapAuth = getNestedRecord(cache, 'bootstrapAuth');

  const accessToken =
    credential?.accessToken ||
    firstString(cache, ['accessToken']) ||
    firstString(cachedLoginInfo, ['accessToken']) ||
    firstString(cachedLoginInfoRaw, ['accessToken']);
  const userCode =
    credential?.userCode ||
    firstString(cachedUser, ['userCode']) ||
    firstString(cachedUserRaw, ['userCode', 'loginName', 'username']);
  const username =
    credential?.username ||
    firstString(cachedUser, ['loginName', 'username', 'userCode']) ||
    firstString(cachedUserRaw, ['loginName', 'username', 'emailId', 'phoneNumber', 'userCode']);

  if (!accessToken || !userCode || !username) {
    return undefined;
  }

  const loginSource =
    credential?.loginSource ||
    firstString(cachedLoginInfo, ['loginSource']) ||
    firstString(cachedLoginInfoRaw, ['loginSource']);
  const topUnit =
    credential?.topUnit ||
    firstString(cachedLoginInfo, ['topUnit']) ||
    firstString(cachedLoginInfoRaw, ['topUnit']) ||
    firstString(cachedBootstrapAuth, ['topUnit']) ||
    context?.bootstrapTopUnit;
  const applicationId =
    credential?.applicationId ||
    firstString(cachedLoginInfo, ['applicationId']) ||
    firstString(cachedLoginInfoRaw, ['applicationId']) ||
    firstString(cachedBootstrapAuth, ['applicationId']) ||
    context?.applicationId;

  return {
    userCode,
    username,
    accessToken,
    ...(loginSource ? { loginSource } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(applicationId ? { applicationId } : {}),
  };
}

export function normalizeLdapDirectories(payload: unknown): LocodeLdapDirectory[] {
  if (!Array.isArray(payload)) {
    return [];
  }
  return payload
    .map((item) => {
      const raw = isRecord(item) ? item : {};
      const directoryId = firstString(raw, ['directoryId']);
      if (!directoryId) {
        return null;
      }
      return {
        directoryId,
        directoryName: firstString(raw, ['directoryName']) ?? directoryId,
        ...(firstString(raw, ['directoryType'])
          ? { directoryType: firstString(raw, ['directoryType']) }
          : {}),
        ...(typeof raw.canLogin === 'boolean' ? { canLogin: raw.canLogin } : {}),
        ...(firstString(raw, ['topUnit']) ? { topUnit: firstString(raw, ['topUnit']) } : {}),
        raw,
      };
    })
    .filter((item): item is LocodeLdapDirectory => Boolean(item));
}

/**
 * 过滤出可走 /sys/ldap/login 的目录：canLogin 未关闭，且目录类型为空或 LDAP
 * （与后端 LdapUserManagerImpl#isLdapDirectory 的判定保持一致）。
 */
export function filterLoginLdapDirectories(
  directories: readonly LocodeLdapDirectory[],
): LocodeLdapDirectory[] {
  return directories.filter(
    (item) =>
      item.canLogin !== false &&
      (!item.directoryType || item.directoryType.toUpperCase() === 'LDAP'),
  );
}

function buildVerifyChannelPayload(loginCode: string): Record<string, unknown> {
  if (loginCode.includes('@')) {
    return {
      verifyChannel: 'E',
      emailNo: loginCode,
    };
  }
  return {
    verifyChannel: 'P',
    phoneNumber: loginCode,
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (isRecord(error)) {
    const data = isRecord(error.data) ? error.data : undefined;
    const originMessage =
      (typeof data?.originMessage === 'string' && data.originMessage) ||
      (typeof error.originMessage === 'string' && error.originMessage) ||
      (typeof error.message === 'string' && error.message) ||
      '';
    return originMessage;
  }
  return '';
}

export function isPasswordExpiredError(error: unknown): boolean {
  const message = getErrorMessage(error);
  const text = message.trim();
  if (!text) {
    return false;
  }
  return (
    text.includes('密码已过期') ||
    text.includes('password_expired') ||
    /password\s+has\s+expired/i.test(text)
  );
}

export async function invokeLoginHostAction(
  action: LocodeLoginHostAction,
  payload: LocodeLoginHostChangePasswordPayload,
): Promise<LocodeLoginHostInvokeResult> {
  const client = new LocodeApiClient();
  switch (action) {
    case 'changePassword':
      await client.request('/sys/person/changePassword', {
        method: 'PUT',
        body: {
          password: payload.password,
          newPassword: payload.newPassword,
          checkCode: payload.checkCode,
        },
      });
      return { ok: true };
    default:
      return { ok: false, reason: shellText('messages.invalidLoginHostAction') };
  }
}

export function useLocodeAuth(
  context: LocodeShellContext | null,
  options: UseLocodeAuthOptions = {},
) {
  const enabled = options.enabled ?? true;
  const client = useMemo(() => new LocodeApiClient(), []);
  const loginConfig = useLoginConfig(client, enabled);
  const [state, setState] = useState<LocodeAuthState>({ status: 'checking' });
  const [ldapDirectories, setLdapDirectories] = useState<LocodeLdapDirectory[]>([]);
  const [ldapDirectoriesLoading, setLdapDirectoriesLoading] = useState(false);
  const refreshTicketRef = useRef(0);
  const bootstrapConsumedRef = useRef(false);
  const captchaRequestRef = useRef<Promise<string> | null>(null);
  const captchaUrlRef = useRef<string | null>(null);
  const captchaVersionRef = useRef(0);

  const clearCaptcha = useCallback(() => {
    captchaVersionRef.current += 1;
    captchaRequestRef.current = null;
    if (captchaUrlRef.current?.startsWith('blob:')) {
      URL.revokeObjectURL(captchaUrlRef.current);
    }
    captchaUrlRef.current = null;
  }, []);

  const applyBootstrapAuth = useCallback(() => {
    if (bootstrapConsumedRef.current) {
      return;
    }
    bootstrapConsumedRef.current = true;
    if (!context?.bootstrapToken && !context?.bootstrapTopUnit && !context?.applicationId) {
      return;
    }
    setLocodeBootstrapAuth({
      ...(context?.bootstrapToken ? { accessToken: context.bootstrapToken } : {}),
      ...(context?.bootstrapTopUnit ? { topUnit: context.bootstrapTopUnit } : {}),
      ...(context?.applicationId ? { applicationId: context.applicationId } : {}),
    });
  }, [context?.applicationId, context?.bootstrapToken, context?.bootstrapTopUnit]);

  const markUnauthenticated = useCallback(() => {
    clearCaptcha();
    const devBypassState = readDevAuthBypass(context);
    if (devBypassState) {
      setState(devBypassState);
      return;
    }
    clearLocodeAuthCache();
    setState({ status: 'unauthenticated' });
  }, [clearCaptcha, context]);

  const refreshSession = useCallback(async () => {
    const devBypassState = readDevAuthBypass(context);
    if (devBypassState) {
      setState(devBypassState);
      return true;
    }
    applyBootstrapAuth();
    const ticket = Date.now();
    refreshTicketRef.current = ticket;

    // Skip the currentUser call if there's nothing to restore from.
    // Without a cached user, bootstrap token, or the protected autoLogin
    // credential, currentUser would return 401 anyway (no session cookie
    // expected on fresh login).
    const cache = getLocodeCache();
    if (
      !getAccessToken() &&
      !cache.user &&
      !context?.bootstrapToken &&
      !getLocodeAutoLoginCredential()
    ) {
      markUnauthenticated();
      return false;
    }

    setState((previous) => ({
      status: 'checking',
      ...(previous.user ? { user: previous.user } : {}),
      ...(previous.loginInfo ? { loginInfo: previous.loginInfo } : {}),
    }));
    try {
      const loadCurrentUser = async () =>
        await client.request('/sys/auth/currentUser', {
          unauthorizedMode: 'throw',
        });
      const loadSession = async (userResponse: unknown) => {
        const loginInfoResponse = await client.request('/sys/auth/loginInfo', {
          unauthorizedMode: 'throw',
        });
        if (refreshTicketRef.current !== ticket) {
          return false;
        }
        const nextUser = normalizeUser(userResponse);
        const nextLoginInfo = mergeLoginInfoWithBootstrap(
          normalizeLoginInfo(loginInfoResponse),
          context,
        );
        if (nextLoginInfo.accessToken) {
          setAccessToken(nextLoginInfo.accessToken);
        }
        persistAuthenticatedSession(nextUser, nextLoginInfo);
        clearLocodeBootstrapAuth();
        setState({
          status: 'authenticated',
          user: nextUser,
          loginInfo: nextLoginInfo,
        });
        return true;
      };

      let userResponse: unknown;
      try {
        userResponse = await loadCurrentUser();
      } catch (error) {
        if (!isUnauthorizedError(error)) {
          throw error;
        }
        const autoLoginBody = buildAutoLoginBody(context);
        if (!autoLoginBody) {
          throw error;
        }
        try {
          await client.request('/sys/auth/autoLogin', {
            method: 'POST',
            body: autoLoginBody,
            unauthorizedMode: 'throw',
          });
        } catch (error) {
          if (
            error instanceof LocodeApiError &&
            error.httpStatus === 200 &&
            error.category === 'validation'
          ) {
            markUnauthenticated();
            return false;
          }
          throw error;
        }
        userResponse = await loadCurrentUser();
      }
      return await loadSession(userResponse);
    } catch (error) {
      if (refreshTicketRef.current === ticket) {
        if (isUnauthorizedError(error)) markUnauthenticated();
        else
          setState((previous) => ({
            ...previous,
            status: 'unavailable',
            error: error instanceof Error ? error.message : String(error),
          }));
      }
      return false;
    }
  }, [applyBootstrapAuth, client, context, markUnauthenticated]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    void refreshSession();
  }, [enabled, refreshSession]);

  useEffect(() => {
    if (!enabled || state.status !== 'authenticated' || !state.user || !state.loginInfo) return;
    const handleProfileUpdated = (event: Event) => {
      const profile = (event as CustomEvent<unknown>).detail;
      if (!isRecord(profile) || profile.userCode !== state.user?.userCode) return;
      const user = normalizeUser(profile);
      if (JSON.stringify(user) === JSON.stringify(state.user)) return;
      persistAuthenticatedSession(user, state.loginInfo!);
      setState({ status: 'authenticated', user, loginInfo: state.loginInfo! });
    };
    window.addEventListener(LOCODE_USER_PROFILE_UPDATED_EVENT, handleProfileUpdated);
    return () =>
      window.removeEventListener(LOCODE_USER_PROFILE_UPDATED_EVENT, handleProfileUpdated);
  }, [enabled, state]);

  const loadLdapDirectories = useCallback(async () => {
    setLdapDirectoriesLoading(true);
    try {
      const response = await client.request<unknown>('/sys/user-directory/listCanLogin/LDAP');
      const directories = filterLoginLdapDirectories(normalizeLdapDirectories(response));
      setLdapDirectories(directories);
      return directories;
    } finally {
      setLdapDirectoriesLoading(false);
    }
  }, [client]);

  useEffect(() => {
    if (!enabled || options.loadDirectories === false || state.status !== 'unauthenticated') {
      return;
    }
    void loadLdapDirectories().catch(() => {
      setLdapDirectories([]);
    });
  }, [enabled, options.loadDirectories, loadLdapDirectories, state.status]);

  useEffect(() => {
    if (!enabled || options.listenUnauthorized === false || state.status === 'unauthenticated') {
      return;
    }
    const handleUnauthorized = () => {
      markUnauthenticated();
    };
    window.addEventListener(LOCODE_AUTH_REQUIRED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(LOCODE_AUTH_REQUIRED_EVENT, handleUnauthorized);
    };
  }, [enabled, options.listenUnauthorized, markUnauthenticated, state.status]);

  const login = useCallback(
    async (payload: LocodeLoginPayload) => {
      const loginSource = getDeviceFingerprint();
      const requestBody = {
        username: payload.username,
        password: payload.password,
        ...(loginConfig.captchaEnabled && payload.checkCode
          ? { checkCode: payload.checkCode }
          : {}),
        autoLogin: true,
        loginSource,
        ...(payload.mode === 'ldap' && payload.directoryId
          ? { directoryId: payload.directoryId }
          : {}),
      };
      await client.request(payload.mode === 'ldap' ? '/sys/ldap/login' : '/sys/auth/login', {
        method: 'POST',
        body: requestBody,
      });
      clearLocodeBootstrapAuth();
      try {
        const currentUser = await client.request('/sys/auth/currentUser', {
          unauthorizedMode: 'throw',
        });
        const loginInfoResponse = await client.request('/sys/auth/loginInfo', {
          unauthorizedMode: 'throw',
        });
        const nextUser = normalizeUser(currentUser);
        const nextLoginInfo = mergeLoginInfoWithBootstrap(
          normalizeLoginInfo(loginInfoResponse),
          context,
        );
        if (nextLoginInfo.accessToken) {
          setAccessToken(nextLoginInfo.accessToken);
        }
        persistAuthenticatedSession(nextUser, nextLoginInfo);
        clearCaptcha();
        setState({
          status: 'authenticated',
          user: nextUser,
          loginInfo: nextLoginInfo,
        });
        return true;
      } catch (error) {
        if (isPasswordExpiredError(error)) {
          throw error;
        }
        return false;
      }
    },
    [clearCaptcha, client, context, loginConfig.captchaEnabled],
  );

  const logout = useCallback(
    async (options?: { localOnly?: boolean }) => {
      clearCaptcha();
      refreshTicketRef.current = -1;
      try {
        if (!options?.localOnly) await client.request('/sys/auth/logout', { method: 'POST' });
      } finally {
        clearLocodeAutoLoginCredential();
        markUnauthenticated();
      }
    },
    [clearCaptcha, client, markUnauthenticated],
  );

  const loadCaptcha = useCallback(async () => {
    while (true) {
      const captchaVersion = captchaVersionRef.current;
      let request = captchaRequestRef.current;
      if (!request) {
        const previousCaptchaUrl = captchaUrlRef.current;
        request = client
          .createObjectUrl(`/sys/auth/captcha?rand=${Math.random()}`)
          .then((nextCaptchaUrl) => {
            if (captchaVersionRef.current !== captchaVersion) {
              if (nextCaptchaUrl.startsWith('blob:')) {
                URL.revokeObjectURL(nextCaptchaUrl);
              }
              return nextCaptchaUrl;
            }
            if (
              previousCaptchaUrl &&
              previousCaptchaUrl !== nextCaptchaUrl &&
              previousCaptchaUrl.startsWith('blob:')
            ) {
              URL.revokeObjectURL(previousCaptchaUrl);
            }
            captchaUrlRef.current = nextCaptchaUrl;
            return nextCaptchaUrl;
          })
          .finally(() => {
            if (captchaRequestRef.current === request) {
              captchaRequestRef.current = null;
            }
          });
        captchaRequestRef.current = request;
      }

      const captchaUrl = await request;
      if (captchaVersionRef.current === captchaVersion && captchaUrlRef.current === captchaUrl) {
        return captchaUrl;
      }
    }
  }, [client]);

  const loadFreshCaptcha = useCallback(async () => {
    return await client.createObjectUrl(`/sys/auth/captcha?rand=${Math.random()}`);
  }, [client]);

  const sendVerifyCode = useCallback(
    async (payload: LocodeSendVerifyCodePayload) => {
      await client.request('/sys/auth/sendVerifyCode', {
        method: 'POST',
        body: {
          verifyType: payload.verifyType,
          captchaCode: payload.captchaCode,
          ...(payload.userCode ? { userCode: payload.userCode } : {}),
          ...buildVerifyChannelPayload(payload.loginCode),
        },
      });
    },
    [client],
  );

  const register = useCallback(
    async (payload: LocodeRegisterPayload) => {
      await client.request('/sys/person/register', {
        method: 'POST',
        body: {
          userName: payload.userName,
          loginName: payload.loginName,
          verifyCode: payload.verifyCode,
          password: payload.password,
          ...buildVerifyChannelPayload(payload.loginCode),
        },
      });
    },
    [client],
  );

  const resetPassword = useCallback(
    async (payload: LocodeResetPasswordPayload) => {
      await client.request('/sys/person/resetPassword', {
        method: 'PUT',
        body: {
          userCode: payload.loginCode,
          verifyCode: payload.verifyCode,
          newPassword: payload.newPassword,
          ...buildVerifyChannelPayload(payload.loginCode),
        },
      });
    },
    [client],
  );

  useEffect(() => {
    return () => {
      clearCaptcha();
    };
  }, [clearCaptcha]);

  return {
    ...loginConfig,
    state,
    login,
    logout,
    refreshSession,
    loadCaptcha,
    loadFreshCaptcha,
    ldapDirectories,
    ldapDirectoriesLoading,
    loadLdapDirectories,
    sendVerifyCode,
    register,
    resetPassword,
  };
}
