import { describe, expect, it } from 'vitest';
import {
  buildGatewayContextProjection,
  buildGatewayVariableSourceOptions,
  collectGatewayAncestorNodeIds,
  getGatewayReservedVariableUnavailableReason,
  inferGatewayInputSchema,
  inferGatewayOutputSchema,
  isGatewaySchemaPathValid,
} from './gateway-context';
import type { GatewayDocumentSchema } from './types';

function createDocument(overrides: Partial<GatewayDocumentSchema> = {}): GatewayDocumentSchema {
  return {
    id: 'api-context',
    name: 'Context API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    params: {
      projectId: '',
      pageNo: 1,
    },
    ...overrides,
  };
}

describe('buildGatewayContextProjection', () => {
  it('always exposes fixed context groups first', () => {
    const projection = buildGatewayContextProjection(createDocument());

    expect(projection.fixedGroups.map((group) => group.title)).toEqual([
      '接口参数',
      'Session 信息',
      '请求上下文',
      '运行时上下文',
    ]);
    expect(projection.schemaRoots.__request_params).toBeDefined();
    expect(projection.schemaRoots.__session_user).toBeDefined();
    expect(projection.schemaRoots.__session_login).toBeDefined();
    expect(projection.schemaRoots.params).toBeUndefined();
    expect(projection.schemaRoots.session).toBeUndefined();
    expect(projection.schemaRoots.request).toBeUndefined();
  });

  it('builds node groups in execution order and infers query schema roots', () => {
    const projection = buildGatewayContextProjection(
      createDocument({
        nodes: [
          { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
          {
            id: 'query',
            kind: 'query',
            label: '查询项目',
            position: { x: 220, y: 0 },
            config: {
              queryType: 'list',
              tableId: 'table-1',
            },
          },
        ],
        edges: [
          {
            id: 'e1',
            source: 'start',
            sourceHandle: 'request',
            target: 'query',
            targetHandle: 'input',
          },
        ],
      }),
    );

    expect(projection.nodeGroups).toHaveLength(1);
    expect(projection.nodeGroups[0]?.nodeId).toBe('query');
    expect(projection.schemaRoots.query?.kind).toBe('array');
  });

  it('keeps orphan node schemas in a separate section', () => {
    const projection = buildGatewayContextProjection(
      createDocument({
        nodes: [
          { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
          {
            id: 'query',
            kind: 'query',
            label: '主链查询',
            position: { x: 220, y: 0 },
            config: { tableId: 'table-1' },
          },
          {
            id: 'orphan',
            kind: 'define-data',
            label: '孤儿定义',
            position: { x: 0, y: 0 },
            config: { jsonValue: '{"name":"demo"}' },
          },
        ],
        edges: [
          {
            id: 'e1',
            source: 'start',
            sourceHandle: 'request',
            target: 'query',
            targetHandle: 'params',
          },
        ],
      }),
    );

    expect(projection.nodeGroups).toHaveLength(1);
    expect(projection.orphanGroups).toHaveLength(1);
    expect(projection.orphanGroups[0]?.nodeId).toBe('orphan');
    expect(projection.schemaRoots.orphan?.kind).toBe('object');
  });

  it('validates structured schema paths against inferred roots', () => {
    const projection = buildGatewayContextProjection(
      createDocument({
        nodes: [
          {
            id: 'define',
            kind: 'define-data',
            label: '定义数据',
            position: { x: 0, y: 0 },
            config: { jsonValue: '{"project":{"id":1}}' },
          },
        ],
      }),
    );

    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'define.project.id')).toBe(true);
    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'define.project.name')).toBe(false);
    expect(isGatewaySchemaPathValid(projection.schemaRoots, '__request_params.projectId')).toBe(
      true,
    );
    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'params.projectId')).toBe(false);
  });

  it('prefers document contextSchema params over default-value inference', () => {
    const projection = buildGatewayContextProjection(
      createDocument({
        params: {
          pageNo: '1',
        },
        contextSchema: {
          params: {
            pageNo: { kind: 'number' },
            filters: {
              kind: 'object',
              properties: {
                status: { kind: 'string' },
              },
            },
          },
        },
      }),
    );

    expect(projection.schemaRoots.__request_params?.properties?.pageNo?.kind).toBe('number');
    expect(
      isGatewaySchemaPathValid(projection.schemaRoots, '__request_params.filters.status'),
    ).toBe(true);
  });

  it('infers gateway input schema from default params and explicit context schema', () => {
    const inputSchema = inferGatewayInputSchema(
      createDocument({
        params: {
          pageNo: '1',
          keyword: '',
        },
        contextSchema: {
          params: {
            pageNo: { kind: 'number', required: true },
          },
        },
      }),
    );

    expect(inputSchema.pageNo?.kind).toBe('number');
    expect(inputSchema.pageNo?.required).toBe(true);
    expect(inputSchema.keyword?.kind).toBe('string');
  });

  it('uses resolved query node schemas and wraps list queries as arrays', () => {
    const projection = buildGatewayContextProjection(
      createDocument({
        nodes: [
          { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
          {
            id: 'query',
            kind: 'query',
            label: '查询订单',
            position: { x: 220, y: 0 },
            config: { tableId: 'order', queryType: 'list' },
          },
        ],
        edges: [
          {
            id: 'e1',
            source: 'start',
            sourceHandle: 'request',
            target: 'query',
            targetHandle: 'input',
          },
        ],
      }),
      {
        nodeSchemas: {
          query: {
            kind: 'object',
            properties: {
              orderId: { kind: 'number' },
            },
          },
        },
      },
    );

    expect(projection.schemaRoots.query?.kind).toBe('array');
    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'query.orderId')).toBe(true);
  });

  it('infers end node schema from returnData reference', () => {
    const document = createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'define',
          kind: 'define-data',
          label: '定义数据',
          position: { x: 220, y: 0 },
          config: { jsonValue: '{"payload":{"id":1}}' },
        },
        {
          id: 'end',
          kind: 'end',
          label: '返回结果',
          position: { x: 440, y: 0 },
          config: { returnData: 'define.payload' },
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'start',
          sourceHandle: 'request',
          target: 'define',
          targetHandle: 'input',
        },
        {
          id: 'e2',
          source: 'define',
          sourceHandle: 'result',
          target: 'end',
          targetHandle: 'input',
        },
      ],
    });
    const projection = buildGatewayContextProjection(document);

    expect(projection.schemaRoots.end?.kind).toBe('object');
    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'end.id')).toBe(true);
    expect(inferGatewayOutputSchema(document)?.properties?.id?.kind).toBe('number');
  });

  it('prefers explicit response schema over inferred end node schema', () => {
    const outputSchema = inferGatewayOutputSchema(
      createDocument({
        contextSchema: {
          response: {
            kind: 'object',
            properties: {
              code: { kind: 'number' },
              message: { kind: 'string' },
            },
          },
        },
        nodes: [
          {
            id: 'end',
            kind: 'end',
            label: '返回结果',
            position: { x: 0, y: 0 },
            config: { returnData: 'missing' },
          },
        ],
      }),
    );

    expect(outputSchema?.properties?.code?.kind).toBe('number');
    expect(outputSchema?.properties?.message?.kind).toBe('string');
    expect(outputSchema?.properties?.id).toBeUndefined();
    expect(outputSchema?.source?.type).toBe('api-return');
  });

  it('exposes only GET-compatible reserved gateway variable roots by default', () => {
    const projection = buildGatewayContextProjection(createDocument());

    expect(projection.schemaRoots.__request_params).toBeDefined();
    expect(projection.schemaRoots.__request_url_params).toBeDefined();
    expect(projection.schemaRoots.__request_headers).toBeDefined();
    expect(projection.schemaRoots.__request_body).toBeUndefined();
    expect(projection.schemaRoots.__request_file).toBeUndefined();
    expect(projection.schemaRoots.__session_user).toBeDefined();
    expect(projection.schemaRoots.__session_login).toBeDefined();
    expect(projection.schemaRoots.__last_return).toBeDefined();
    expect(projection.schemaRoots.__last_error).toBeDefined();
  });

  it('filters reserved gateway variables by task type and request body type', () => {
    const cases = [
      {
        name: 'DELETE',
        document: createDocument({
          meta: { taskType: 'D', routeUrl: '/', requestBodyType: 'obj' },
        }),
        visible: ['__request_params', '__request_headers', '__request_cookies'],
        hidden: ['__request_body', '__request_file', '__queue_message', '__module_params'],
      },
      {
        name: 'POST body',
        document: createDocument({
          meta: { taskType: 'P', routeUrl: '/', requestBodyType: 'obj' },
        }),
        visible: ['__request_body', '__request_headers', '__request_cookies'],
        hidden: ['__request_params', '__request_file', '__queue_message', '__module_params'],
      },
      {
        name: 'PUT file',
        document: createDocument({
          meta: { taskType: 'U', routeUrl: '/', requestBodyType: 'file' },
        }),
        visible: ['__request_file', '__request_headers', '__request_cookies'],
        hidden: ['__request_params', '__request_body', '__queue_message', '__module_params'],
      },
      {
        name: 'timer',
        document: createDocument({
          meta: { taskType: 'T', routeUrl: '/', requestBodyType: 'obj' },
        }),
        visible: ['__request_params'],
        hidden: ['__request_body', '__request_file', '__request_headers', '__queue_message'],
      },
      {
        name: 'message',
        document: createDocument({
          meta: { taskType: 'M', routeUrl: '/', requestBodyType: 'obj' },
        }),
        visible: ['__queue_message'],
        hidden: ['__request_params', '__request_body', '__request_file', '__request_headers'],
      },
      {
        name: 'sub route',
        document: createDocument({
          meta: { taskType: 'S', routeUrl: '/', requestBodyType: 'obj' },
        }),
        visible: ['__module_params', '__request_params', '__request_headers', '__request_cookies'],
        hidden: ['__request_body', '__request_file', '__queue_message'],
      },
    ];

    for (const item of cases) {
      const projection = buildGatewayContextProjection(item.document);
      const options = buildGatewayVariableSourceOptions(item.document, 'missing');
      for (const root of item.visible) {
        expect(projection.schemaRoots[root], item.name).toBeDefined();
        expect(options, item.name).toEqual(
          expect.arrayContaining([expect.objectContaining({ value: root })]),
        );
      }
      for (const root of item.hidden) {
        expect(projection.schemaRoots[root], item.name).toBeUndefined();
        expect(options, item.name).not.toEqual(
          expect.arrayContaining([expect.objectContaining({ value: root })]),
        );
        expect(getGatewayReservedVariableUnavailableReason(item.document, root), item.name).toEqual(
          expect.stringContaining('当前接口类型不提供'),
        );
      }
    }
  });

  it('collects upstream node ids in execution order without successors', () => {
    const document = createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'define',
          kind: 'define-data',
          label: '定义',
          position: { x: 200, y: 0 },
          config: { jsonValue: '{"id":1}' },
        },
        {
          id: 'query',
          kind: 'query',
          label: '查询',
          position: { x: 420, y: 0 },
          config: { tableId: 'table-1' },
        },
        { id: 'end', kind: 'end', label: '返回', position: { x: 640, y: 0 }, config: {} },
      ],
      edges: [
        {
          id: 'e1',
          source: 'start',
          sourceHandle: 'request',
          target: 'define',
          targetHandle: 'input',
        },
        {
          id: 'e2',
          source: 'define',
          sourceHandle: 'result',
          target: 'query',
          targetHandle: 'params',
        },
        { id: 'e3', source: 'query', sourceHandle: 'result', target: 'end', targetHandle: 'input' },
      ],
    });

    expect(collectGatewayAncestorNodeIds(document, 'end')).toEqual(['start', 'define', 'query']);
    expect(collectGatewayAncestorNodeIds(document, 'query')).toEqual(['start', 'define']);
  });

  it('builds Gateway variable source options from upstream nodes plus reserved values', () => {
    const document = createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'define',
          kind: 'define-data',
          label: '定义数据',
          position: { x: 220, y: 0 },
          config: { jsonValue: '{"id":1}' },
        },
        {
          id: 'query',
          kind: 'query',
          label: '查询项目',
          position: { x: 440, y: 0 },
          config: { tableId: 'table-1' },
        },
        {
          id: 'after',
          kind: 'script',
          label: '后继脚本',
          position: { x: 660, y: 0 },
          config: { scriptText: 'return 1;' },
        },
        { id: 'end', kind: 'end', label: '返回结果', position: { x: 880, y: 0 }, config: {} },
      ],
      edges: [
        {
          id: 'e1',
          source: 'start',
          sourceHandle: 'request',
          target: 'define',
          targetHandle: 'input',
        },
        {
          id: 'e2',
          source: 'define',
          sourceHandle: 'result',
          target: 'query',
          targetHandle: 'params',
        },
        { id: 'e3', source: 'query', sourceHandle: 'result', target: 'end', targetHandle: 'input' },
        { id: 'e4', source: 'end', sourceHandle: 'result', target: 'after', targetHandle: 'input' },
      ],
    });

    expect(buildGatewayVariableSourceOptions(document, 'end')).toEqual(
      expect.arrayContaining([
        { value: 'define', label: '定义数据 (define)' },
        { value: 'query', label: '查询项目 (query)' },
        { value: '__request_params', label: '请求参数' },
        { value: '__session_user', label: '会话用户' },
      ]),
    );
    expect(buildGatewayVariableSourceOptions(document, 'end')).not.toEqual(
      expect.arrayContaining([
        { value: 'after', label: '后继脚本 (after)' },
        { value: 'start', label: '开始 (start)' },
      ]),
    );
  });
});
