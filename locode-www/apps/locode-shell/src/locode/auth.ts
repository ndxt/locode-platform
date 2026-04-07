import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocodeShellContext } from './context';
import { LocodeApiClient, clearLocodeAuthCache } from './client';

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const FIXED_LDAP_DIRECTORY_ID = 'L_1F9zPRQAKyMgmpH6W6ZA';

export interface LocodeSessionUser {
  displayName: string;
  loginName: string;
  avatarUrl?: string;
  raw: Record<string, unknown>;
}

export interface LocodeSessionInfo {
  accessToken?: string;
  topUnit?: string;
  applicationId?: string;
  loginType?: string;
  raw: Record<string, unknown>;
}

export interface LocodeAuthState {
  status: 'checking' | 'authenticated' | 'unauthenticated';
  user?: LocodeSessionUser;
  loginInfo?: LocodeSessionInfo;
}

export interface LocodeLoginPayload {
  username: string;
  password: string;
  checkCode?: string;
  autoLogin?: boolean;
  mode: 'password' | 'ldap';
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

function normalizeUser(payload: unknown): LocodeSessionUser {
  const raw = isRecord(payload) ? payload : {};
  const displayName = firstString(raw, [
    'userName',
    'displayName',
    'name',
    'username',
    'loginName',
    'userCode',
  ]) ?? '未命名用户';
  const loginName = firstString(raw, [
    'loginName',
    'username',
    'userCode',
    'email',
    'phoneNumber',
  ]) ?? displayName;
  const avatarUrl = firstString(raw, ['avatarUrl', 'headImage', 'iconUri', 'photo']);
  return {
    displayName,
    loginName,
    ...(avatarUrl ? { avatarUrl } : {}),
    raw,
  };
}

function normalizeLoginInfo(payload: unknown): LocodeSessionInfo {
  const raw = isRecord(payload) ? payload : {};
  const accessToken = firstString(raw, ['accessToken']);
  const topUnit = firstString(raw, ['topUnit']);
  const applicationId = firstString(raw, ['applicationId']);
  const loginType = firstString(raw, ['loginType']);
  return {
    ...(accessToken ? { accessToken } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(loginType ? { loginType } : {}),
    raw,
  };
}

export function useLocodeAuth(context: LocodeShellContext | null) {
  const client = useMemo(() => new LocodeApiClient(), []);
  const [state, setState] = useState<LocodeAuthState>({ status: 'checking' });
  const refreshTicketRef = useRef(0);

  const markUnauthenticated = useCallback(() => {
    clearLocodeAuthCache();
    setState({ status: 'unauthenticated' });
  }, []);

  const refreshSession = useCallback(async () => {
    if (!context?.applicationId) {
      setState({ status: 'unauthenticated' });
      return false;
    }
    const ticket = Date.now();
    refreshTicketRef.current = ticket;
    setState((previous) => ({
      status: 'checking',
      ...(previous.user ? { user: previous.user } : {}),
      ...(previous.loginInfo ? { loginInfo: previous.loginInfo } : {}),
    }));
    try {
      const [userResponse, loginInfoResponse] = await Promise.all([
        client.request('/sys/auth/currentUser'),
        client.request('/sys/auth/loginInfo'),
      ]);
      if (refreshTicketRef.current !== ticket) {
        return false;
      }
      setState({
        status: 'authenticated',
        user: normalizeUser(userResponse),
        loginInfo: normalizeLoginInfo(loginInfoResponse),
      });
      return true;
    } catch {
      if (refreshTicketRef.current === ticket) {
        markUnauthenticated();
      }
      return false;
    }
  }, [client, context?.applicationId, markUnauthenticated]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const handleUnauthorized = () => {
      markUnauthenticated();
    };
    window.addEventListener(LOCODE_AUTH_REQUIRED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(LOCODE_AUTH_REQUIRED_EVENT, handleUnauthorized);
    };
  }, [markUnauthenticated]);

  const login = useCallback(async (payload: LocodeLoginPayload) => {
    if (!context?.applicationId) {
      throw new Error('缺少 applicationId，无法登录');
    }
    const requestBody = {
      username: payload.username,
      password: payload.password,
      ...(payload.checkCode ? { checkCode: payload.checkCode } : {}),
      autoLogin: payload.autoLogin ?? false,
      loginSource: 'locode-shell',
      applicationId: context.applicationId,
      ...(payload.mode === 'ldap' ? { directoryId: FIXED_LDAP_DIRECTORY_ID } : {}),
    };
    await client.request(
      payload.mode === 'ldap' ? '/sys/ldap/login' : '/sys/auth/login',
      {
        method: 'POST',
        body: requestBody,
      },
    );
    return await refreshSession();
  }, [client, context, refreshSession]);

  const logout = useCallback(async () => {
    try {
      await client.request('/sys/auth/logout', { method: 'POST' });
    } finally {
      markUnauthenticated();
    }
  }, [client, markUnauthenticated]);

  const loadCaptcha = useCallback(async () => {
    return await client.createObjectUrl(`/sys/auth/captcha?rand=${Math.random()}`);
  }, [client]);

  return {
    state,
    login,
    logout,
    refreshSession,
    loadCaptcha,
    fixedDirectoryId: FIXED_LDAP_DIRECTORY_ID,
  };
}

