import axios from 'axios';
import { message, Tag } from 'antd';
import { createElement as c } from 'react';
import { authApi } from '@/api';
import { delCache, getCache, setCache } from '@/utils';
import { useStore } from '@/store';
import type { AutoLoginCacheMap, AutoLoginCacheRow, CoreResponsePayload } from './types';

const apiPrefix = import.meta.env.VITE_API_PREFIX;

export const http = axios.create();
let autoLoginShake = false;

http.interceptors.request.use((request: any) => {
  const nextRequest = { ...request };
  if (apiPrefix && nextRequest.url?.startsWith('/apis')) {
    nextRequest.url = nextRequest.url.replace('/apis', apiPrefix);
  }
  nextRequest.headers = nextRequest.headers ?? {};
  nextRequest.headers['Accept-Language'] = 'zh-CN';

  const token = getCache<string>('accessToken');
  if (token) {
    nextRequest.headers['x-auth-token'] = token;
  }
  return nextRequest;
});

http.interceptors.response.use(
  (response: any) => {
    const token = response?.headers?.['x-auth-token'];
    if (token) {
      setCache('accessToken', token);
      useStore.getState().setAccessToken(token);
    }

    const payload = response?.data as CoreResponsePayload | undefined;

    if (payload?.code && payload.code !== 0) {
      if (payload.code === 302) {
        void autoLogin();
      } else {
        promptError(
          response?.config,
          payload.code,
          payload.data?.originMessage || payload.message || '请求失败',
        );
      }
    }

    return response;
  },
  (error: any) => {
    const status = (error?.response?.status ?? error?.status) as number | undefined;
    if (status === 401 || status === 302) {
      void autoLogin();
    } else {
      promptError(error?.config, status ?? 500, error?.message ?? '请求失败');
    }
    return Promise.reject(error);
  },
);

function parsePayload<T = CoreResponsePayload>(response: unknown): T {
  const value = response as { data?: T } | T | undefined;
  return (((value as { data?: T })?.data ?? value) ?? {}) as T;
}

function backToLogin(): void {
  delCache('accessToken');
  delCache('userInfo');
  useStore.getState().clearSession();
  if (!location.hash.startsWith('#/login')) {
    location.hash = '#/login';
  }
}

async function submitAutoLogin(user: AutoLoginCacheRow): Promise<void> {
  try {
    const payload = parsePayload<CoreResponsePayload>(
      await authApi.autoLogin({
        userCode: user.userCode,
        username: user.username,
        loginSource: user.loginSource,
        accessToken: getCache<string>('accessToken'),
      }),
    );

    if (payload.code === 0) {
      message.loading('自动登录成功，即将刷新...', 1, () => location.reload());
      return;
    }

    message.loading(payload.message || '自动登录失败，即将返回登录页...', 2, backToLogin);
  } catch {
    message.loading('自动登录失败，即将返回登录页...', 2, backToLogin);
  }
}

function autoLogin(): void {
  if (autoLoginShake) return;
  autoLoginShake = true;
  window.setTimeout(() => {
    autoLoginShake = false;
  }, 2000);

  const loginName = getCache<{ loginName?: string }>('userInfo')?.loginName ?? '';
  const saveMe = getCache<AutoLoginCacheMap>('saveMe') ?? {};
  const user = saveMe[loginName];

  if (user?.userCode && user.username && user.loginSource) {
    message.loading('登录已失效，即将自动登录...', 2, () => {
      void submitAutoLogin(user);
    });
    return;
  }

  message.loading('登录已失效，即将返回登录页...', 2, backToLogin);
}

function formatRequestValue(value: unknown): string {
  if (!value) return '';
  if (value instanceof FormData) return 'FileData';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function promptError(config: any, status: number, detail: string): void {
  const { method = 'get', url = '', params, data } = config ?? {};
  const requestMethod = String(method).toLowerCase();
  const requestParams = `${formatRequestValue(params)}${formatRequestValue(data)}`;

  if (status >= 500) {
    console.error(`${status} ------- ${url} ------- ${requestMethod.toUpperCase()} ------- ${requestParams} ------- ${detail}`);
    return;
  }

  message.error({
    icon: ' ',
    content: c('div', {}, [
      c(Tag, { key: 'status', color: 'red', variant: 'filled', style: { marginRight: 10 } }, status),
      c('span', { key: 'detail' }, detail),
    ]),
  });
}
