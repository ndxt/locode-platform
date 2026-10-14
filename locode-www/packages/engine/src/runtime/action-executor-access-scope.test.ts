import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionChain, ExpressionContext } from '@shenbi/schema';
import { executeActions, type ExecutorOptions } from './action-executor';
import { createRuntimeAccessHandledError } from './access-error';

function context(): ExpressionContext {
  return {
    state: { input: 'keep entered value' },
    params: {},
    computed: {},
    ds: {},
    utils: {},
    refs: {},
  };
}

function options(overrides: Partial<ExecutorOptions> = {}): ExecutorOptions {
  return { methods: {}, dataSources: {}, refs: {}, ...overrides };
}

function gatewayResult() {
  return { status: 200, data: {}, logs: [] };
}

describe('request access scope', () => {
  afterEach(() => vi.restoreAllMocks());

  it('defaults even historical GET actions to operations and keeps intent out of API data', async () => {
    const executor = vi.fn().mockResolvedValue(gatewayResult());
    await executeActions(
      [{ type: 'callGateway', gatewayFileId: 'legacy-save', method: 'GET', params: { id: 7 } }],
      context(),
      vi.fn(),
      options({ gatewayExecutor: executor }),
    );
    expect(executor).toHaveBeenCalledExactlyOnceWith('legacy-save', {
      accessScope: 'operation',
      accessScopeExplicit: false,
      method: 'GET',
      path: '',
      query: { id: 7 },
      body: undefined,
      params: {},
      headers: {},
    });
  });

  it('preserves page intent through method debug scope, validate, tryCatch and loop/batch', async () => {
    const executor = vi.fn().mockResolvedValue(gatewayResult());
    const debug = vi.fn();
    const body: ActionChain = [
      {
        type: 'tryCatch',
        body: [
          {
            type: 'validate',
            formRef: 'form',
            onSuccess: [
              {
                type: 'condition',
                if: true,
                then: [
                  {
                    type: 'loop',
                    data: [1],
                    body: [
                      {
                        type: 'batch',
                        actions: [{ type: 'callGateway', gatewayFileId: 'main-list' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];
    await executeActions(
      [{ type: 'callMethod', name: 'initialize' }],
      context(),
      vi.fn(),
      options({
        methods: { initialize: { body } },
        gatewayExecutor: executor,
        refs: { form: { validateFields: vi.fn().mockResolvedValue({}) } },
        onActionDebugEvent: debug,
      }),
      {
        accessScope: 'page',
        accessScopeExplicit: false,
        scope: { kind: 'lifecycle', id: 'onMount' },
      },
    );
    expect(executor).toHaveBeenCalledWith(
      'main-list',
      expect.objectContaining({
        accessScope: 'page',
        accessScopeExplicit: false,
      }),
    );
    expect(debug.mock.calls.some(([frame]) => frame.scope.kind === 'method')).toBe(true);
  });

  it('preserves entry intent for a follow-up gateway in onSuccess', async () => {
    const executor = vi.fn().mockResolvedValue(gatewayResult());
    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'main',
          onSuccess: [{ type: 'callGateway', gatewayFileId: 'summary' }],
        },
      ],
      context(),
      vi.fn(),
      options({ gatewayExecutor: executor }),
      { accessScope: 'page' },
    );
    expect(executor.mock.calls.map(([id, request]) => [id, request.accessScope])).toEqual([
      ['main', 'page'],
      ['summary', 'page'],
    ]);
  });

  it('preserves an explicit operation through nested methods', async () => {
    const executor = vi.fn().mockResolvedValue(gatewayResult());
    await executeActions(
      [{ type: 'callMethod', name: 'save' }],
      context(),
      vi.fn(),
      options({
        methods: { save: { body: [{ type: 'callGateway', gatewayFileId: 'save' }] } },
        gatewayExecutor: executor,
      }),
      { accessScope: 'operation', accessScopeExplicit: true },
    );
    expect(executor).toHaveBeenCalledWith(
      'save',
      expect.objectContaining({ accessScope: 'operation', accessScopeExplicit: true }),
    );
  });

  it('always sends downloads as explicit operations, even from a page chain', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const downloader = vi.fn().mockResolvedValue({ url: 'blob:file', filename: 'report.pdf' });
    await executeActions(
      [{ type: 'downloadGateway', gatewayFileId: 'export', params: { id: 7 } }],
      context(),
      vi.fn(),
      options({ gatewayDownloader: downloader }),
      { accessScope: 'page' },
    );
    expect(downloader).toHaveBeenCalledWith(
      'export',
      expect.objectContaining({
        accessScope: 'operation',
        accessScopeExplicit: true,
        query: { id: 7 },
        headers: {},
      }),
    );
  });

  it('passes fetch intent as local RequestInit metadata with original HTTP fields', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
    await executeActions(
      [{ type: 'fetch', url: '/main', params: { pageNo: 2 }, headers: { 'X-Test': 'value' } }],
      context(),
      vi.fn(),
      options({ fetcher }),
      { accessScope: 'page' },
    );
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/main?pageNo=2', {
      runtimeAccessScope: 'page',
      method: 'GET',
      headers: { 'X-Test': 'value' },
    });
  });

  it('does not leak intent between concurrent action chains sharing adapters', async () => {
    const executor = vi.fn().mockResolvedValue(gatewayResult());
    const shared = options({ gatewayExecutor: executor });
    await Promise.all([
      executeActions([{ type: 'callGateway', gatewayFileId: 'main' }], context(), vi.fn(), shared, {
        accessScope: 'page',
      }),
      executeActions([{ type: 'callGateway', gatewayFileId: 'save' }], context(), vi.fn(), shared),
    ]);
    expect(executor.mock.calls.map(([id, request]) => [id, request.accessScope])).toEqual([
      ['main', 'page'],
      ['save', 'operation'],
    ]);
    expect(shared.accessScope).toBeUndefined();
  });

  it('operation denial stops success and continuation but cleans up and retains input', async () => {
    const error = createRuntimeAccessHandledError('forbidden', '无保存权限', 'operation');
    const ctx = context();
    const dispatch = vi.fn();
    await expect(
      executeActions(
        [
          {
            type: 'tryCatch',
            body: [
              {
                type: 'callGateway',
                gatewayFileId: 'save',
                onSuccess: [{ type: 'setState', key: 'input', value: '' }],
                onError: [{ type: 'message', level: 'error', content: 'raw no auth' }],
                onFinally: [{ type: 'setState', key: 'loading', value: false }],
              },
            ],
            catch: [{ type: 'setState', key: 'input', value: '' }],
          },
          { type: 'setState', key: 'continued', value: true },
        ],
        ctx,
        dispatch,
        options({ gatewayExecutor: vi.fn().mockRejectedValue(error) }),
      ),
    ).rejects.toBe(error);
    expect(error.accessScope).toBe('operation');
    expect(dispatch.mock.calls).toEqual([[{ type: 'SET', key: 'loading', value: false }]]);
    expect(ctx.state.input).toBe('keep entered value');
  });
});
