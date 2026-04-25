import { ExclamationCircleOutlined } from '@ant-design/icons';
import axios from 'axios';
import { message, notification, Tag } from 'antd';
import { createElement as c, type ReactNode } from 'react';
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
          response?.config,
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
      promptError(error?.config, status ?? 500, error?.message ?? '请求失败');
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

function renderPromptLine(label: string, content: ReactNode) {
  return c('div', { key: label }, [
    c('label', { key: 'label' }, label),
    c('div', { key: 'content' }, content),
  ]);
}

function promptError(config: any, status: number, detail: string): void {
  const catchCodes = useStore.getState().config.catchCodes;
  const { method = 'get', url = '', params, data } = config ?? {};
  const methodColor: Record<string, string> = {
    get: 'blue',
    post: 'green',
    put: 'orange',
    delete: 'red',
  };
  const requestMethod = String(method).toLowerCase();
  const requestParams = `${formatRequestValue(params)}${formatRequestValue(data)}`;

  if (catchCodes.includes(status)) {
    notification.error({
      style: { width: 600 },
      icon: c(ExclamationCircleOutlined, { className: 'red' }),
      title: c('div', { style: { display: 'flex', alignItems: 'center' } }, [
        c('span', { key: 'title' }, '请求错误'),
        c(
          Tag,
          {
            key: 'status',
            color: 'red',
            variant: 'filled',
            style: { fontSize: 14, margin: '0 10px' },
          },
          status,
        ),
        c(
          Tag,
          {
            key: 'method',
            color: methodColor[requestMethod] ?? 'default',
            variant: 'filled',
          },
          requestMethod.toUpperCase(),
        ),
      ]),
      description: c('div', { className: 'request_prompt' }, [
        renderPromptLine('地址：', url),
        renderPromptLine('参数：', requestParams),
        renderPromptLine('说明：', detail),
      ]),
    });
    return;
  }

  message.error({
    icon: ' ',
    content: c('div', {}, [
      c(Tag, { key: 'status', color: 'red', variant: 'filled' }, status),
      c('span', { key: 'detail' }, detail),
    ]),
  });
}
