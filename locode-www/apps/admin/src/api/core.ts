import axios from 'axios';
import { message, notification } from 'antd';
import { delCache, getCache, setCache } from '@/utils';
import { useStore } from '@/store';
import type { CoreResponsePayload } from './types';

const apiPrefix = import.meta.env.VITE_API_PREFIX;

export const http = axios.create();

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
        handleAuthExpired();
      } else {
        promptError(
          response?.config?.method ?? 'get',
          response?.config?.url ?? '',
          payload.code,
          payload.data?.originMessage || payload.message || '请求失败',
        );
      }
    }

    return response;
  },
  (error: any) => {
    const status = error?.response?.status as number | undefined;
    if (status === 401 || status === 302) {
      handleAuthExpired();
    } else {
      promptError(
        error?.config?.method ?? 'get',
        error?.config?.url ?? '',
        status ?? 500,
        error?.message ?? '请求失败',
      );
    }
    return Promise.reject(error);
  },
);

function handleAuthExpired(): void {
  delCache('accessToken');
  delCache('userInfo');
  useStore.getState().clearSession();
  message.warning('登录已失效，请重新登录');
  if (!location.hash.startsWith('#/login')) {
    location.hash = '#/login';
  }
}

function promptError(method: string, url: string, status: number, detail: string): void {
  const catchCodes = useStore.getState().config.catchCodes;
  if (catchCodes.includes(status)) {
    notification.error({
      message: `请求错误 ${status} ${method.toUpperCase()}`,
      description: `${url}\n${detail}`,
      placement: 'bottomRight',
      duration: 8,
    });
    return;
  }

  message.error(`${status} ${detail}`);
}
