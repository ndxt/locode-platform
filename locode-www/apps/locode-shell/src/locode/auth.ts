import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocodeShellContext } from './context';
import {
  LocodeApiClient,
  clearLocodeAuthCache,
  clearLocodeBootstrapAuth,
  setAccessToken,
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
  loginType?: string;
  raw: Record<string, unknown>;
}

export interface LocodeAuthState {
  status: 'checking' | 'authenticated' | 'unauthenticated';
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

export interface UseLocodeAuthOptions {
  enabled?: boolean;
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
  const displayName =
    firstString(raw, ['userName', 'displayName', 'name', 'username', 'loginName', 'userCode']) ??
    '未命名用户';
  const loginName =
    firstString(raw, ['loginName', 'username', 'userCode', 'email', 'phoneNumber']) ?? displayName;
  const userCode = firstString(raw, ['userCode', 'loginName', 'username']);
  const avatarUrl = firstString(raw, ['avatarUrl', 'headImage', 'iconUri', 'photo']);
  return {
    displayName,
    loginName,
    ...(userCode ? { userCode } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    raw,
  };
}

function normalizeLoginInfo(payload: unknown): LocodeSessionInfo {
  const raw = isRecord(payload) ? payload : {};
  const accessToken = firstString(raw, ['accessToken']);
  const topUnit = firstString(raw, ['topUnit']);
  const tenantName = firstString(raw, ['tenantName', 'topUnitName', 'unitName']);
  const applicationId = firstString(raw, ['applicationId']);
  const loginType = firstString(raw, ['loginType']);
  return {
    ...(accessToken ? { accessToken } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(applicationId ? { applicationId } : {}),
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

function normalizeLdapDirectories(payload: unknown): LocodeLdapDirectory[] {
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

export function useLocodeAuth(
  context: LocodeShellContext | null,
  options: UseLocodeAuthOptions = {},
) {
  const enabled = options.enabled ?? true;
  const client = useMemo(() => new LocodeApiClient(), []);
  const [state, setState] = useState<LocodeAuthState>({ status: 'checking' });
  const [ldapDirectories, setLdapDirectories] = useState<LocodeLdapDirectory[]>([]);
  const [ldapDirectoriesLoading, setLdapDirectoriesLoading] = useState(false);
  const refreshTicketRef = useRef(0);
  const bootstrapConsumedRef = useRef(false);
  const captchaRequestRef = useRef<Promise<string> | null>(null);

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
    const devBypassState = readDevAuthBypass(context);
    if (devBypassState) {
      setState(devBypassState);
      return;
    }
    clearLocodeAuthCache();
    setState({ status: 'unauthenticated' });
  }, [context]);

  const refreshSession = useCallback(async () => {
    const devBypassState = readDevAuthBypass(context);
    if (devBypassState) {
      setState(devBypassState);
      return true;
    }
    applyBootstrapAuth();
    const ticket = Date.now();
    refreshTicketRef.current = ticket;
    setState((previous) => ({
      status: 'checking',
      ...(previous.user ? { user: previous.user } : {}),
      ...(previous.loginInfo ? { loginInfo: previous.loginInfo } : {}),
    }));
    try {
      const userResponse = await client.request('/sys/auth/currentUser');
      const loginInfoResponse = await client.request('/sys/auth/loginInfo');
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
      clearLocodeBootstrapAuth();
      setState({
        status: 'authenticated',
        user: nextUser,
        loginInfo: nextLoginInfo,
      });
      return true;
    } catch {
      if (refreshTicketRef.current === ticket) {
        markUnauthenticated();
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

  const loadLdapDirectories = useCallback(async () => {
    setLdapDirectoriesLoading(true);
    try {
      const response = await client.request<unknown>('/sys/ldap/listCanLogin');
      const directories = normalizeLdapDirectories(response).filter(
        (item) => item.canLogin !== false,
      );
      setLdapDirectories(directories);
      return directories;
    } finally {
      setLdapDirectoriesLoading(false);
    }
  }, [client]);

  useEffect(() => {
    if (state.status !== 'unauthenticated') {
      return;
    }
    void loadLdapDirectories().catch(() => {
      setLdapDirectories([]);
    });
  }, [loadLdapDirectories, state.status]);

  useEffect(() => {
    const handleUnauthorized = () => {
      markUnauthenticated();
    };
    window.addEventListener(LOCODE_AUTH_REQUIRED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(LOCODE_AUTH_REQUIRED_EVENT, handleUnauthorized);
    };
  }, [markUnauthenticated]);

  const login = useCallback(
    async (payload: LocodeLoginPayload) => {
      const loginSource = getDeviceFingerprint();
      const requestBody = {
        username: payload.username,
        password: payload.password,
        checkCode: payload.checkCode ?? '',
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
      return await refreshSession();
    },
    [client, refreshSession],
  );

  const logout = useCallback(async () => {
    try {
      await client.request('/sys/auth/logout', { method: 'POST' });
    } finally {
      markUnauthenticated();
    }
  }, [client, markUnauthenticated]);

  const loadCaptcha = useCallback(async () => {
    if (!captchaRequestRef.current) {
      captchaRequestRef.current = client
        .createObjectUrl(`/sys/auth/captcha?rand=${Math.random()}`)
        .finally(() => {
          captchaRequestRef.current = null;
        });
    }
    return await captchaRequestRef.current;
  }, [client]);

  return {
    state,
    login,
    logout,
    refreshSession,
    loadCaptcha,
    ldapDirectories,
    ldapDirectoriesLoading,
    loadLdapDirectories,
  };
}
