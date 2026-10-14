import { describe, expect, it, vi } from 'vitest';
import type { ActionChain, ExpressionContext } from '@shenbi/schema';
import { executeActions, type ExecutorOptions } from './action-executor';
import { createRuntimeAccessHandledError } from './access-error';

function context(): ExpressionContext {
  return { state: {}, params: {}, computed: {}, ds: {}, utils: {}, refs: {} };
}

function options(overrides: Partial<ExecutorOptions>): ExecutorOptions {
  return { methods: {}, dataSources: {}, refs: {}, ...overrides };
}

const inlineError: ActionChain = [
  { type: 'message', level: 'error', content: 'raw no auth' },
  { type: 'setState', key: 'inline-error', value: true },
];
const continuation: ActionChain = [{ type: 'setState', key: 'continued', value: true }];
const cleanup: ActionChain = [{ type: 'setState', key: 'loading', value: false }];

describe('handled access failures in action chains', () => {
  it.each([false, true])(
    'gateway skips default and inline errors (handler=%s), cleans up and stops',
    async (handler) => {
      const error = createRuntimeAccessHandledError('forbidden');
      const messageError = vi.fn();
      const dispatch = vi.fn();
      await expect(
        executeActions(
          [
            {
              type: 'callGateway',
              gatewayFileId: 'denied',
              ...(handler ? { onError: inlineError } : {}),
              onSuccess: continuation,
              onFinally: cleanup,
            },
            ...continuation,
          ],
          context(),
          dispatch,
          options({
            gatewayExecutor: vi.fn().mockRejectedValue(error),
            message: { error: messageError },
          }),
        ),
      ).rejects.toBe(error);
      expect(messageError).not.toHaveBeenCalled();
      expect(dispatch.mock.calls).toEqual([[{ type: 'SET', key: 'loading', value: false }]]);
    },
  );

  it('propagates handled failures returned by the remote gateway adapter', async () => {
    const error = createRuntimeAccessHandledError('login');
    const messageError = vi.fn();
    await expect(
      executeActions(
        [{ type: 'callGateway', gatewayFileId: 'denied', onError: inlineError }],
        context(),
        vi.fn(),
        options({
          gatewayExecutor: vi
            .fn()
            .mockResolvedValue({ status: 401, data: undefined, logs: [], error }),
          message: { error: messageError },
        }),
      ),
    ).rejects.toBe(error);
    expect(messageError).not.toHaveBeenCalled();
  });

  it('does not fall back to execution after the gateway loader reports handled access denial', async () => {
    const error = createRuntimeAccessHandledError('forbidden');
    const gatewayExecutor = vi.fn();
    const dispatch = vi.fn();
    await expect(
      executeActions(
        [
          {
            type: 'callGateway',
            gatewayFileId: 'denied',
            onError: inlineError,
            onFinally: cleanup,
          },
        ],
        context(),
        dispatch,
        options({ gatewayLoader: vi.fn().mockRejectedValue(error), gatewayExecutor }),
      ),
    ).rejects.toBe(error);
    expect(gatewayExecutor).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'SET', key: 'loading', value: false });
  });

  it.each([false, true])(
    'download skips default and inline errors (handler=%s), cleans up and stops',
    async (handler) => {
      const error = createRuntimeAccessHandledError('forbidden');
      const messageError = vi.fn();
      const dispatch = vi.fn();
      await expect(
        executeActions(
          [
            {
              type: 'downloadGateway',
              gatewayFileId: 'denied-download',
              ...(handler ? { onError: inlineError } : {}),
              onSuccess: continuation,
              onFinally: cleanup,
            },
            ...continuation,
          ],
          context(),
          dispatch,
          options({
            gatewayDownloader: vi.fn().mockRejectedValue(error),
            message: { error: messageError },
          }),
        ),
      ).rejects.toBe(error);
      expect(messageError).not.toHaveBeenCalled();
      expect(dispatch.mock.calls).toEqual([[{ type: 'SET', key: 'loading', value: false }]]);
    },
  );

  it('fetch skips both action and datasource onError while preserving finally cleanup', async () => {
    const error = createRuntimeAccessHandledError('forbidden');
    const messageError = vi.fn();
    const dispatch = vi.fn();
    await expect(
      executeActions(
        [
          {
            type: 'fetch',
            datasource: 'records',
            onError: inlineError,
            onFinally: [
              ...cleanup,
              { type: 'setState', key: 'finally-error-kind', value: '{{ error.kind }}' },
            ],
          },
          ...continuation,
        ],
        context(),
        dispatch,
        options({
          fetcher: vi.fn().mockRejectedValue(error),
          message: { error: messageError },
          dataSources: {
            records: {
              api: { url: '/records' },
              onError: inlineError,
              onFinally: [{ type: 'setState', key: 'datasource-finally', value: true }],
            },
          },
        }),
      ),
    ).rejects.toBe(error);
    expect(messageError).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'loading', value: false });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: 'finally-error-kind',
      value: 'forbidden',
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'datasource-finally', value: true });
    expect(
      dispatch.mock.calls.some(
        ([action]) => action.key === 'continued' || action.key === 'inline-error',
      ),
    ).toBe(false);
  });

  it('preserves handled rejection through validate and two tryCatch layers, with every finally', async () => {
    const error = createRuntimeAccessHandledError('forbidden');
    const dispatch = vi.fn();
    const messageError = vi.fn();
    const actions: ActionChain = [
      {
        type: 'tryCatch',
        body: [
          {
            type: 'tryCatch',
            body: [
              {
                type: 'validate',
                formRef: 'form',
                onSuccess: [
                  {
                    type: 'callGateway',
                    gatewayFileId: 'save',
                    onError: inlineError,
                    onFinally: cleanup,
                  },
                ],
                onError: [{ type: 'throw', message: 'Please check required fields' }],
              },
              ...continuation,
            ],
            catch: inlineError,
            finally: [{ type: 'setState', key: 'inner-finally', value: true }],
          },
          ...continuation,
        ],
        catch: inlineError,
        finally: [{ type: 'setState', key: 'outer-finally', value: true }],
      },
      ...continuation,
    ];
    await expect(
      executeActions(
        actions,
        context(),
        dispatch,
        options({
          refs: { form: { validateFields: vi.fn().mockResolvedValue({}) } },
          gatewayExecutor: vi.fn().mockRejectedValue(error),
          message: { error: messageError },
        }),
      ),
    ).rejects.toBe(error);
    expect(messageError).not.toHaveBeenCalled();
    expect(dispatch.mock.calls).toEqual([
      [{ type: 'SET', key: 'loading', value: false }],
      [{ type: 'SET', key: 'inner-finally', value: true }],
      [{ type: 'SET', key: 'outer-finally', value: true }],
    ]);
  });

  it('does not replace handled failures raised by asynchronous form validation', async () => {
    const error = createRuntimeAccessHandledError('forbidden');
    const dispatch = vi.fn();
    await expect(
      executeActions(
        [{ type: 'validate', formRef: 'form', onError: inlineError }, ...continuation],
        context(),
        dispatch,
        options({ refs: { form: { validateFields: vi.fn().mockRejectedValue(error) } } }),
      ),
    ).rejects.toBe(error);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('custom scripts cannot swallow handled access failures and continue business actions', async () => {
    const error = createRuntimeAccessHandledError('forbidden');
    const ctx = context();
    ctx.refs.request = vi.fn().mockRejectedValue(error);
    const dispatch = vi.fn();
    await expect(
      executeActions(
        [{ type: 'script', code: 'return ctx.refs.request();' }, ...continuation],
        ctx,
        dispatch,
        options({}),
      ),
    ).rejects.toBe(error);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each([400, 403, 500])(
    'keeps ordinary unmarked status %s error behavior unchanged',
    async (status) => {
      const error = Object.assign(new Error('ordinary error'), { status });
      const dispatch = vi.fn();
      await executeActions(
        [
          {
            type: 'callGateway',
            gatewayFileId: 'ordinary',
            onError: [{ type: 'setState', key: 'ordinary-error', value: '{{ error.message }}' }],
            onFinally: cleanup,
          },
          ...continuation,
        ],
        context(),
        dispatch,
        options({ gatewayExecutor: vi.fn().mockRejectedValue(error) }),
      );
      expect(dispatch.mock.calls).toEqual([
        [{ type: 'SET', key: 'ordinary-error', value: 'ordinary error' }],
        [{ type: 'SET', key: 'loading', value: false }],
        [{ type: 'SET', key: 'continued', value: true }],
      ]);
    },
  );
});
