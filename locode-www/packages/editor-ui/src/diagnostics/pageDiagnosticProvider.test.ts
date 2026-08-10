import { describe, expect, it } from 'vitest';
import type { DiagnosticProviderContext } from '@shenbi/editor-plugin-api';
import { collectPageSchemaDiagnostics } from './pageDiagnosticProvider';

function createContext(
  content: Record<string, unknown>,
  file: Partial<DiagnosticProviderContext['file']> = {},
): DiagnosticProviderContext {
  return {
    file: {
      id: 'page-file-1',
      type: 'page',
      name: 'Demo Page',
      path: '/pages/demo.page.json',
      ...file,
    },
    content,
  };
}

describe('collectPageSchemaDiagnostics', () => {
  it('会为 setState.key 缺失输出包含链路的 Error 诊断', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);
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

  it('会校验 callMethod.name / fetch.datasource 以及表达式依赖', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);
    expect(diagnostics.some((item) => item.code === 'CALL_METHOD_NOT_FOUND')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'FETCH_DATASOURCE_NOT_FOUND')).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.missingId',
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

  it('method.params 在方法作用域内应视为合法 params 引用', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);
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

  it('会使用 paramsSchema/state.schema/method.paramSchema 校验嵌套引用', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);

    expect(
      diagnostics.some(
        (item) =>
          item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.filters.status',
      ),
    ).toBe(false);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'SET_STATE_KEY_NOT_FOUND' && item.chain.reference === 'state.form.user.id',
      ),
    ).toBe(false);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'SET_STATE_KEY_NOT_FOUND' &&
          item.chain.reference === 'state.form.user.missing',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'params.payload.missing',
      ),
    ).toBe(true);
  });

  it('会覆盖 watcher/lifecycle/event action chain 并附带 scope', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);

    expect(
      diagnostics.some(
        (item) => item.code === 'WATCH_SOURCE_NOT_FOUND' && item.chain.scope === 'watcher#1',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.code === 'CALL_METHOD_NOT_FOUND' && item.chain.scope === 'lifecycle:onLoad',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'FETCH_DATASOURCE_NOT_FOUND' && item.chain.scope === 'event:Button#onClick',
      ),
    ).toBe(true);
  });

  it('会把列 render 内事件错误锚定到最近的 outline 节点', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);
    const target = diagnostics.find((item) => item.code === 'GATEWAY_FILE_NOT_FOUND');

    expect(target).toBeDefined();
    expect(target?.chain.scope).toBe('event:Button#onClick');
    expect(target?.anchors).toEqual({
      fileId: 'page-file-1',
      nodeId: 'body.0',
      fieldKey: 'gatewayFileId',
    });
  });

  it('watch[] 多源会逐项校验并定位到对应 schemaPath', async () => {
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

    const diagnostics = await collectPageSchemaDiagnostics(context);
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

  it('会校验 setState/callMethod/loop 的类型约束', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext({
        id: 'page-demo',
        name: 'Demo Page',
        state: {
          count: { type: 'number', default: 0 },
          rows: {
            type: 'array',
            default: [{ id: 1 }],
            schema: {
              kind: 'array',
              items: {
                kind: 'object',
                properties: {
                  id: { kind: 'number' },
                },
              },
            },
          },
          user: {
            type: 'object',
            default: { name: 'Alice' },
          },
        },
        methods: {
          save: {
            paramSchema: {
              id: { kind: 'number', required: true },
            },
            body: [],
          },
          submit: {
            body: [
              { type: 'setState', key: 'count', value: '{{ state.user.name }}' },
              { type: 'callMethod', name: 'save', params: { id: '{{ state.user.name }}' } },
              { type: 'loop', data: '{{ state.user }}', body: [] },
            ],
          },
        },
        body: [],
      }),
    );

    expect(diagnostics.some((item) => item.code === 'SET_STATE_TYPE_MISMATCH')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'CALL_METHOD_PARAM_TYPE_MISMATCH')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'LOOP_DATA_TYPE_MISMATCH')).toBe(true);
  });

  it('会通过 Gateway schema 校验参数和 onSuccess response 引用', async () => {
    const diagnostics = await collectPageSchemaDiagnostics({
      ...createContext({
        id: 'page-demo',
        name: 'Demo Page',
        state: {
          keyword: { type: 'string', default: '' },
          count: { type: 'number', default: 0 },
        },
        methods: {
          query: {
            body: [
              {
                type: 'callGateway',
                gatewayFileId: 'api-orders',
                params: {
                  userId: '{{ state.keyword }}',
                  extra: 1,
                },
                onSuccess: [{ type: 'setState', key: 'count', value: '{{ response.name }}' }],
              },
            ],
          },
        },
        body: [],
      }),
      pluginContext: {
        filesystem: {
          queryFileOptions: () => [{ label: 'Orders API', rawValue: 'api-orders' }],
        } as NonNullable<DiagnosticProviderContext['pluginContext']>['filesystem'],
        commands: {
          execute: async (commandId: string) => {
            if (commandId !== 'locode.schema.resolveGatewaySchema') {
              return undefined;
            }
            return {
              fileId: 'api-orders',
              fileName: 'Orders API',
              inputSchema: {
                userId: { kind: 'number', required: true },
                pageNo: { kind: 'number', required: true },
              },
              outputSchema: {
                kind: 'object',
                properties: {
                  name: { kind: 'string' },
                },
              },
            };
          },
        },
      },
    });

    expect(diagnostics.some((item) => item.code === 'GATEWAY_PARAM_TYPE_MISMATCH')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'GATEWAY_PARAM_KEY_NOT_FOUND')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'GATEWAY_REQUIRED_PARAM_MISSING')).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.code === 'SET_STATE_TYPE_MISMATCH' && item.chain.reference === 'state.count',
      ),
    ).toBe(true);
  });

  it('会提示 callGateway 方法不一致和请求体配置问题', async () => {
    const diagnostics = await collectPageSchemaDiagnostics({
      ...createContext({
        id: 'page-demo',
        name: 'Demo Page',
        methods: {
          save: {
            body: [
              {
                type: 'callGateway',
                method: 'GET',
                gatewayFileId: 'api-save',
                data: { name: 'Alice' },
              },
              {
                type: 'callGateway',
                method: 'POST',
                gatewayFileId: 'api-save',
                data: '',
              },
            ],
          },
        },
        body: [],
      }),
      pluginContext: {
        filesystem: {
          queryFileOptions: () => [{ label: 'Save API', rawValue: 'api-save' }],
        } as NonNullable<DiagnosticProviderContext['pluginContext']>['filesystem'],
        commands: {
          execute: async () => ({
            fileId: 'api-save',
            fileName: 'Save API',
            httpMethod: 'POST',
            taskType: 'P',
            requestBodyType: 'obj',
            routeUrl: '/users',
            inputSchema: {},
          }),
        },
      },
    });

    expect(diagnostics.find((item) => item.code === 'CALLGATEWAY_METHOD_MISMATCH')).toMatchObject({
      level: 'warning',
      anchors: expect.objectContaining({ actionPath: '0', fieldKey: 'method' }),
    });
    expect(diagnostics.find((item) => item.code === 'CALLGATEWAY_BODY_IGNORED')).toMatchObject({
      level: 'warning',
      anchors: expect.objectContaining({ actionPath: '0', fieldKey: 'data' }),
    });
    expect(diagnostics.find((item) => item.code === 'CALLGATEWAY_BODY_MISSING')).toMatchObject({
      level: 'warning',
      anchors: expect.objectContaining({ actionPath: '1', fieldKey: 'data' }),
    });
  });

  it('会校验 Table/Form 组件绑定规则', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext({
        id: 'page-demo',
        name: 'Demo Page',
        state: {
          row: {
            type: 'object',
            default: { id: 1 },
          },
          rows: {
            type: 'array',
            default: [{ id: 1 }],
            schema: {
              kind: 'array',
              items: {
                kind: 'object',
                properties: {
                  id: { kind: 'number' },
                },
              },
            },
          },
          form: {
            type: 'object',
            default: { age: '12' },
          },
        },
        body: [
          {
            id: 'table-1',
            component: 'Table',
            props: {
              dataSource: '{{ state.row }}',
              columns: [{ title: 'Name', dataIndex: 'name' }],
            },
          },
          {
            id: 'form-1',
            component: 'Form',
            props: {
              initialValues: '{{ state.form }}',
            },
            children: [
              {
                component: 'Form.Item',
                props: { name: 'age' },
                children: [{ component: 'InputNumber' }],
              },
              {
                component: 'Form.Item',
                props: { name: 'missing' },
                children: [{ component: 'Input' }],
              },
            ],
          },
        ],
      }),
    );

    expect(diagnostics.some((item) => item.code === 'TABLE_DATASOURCE_TYPE')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'FORM_ITEM_VALUE_TYPE_MISMATCH')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'FORM_ITEM_FIELD_NOT_FOUND')).toBe(true);
  });

  it('mobile 文件保留页面级诊断但不套用 PC 组件绑定规则', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext(
        {
          id: 'mobile-demo',
          name: 'Mobile Demo',
          state: {
            row: {
              type: 'object',
              default: { id: 1 },
            },
          },
          methods: {
            query: {
              body: [{ type: 'setState', key: 'missingKey', value: true }],
            },
          },
          body: [
            {
              id: 'table-1',
              component: 'Table',
              props: {
                dataSource: '{{ state.row }}',
                columns: [{ title: 'Name', dataIndex: 'name' }],
              },
            },
          ],
        },
        {
          type: 'mobile',
          path: '/mobile/demo.mobile.json',
        },
      ),
    );

    expect(diagnostics.some((item) => item.code === 'SET_STATE_KEY_NOT_FOUND')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'TABLE_DATASOURCE_TYPE')).toBe(false);
  });

  it('会提示承载输入控件的 Form.Item 必须配置 name', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext({
        id: 'page-demo',
        name: 'Demo Page',
        body: [
          {
            id: 'form-1',
            component: 'Form',
            children: [
              {
                id: 'form-item-1',
                component: 'Form.Item',
                props: { label: '用户名' },
                children: [{ component: 'Input' }],
              },
              {
                id: 'form-item-actions',
                component: 'Form.Item',
                children: [
                  {
                    component: 'Space',
                    children: [
                      { component: 'Button', props: { htmlType: 'submit' }, children: '提交' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );

    expect(diagnostics.some((item) => item.code === 'FORM_ITEM_MISSING_NAME')).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'FORM_ITEM_MISSING_NAME' && item.schemaPath === 'body[0].children[1]',
      ),
    ).toBe(false);
  });

  it('Calendar 同时配置日期格模板和 fullCellRender 时产生 warning 诊断', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext({
        id: 'calendar-page',
        name: 'Calendar Page',
        body: [
          {
            id: 'calendar-1',
            component: 'Calendar',
            props: {
              fullCellRender: '{{ () => null }}',
            },
            children: [
              {
                id: 'calendar-cell',
                component: 'Container',
                children: [{ component: 'Typography.Text', children: '{{ calendarDate }}' }],
              },
            ],
          },
        ],
      }),
    );

    expect(
      diagnostics.some(
        (item) => item.code === 'CALENDAR_TEMPLATE_RENDER_CONFLICT' && item.level === 'warning',
      ),
    ).toBe(true);
  });

  it('会按 typeRef 解析最新元数据并发现已删除字段引用', async () => {
    const diagnostics = await collectPageSchemaDiagnostics({
      ...createContext({
        id: 'page-demo',
        name: 'Demo Page',
        state: {
          employee: {
            type: 'object',
            default: {},
            schema: {
              kind: 'object',
              source: { type: 'metadata-table', id: 'employee', label: 'Employee' },
              typeRef: {
                kind: 'metadata-table',
                id: 'employee',
                label: 'Employee',
                fields: ['id', 'oldName'],
              },
              properties: {
                id: { kind: 'number' },
                oldName: { kind: 'string' },
              },
            },
          },
        },
        methods: {
          submit: {
            body: [{ type: 'setState', key: 'employee.id', value: '{{ state.employee.oldName }}' }],
          },
        },
        body: [
          {
            id: 'form-1',
            component: 'Form',
            props: { initialValues: '{{ state.employee }}' },
            children: [
              {
                component: 'Form.Item',
                props: { name: 'oldName' },
                children: [{ component: 'Input' }],
              },
            ],
          },
        ],
      }),
      pluginContext: {
        commands: {
          execute: async (commandId: string) => {
            if (commandId !== 'locode.database.getMetadataTableSchema') {
              return undefined;
            }
            return {
              kind: 'object',
              source: { type: 'metadata-table', id: 'employee', label: 'Employee' },
              properties: {
                id: { kind: 'number' },
              },
            };
          },
        },
      },
    });

    expect(
      diagnostics.some(
        (item) =>
          item.code === 'CONTEXT_TYPE_REF_FIELD_NOT_FOUND' &&
          item.chain.reference === 'state.employee.oldName',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'EXPR_REF_NOT_FOUND' && item.chain.reference === 'state.employee.oldName',
      ),
    ).toBe(true);
    expect(diagnostics.some((item) => item.code === 'FORM_ITEM_FIELD_NOT_FOUND')).toBe(true);
  });

  it('会为未引用的 State、Param 和 Method 输出 Warning 诊断', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext({
        id: 'page-demo',
        name: 'Demo Page',
        params: {
          usedParam: '',
          unusedParam: '',
        },
        state: {
          usedState: { type: 'string', default: '' },
          unusedState: { type: 'string', default: '' },
        },
        methods: {
          usedMethod: {
            body: [{ type: 'message', content: '{{ params.usedParam }}' }],
          },
          selfOnly: {
            body: [{ type: 'callMethod', name: 'selfOnly' }],
          },
          unusedMethod: {
            body: [],
          },
        },
        body: [
          {
            id: 'input-1',
            component: 'Input',
            props: {
              value: '{{ state.usedState }}',
            },
            events: {
              onChange: [{ type: 'callMethod', name: 'usedMethod' }],
            },
          },
        ],
      }),
    );

    const warnings = diagnostics.filter((item) => item.level === 'warning');

    expect(
      warnings.some(
        (item) =>
          item.code === 'CONTEXT_STATE_UNUSED' && item.chain.reference === 'state.unusedState',
      ),
    ).toBe(true);
    expect(
      warnings.some(
        (item) =>
          item.code === 'CONTEXT_PARAM_UNUSED' && item.chain.reference === 'params.unusedParam',
      ),
    ).toBe(true);
    expect(
      warnings.some(
        (item) =>
          item.code === 'CONTEXT_METHOD_UNUSED' && item.chain.reference === 'methods.unusedMethod',
      ),
    ).toBe(true);
    expect(
      warnings.some(
        (item) =>
          item.code === 'CONTEXT_METHOD_UNUSED' && item.chain.reference === 'methods.selfOnly',
      ),
    ).toBe(true);
    expect(warnings.some((item) => item.chain.reference === 'state.usedState')).toBe(false);
    expect(warnings.some((item) => item.chain.reference === 'params.usedParam')).toBe(false);
    expect(warnings.some((item) => item.chain.reference === 'methods.usedMethod')).toBe(false);
  });

  it('会诊断对象字典形式的 dialogs，避免运行时按缺失 component 的节点编译', async () => {
    const diagnostics = await collectPageSchemaDiagnostics(
      createContext({
        id: 'page-demo',
        name: 'Demo Page',
        body: { id: 'root', component: 'Container' },
        dialogs: {
          'result-modal': {
            id: 'result-modal',
            component: 'Modal',
            props: { title: '结果' },
          },
        },
      }),
    );

    expect(diagnostics.some((item) => item.code === 'PAGE_DIALOGS_NOT_ARRAY')).toBe(true);
  });

  it('非 page 文件不产出诊断', async () => {
    const diagnostics = await collectPageSchemaDiagnostics({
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
