import { describe, expect, it, vi } from 'vitest';
import { collectGatewayDiagnostics } from './gateway-diagnostics';
import type { GatewayDocumentSchema } from './types';

function createDocument(overrides: Partial<GatewayDocumentSchema> = {}): GatewayDocumentSchema {
  return {
    id: 'api-diag',
    name: 'Gateway Diag',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    ...overrides,
  };
}

function createContextDocument(document: GatewayDocumentSchema) {
  return {
    file: {
      id: document.id,
      type: 'api',
      name: document.name,
    },
    content: document,
  } as const;
}

describe('collectGatewayDiagnostics', () => {
  it('recognizes newly assigned datasets without accepting missing fields on a known object', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'copy',
              kind: 'assignment',
              label: '赋值',
              position: { x: 0, y: 0 },
              config: {
                targetData: { __type__: 'leftValue', value: 'input' },
                assignType: 'assign',
                data: { __type__: 'constant', value: { collector: 'A' } },
              },
            },
            {
              id: 'valid',
              kind: 'check',
              label: '合法引用',
              position: { x: 100, y: 0 },
              config: {
                targetData: { __type__: 'leftValue', value: 'input.collector' },
              },
            },
            {
              id: 'missing',
              kind: 'check',
              label: '错误引用',
              position: { x: 200, y: 0 },
              config: {
                targetData: { __type__: 'leftValue', value: 'input.missing' },
              },
            },
          ],
          edges: [
            {
              id: 'a',
              source: 'copy',
              target: 'valid',
              sourceHandle: 'output',
              targetHandle: 'input',
            },
            {
              id: 'b',
              source: 'valid',
              target: 'missing',
              sourceHandle: 'output',
              targetHandle: 'input',
            },
          ],
        }),
      ),
    );
    expect(
      diagnostics.filter((d) => d.code === 'GW_REF_NOT_FOUND').map((d) => d.anchors?.nodeId),
    ).toEqual(['missing']);
  });

  it('allows an object mapping to feed metadata update', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            { id: 'mapped', kind: 'map', label: '映射', position: { x: 0, y: 0 }, config: {} },
            { id: 'saved', kind: 'update', label: '保存', position: { x: 100, y: 0 }, config: {} },
          ],
          edges: [
            {
              id: 'a',
              source: 'mapped',
              target: 'saved',
              sourceHandle: 'output',
              targetHandle: 'input',
            },
          ],
        }),
      ),
    );
    expect(diagnostics.some((d) => d.code === 'GW_EDGE_TYPE_MISMATCH')).toBe(false);
  });

  it('reports missing required node fields with node anchors', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            { id: 'query', kind: 'query', label: '查询项目', position: { x: 0, y: 0 }, config: {} },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_NODE_REQUIRED_query_tableId',
          anchors: expect.objectContaining({
            nodeId: 'query',
            fieldKey: 'tableId',
          }),
        }),
      ]),
    );
  });

  it('reports missing sql-query required fields with node anchors', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'sql-query',
              kind: 'sql-query',
              label: 'SQL 查询',
              position: { x: 0, y: 0 },
              config: {},
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_NODE_REQUIRED_sql-query_databaseId',
          anchors: expect.objectContaining({
            nodeId: 'sql-query',
            fieldKey: 'databaseId',
          }),
        }),
        expect.objectContaining({
          code: 'GW_NODE_REQUIRED_sql-query_querySql',
          anchors: expect.objectContaining({
            nodeId: 'sql-query',
            fieldKey: 'querySql',
          }),
        }),
      ]),
    );
  });

  it('reports commandEnum diagnostics when a saved selection no longer exists', async () => {
    const execute = vi.fn(async () => ({
      options: [{ value: 'meta_customer', label: '客户 (CUSTOMER)' }],
    }));

    const diagnostics = await collectGatewayDiagnostics({
      ...createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'query',
              kind: 'query',
              label: '查询项目',
              position: { x: 0, y: 0 },
              config: {
                tableId: 'legacy-table',
                queryType: 'get',
              },
            },
          ],
        }),
      ),
      pluginContext: {
        commands: {
          execute,
        },
      },
    });

    expect(execute).toHaveBeenCalledWith('locode.database.listMetadataTableOptions', undefined);
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING',
          message: '当前选择的数据不存在或无可用数据，请重新选择',
          anchors: expect.objectContaining({
            nodeId: 'query',
            fieldKey: 'tableId',
          }),
        }),
      ]),
    );
  });

  it('reports empty-option diagnostics instead of required for commandEnum required fields', async () => {
    const diagnostics = await collectGatewayDiagnostics({
      ...createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'query',
              kind: 'query',
              label: '查询项目',
              position: { x: 0, y: 0 },
              config: {
                tableId: '',
                queryType: 'get',
              },
            },
          ],
        }),
      ),
      pluginContext: {
        commands: {
          execute: vi.fn(async () => ({ options: [] })),
        },
      },
    });

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY',
          message: '当前无可用数据，请重新选择',
          anchors: expect.objectContaining({
            nodeId: 'query',
            fieldKey: 'tableId',
          }),
        }),
      ]),
    );
    expect(diagnostics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_NODE_REQUIRED_query_tableId',
        }),
      ]),
    );
  });

  it('keeps required diagnostics when commandEnum fields still have selectable options', async () => {
    const diagnostics = await collectGatewayDiagnostics({
      ...createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'query',
              kind: 'query',
              label: '查询项目',
              position: { x: 0, y: 0 },
              config: {
                tableId: '',
                queryType: 'get',
              },
            },
          ],
        }),
      ),
      pluginContext: {
        commands: {
          execute: vi.fn(async () => ({
            options: [{ value: 'meta_customer', label: '客户 (CUSTOMER)' }],
          })),
        },
      },
    });

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_NODE_REQUIRED_query_tableId',
          anchors: expect.objectContaining({
            nodeId: 'query',
            fieldKey: 'tableId',
          }),
        }),
      ]),
    );
    expect(diagnostics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY',
        }),
      ]),
    );
  });

  it('does not report commandEnum document errors when command execution fails', async () => {
    const diagnostics = await collectGatewayDiagnostics({
      ...createContextDocument(
        createDocument({
          meta: { taskType: 'G', routeUrl: '/', requestBodyType: 'obj' },
          nodes: [
            {
              id: 'query',
              kind: 'query',
              label: '查询项目',
              position: { x: 0, y: 0 },
              config: {
                tableId: 'legacy-table',
                queryType: 'get',
              },
            },
          ],
        }),
      ),
      pluginContext: {
        commands: {
          execute: vi.fn(async () => {
            throw new Error('boom');
          }),
        },
      },
    });

    expect(diagnostics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING',
        }),
        expect.objectContaining({
          code: 'GW_COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY',
        }),
      ]),
    );
    expect(diagnostics).toEqual([]);
  });

  it('reports a missing persisted body type instead of silently supplying a default', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          meta: { taskType: 'G', routeUrl: '/' },
        }),
      ),
    );
    expect(diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'GW_META_BODY_TYPE_REQUIRED' })]),
    );
  });

  it('memoizes identical commandEnum lookups within one diagnostic pass', async () => {
    const execute = vi.fn(async () => ({
      options: [{ value: 'meta_customer', label: '客户 (CUSTOMER)' }],
    }));

    const diagnostics = await collectGatewayDiagnostics({
      ...createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'query-1',
              kind: 'query',
              label: '查询一',
              position: { x: 0, y: 0 },
              config: {
                tableId: 'legacy-table-1',
                queryType: 'get',
              },
            },
            {
              id: 'query-2',
              kind: 'query',
              label: '查询二',
              position: { x: 220, y: 0 },
              config: {
                tableId: 'legacy-table-2',
                queryType: 'get',
              },
            },
          ],
        }),
      ),
      pluginContext: {
        commands: {
          execute,
        },
      },
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(
      diagnostics.filter(
        (diagnostic) => diagnostic.code === 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING',
      ),
    ).toHaveLength(2);
  });

  it('reports invalid structured references against inferred schema roots', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'define',
              kind: 'define-data',
              label: '定义数据',
              position: { x: 0, y: 0 },
              config: {
                jsonValue: '{"project":{"id":1}}',
              },
            },
            {
              id: 'update',
              kind: 'update',
              label: '更新数据',
              position: { x: 220, y: 0 },
              config: {
                tableId: 'table-1',
                data: {
                  __type__: 'variable',
                  value: 'define.project.name',
                },
              },
            },
          ],
          edges: [
            {
              id: 'e1',
              source: 'define',
              sourceHandle: 'output',
              target: 'update',
              targetHandle: 'data',
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_TYPED_VALUE_REF_NOT_FOUND',
          anchors: expect.objectContaining({
            nodeId: 'update',
            fieldKey: 'data',
          }),
        }),
      ]),
    );
  });

  it('checks Gateway.Check checkField against the target data schema', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'define',
              kind: 'define-data',
              label: '定义数据',
              position: { x: 0, y: 0 },
              config: {
                jsonValue: '{"stockNum":10}',
              },
            },
            {
              id: 'check',
              kind: 'check',
              label: '校验库存',
              position: { x: 220, y: 0 },
              config: {
                targetData: {
                  __type__: 'leftValue',
                  value: 'define',
                },
                checkRules: [{ checkField: 'missingStock', ruleId: 'rule-1', params: {} }],
              },
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_CHECK_FIELD_NOT_FOUND',
          message: '校验库存 校验规则引用了不存在的字段：missingStock',
          anchors: expect.objectContaining({
            nodeId: 'check',
            fieldKey: 'checkRules',
          }),
        }),
      ]),
    );
  });

  it('reports type mismatches for gateway node config references', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'define',
              kind: 'define-data',
              label: '定义数据',
              position: { x: 0, y: 0 },
              config: {
                jsonValue: '{"project":{"id":1},"rows":[{"id":1}]}',
              },
            },
            {
              id: 'filter',
              kind: 'filter',
              label: '筛选',
              position: { x: 220, y: 0 },
              config: {
                data: 'define.project',
              },
            },
            {
              id: 'update',
              kind: 'update',
              label: '更新数据',
              position: { x: 440, y: 0 },
              config: {
                tableId: 'table-1',
                data: 'define.rows',
              },
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_TYPE_MISMATCH_FILTER_INPUT',
          anchors: expect.objectContaining({
            nodeId: 'filter',
            fieldKey: 'data',
          }),
          typeContext: expect.objectContaining({
            sourcePath: 'define.project',
          }),
        }),
        expect.objectContaining({
          code: 'GW_TYPE_MISMATCH_UPDATE_INPUT',
          anchors: expect.objectContaining({
            nodeId: 'update',
            fieldKey: 'data',
          }),
        }),
      ]),
    );
  });

  it('reports edge diagnostics when a target input has multiple incoming edges', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'left',
              kind: 'query',
              label: '左查询',
              position: { x: 0, y: 0 },
              config: { tableId: 't1' },
            },
            {
              id: 'right',
              kind: 'query',
              label: '右查询',
              position: { x: 0, y: 140 },
              config: { tableId: 't2' },
            },
            {
              id: 'update',
              kind: 'update',
              label: '更新',
              position: { x: 240, y: 0 },
              config: { tableId: 't3', data: { __type__: 'variable', value: 'left' } },
            },
          ],
          edges: [
            {
              id: 'e1',
              source: 'left',
              sourceHandle: 'result',
              target: 'update',
              targetHandle: 'data',
            },
            {
              id: 'e2',
              source: 'right',
              sourceHandle: 'result',
              target: 'update',
              targetHandle: 'data',
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_EDGE_MULTI_INPUT',
          anchors: expect.objectContaining({
            nodeId: 'update',
          }),
        }),
      ]),
    );
  });

  it('reports context parse degradation for invalid define-data json', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            {
              id: 'define',
              kind: 'define-data',
              label: '定义数据',
              position: { x: 0, y: 0 },
              config: {
                jsonValue: '{"broken"',
              },
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_CONTEXT_PARSE_DEFINE_DATA',
          anchors: expect.objectContaining({
            nodeId: 'define',
            fieldKey: 'jsonValue',
          }),
        }),
      ]),
    );
  });

  it('validates typedValue references only for direct variable-like modes', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          nodes: [
            { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
            {
              id: 'end-constant',
              kind: 'end',
              label: '返回常量',
              position: { x: 240, y: 0 },
              config: {
                returnData: 'define',
              },
            },
            {
              id: 'end-variable',
              kind: 'end',
              label: '返回变量',
              position: { x: 240, y: 160 },
              config: {
                returnData: {
                  __type__: 'variable',
                  value: 'missing_node',
                },
              },
            },
            {
              id: 'end-reserved',
              kind: 'end',
              label: '返回保留值',
              position: { x: 240, y: 320 },
              config: {
                returnData: {
                  __type__: 'variable',
                  value: '__request_params',
                },
              },
            },
            {
              id: 'end-variable-template',
              kind: 'end',
              label: '返回变量模板',
              position: { x: 240, y: 480 },
              config: {
                returnData: {
                  __type__: 'variable-template',
                  value: 'missing_template',
                },
              },
            },
            {
              id: 'end-variable-template-expression',
              kind: 'end',
              label: '返回变量模板表达式',
              position: { x: 240, y: 640 },
              config: {
                returnData: {
                  __type__: 'variable-template',
                  value: 'merge(templateObject, otherObject)',
                },
              },
            },
          ],
          edges: [
            {
              id: 'e1',
              source: 'start',
              sourceHandle: 'request',
              target: 'end-constant',
              targetHandle: 'input',
            },
            {
              id: 'e2',
              source: 'start',
              sourceHandle: 'request',
              target: 'end-variable',
              targetHandle: 'input',
            },
            {
              id: 'e3',
              source: 'start',
              sourceHandle: 'request',
              target: 'end-reserved',
              targetHandle: 'input',
            },
            {
              id: 'e4',
              source: 'start',
              sourceHandle: 'request',
              target: 'end-variable-template',
              targetHandle: 'input',
            },
            {
              id: 'e5',
              source: 'start',
              sourceHandle: 'request',
              target: 'end-variable-template-expression',
              targetHandle: 'input',
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_TYPED_VALUE_REF_NOT_FOUND',
          anchors: expect.objectContaining({
            nodeId: 'end-variable',
            fieldKey: 'returnData',
          }),
        }),
        expect.objectContaining({
          code: 'GW_TYPED_VALUE_REF_NOT_FOUND',
          anchors: expect.objectContaining({
            nodeId: 'end-variable-template',
            fieldKey: 'returnData',
          }),
        }),
      ]),
    );
    expect(diagnostics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          anchors: expect.objectContaining({
            nodeId: 'end-constant',
            fieldKey: 'returnData',
          }),
        }),
        expect.objectContaining({
          anchors: expect.objectContaining({
            nodeId: 'end-reserved',
            fieldKey: 'returnData',
          }),
        }),
        expect.objectContaining({
          anchors: expect.objectContaining({
            nodeId: 'end-variable-template-expression',
            fieldKey: 'returnData',
          }),
        }),
      ]),
    );
  });

  it('reports known reserved variables that are unavailable for the current task type', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          meta: {
            taskType: 'P',
            routeUrl: '/users',
            requestBodyType: 'obj',
          },
          nodes: [
            {
              id: 'query',
              kind: 'query',
              label: '元数据查询',
              position: { x: 0, y: 0 },
              config: {
                tableId: 'meta_user',
                queryType: 'list',
                queryParams: {
                  __type__: 'list-as-map',
                  value: [
                    {
                      key: 'userName',
                      value: {
                        __type__: 'variable',
                        value: '__request_params.userName',
                      },
                    },
                  ],
                },
              },
            },
          ],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_REF_NOT_AVAILABLE_FOR_TASK_TYPE',
          message: expect.stringContaining('__request_params.userName'),
          anchors: expect.objectContaining({
            nodeId: 'query',
            fieldKey: 'queryParams',
          }),
        }),
      ]),
    );
    expect(diagnostics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_TYPED_VALUE_REF_NOT_FOUND',
          message: expect.stringContaining('__request_params.userName'),
        }),
      ]),
    );
  });

  it('validates variable references inside mapTable list-as-map rows', async () => {
    const diagnostics = await collectGatewayDiagnostics(
      createContextDocument(
        createDocument({
          meta: {
            taskType: 'P',
            routeUrl: '/users',
            requestBodyType: 'obj',
          },
          nodes: [
            { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
            {
              id: 'query',
              kind: 'query',
              label: '元数据查询',
              position: { x: 240, y: 0 },
              config: {
                tableId: 'meta_order',
                queryType: 'get',
                queryParams: {
                  __type__: 'list-as-map',
                  value: [
                    {
                      key: 'orderId',
                      value: {
                        __type__: 'variable',
                        value: 'missing_node',
                      },
                    },
                    {
                      key: 'userId',
                      value: {
                        __type__: 'variable',
                        value: '__request_body',
                      },
                    },
                    {
                      key: 'name',
                      template: '=__request_params.name',
                    },
                  ],
                },
              },
            },
          ],
          edges: [],
        }),
      ),
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GW_MAP_REF_NOT_FOUND',
          message: expect.stringContaining('第 1 行（orderId）'),
          anchors: expect.objectContaining({
            nodeId: 'query',
            fieldKey: 'queryParams',
          }),
        }),
      ]),
    );
    expect(diagnostics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('__request_body'),
        }),
        expect.objectContaining({
          message: expect.stringContaining('name'),
        }),
      ]),
    );
  });
});
