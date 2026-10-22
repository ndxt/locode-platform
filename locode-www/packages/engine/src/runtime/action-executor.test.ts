import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionChain, ExpressionContext } from '@shenbi/schema';
import { executeActions, resolveValue, type ExecutorOptions } from './action-executor';

function createCtx(state: Record<string, unknown> = {}): ExpressionContext {
  return {
    state,
    params: {},
    computed: {},
    ds: {},
    utils: {},
    refs: {},
  };
}

function createOptions(overrides: Partial<ExecutorOptions> = {}): ExecutorOptions {
  return {
    methods: {},
    dataSources: {},
    refs: {},
    ...overrides,
  };
}

function createResponse(data: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => data,
    text: async () => JSON.stringify(data),
  } as Response;
}

function silenceConsoleGroups() {
  vi.spyOn(console, 'groupCollapsed').mockImplementation(() => undefined);
  vi.spyOn(console, 'groupEnd').mockImplementation(() => undefined);
}

function getActionConsolePayloads(logSpy: { mock: { calls: unknown[][] } }) {
  return logSpy.mock.calls
    .filter((call) => call[0] === '完整上下文')
    .map((call) => call[1])
    .filter(
      (payload): payload is Record<string, unknown> =>
        typeof payload === 'object' && payload !== null && 'phase' in payload,
    );
}

function getActionConsoleSummaries(infoSpy: { mock: { calls: unknown[][] } }) {
  return infoSpy.mock.calls
    .map((call) => call[0])
    .filter(
      (summary): summary is Record<string, unknown> =>
        typeof summary === 'object' && summary !== null && 'summary' in summary,
    );
}

describe('runtime/action-executor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('setState 支持简单值和表达式值', async () => {
    const dispatch = vi.fn();
    const actions: ActionChain = [
      { type: 'setState', key: 'count', value: 1 },
      { type: 'setState', key: 'next', value: '{{state.count + 1}}' },
    ];

    await executeActions(actions, createCtx({ count: 2 }), dispatch, createOptions());

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'SET', key: 'count', value: 1 });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'SET', key: 'next', value: 3 });
  });

  it('callMethod 会查找方法并递归执行 body', async () => {
    const dispatch = vi.fn();
    const options = createOptions({
      methods: {
        handleSubmit: {
          body: [{ type: 'setState', key: 'loading', value: true }],
        },
      },
    });

    await executeActions(
      [{ type: 'callMethod', name: 'handleSubmit' }],
      createCtx(),
      dispatch,
      options,
    );

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'loading', value: true });
  });

  it('callMethod 方法不存在时抛错', async () => {
    await expect(
      executeActions(
        [{ type: 'callMethod', name: 'missingMethod' }],
        createCtx(),
        vi.fn(),
        createOptions(),
      ),
    ).rejects.toThrow('missingMethod');
  });

  it('callModuleMethod 走嵌套模块登记，不查当前页 methods', async () => {
    const dispatch = vi.fn();
    const invokeMethod = vi.fn().mockResolvedValue(undefined);
    const registry = new Map([['node-form-1', { invokeMethod }]]);

    await executeActions(
      [{ type: 'callModuleMethod', moduleNodeId: 'node-form-1', name: 'handleSubmit' }],
      createCtx(),
      dispatch,
      createOptions({ nestedModuleRegistry: registry }),
    );

    expect(invokeMethod).toHaveBeenCalledWith('handleSubmit', {});
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('callModuleMethod 会等待子模块异步方法完成后再执行后续动作', async () => {
    const dispatch = vi.fn();
    let resolveInvoke!: () => void;
    const invokeMethod = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveInvoke = resolve;
        }),
    );
    const registry = new Map([['node-form-1', { invokeMethod }]]);

    const execution = executeActions(
      [
        { type: 'callModuleMethod', moduleNodeId: 'node-form-1', name: 'submitFromDialog' },
        { type: 'setState', key: 'afterSubmit', value: true },
      ],
      createCtx(),
      dispatch,
      createOptions({ nestedModuleRegistry: registry }),
    );

    await Promise.resolve();

    expect(invokeMethod).toHaveBeenCalledWith('submitFromDialog', {});
    expect(dispatch).not.toHaveBeenCalled();

    resolveInvoke();
    await execution;

    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: 'afterSubmit',
      value: true,
    });
  });

  it('callModuleMethod 子模块方法失败时会中断后续动作', async () => {
    const dispatch = vi.fn();
    const invokeMethod = vi.fn().mockRejectedValue(new Error('保存失败'));
    const registry = new Map([['node-form-1', { invokeMethod }]]);

    await expect(
      executeActions(
        [
          { type: 'callModuleMethod', moduleNodeId: 'node-form-1', name: 'submitFromDialog' },
          { type: 'setState', key: 'afterSubmit', value: true },
        ],
        createCtx(),
        dispatch,
        createOptions({ nestedModuleRegistry: registry }),
      ),
    ).rejects.toThrow('保存失败');

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('condition 为 true 执行 then 分支', async () => {
    const dispatch = vi.fn();
    const action: ActionChain = [
      {
        type: 'condition',
        if: '{{state.ok}}',
        then: [{ type: 'setState', key: 'result', value: 'then' }],
        else: [{ type: 'setState', key: 'result', value: 'else' }],
      },
    ];

    await executeActions(action, createCtx({ ok: true }), dispatch, createOptions());

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'result', value: 'then' });
  });

  it('condition 无 else 且条件为 false 时不执行任何动作', async () => {
    const dispatch = vi.fn();
    const action: ActionChain = [
      {
        type: 'condition',
        if: '{{state.ok}}',
        then: [{ type: 'setState', key: 'result', value: 'then' }],
      },
    ];

    await executeActions(action, createCtx({ ok: false }), dispatch, createOptions());

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('loop 会遍历数组并依次执行 body', async () => {
    const dispatch = vi.fn();
    const action: ActionChain = [
      {
        type: 'loop',
        data: '{{state.list}}',
        itemKey: 'item',
        indexKey: 'idx',
        body: [{ type: 'setState', key: 'last', value: '{{item + "-" + idx}}' }],
      },
    ];

    await executeActions(action, createCtx({ list: ['a', 'b'] }), dispatch, createOptions());

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'SET', key: 'last', value: 'a-0' });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'SET', key: 'last', value: 'b-1' });
  });

  it('batch 会按顺序执行多个 action', async () => {
    const dispatch = vi.fn();
    const action: ActionChain = [
      {
        type: 'batch',
        actions: [
          { type: 'setState', key: 'a', value: 1 },
          { type: 'setState', key: 'b', value: 2 },
        ],
      },
    ];

    await executeActions(action, createCtx(), dispatch, createOptions());

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'SET', key: 'a', value: 1 });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'SET', key: 'b', value: 2 });
  });

  it('message 会调用 message 适配器', async () => {
    const info = vi.fn();
    const action: ActionChain = [{ type: 'message', content: '{{state.msg}}', level: 'info' }];

    await executeActions(
      action,
      createCtx({ msg: 'ok' }),
      vi.fn(),
      createOptions({ message: { info } }),
    );

    expect(info).toHaveBeenCalledWith('ok');
  });

  it('fetch 成功会执行 onSuccess 和 onFinally', async () => {
    const dispatch = vi.fn();
    const fetcher = vi.fn().mockResolvedValue(createResponse({ user: { name: 'Tom' } }, true, 200));
    const action: ActionChain = [
      {
        type: 'fetch',
        datasource: 'loadUser',
        onSuccess: [{ type: 'setState', key: 'name', value: '{{response.user.name}}' }],
        onFinally: [{ type: 'setState', key: 'done', value: true }],
      },
    ];

    const options = createOptions({
      fetcher,
      dataSources: {
        loadUser: {
          api: {
            method: 'GET',
            url: '/api/user',
          },
        },
      },
    });

    await executeActions(action, createCtx(), dispatch, options);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'SET', key: 'name', value: 'Tom' });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'SET', key: 'done', value: true });
  });

  it('fetch 支持直接 url + params（无 datasource）', async () => {
    const fetcher = vi.fn().mockResolvedValue(createResponse({ ok: true }));
    const dispatch = vi.fn();
    const action: ActionChain = [
      {
        type: 'fetch',
        url: '/api/users',
        params: {
          keyword: '{{state.keyword}}',
          page: '{{state.page}}',
        },
      },
    ];

    await executeActions(
      action,
      createCtx({ keyword: 'tom', page: 2 }),
      dispatch,
      createOptions({ fetcher }),
    );

    const [calledUrl, calledInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/api/users?');
    const queryString = calledUrl.split('?')[1] ?? '';
    const query = new URLSearchParams(queryString);
    expect(query.get('keyword')).toBe('tom');
    expect(query.get('page')).toBe('2');
    expect(calledInit.method).toBe('GET');
  });

  it('fetch 支持 datasource 配置与 action 参数覆盖', async () => {
    const fetcher = vi.fn().mockResolvedValue(createResponse({ ok: true }));
    const action: ActionChain = [
      {
        type: 'fetch',
        datasource: 'saveUser',
        method: 'POST',
        url: '/api/users/override',
        headers: {
          'x-action': 'yes',
        },
        data: {
          name: '{{state.name}}',
        },
      },
    ];

    await executeActions(
      action,
      createCtx({ name: 'Amy' }),
      vi.fn(),
      createOptions({
        fetcher,
        dataSources: {
          saveUser: {
            api: {
              method: 'PUT',
              url: '/api/users/from-ds',
              headers: {
                'x-ds': '1',
              },
              data: {
                from: 'datasource',
              },
            },
          },
        },
      }),
    );

    const [calledUrl, calledInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe('/api/users/override');
    expect(calledInit.method).toBe('POST');
    expect(calledInit.headers).toEqual({
      'x-ds': '1',
      'x-action': 'yes',
    });
    expect(calledInit.body).toBe(JSON.stringify({ name: 'Amy' }));
  });

  it('fetch 失败会执行 onError 和 onFinally', async () => {
    const dispatch = vi.fn();
    const fetcher = vi.fn().mockResolvedValue(createResponse({ error: 'bad' }, false, 500));
    const action: ActionChain = [
      {
        type: 'fetch',
        datasource: 'loadUser',
        onError: [{ type: 'setState', key: 'error', value: '{{error.message}}' }],
        onFinally: [{ type: 'setState', key: 'done', value: true }],
      },
    ];

    const options = createOptions({
      fetcher,
      dataSources: {
        loadUser: {
          api: {
            method: 'GET',
            url: '/api/user',
          },
        },
      },
    });

    await executeActions(action, createCtx(), dispatch, options);

    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: 'SET',
      key: 'error',
      value: 'Request failed with status 500',
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'SET', key: 'done', value: true });
  });

  it('fetch 会发出 start/success 调试事件', async () => {
    const fetcher = vi.fn().mockResolvedValue(createResponse({ ok: true }, true, 200));
    const onDebugEvent = vi.fn();

    await executeActions(
      [
        {
          type: 'fetch',
          method: 'POST',
          url: '/api/logs',
          data: { id: '{{state.id}}' },
        },
      ],
      createCtx({ id: 101 }),
      vi.fn(),
      createOptions({
        fetcher,
        onDebugEvent,
      }),
    );

    expect(onDebugEvent).toHaveBeenCalledTimes(2);
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        source: 'fetch',
        phase: 'start',
        request: expect.objectContaining({
          method: 'POST',
          url: '/api/logs',
        }),
      }),
    );
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        source: 'fetch',
        phase: 'success',
        status: 200,
        response: { ok: true },
      }),
    );
  });

  it('fetch 会在失败时发出 error 调试事件', async () => {
    const fetcher = vi.fn().mockResolvedValue(createResponse({ error: 'bad' }, false, 500));
    const onDebugEvent = vi.fn();

    await executeActions(
      [
        {
          type: 'fetch',
          method: 'GET',
          url: '/api/fail',
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({
        fetcher,
        onDebugEvent,
      }),
    );

    expect(onDebugEvent).toHaveBeenCalledTimes(2);
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        source: 'fetch',
        phase: 'start',
      }),
    );
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        source: 'fetch',
        phase: 'error',
        status: 500,
        response: { error: 'bad' },
      }),
    );
  });

  it('callGateway 会发出 success 调试事件并附带轨迹', async () => {
    const onDebugEvent = vi.fn();
    const gatewayDocument = {
      id: 'gw-1',
      name: 'GW',
      type: 'api-gateway' as const,
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { httpMethod: 'GET', path: '/demo' },
        },
        {
          id: 'end-1',
          kind: 'end',
          label: '结束',
          position: { x: 100, y: 0 },
          config: { resultType: 'data' },
        },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'start-1',
          sourceHandle: 'request',
          target: 'end-1',
          targetHandle: 'input',
        },
      ],
    };

    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'gw-1',
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({
        gatewayLoader: vi.fn(async () => gatewayDocument),
        onDebugEvent,
      }),
    );

    expect(onDebugEvent).toHaveBeenCalledTimes(2);
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        source: 'callGateway',
        phase: 'start',
        request: expect.objectContaining({ gatewayFileId: 'gw-1' }),
      }),
    );
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        source: 'callGateway',
        phase: 'success',
        status: 200,
        traceLogs: expect.arrayContaining([
          expect.objectContaining({ kind: 'start' }),
          expect.objectContaining({ kind: 'end' }),
        ]),
      }),
    );
  });

  it('callGateway 在提供 gatewayExecutor 时会走远程调试执行', async () => {
    const onDebugEvent = vi.fn();
    const gatewayExecutor = vi.fn(async () => ({
      status: 200,
      data: { code: 0, data: [{ id: 1 }] },
      logs: [
        {
          nodeId: 'end-1',
          nodeLabel: '结束',
          kind: 'remote-debug',
          message: 'remote success',
          duration: 18,
          timestamp: Date.now(),
        },
      ],
      duration: 18,
    }));
    const gatewayLoader = vi.fn(async () => ({
      id: 'gw-remote',
      name: 'GW Remote',
      type: 'api-gateway' as const,
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { httpMethod: 'POST', path: '/remote/demo' },
        },
        {
          id: 'end-1',
          kind: 'end',
          label: '结束',
          position: { x: 100, y: 0 },
          config: { resultType: 'data' },
        },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'start-1',
          sourceHandle: 'request',
          target: 'end-1',
          targetHandle: 'input',
        },
      ],
    }));

    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'gw-remote',
          params: { pageNo: 1 },
          data: { status: 'ok' },
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({
        gatewayLoader,
        gatewayExecutor,
        onDebugEvent,
      }),
    );

    expect(gatewayExecutor).toHaveBeenCalledWith(
      'gw-remote',
      expect.objectContaining({
        method: 'POST',
        path: '/remote/demo',
        query: { pageNo: 1 },
        body: { status: 'ok' },
      }),
    );
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        source: 'callGateway',
        phase: 'success',
        status: 200,
        request: expect.objectContaining({
          gatewayFileId: 'gw-remote',
          method: 'POST',
          path: '/remote/demo',
        }),
        response: { code: 0, data: [{ id: 1 }] },
        traceLogs: [
          expect.objectContaining({
            kind: 'remote-debug',
            nodeId: 'end-1',
          }),
        ],
      }),
    );
  });

  it.each(['POST', 'PUT', 'DELETE'] as const)(
    'callGateway 在 Gateway 文档不可加载时仍会使用显式 %s 方法',
    async (method) => {
      const gatewayExecutor = vi.fn(async () => ({
        status: 200,
        data: { ok: true },
        logs: [],
        duration: 1,
      }));

      await executeActions(
        [
          {
            type: 'callGateway',
            method,
            gatewayFileId: `gw-${method.toLowerCase()}`,
            params: { id: 'row-1' },
            data: { name: 'Alice' },
          },
        ],
        createCtx(),
        vi.fn(),
        createOptions({
          gatewayLoader: vi.fn(async () => {
            throw new Error('not found');
          }),
          gatewayExecutor,
        }),
      );

      expect(gatewayExecutor).toHaveBeenCalledWith(
        `gw-${method.toLowerCase()}`,
        expect.objectContaining({
          method,
          path: '',
          query: { id: 'row-1' },
          body: { name: 'Alice' },
        }),
      );
    },
  );

  it('callGateway 会在失败时发出 error 调试事件', async () => {
    const onDebugEvent = vi.fn();

    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'gw-fail',
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({
        gatewayLoader: vi.fn(async () => {
          throw new Error('boom');
        }),
        onDebugEvent,
      }),
    );

    expect(onDebugEvent).toHaveBeenCalledTimes(2);
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        source: 'callGateway',
        phase: 'start',
      }),
    );
    expect(onDebugEvent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        source: 'callGateway',
        phase: 'error',
        error: expect.any(Error),
      }),
    );
  });

  it('callGateway 失败且未配置 onError 时会显示默认错误提示', async () => {
    const error = Object.assign(new Error('保存失败'), { status: 620 });
    const messageError = vi.fn();

    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'gw-fail',
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({
        gatewayExecutor: vi.fn(async () => ({
          status: 620,
          data: { error: '保存失败' },
          logs: [],
          error,
        })),
        message: { error: messageError },
      }),
    );

    expect(messageError).toHaveBeenCalledWith('保存失败');
  });

  it('callGateway 失败且配置 onError 时不重复显示默认错误提示', async () => {
    const messageError = vi.fn();
    const dispatch = vi.fn();

    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'gw-fail',
          onError: [{ type: 'setState', key: 'errorMessage', value: '{{ error.message }}' }],
        },
      ],
      createCtx(),
      dispatch,
      createOptions({
        gatewayExecutor: vi.fn(async () => ({
          status: 620,
          data: { error: '保存失败' },
          logs: [],
          error: new Error('保存失败'),
        })),
        message: { error: messageError },
      }),
    );

    expect(messageError).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: 'errorMessage',
      value: '保存失败',
    });
  });

  it('未配置 consoleLogs 时不打印动作日志', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => undefined);

    await executeActions(
      [{ type: 'setState', key: 'count', value: 1 }],
      createCtx(),
      vi.fn(),
      createOptions(),
    );

    expect(infoSpy).not.toHaveBeenCalled();
    expect(debugSpy).not.toHaveBeenCalled();
  });

  it('动作级 consoleLogs 只打印匹配 actionKey 的 before/after', async () => {
    silenceConsoleGroups();
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const rows = Array.from({ length: 53 }, (_, index) => ({ id: index + 1 }));

    await executeActions(
      [
        { type: 'setState', key: 'listData', value: '{{ state.rows }}' },
        { type: 'setState', key: 'loading', value: false },
      ],
      createCtx({ rows }),
      vi.fn(),
      createOptions({
        consoleLogs: {
          actions: {
            'method:query@0': true,
          },
        },
      }),
      {
        scope: {
          kind: 'method',
          id: 'method:query',
          label: 'query',
        },
      },
    );

    const summaries = getActionConsoleSummaries(infoSpy);
    const payloads = getActionConsolePayloads(debugSpy);
    expect(summaries.map((summary) => summary.phase)).toEqual(['before', 'after']);
    expect(summaries[1]).toMatchObject({
      actionKey: 'method:query@0',
      type: 'setState',
      summary: 'SET listData = Array(53)',
      result: rows,
    });
    expect(payloads.map((payload) => payload.phase)).toEqual(['before', 'after']);
    expect(payloads[0]).toMatchObject({
      path: {
        actionKey: 'method:query@0',
        actionPath: '0',
        scopeId: 'method:query',
      },
      actionType: 'setState',
      action: {
        type: 'setState',
        key: 'listData',
      },
      context: {
        state: {
          rows,
        },
      },
    });
    expect(payloads[1]).toMatchObject({
      outcome: {
        summary: 'SET listData = Array(53)',
        result: rows,
        details: {
          key: 'listData',
          valueSummary: 'Array(53)',
        },
      },
    });
  });

  it('方法级 consoleLogs 会打印 callGateway onSuccess 子链并携带 response', async () => {
    silenceConsoleGroups();
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const dispatch = vi.fn();
    const rows = Array.from({ length: 20 }, (_, index) => ({
      id: index + 1,
      name: `用户${index + 1}`,
    }));

    await executeActions(
      [
        {
          type: 'callGateway',
          gatewayFileId: 'gw-users',
          onSuccess: [
            {
              type: 'setState',
              key: 'listData',
              value: '{{ response.objList }}',
            },
          ],
        },
      ],
      createCtx(),
      dispatch,
      createOptions({
        gatewayExecutor: vi.fn(async () => ({
          status: 200,
          data: {
            code: 0,
            objList: rows,
            pageDesc: { totalRows: 20 },
          },
          logs: [],
          duration: 1,
        })),
        consoleLogs: {
          methods: {
            'method:query': true,
          },
        },
      }),
      {
        scope: {
          kind: 'method',
          id: 'method:query',
          label: 'query',
        },
      },
    );

    const summaries = getActionConsoleSummaries(infoSpy);
    const payloads = getActionConsolePayloads(debugSpy);
    const gatewayAfterSummary = summaries.find(
      (summary) => summary.actionKey === 'method:query@0' && summary.phase === 'after',
    );
    expect(gatewayAfterSummary).toMatchObject({
      type: 'callGateway',
      summary: expect.stringContaining('CALL Gateway gw-users ->'),
    });
    expect(String(gatewayAfterSummary?.summary)).toContain('code: 0');
    expect(String(gatewayAfterSummary?.summary)).toContain('objList: Array(20)');

    const successPayload = payloads.find((payload) => {
      const path = payload.path as { actionKey?: string } | undefined;
      return path?.actionKey === 'method:query@0.onSuccess.0' && payload.phase === 'before';
    });

    expect(successPayload).toMatchObject({
      actionType: 'setState',
      context: {
        variables: {
          response: {
            code: 0,
            objList: rows,
            pageDesc: { totalRows: 20 },
          },
        },
      },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: 'listData',
      value: rows,
    });
  });

  it('动作抛错时 consoleLogs 打印 error 且不吞掉原错误', async () => {
    silenceConsoleGroups();
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => undefined);

    await expect(
      executeActions(
        [{ type: 'validate', formRef: 'missing-form' }],
        createCtx(),
        vi.fn(),
        createOptions({
          consoleLogs: {
            methods: {
              'method:submit': true,
            },
          },
        }),
        {
          scope: {
            kind: 'method',
            id: 'method:submit',
            label: 'submit',
          },
        },
      ),
    ).rejects.toThrow('missing-form');

    expect(getActionConsoleSummaries(infoSpy)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phase: 'error',
          type: 'validate',
          actionKey: 'method:submit@0',
          summary: expect.stringContaining('ERROR validate missing-form'),
          error: expect.stringContaining('missing-form'),
        }),
      ]),
    );
    expect(getActionConsolePayloads(debugSpy)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phase: 'error',
          summary: expect.objectContaining({
            error: expect.stringContaining('missing-form'),
          }),
          actionType: 'validate',
          path: expect.objectContaining({
            actionKey: 'method:submit@0',
          }),
          error: expect.objectContaining({
            message: expect.stringContaining('missing-form'),
          }),
        }),
      ]),
    );
  });

  it('动作级调试会发出 before/after 事件并携带 path/depth', async () => {
    const onActionDebugEvent = vi.fn();

    await executeActions(
      [
        {
          type: 'condition',
          if: true,
          then: [{ type: 'setState', key: 'ok', value: true }],
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({ onActionDebugEvent }),
    );

    const beforeEvents = onActionDebugEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.phase === 'before');
    const afterEvents = onActionDebugEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.phase === 'after');

    expect(beforeEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actionType: 'condition',
          actionPath: '0',
          depth: 0,
        }),
        expect.objectContaining({
          actionType: 'setState',
          actionPath: '0.then.0',
          depth: 1,
        }),
      ]),
    );
    expect(afterEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actionType: 'condition',
          actionPath: '0',
          depth: 0,
          duration: expect.any(Number),
        }),
        expect.objectContaining({
          actionType: 'setState',
          actionPath: '0.then.0',
          depth: 1,
          duration: expect.any(Number),
        }),
      ]),
    );
  });

  it('动作级调试支持暂停与恢复', async () => {
    const onActionDebugEvent = vi.fn();
    const dispatch = vi.fn();
    let pausedOnce = false;
    let resolveResume!: () => void;
    const resumeSignal = new Promise<void>((resolve) => {
      resolveResume = resolve;
    });

    const execution = executeActions(
      [{ type: 'setState', key: 'name', value: 'Tom' }],
      createCtx(),
      dispatch,
      createOptions({
        onActionDebugEvent,
        actionDebugController: {
          beforeAction: () => {
            if (pausedOnce) {
              return;
            }
            pausedOnce = true;
            return { pause: true, reason: 'breakpoint' };
          },
          waitForResume: () => resumeSignal,
        },
      }),
    );

    await Promise.resolve();
    expect(dispatch).not.toHaveBeenCalled();
    expect(onActionDebugEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        phase: 'pause',
        reason: 'breakpoint',
      }),
    );

    resolveResume();
    await execution;

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'name', value: 'Tom' });
    expect(onActionDebugEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        phase: 'resume',
        reason: 'breakpoint',
      }),
    );
  });

  it('step-over: condition 子链不停，同层下一个 action 停', async () => {
    const onActionDebugEvent = vi.fn();
    const dispatch = vi.fn();
    const pauseLog: { path: string; depth: number; phase: string }[] = [];
    let stepOverDepth: number | null = null;
    let stepOverExecutionId: string | null = null;
    let firstPaused = false;
    let resolveResume!: () => void;
    const resumeSignal = new Promise<void>((resolve) => {
      resolveResume = resolve;
    });

    const execution = executeActions(
      [
        {
          type: 'condition',
          if: true,
          then: [{ type: 'setState', key: 'inner', value: 'yes' }],
        },
        { type: 'setState', key: 'after', value: 'done' },
      ],
      createCtx(),
      dispatch,
      createOptions({
        onActionDebugEvent: (event) => {
          onActionDebugEvent(event);
          pauseLog.push({ path: event.actionPath, depth: event.depth, phase: event.phase });
        },
        actionDebugController: {
          beforeAction: (frame) => {
            // Pause on first action (condition at depth 0)
            if (!firstPaused) {
              firstPaused = true;
              return { pause: true, reason: 'breakpoint' };
            }
            // After step-over: only pause at same or outer depth within same execution
            if (
              stepOverExecutionId === frame.executionId &&
              frame.depth <= (stepOverDepth ?? frame.depth)
            ) {
              stepOverDepth = null;
              stepOverExecutionId = null;
              return { pause: true, reason: 'step-over' };
            }
          },
          waitForResume: (frame) => {
            if (!stepOverExecutionId) {
              // First pause: simulate "Step Over" by recording baseline and resuming
              stepOverDepth = frame.depth;
              stepOverExecutionId = frame.executionId;
              return resumeSignal;
            }
            // step-over pause: resolve immediately
            return Promise.resolve();
          },
        },
      }),
    );

    // Still paused at the condition action
    await Promise.resolve();
    expect(dispatch).not.toHaveBeenCalled();

    // Resume → step over
    resolveResume();
    await execution;

    // The condition's then branch at depth 1 should NOT have triggered a pause
    const pausePhases = pauseLog.filter((e) => e.phase === 'pause');
    expect(pausePhases).toHaveLength(2); // breakpoint on condition, step-over on 'after'
    expect(pausePhases[0]).toMatchObject({ path: '0', depth: 0 }); // condition
    expect(pausePhases[1]).toMatchObject({ path: '1', depth: 0 }); // setState after condition

    // Both actions ran
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'inner', value: 'yes' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'after', value: 'done' });
  });

  it('step-over: callMethod 子链不停', async () => {
    const dispatch = vi.fn();
    const pauseLog: { path: string; depth: number; type: string }[] = [];
    let stepOverActive = false;
    let stepOverDepth: number | null = null;
    let stepOverExecId: string | null = null;
    let resolveFirst!: () => void;
    const firstSignal = new Promise<void>((r) => {
      resolveFirst = r;
    });

    const execution = executeActions(
      [
        { type: 'callMethod', name: 'myMethod' },
        { type: 'setState', key: 'after', value: 'ok' },
      ],
      createCtx(),
      dispatch,
      createOptions({
        methods: {
          myMethod: {
            body: [
              { type: 'setState', key: 'x', value: 1 },
              { type: 'setState', key: 'y', value: 2 },
            ],
          },
        },
        onActionDebugEvent: (event) => {
          if (event.phase === 'before') {
            pauseLog.push({ path: event.actionPath, depth: event.depth, type: event.actionType });
          }
        },
        actionDebugController: {
          beforeAction: (frame) => {
            if (!stepOverActive && frame.depth === 0 && frame.actionType === 'callMethod') {
              return { pause: true, reason: 'breakpoint' };
            }
            if (
              stepOverActive &&
              stepOverExecId === frame.executionId &&
              frame.depth <= (stepOverDepth ?? 0)
            ) {
              stepOverActive = false;
              return { pause: true, reason: 'step-over' };
            }
          },
          waitForResume: (frame) => {
            if (!stepOverActive) {
              stepOverActive = true;
              stepOverDepth = frame.depth;
              stepOverExecId = frame.executionId;
              return firstSignal;
            }
            return Promise.resolve();
          },
        },
      }),
    );

    await Promise.resolve();
    resolveFirst();
    await execution;

    // Method body (depth 1) should not have paused, but setState 'after' (depth 0) should
    const depth0Before = pauseLog.filter((e) => e.depth === 0);
    const depth1Before = pauseLog.filter((e) => e.depth === 1);
    expect(depth0Before.map((e) => e.type)).toEqual(['callMethod', 'setState']);
    expect(depth1Before).toHaveLength(2); // two setStates in method body
    // Both method body actions executed
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'x', value: 1 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'y', value: 2 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'after', value: 'ok' });
  });

  it('step-over: loop body 不停', async () => {
    const dispatch = vi.fn();
    let paused = false;
    let stepDepth: number | null = null;
    let stepExecId: string | null = null;
    let resolveFirst!: () => void;
    const firstSignal = new Promise<void>((r) => {
      resolveFirst = r;
    });

    const execution = executeActions(
      [
        {
          type: 'loop',
          data: ['a', 'b'],
          body: [{ type: 'setState', key: 'item', value: '{{item}}' }],
        },
        { type: 'setState', key: 'done', value: true },
      ],
      createCtx(),
      dispatch,
      createOptions({
        actionDebugController: {
          beforeAction: (frame) => {
            if (!paused && frame.depth === 0 && frame.actionType === 'loop') {
              return { pause: true, reason: 'breakpoint' };
            }
            if (stepExecId === frame.executionId && frame.depth <= (stepDepth ?? 0)) {
              stepExecId = null;
              return { pause: true, reason: 'step-over' };
            }
          },
          waitForResume: (frame) => {
            if (!paused) {
              paused = true;
              stepDepth = frame.depth;
              stepExecId = frame.executionId;
              return firstSignal;
            }
            return Promise.resolve();
          },
        },
      }),
    );

    await Promise.resolve();
    resolveFirst();
    await execution;

    // Loop body items at depth 1 should have run without pausing
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'item', value: 'a' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'item', value: 'b' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'done', value: true });
  });

  it('step-over: batch 子链不停', async () => {
    const dispatch = vi.fn();
    let paused = false;
    let stepDepth: number | null = null;
    let stepExecId: string | null = null;
    let resolveFirst!: () => void;
    const firstSignal = new Promise<void>((r) => {
      resolveFirst = r;
    });

    const execution = executeActions(
      [
        {
          type: 'batch',
          actions: [
            { type: 'setState', key: 'a', value: 1 },
            { type: 'setState', key: 'b', value: 2 },
          ],
        },
        { type: 'setState', key: 'after', value: 'ok' },
      ],
      createCtx(),
      dispatch,
      createOptions({
        actionDebugController: {
          beforeAction: (frame) => {
            if (!paused && frame.depth === 0 && frame.actionType === 'batch') {
              return { pause: true, reason: 'breakpoint' };
            }
            if (stepExecId === frame.executionId && frame.depth <= (stepDepth ?? 0)) {
              stepExecId = null;
              return { pause: true, reason: 'step-over' };
            }
          },
          waitForResume: (frame) => {
            if (!paused) {
              paused = true;
              stepDepth = frame.depth;
              stepExecId = frame.executionId;
              return firstSignal;
            }
            return Promise.resolve();
          },
        },
      }),
    );

    await Promise.resolve();
    resolveFirst();
    await execution;

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'a', value: 1 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'b', value: 2 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'after', value: 'ok' });
  });
  it('动作抛错时会发出 error 事件', async () => {
    const onActionDebugEvent = vi.fn();

    await expect(
      executeActions(
        [{ type: 'validate', formRef: 'missing-form' }],
        createCtx(),
        vi.fn(),
        createOptions({ onActionDebugEvent }),
      ),
    ).rejects.toThrow('missing-form');

    expect(onActionDebugEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        phase: 'error',
        actionType: 'validate',
        actionPath: '0',
        error: expect.any(Error),
      }),
    );
  });

  it('modal/drawer 会写入显隐状态和 payload', async () => {
    const dispatch = vi.fn();
    const action: ActionChain = [
      { type: 'modal', id: 'user', open: true, payload: '{{state.id}}' },
      { type: 'drawer', id: 'detail', open: true, payload: { p: '{{state.id}}' } },
    ];

    await executeActions(action, createCtx({ id: 99 }), dispatch, createOptions());

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: '__dialog_user', value: true });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: '__dialogPayloads.user', value: 99 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: '__drawer_detail', value: true });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: '__dialogPayloads.detail',
      value: { p: 99 },
    });
  });

  it('modal close 会清空 payload', async () => {
    const dispatch = vi.fn();
    const action: ActionChain = [
      { type: 'modal', id: 'user', open: true, payload: '{{state.id}}' },
      { type: 'modal', id: 'user', open: false },
    ];

    await executeActions(action, createCtx({ id: 99 }), dispatch, createOptions());

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: '__dialog_user', value: false });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: '__dialogPayloads.user',
      value: null,
    });
  });

  it('validate 校验通过执行 onSuccess', async () => {
    const dispatch = vi.fn();
    const validateFields = vi.fn().mockResolvedValue({});
    const action: ActionChain = [
      {
        type: 'validate',
        formRef: 'formRef',
        onSuccess: [{ type: 'setState', key: 'valid', value: true }],
      },
    ];

    await executeActions(
      action,
      createCtx(),
      dispatch,
      createOptions({ refs: { formRef: { validateFields } } }),
    );

    expect(validateFields).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'valid', value: true });
  });

  it('validate 校验失败执行 onError', async () => {
    const dispatch = vi.fn();
    const validateFields = vi.fn().mockRejectedValue(new Error('invalid'));
    const action: ActionChain = [
      {
        type: 'validate',
        formRef: 'formRef',
        onError: [{ type: 'setState', key: 'valid', value: false }],
      },
    ];

    await executeActions(
      action,
      createCtx(),
      dispatch,
      createOptions({ refs: { formRef: { validateFields } } }),
    );

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'valid', value: false });
  });

  it('validate 在 ref 不存在时抛错', async () => {
    await expect(
      executeActions(
        [{ type: 'validate', formRef: 'missing' }],
        createCtx(),
        vi.fn(),
        createOptions(),
      ),
    ).rejects.toThrow('missing');
  });

  it('resetForm 支持按字段重置', async () => {
    const resetFields = vi.fn();
    const action: ActionChain = [
      {
        type: 'resetForm',
        formRef: 'formRef',
        fields: ['name', 'status'],
      },
    ];

    await executeActions(
      action,
      createCtx(),
      vi.fn(),
      createOptions({
        refs: { formRef: { resetFields } },
      }),
    );

    expect(resetFields).toHaveBeenCalledWith(['name', 'status']);
  });

  it('confirm 会传递 confirmType 并执行 onOk/onCancel', async () => {
    const dispatch = vi.fn();
    const confirm = vi.fn();
    const action: ActionChain = [
      {
        type: 'confirm',
        confirmType: 'warning',
        centered: true,
        title: '确认',
        content: '是否继续',
        onOk: [{ type: 'setState', key: 'result', value: 'ok' }],
        onCancel: [{ type: 'setState', key: 'result', value: 'cancel' }],
      },
    ];

    await executeActions(action, createCtx(), dispatch, createOptions({ confirm }));

    expect(confirm).toHaveBeenCalledTimes(1);
    const config = confirm.mock.calls[0]![0] as {
      type: 'warning';
      centered?: boolean;
      onOk?: () => Promise<void>;
      onCancel?: () => Promise<void>;
    };
    expect(config.type).toBe('warning');
    expect(config.centered).toBe(true);
    await config.onOk?.();
    await config.onCancel?.();

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'result', value: 'ok' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'result', value: 'cancel' });
  });

  it.each([undefined, false])(
    'confirm preserves centered=%s in host adapters',
    async (centered) => {
      const confirm = vi.fn();
      await executeActions(
        [{ type: 'confirm', title: '确认', ...(centered !== undefined ? { centered } : {}) }],
        createCtx(),
        vi.fn(),
        createOptions({ confirm }),
      );

      const config = confirm.mock.calls[0]![0];
      if (centered === undefined) {
        expect(config).not.toHaveProperty('centered');
      } else {
        expect(config.centered).toBe(false);
      }
    },
  );

  it.each([undefined, false, true])(
    'confirm forwards centered=%s and callbacks to the static AntD fallback',
    async (centered) => {
      const warning = vi.fn();
      const nativeFunction = globalThis.Function;
      // The standalone engine loads optional AntD through a native dynamic import.
      vi.spyOn(globalThis, 'Function').mockImplementation(function (...args: string[]) {
        if (args[0] === 'specifier' && args[1] === 'return import(specifier);') {
          return async () => ({ Modal: { warning } });
        }
        return nativeFunction(...args);
      } as FunctionConstructor);
      const dispatch = vi.fn();
      const getPopupContainer = () => document.body;
      await executeActions(
        [
          {
            type: 'confirm',
            confirmType: 'warning',
            title: '确认',
            ...(centered !== undefined ? { centered } : {}),
            onOk: [{ type: 'setState', key: 'result', value: 'ok' }],
            onCancel: [{ type: 'setState', key: 'result', value: 'cancel' }],
          },
        ],
        createCtx(),
        dispatch,
        createOptions({ getPopupContainer }),
      );

      expect(warning).toHaveBeenCalledTimes(1);
      const config = warning.mock.calls[0]![0];
      expect(config.getContainer).toBe(getPopupContainer);
      if (centered === undefined) {
        expect(config).not.toHaveProperty('centered');
      } else {
        expect(config.centered).toBe(centered);
      }
      await config.onOk();
      await config.onCancel();
      expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'result', value: 'ok' });
      expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'result', value: 'cancel' });
    },
  );

  it('confirm 在适配器不可用时给出明确提示', async () => {
    const warning = vi.fn();

    await executeActions(
      [
        {
          type: 'confirm',
          confirmType: 'warning',
          title: '删除确认',
          content: '是否删除',
        },
      ],
      createCtx(),
      vi.fn(),
      createOptions({ message: { warning } }),
    );

    expect(warning).toHaveBeenCalledWith('确认框不可用：删除确认');
  });

  it('debounce 连续调用只执行最后一次', async () => {
    vi.useFakeTimers();
    const dispatch = vi.fn();
    const debounceAction: ActionChain[number] = {
      type: 'debounce',
      wait: 100,
      body: [{ type: 'setState', key: 'v', value: '{{state.v}}' }],
    };

    const runtimeOptions = createOptions();
    const p1 = executeActions([debounceAction], createCtx({ v: 1 }), dispatch, runtimeOptions);
    const p2 = executeActions([debounceAction], createCtx({ v: 2 }), dispatch, runtimeOptions);

    await vi.advanceTimersByTimeAsync(100);
    await Promise.all([p1, p2]);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET', key: 'v', value: 2 });
  });

  it('throttle 在窗口期内只追加一次延后执行', async () => {
    vi.useFakeTimers();
    const dispatch = vi.fn();
    const throttleAction: ActionChain[number] = {
      type: 'throttle',
      wait: 100,
      body: [{ type: 'setState', key: 'v', value: '{{state.v}}' }],
    };

    const p1 = executeActions([throttleAction], createCtx({ v: 1 }), dispatch, createOptions());
    const p2 = executeActions([throttleAction], createCtx({ v: 2 }), dispatch, createOptions());

    await vi.advanceTimersByTimeAsync(100);
    await Promise.all([p1, p2]);

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'SET', key: 'v', value: 1 });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'SET', key: 'v', value: 2 });
  });

  it('emit/callProp/setQuery 会调用对应适配器', async () => {
    const emit = vi.fn();
    const setQuery = vi.fn();
    const propFn = vi.fn();

    const action: ActionChain = [
      { type: 'emit', event: 'saved', payload: '{{state.id}}' },
      { type: 'callProp', name: 'onSubmit', args: ['{{state.id}}'] },
      { type: 'setQuery', query: { id: '{{state.id}}' } },
    ];

    await executeActions(
      action,
      {
        ...createCtx({ id: 7 }),
        params: {
          props: {
            onSubmit: propFn,
          },
        },
      },
      vi.fn(),
      createOptions({
        eventBus: { emit },
        router: { setQuery },
      }),
    );

    expect(emit).toHaveBeenCalledWith('saved', 7);
    expect(propFn).toHaveBeenCalledWith(7);
    expect(setQuery).toHaveBeenCalledWith({ id: 7 });
  });

  it('navigate 会调用 router 适配器并解析表达式目标', async () => {
    const push = vi.fn();
    const replace = vi.fn();
    const back = vi.fn();

    await executeActions(
      [
        { type: 'navigate', to: "{{'/applications/?pageId=' + state.nextPageId}}" },
        {
          type: 'navigate',
          replace: true,
          to: {
            pageId: '{{state.detailPageId}}',
            query: {
              id: '{{state.id}}',
            },
          },
        },
        { type: 'navigate', back: true },
        {
          type: 'navigate',
          back: true,
          result: {
            changed: true,
            primaryKey: '{{state.id}}',
          },
        },
      ],
      createCtx({ id: 7, nextPageId: 'list', detailPageId: 'detail' }),
      vi.fn(),
      createOptions({
        router: { push, replace, back },
      }),
    );

    expect(push).toHaveBeenCalledWith('/applications/?pageId=list');
    expect(replace).toHaveBeenCalledWith({ pageId: 'detail', query: { id: 7 } });
    expect(back).toHaveBeenNthCalledWith(1, undefined);
    expect(back).toHaveBeenNthCalledWith(2, { changed: true, primaryKey: 7 });
  });

  it('emit 使用 onEmit 时不等待异步事件处理器', async () => {
    const dispatch = vi.fn();
    const onEmit = vi.fn(() => new Promise<void>(() => {}));

    await executeActions(
      [
        { type: 'emit', event: 'save', payload: '{{state.id}}' },
        { type: 'setState', key: 'afterEmit', value: true },
      ],
      createCtx({ id: 7 }),
      dispatch,
      createOptions({ onEmit }),
    );

    expect(onEmit).toHaveBeenCalledWith('save', 7);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET',
      key: 'afterEmit',
      value: true,
    });
  });

  it('throw 会按解析后的 message 抛出错误', async () => {
    const dispatch = vi.fn();

    await expect(
      executeActions(
        [
          { type: 'throw', message: "{{ '提交失败: ' + state.reason }}" },
          { type: 'setState', key: 'afterThrow', value: true },
        ],
        createCtx({ reason: '校验失败' }),
        dispatch,
        createOptions(),
      ),
    ).rejects.toThrow('提交失败: 校验失败');

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('copy 和 download 会调用浏览器能力', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const action: ActionChain = [
      { type: 'copy', text: '{{state.txt}}' },
      { type: 'download', url: '{{state.url}}' },
    ];

    await executeActions(
      action,
      createCtx({ txt: 'abc', url: '/file.txt' }),
      vi.fn(),
      createOptions(),
    );

    expect(writeText).toHaveBeenCalledWith('abc');
    expect(open).toHaveBeenCalledWith('/file.txt', '_blank');
  });

  it('downloadGateway 会通过宿主下载器下载 Gateway 文件', async () => {
    const dispatch = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const gatewayDownloader = vi.fn().mockResolvedValue({
      url: '/download/use-query.xlsx',
      filename: '空白证使用情况统计.xlsx',
      status: 200,
    });

    await executeActions(
      [
        {
          type: 'downloadGateway',
          method: 'GET',
          gatewayFileId: '{{state.gatewayFileId}}',
          filename: '{{state.filename}}',
          params: {
            blankCertType: '{{state.blankCertType}}',
          },
          onSuccess: [{ type: 'setState', key: 'exported', value: true }],
          onFinally: [{ type: 'setState', key: 'exporting', value: false }],
        },
      ],
      createCtx({
        gatewayFileId: 'gateway-export',
        filename: '空白证使用情况统计.xlsx',
        blankCertType: '1',
      }),
      dispatch,
      createOptions({ gatewayDownloader }),
    );

    expect(gatewayDownloader).toHaveBeenCalledWith('gateway-export', {
      accessScope: 'operation',
      accessScopeExplicit: true,
      method: 'GET',
      path: '',
      query: { blankCertType: '1' },
      body: undefined,
      params: {},
      headers: {},
      filename: '空白证使用情况统计.xlsx',
    });
    expect(click).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: 'SET',
      key: 'exported',
      value: true,
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, {
      type: 'SET',
      key: 'exporting',
      value: false,
    });
  });

  it('downloadGateway 使用 POST 时会把 data 作为请求体传给宿主下载器', async () => {
    const dispatch = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    click.mockClear();
    const gatewayDownloader = vi.fn().mockResolvedValue({
      url: '/download/export.xlsx',
      filename: '导出结果.xlsx',
      status: 200,
    });

    await executeActions(
      [
        {
          type: 'downloadGateway',
          method: 'POST',
          gatewayFileId: 'export-api',
          filename: '导出结果.xlsx',
          params: {
            preview: '{{state.preview}}',
          },
          data: {
            startDate: '{{state.filters.startDate}}',
            endDate: '{{state.filters.endDate}}',
            blankCertType: '{{state.filters.blankCertType}}',
          },
        },
      ],
      createCtx({
        preview: '0',
        filters: {
          startDate: '2026-06-01',
          endDate: '2026-06-17',
          blankCertType: '1',
        },
      }),
      dispatch,
      createOptions({ gatewayDownloader }),
    );

    expect(gatewayDownloader).toHaveBeenCalledWith('export-api', {
      accessScope: 'operation',
      accessScopeExplicit: true,
      method: 'POST',
      path: '',
      query: { preview: '0' },
      body: {
        startDate: '2026-06-01',
        endDate: '2026-06-17',
        blankCertType: '1',
      },
      params: {},
      headers: {},
      filename: '导出结果.xlsx',
    });
    expect(click).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('downloadGateway 失败时执行 onError 和 onFinally', async () => {
    const dispatch = vi.fn();
    const gatewayDownloader = vi.fn().mockRejectedValue(new Error('导出失败'));

    await executeActions(
      [
        {
          type: 'downloadGateway',
          gatewayFileId: 'gateway-export',
          onError: [{ type: 'setState', key: 'errorMessage', value: '{{ error.message }}' }],
          onFinally: [{ type: 'setState', key: 'exporting', value: false }],
        },
      ],
      createCtx(),
      dispatch,
      createOptions({ gatewayDownloader }),
    );

    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: 'SET',
      key: 'errorMessage',
      value: '导出失败',
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, {
      type: 'SET',
      key: 'exporting',
      value: false,
    });
  });

  it('resolveValue 可解析表达式、数组和对象', () => {
    const ctx = createCtx({ a: 1, b: 2 });
    expect(resolveValue('{{state.a + state.b}}', ctx)).toBe(3);
    expect(resolveValue(['{{state.a}}', 2], ctx)).toEqual([1, 2]);
    expect(resolveValue({ x: '{{state.b}}', y: 'ok' }, ctx)).toEqual({ x: 2, y: 'ok' });
  });
});
