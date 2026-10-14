import {
  createRuntimeAccessHandledError,
  isRuntimeAccessHandledError,
  type GatewayExecutor,
  type RuntimeRequestInit,
} from '@shenbi/engine';
import type { PageSchema } from '@shenbi/schema';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { message } from 'antd';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RuntimeAccessBoundary,
  useRuntimeAccessGuard,
  type RuntimeAccessAdapters,
  type RuntimeAccessGuard,
} from './RuntimeAccessBoundary';

beforeEach(() => {
  vi.spyOn(message, 'warning').mockReturnValue(
    undefined as unknown as ReturnType<typeof message.warning>,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const request: Parameters<GatewayExecutor>[1] = {
  method: 'GET',
  path: '',
  query: {},
  params: {},
  headers: {},
  body: undefined,
  accessScope: 'page',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((callback) => {
    resolve = callback;
  });
  return { promise, resolve };
}

describe('RuntimeAccessBoundary', () => {
  it('unmounts business content on gateway denial and blocks further calls synchronously', async () => {
    let adapters!: RuntimeAccessAdapters;
    const unmounted = vi.fn();
    function Business() {
      useEffect(() => () => unmounted(), []);
      return <form data-testid="business">query, table and nested form</form>;
    }
    const gatewayExecutor = vi.fn<GatewayExecutor>(async () => ({
      status: 403,
      data: { code: 403, message: 'no auth: raw API; need role: PRIVATE.' },
      logs: [],
      error: Object.assign(new Error('no auth: raw API; need role: PRIVATE.'), { status: 403 }),
    }));
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} gatewayExecutor={gatewayExecutor}>
        {(value) => {
          adapters = value;
          return <Business />;
        }}
      </RuntimeAccessBoundary>,
    );
    let error: unknown;
    await act(async () => {
      try {
        await adapters.gatewayExecutor!('api', request);
      } catch (caught) {
        error = caught;
      }
    });
    expect(isRuntimeAccessHandledError(error)).toBe(true);
    expect(screen.queryByTestId('business')).toBeNull();
    expect(screen.getByTestId('runtime-access-feedback').getAttribute('data-access-kind')).toBe(
      'forbidden',
    );
    expect(document.body.textContent).not.toContain('PRIVATE');
    expect(unmounted).toHaveBeenCalledOnce();
    await expect(adapters.gatewayExecutor!('another-api', request)).rejects.toMatchObject({
      runtimeAccessHandled: true,
    });
    expect(gatewayExecutor).toHaveBeenCalledOnce();
  });

  it('detects HTTP 200 wrapped denial and does not allow concurrent success to clear it', async () => {
    let adapters!: RuntimeAccessAdapters;
    const pendingSuccess = deferred<Response>();
    const originalFetcher = vi.fn<typeof fetch>();
    originalFetcher.mockImplementationOnce(() => pendingSuccess.promise);
    originalFetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 403, message: '拒绝' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    render(
      <RuntimeAccessBoundary fetcher={originalFetcher}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    const late = adapters.fetcher('/success').catch((error: unknown) => error);
    await act(async () => {
      await expect(
        adapters.fetcher('/denial', { runtimeAccessScope: 'page' } as RuntimeRequestInit),
      ).rejects.toMatchObject({
        runtimeAccessHandled: true,
        kind: 'forbidden',
      });
    });
    pendingSuccess.resolve(new Response('success', { status: 200 }));
    expect(isRuntimeAccessHandledError(await late)).toBe(true);
    expect(screen.queryByTestId('business')).toBeNull();
    expect(screen.getByTestId('runtime-access-feedback')).toBeTruthy();
  });

  it('preserves successful response bodies and exact ordinary errors', async () => {
    let adapters!: RuntimeAccessAdapters;
    const networkError = new TypeError('Failed to fetch');
    const originalFetcher = vi.fn<typeof fetch>();
    originalFetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 0, data: { id: 1 } }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    originalFetcher.mockRejectedValueOnce(networkError);
    render(
      <RuntimeAccessBoundary fetcher={originalFetcher}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    const response = await adapters.fetcher('/ok');
    expect(response.bodyUsed).toBe(false);
    expect(await response.json()).toEqual({ code: 0, data: { id: 1 } });
    await expect(adapters.fetcher('/network')).rejects.toBe(networkError);
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
  });

  it('suppresses a late ordinary failure once the business page has been denied', async () => {
    let adapters!: RuntimeAccessAdapters;
    let reject!: (error: unknown) => void;
    const pending = new Promise<Response>((_resolve, rejectPromise) => {
      reject = rejectPromise;
    });
    const originalFetcher = vi.fn<typeof fetch>();
    originalFetcher.mockImplementationOnce(() => pending);
    originalFetcher.mockResolvedValueOnce(new Response('forbidden', { status: 403 }));
    render(
      <RuntimeAccessBoundary fetcher={originalFetcher}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    const late = adapters.fetcher('/pending').catch((error: unknown) => error);
    await act(async () => {
      await expect(
        adapters.fetcher('/denial', { runtimeAccessScope: 'page' } as RuntimeRequestInit),
      ).rejects.toMatchObject({
        runtimeAccessHandled: true,
      });
    });
    reject(new TypeError('late network failure'));
    expect(isRuntimeAccessHandledError(await late)).toBe(true);
    expect(screen.getByTestId('runtime-access-feedback')).toBeTruthy();
  });

  it.each([
    'result-status',
    'result-code',
    'business-error',
    'data-error-string',
    'data-error-message',
    'thrown',
  ])('recognizes gateway denial from %s', async (mode) => {
    let adapters!: RuntimeAccessAdapters;
    const gatewayExecutor: GatewayExecutor = async () => {
      if (mode === 'thrown') throw { httpStatus: 401 };
      return {
        status: mode === 'result-status' ? 403 : mode.startsWith('data-error-') ? 500 : 200,
        ...(mode === 'result-code' ? { code: 403 } : {}),
        ...(mode === 'business-error'
          ? {
              error: Object.assign(new Error('拒绝'), {
                businessCode: 403,
                payload: { code: 403, message: '拒绝' },
              }),
            }
          : {}),
        data:
          mode === 'business-error'
            ? { code: 403, message: '拒绝' }
            : mode === 'data-error-string'
              ? { error: 'no auth: permission declined' }
              : mode === 'data-error-message'
                ? { error: { message: 'need role: SYSADMIN' } }
                : {},
        logs: [],
      };
    };
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} gatewayExecutor={gatewayExecutor}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await act(async () => {
      await expect(adapters.gatewayExecutor!('api', request)).rejects.toMatchObject({
        runtimeAccessHandled: true,
        kind: mode === 'thrown' ? 'login' : 'forbidden',
      });
    });
    expect(screen.queryByTestId('business')).toBeNull();
  });

  it('routes nested file-loader and downloader denial locally while preserving the parent', async () => {
    let adapters!: RuntimeAccessAdapters;
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn()}
        fileLoader={async () => {
          throw { businessCode: 403 };
        }}
        gatewayDownloader={async () => {
          throw { httpStatus: 403 };
        }}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await act(async () => {
      await expect(adapters.fileLoader!('child')).rejects.toMatchObject({
        runtimeAccessHandled: true,
        accessScope: 'operation',
      });
    });
    await expect(adapters.gatewayDownloader!('download', request)).rejects.toMatchObject({
      runtimeAccessHandled: true,
      accessScope: 'operation',
    });
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
    expect(message.warning).toHaveBeenCalledTimes(2);
  });

  it('keeps a GET download denial local even if its request asks for page scope', async () => {
    let adapters!: RuntimeAccessAdapters;
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn()}
        gatewayDownloader={async () => {
          throw { httpStatus: 403 };
        }}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await act(async () => {
      await expect(adapters.gatewayDownloader!('download', request)).rejects.toMatchObject({
        runtimeAccessHandled: true,
        kind: 'forbidden',
        accessScope: 'operation',
      });
    });
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
  });

  it('preserves ordinary gateway/file-loader errors and success objects', async () => {
    let adapters!: RuntimeAccessAdapters;
    const ordinaryError = { status: 500, message: 'database unavailable' };
    const result = { status: 500, error: ordinaryError, data: {}, logs: [] };
    const page = { id: 'child', body: { id: 'root', component: 'Container' } } as PageSchema;
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn()}
        gatewayExecutor={async () => result}
        fileLoader={async (id) => {
          if (id === 'missing') throw ordinaryError;
          return page;
        }}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    expect(await adapters.gatewayExecutor!('api', request)).toBe(result);
    expect(await adapters.fileLoader!('child')).toBe(page);
    await expect(adapters.fileLoader!('missing')).rejects.toBe(ordinaryError);
    expect(screen.getByTestId('business')).toBeTruthy();
  });

  it('does not classify successful gateway business text as a denied request', async () => {
    let adapters!: RuntimeAccessAdapters;
    const result = {
      status: 200,
      data: { code: 0, message: '成功', data: { message: '无权限历史事件' } },
      logs: [],
    };
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} gatewayExecutor={async () => result}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    expect(await adapters.gatewayExecutor!('api', request)).toBe(result);
    expect(screen.getByTestId('business')).toBeTruthy();
  });

  it.each([403, 401, 302])(
    'preserves an unwrapped successful domain DTO whose code is %i',
    async (code) => {
      let adapters!: RuntimeAccessAdapters;
      const domain = { code, message: '无权限历史事件' };
      const result = { status: 200, data: domain, logs: [], error: undefined };
      const onDenied = vi.fn();
      render(
        <RuntimeAccessBoundary
          fetcher={vi.fn()}
          gatewayExecutor={async () => result}
          onDenied={onDenied}
        >
          {(value) => {
            adapters = value;
            return <div data-testid="business">business</div>;
          }}
        </RuntimeAccessBoundary>,
      );
      const response = await adapters.gatewayExecutor!('api', request);
      expect(response).toBe(result);
      expect(response.data).toBe(domain);
      expect(screen.getByTestId('business')).toBeTruthy();
      expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
      expect(onDenied).not.toHaveBeenCalled();
    },
  );

  it('exposes a stable component guard and recognizes handled errors for toast suppression', async () => {
    let guard!: RuntimeAccessGuard;
    let originalGuard!: RuntimeAccessGuard;
    function Probe() {
      guard = useRuntimeAccessGuard();
      originalGuard ??= guard;
      return <div data-testid="business">business</div>;
    }
    const fetcher = vi.fn<typeof fetch>();
    const view = render(
      <RuntimeAccessBoundary fetcher={fetcher}>{() => <Probe />}</RuntimeAccessBoundary>,
    );
    view.rerender(
      <RuntimeAccessBoundary fetcher={fetcher}>{() => <Probe />}</RuntimeAccessBoundary>,
    );
    expect(guard).toBe(originalGuard);
    expect(guard.reportError(new Error('network unavailable'))).toBe(false);
    act(() => {
      expect(guard.reportError({ runtimeAccessHandled: true, kind: 'forbidden' })).toBe(true);
    });
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(message.warning).not.toHaveBeenCalled();
    act(() => {
      expect(guard.reportError({ httpStatus: 403 }, 'page')).toBe(true);
    });
    expect(screen.queryByTestId('business')).toBeNull();
  });

  it('notifies the latest denial observer only once while keeping the guard stable', () => {
    let guard!: RuntimeAccessGuard;
    let originalGuard!: RuntimeAccessGuard;
    function Probe() {
      guard = useRuntimeAccessGuard();
      originalGuard ??= guard;
      return <div data-testid="business">business</div>;
    }
    const fetcher = vi.fn<typeof fetch>();
    const first = vi.fn();
    const latest = vi.fn();
    const view = render(
      <RuntimeAccessBoundary fetcher={fetcher} onDenied={first}>
        {() => <Probe />}
      </RuntimeAccessBoundary>,
    );
    view.rerender(
      <RuntimeAccessBoundary fetcher={fetcher} onDenied={latest}>
        {() => <Probe />}
      </RuntimeAccessBoundary>,
    );
    expect(guard).toBe(originalGuard);
    act(() => {
      guard.reportError({ httpStatus: 403 }, 'page');
      guard.reportError({ httpStatus: 401 });
      guard.reportError({ runtimeAccessHandled: true, kind: 'forbidden' });
    });
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledExactlyOnceWith('forbidden');
    expect(screen.getByTestId('runtime-access-feedback').getAttribute('data-access-kind')).toBe(
      'forbidden',
    );
  });

  it.each([403, 401])(
    'keeps form input and allows another operation after %i denial',
    async (status) => {
      let adapters!: RuntimeAccessAdapters;
      let guard!: RuntimeAccessGuard;
      function Business() {
        guard = useRuntimeAccessGuard();
        return <input aria-label="draft" defaultValue="" />;
      }
      const onDenied = vi.fn();
      const result = { status: 200, data: { saved: true }, logs: [] };
      const gatewayExecutor = vi.fn<GatewayExecutor>();
      gatewayExecutor.mockRejectedValueOnce(
        Object.assign(new Error('no auth: PRIVATE'), { status }),
      );
      gatewayExecutor.mockResolvedValueOnce(result);
      render(
        <RuntimeAccessBoundary
          fetcher={vi.fn()}
          gatewayExecutor={gatewayExecutor}
          onDenied={onDenied}
        >
          {(value) => {
            adapters = value;
            return <Business />;
          }}
        </RuntimeAccessBoundary>,
      );
      const field = screen.getByLabelText('draft');
      fireEvent.change(field, { target: { value: '保留我的输入' } });
      const operationRequest = {
        ...request,
        accessScope: 'operation' as const,
        accessScopeExplicit: true,
      };
      let failure: unknown;
      await act(async () => {
        try {
          await adapters.gatewayExecutor!('save', operationRequest);
        } catch (error) {
          failure = error;
        }
      });
      expect(failure).toMatchObject({
        runtimeAccessHandled: true,
        kind: status === 401 ? 'login' : 'forbidden',
        accessScope: 'operation',
      });
      expect(screen.getByLabelText('draft')).toBe(field);
      expect((field as HTMLInputElement).value).toBe('保留我的输入');
      expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
      expect(onDenied).not.toHaveBeenCalled();
      expect(message.warning).toHaveBeenCalledOnce();
      expect(message.warning).toHaveBeenCalledWith({
        key: 'runtime-access-operation',
        content:
          status === 401
            ? '登录状态已失效，请重新登录后再执行此操作。'
            : '当前账号暂无执行此操作的权限，请联系管理员。',
      });
      expect(guard.reportError(failure, 'page')).toBe(true);
      expect(message.warning).toHaveBeenCalledOnce();
      expect(await adapters.gatewayExecutor!('save', operationRequest)).toBe(result);
      expect(gatewayExecutor).toHaveBeenCalledTimes(2);
    },
  );

  it('treats an unknown GET gateway as an operation rather than inferring page scope', async () => {
    let adapters!: RuntimeAccessAdapters;
    const unknownRequest = { ...request };
    delete unknownRequest.accessScope;
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn()}
        gatewayExecutor={async () => {
          throw { status: 403 };
        }}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await expect(adapters.gatewayExecutor!('unknown', unknownRequest)).rejects.toMatchObject({
      accessScope: 'operation',
    });
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
  });

  it('remembers a page query so its later UI requery still replaces a denied page', async () => {
    let adapters!: RuntimeAccessAdapters;
    const gatewayExecutor = vi.fn<GatewayExecutor>();
    gatewayExecutor.mockResolvedValueOnce({ status: 200, data: [], logs: [] });
    gatewayExecutor.mockRejectedValueOnce({ status: 403 });
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} gatewayExecutor={gatewayExecutor}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await adapters.gatewayExecutor!('main-query', request);
    await act(async () => {
      await expect(
        adapters.gatewayExecutor!('main-query', {
          ...request,
          accessScope: 'operation',
          accessScopeExplicit: false,
        }),
      ).rejects.toMatchObject({ accessScope: 'page' });
    });
    expect(screen.queryByTestId('business')).toBeNull();
    expect(screen.getByTestId('runtime-access-feedback')).toBeTruthy();
    expect(message.warning).not.toHaveBeenCalled();
  });

  it('lets explicit operation scope override the same previously learned page query', async () => {
    let adapters!: RuntimeAccessAdapters;
    const gatewayExecutor = vi.fn<GatewayExecutor>();
    gatewayExecutor.mockResolvedValueOnce({ status: 200, data: [], logs: [] });
    gatewayExecutor.mockRejectedValueOnce({ status: 403 });
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} gatewayExecutor={gatewayExecutor}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await adapters.gatewayExecutor!('main-query', request);
    await expect(
      adapters.gatewayExecutor!('main-query', {
        ...request,
        accessScope: 'operation',
        accessScopeExplicit: true,
      }),
    ).rejects.toMatchObject({ accessScope: 'operation' });
    expect(screen.getByTestId('business')).toBeTruthy();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'does not promote a %s operation due to a learned page ID',
    async (method) => {
      let adapters!: RuntimeAccessAdapters;
      const gatewayExecutor = vi.fn<GatewayExecutor>();
      gatewayExecutor.mockResolvedValueOnce({ status: 200, data: [], logs: [] });
      gatewayExecutor.mockRejectedValueOnce({ status: 403 });
      render(
        <RuntimeAccessBoundary fetcher={vi.fn()} gatewayExecutor={gatewayExecutor}>
          {(value) => {
            adapters = value;
            return <div data-testid="business">business</div>;
          }}
        </RuntimeAccessBoundary>,
      );
      await adapters.gatewayExecutor!('shared-api', request);
      await expect(
        adapters.gatewayExecutor!('shared-api', {
          ...request,
          method,
          accessScopeExplicit: false,
        }),
      ).rejects.toMatchObject({ accessScope: 'operation' });
      expect(screen.getByTestId('business')).toBeTruthy();
    },
  );

  it('uses operationFetcher for native upload even when an inherited init says page', async () => {
    let adapters!: RuntimeAccessAdapters;
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn(async () => new Response('forbidden', { status: 403 }))}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await expect(
      adapters.operationFetcher('/file/upload', {
        method: 'POST',
        runtimeAccessScope: 'page',
      } as RuntimeRequestInit),
    ).rejects.toMatchObject({ accessScope: 'operation' });
    expect(screen.getByTestId('business')).toBeTruthy();
  });

  it('honors local fetch scope metadata without inventing a wire header', async () => {
    let adapters!: RuntimeAccessAdapters;
    const originalFetcher = vi.fn<typeof fetch>(
      async () => new Response('forbidden', { status: 403 }),
    );
    render(
      <RuntimeAccessBoundary fetcher={originalFetcher}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    const init: RuntimeRequestInit = { method: 'GET', runtimeAccessScope: 'operation' };
    await expect(adapters.fetcher('/download', init)).rejects.toMatchObject({
      accessScope: 'operation',
    });
    expect(originalFetcher).toHaveBeenCalledWith('/download', init);
    expect(init.headers).toBeUndefined();
    expect(screen.getByTestId('business')).toBeTruthy();
  });

  it.each(['GET', 'POST'])('keeps an unannotated %s fetch rejection local', async (method) => {
    let adapters!: RuntimeAccessAdapters;
    const onDenied = vi.fn();
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn(async () => new Response('forbidden', { status: 403 }))}
        onDenied={onDenied}
      >
        {(value) => {
          adapters = value;
          return <input aria-label="draft" defaultValue="未保存的内容" />;
        }}
      </RuntimeAccessBoundary>,
    );
    await expect(adapters.fetcher('/unknown', { method })).rejects.toMatchObject({
      accessScope: 'operation',
    });
    expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('未保存的内容');
    expect(screen.queryByTestId('runtime-access-feedback')).toBeNull();
    expect(onDenied).not.toHaveBeenCalled();
    expect(message.warning).toHaveBeenCalledOnce();
  });

  it('reports a raw component error as an operation by default', () => {
    let guard!: RuntimeAccessGuard;
    function Business() {
      guard = useRuntimeAccessGuard();
      return <div data-testid="business">business</div>;
    }
    const onDenied = vi.fn();
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} onDenied={onDenied}>
        {() => <Business />}
      </RuntimeAccessBoundary>,
    );
    expect(guard.reportError(new Error('no auth: PRIVATE; need role: ADMIN'))).toBe(true);
    expect(message.warning).toHaveBeenCalledOnce();
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(onDenied).not.toHaveBeenCalled();
  });

  it('passes through a handled page error rather than downgrading it in an operation wrapper', async () => {
    let adapters!: RuntimeAccessAdapters;
    const handled = createRuntimeAccessHandledError('forbidden', 'Friendly page message', 'page');
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn(async () => {
          throw handled;
        })}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await expect(adapters.operationFetcher('/file')).rejects.toBe(handled);
    expect(message.warning).not.toHaveBeenCalled();
  });

  it('does not reclassify or notify an already handled operation returned as result.error', async () => {
    let adapters!: RuntimeAccessAdapters;
    const handled = createRuntimeAccessHandledError(
      'forbidden',
      'Friendly operation message',
      'operation',
    );
    render(
      <RuntimeAccessBoundary
        fetcher={vi.fn()}
        gatewayExecutor={async () => ({
          status: 403,
          data: {},
          logs: [],
          error: handled,
        })}
      >
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    await expect(adapters.gatewayExecutor!('already-handled', request)).rejects.toBe(handled);
    expect(screen.getByTestId('business')).toBeTruthy();
    expect(message.warning).not.toHaveBeenCalled();
  });

  it('forwards an explicit page definition-loader context and replaces only on that scope', async () => {
    let adapters!: RuntimeAccessAdapters;
    const fileLoader = vi.fn(async () => {
      throw { status: 403 };
    });
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()} fileLoader={fileLoader}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    const context = { accessScope: 'page' as const };
    await act(async () => {
      await expect(adapters.fileLoader!('root', context)).rejects.toMatchObject({
        accessScope: 'page',
      });
    });
    expect(fileLoader).toHaveBeenCalledWith('root', context);
    expect(screen.queryByTestId('business')).toBeNull();
  });

  it('does not toast a late operation denial after the boundary unmounts', async () => {
    let adapters!: RuntimeAccessAdapters;
    const pending = deferred<Response>();
    const view = render(
      <RuntimeAccessBoundary fetcher={vi.fn(() => pending.promise)}>
        {(value) => {
          adapters = value;
          return <div data-testid="business">business</div>;
        }}
      </RuntimeAccessBoundary>,
    );
    const result = adapters.operationFetcher('/file').catch((error: unknown) => error);
    view.unmount();
    pending.resolve(new Response('forbidden', { status: 403 }));
    expect(await result).toMatchObject({ accessScope: 'operation' });
    expect(message.warning).not.toHaveBeenCalled();
  });
});
