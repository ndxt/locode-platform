import { describe, expect, it } from 'vitest';
import type { DiagnosticProviderContext } from '@shenbi/editor-plugin-api';
import { collectPageSchemaDiagnostics } from './pageDiagnosticProvider';

function createContext(content: Record<string, unknown>): DiagnosticProviderContext {
  return {
    file: {
      id: 'page-file-1',
      type: 'page',
      name: 'Demo Page',
      path: '/pages/demo.page.json',
    },
    content,
  };
}

describe('collectPageSchemaDiagnostics', () => {
  it('会为 setState.key 缺失输出包含链路的 Error 诊断', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      state: {
        loading: { type: 'boolean', default: false },
      },
      methods: {
        query: {
          body: [
            {
              type: 'setState',
              key: 'missingKey',
              value: true,
            },
          ],
        },
      },
      body: [],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);
    const target = diagnostics.find((item) => item.code === 'SET_STATE_KEY_NOT_FOUND');
    expect(target).toBeDefined();
    expect(target?.level).toBe('error');
    expect(target?.chain).toEqual({
      reference: 'state.missingKey',
      scope: 'method:query',
      page: 'Demo Page',
    });
    expect(target?.anchors).toEqual({
      fileId: 'page-file-1',
      methodKey: 'query',
      actionPath: '0',
      fieldKey: 'key',
    });
  });

  it('会校验 callMethod.name / fetch.datasource 以及表达式依赖', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      state: {
        loading: { type: 'boolean', default: false },
      },
      params: {
        projectId: { type: 'string' },
      },
      computed: {
        total: { value: '{{ state.loading }}' },
      },
      dataSources: {
        list: { endpoint: '/api/list' },
      },
      methods: {
        query: {
          body: [
            { type: 'callMethod', name: 'notExistsMethod' },
            { type: 'fetch', datasource: 'notExistsDs' },
            { type: 'setState', key: 'loading', value: '{{ params.missingId }}' },
          ],
        },
      },
      body: [],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);
    expect(diagnostics.some((item) => item.code === 'CALL_METHOD_NOT_FOUND')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'FETCH_DATASOURCE_NOT_FOUND')).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.missingId',
      ),
    ).toBe(true);
    const expressionDiagnostic = diagnostics.find(
      (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.missingId',
    );
    expect(expressionDiagnostic?.anchors).toEqual({
      fileId: 'page-file-1',
      methodKey: 'query',
      actionPath: '2',
      fieldKey: 'value',
    });
  });

  it('method.params 在方法作用域内应视为合法 params 引用', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      state: {
        filterValues: { type: 'object', default: {} },
      },
      methods: {
        handleSearch: {
          params: ['values'],
          body: [
            { type: 'setState', key: 'filterValues', value: '{{ params.values }}' },
            { type: 'setState', key: 'filterValues', value: '{{ params.values.list }}' },
            { type: 'setState', key: 'filterValues', value: '{{ params.unknown }}' },
          ],
        },
      },
      lifecycle: {
        onLoad: [{ type: 'setState', key: 'filterValues', value: '{{ params.values }}' }],
      },
      body: [],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);
    const methodValueDiagnostic = diagnostics.find(
      (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.values',
    );
    const methodNestedValueDiagnostic = diagnostics.find(
      (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.values.list',
    );
    const methodUnknownDiagnostic = diagnostics.find(
      (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.unknown',
    );

    expect(methodValueDiagnostic?.chain.scope).toBe('lifecycle:onLoad');
    expect(methodNestedValueDiagnostic).toBeUndefined();
    expect(methodUnknownDiagnostic?.chain.scope).toBe('method:handleSearch');
    expect(methodUnknownDiagnostic?.anchors).toEqual({
      fileId: 'page-file-1',
      methodKey: 'handleSearch',
      actionPath: '2',
      fieldKey: 'value',
    });
  });

  it('会使用 paramsSchema/state.schema/method.paramSchema 校验嵌套引用', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      params: {
        fallback: {},
      },
      paramsSchema: {
        filters: {
          kind: 'object',
          properties: {
            status: { kind: 'string' },
          },
        },
      },
      state: {
        form: {
          type: 'object',
          default: {},
          schema: {
            kind: 'object',
            properties: {
              user: {
                kind: 'object',
                properties: {
                  id: { kind: 'number' },
                },
              },
            },
          },
        },
      },
      methods: {
        submit: {
          params: ['payload'],
          paramSchema: {
            payload: {
              kind: 'object',
              properties: {
                orderId: { kind: 'number' },
              },
            },
          },
          body: [
            { type: 'setState', key: 'form', value: '{{ params.filters.status }}' },
            { type: 'setState', key: 'form.user.id', value: '{{ params.payload.orderId }}' },
            { type: 'setState', key: 'form.user.missing', value: '{{ params.payload.missing }}' },
          ],
        },
      },
      body: [],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);

    expect(
      diagnostics.some(
        (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.filters.status',
      ),
    ).toBe(false);
    expect(
      diagnostics.some(
        (item) => item.code === 'SET_STATE_KEY_NOT_FOUND' && item.chain.reference === 'state.form.user.id',
      ),
    ).toBe(false);
    expect(
      diagnostics.some(
        (item) => item.code === 'SET_STATE_KEY_NOT_FOUND' && item.chain.reference === 'state.form.user.missing',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.payload.missing',
      ),
    ).toBe(true);
  });

  it('会覆盖 watcher/lifecycle/event action chain 并附带 scope', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      state: {
        loading: { type: 'boolean', default: false },
      },
      methods: {
        query: {
          body: [],
        },
      },
      lifecycle: {
        onLoad: [{ type: 'callMethod', name: 'loadMissing' }],
      },
      watchers: [
        {
          sourcePath: 'state.missingWatcherKey',
          methodName: 'watchMissingMethod',
          handler: [{ type: 'callMethod', name: 'watchMissingMethod' }],
        },
      ],
      body: [
        {
          id: 'btn-1',
          component: 'Button',
          events: {
            onClick: [{ type: 'fetch', datasource: 'missingEventDs' }],
          },
        },
      ],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);

    expect(
      diagnostics.some(
        (item) => item.code === 'WATCH_SOURCE_NOT_FOUND' && item.chain.scope === 'watcher#1',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'CALL_METHOD_NOT_FOUND' && item.chain.scope === 'lifecycle:onLoad',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'FETCH_DATASOURCE_NOT_FOUND' &&
          item.chain.scope === 'event:Button#onClick',
      ),
    ).toBe(true);
  });

  it('会把列 render 内事件错误锚定到最近的 outline 节点', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      body: [
        {
          id: 'table-1',
          component: 'Table',
          columns: [
            {
              title: '操作',
              render: {
                component: 'Container',
                children: [
                  {
                    id: 'approve-btn',
                    component: 'Button',
                    events: {
                      onClick: [{ type: 'callGateway', gatewayFileId: 'attendance-approve' }],
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);
    const target = diagnostics.find((item) => item.code === 'GATEWAY_FILE_NOT_FOUND');

    expect(target).toBeDefined();
    expect(target?.chain.scope).toBe('event:Button#onClick');
    expect(target?.anchors).toEqual({
      fileId: 'page-file-1',
      nodeId: 'body.0',
      fieldKey: 'gatewayFileId',
    });
  });

  it('watch[] 多源会逐项校验并定位到对应 schemaPath', () => {
    const context = createContext({
      id: 'page-demo',
      name: 'Demo Page',
      state: {
        loading: { type: 'boolean', default: false },
      },
      params: {
        values: { type: 'object' },
      },
      methods: {
        query: { body: [] },
      },
      watchers: [
        {
          watch: ['state.loadingX', 'params.valuesX', 'foo.bar'],
          methodName: 'query',
        },
      ],
      body: [],
    });

    const diagnostics = collectPageSchemaDiagnostics(context);
    const missingState = diagnostics.find(
      (item) => item.code === 'WATCH_SOURCE_NOT_FOUND' && item.chain.reference === 'state.loadingX',
    );
    const missingParams = diagnostics.find(
      (item) => item.code === 'WATCH_SOURCE_NOT_FOUND' && item.chain.reference === 'params.valuesX',
    );
    const invalidPrefix = diagnostics.find(
      (item) => item.code === 'WATCH_SOURCE_INVALID' && item.chain.reference === 'foo.bar',
    );

    expect(missingState?.schemaPath).toBe('watchers[0].watch[0]');
    expect(missingParams?.schemaPath).toBe('watchers[0].watch[1]');
    expect(invalidPrefix?.schemaPath).toBe('watchers[0].watch[2]');
  });

  it('非 page 文件不产出诊断', () => {
    const diagnostics = collectPageSchemaDiagnostics({
      file: {
        id: 'api-file-1',
        type: 'api',
        name: 'Gateway',
      },
      content: {
        id: 'api-1',
        type: 'api-gateway',
      },
    });

    expect(diagnostics).toEqual([]);
  });
});
