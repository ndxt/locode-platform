import { describe, expect, it } from 'vitest';
import nativeBranchFlow from '../../../../../locode-platform-core/src/test/resources/flows/tc102_branch_multi.json';
import nativeParameterFlow from '../../../../../locode-platform-core/src/test/resources/flows/tc004_param_dependency.json';
import nativePagedSyncFlow from '../../../../../locode-platform-core/src/test/resources/dde/integration/flows/full-table-sync-paged.json';
import { validateGateway } from '@shenbi/schema';
import { backendDraftToGatewayDocument as readMcpDraft } from '../../../../vendor/claude-lib/packages/locode-mcp/src/gatewayDraft';
import type { GatewayDocumentSchema } from './types';
import { getGatewayDefaultMeta } from './types';
import { gatewayDocumentToGraph, gatewayGraphToDocument } from './gateway-document';
import {
  applyGatewayMetaToDocument,
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
  gatewayDocumentToBackendFlow,
  type BackendOptFlowDocument,
} from './backend-flow';

it.each(['native', 'stored'] as const)(
  'retains the parameter dependency through %s hydration, canvas serialization and save',
  (source) => {
    const draft = { dataOptDescJson: nativeParameterFlow };
    const native = backendDraftToGatewayDocument(draft);
    const stored = structuredClone(native);
    for (const edge of stored.edges) delete edge.edgeType;
    stored.edges[0]!.edgeType = 'T';
    const document =
      source === 'native'
        ? native
        : backendDraftToGatewayDocument({
            ...draft,
            schemaProps: { gatewayEditorDocument: stored },
          });
    const graph = gatewayDocumentToGraph(document);
    const edited = gatewayGraphToDocument({ ...graph, id: document.id, name: document.name });
    expect(edited.edges[0]?.edgeType).toBe(source === 'stored' ? 'T' : undefined);
    expect(edited.edges[1]).toMatchObject({ source: 'data1', target: 'map1', edgeType: 'P' });
    expect(gatewayDocumentToBackendFlow(edited).edges.map((edge) => edge.edgeType)).toEqual([
      'T',
      'P',
      'T',
    ]);
  },
);

it('preserves the native mutually exclusive branches that converge on one result node', () => {
  const native = nativeBranchFlow as BackendOptFlowDocument;
  const document = backendDraftToGatewayDocument({
    optApiId: 'branch-convergence',
    optName: 'Branch convergence',
    taskType: 'P',
    routeUrl: '/branch-convergence',
    dataOptDescJson: native,
  });
  expect(document.edges.filter((edge) => edge.target === 'results')).toHaveLength(4);
  expect(validateGateway(document)).toEqual([]);
  const converted = gatewayDocumentToBackendFlow(document);
  expect(
    converted.edges.map(({ sourceNodeId, targetNodeId, edgeType, expression }) => ({
      sourceNodeId,
      targetNodeId,
      edgeType,
      expression,
    })),
  ).toEqual(
    native.edges.map(({ sourceNodeId, targetNodeId, edgeType, expression }) => ({
      sourceNodeId,
      targetNodeId,
      edgeType,
      expression,
    })),
  );
  expect(
    converted.edges
      .filter((edge) => edge.sourceNodeId === 'branch1')
      .map(({ targetNodeId, expression, stepOrder }) => ({ targetNodeId, expression, stepOrder })),
  ).toEqual(
    native.edges
      .filter((edge) => edge.sourceNodeId === 'branch1')
      .map(({ targetNodeId, expression, stepOrder }) => ({ targetNodeId, expression, stepOrder })),
  );
});

it('round-trips workflow execution edges without treating ports as business ID fields', () => {
  const operation = (id: string, type: string, callParams = {}) => ({
    id,
    type,
    name: id,
    callParams,
    exceptionAsError: true,
    logLevel: 'info',
  });
  const native: BackendOptFlowDocument = {
    nodes: [
      operation('start', 'start'),
      operation('create', 'createFlow', {
        flowCode: 'flow',
        flowOptId: '=__request_body.id',
        userCode: 'actor',
      }),
      operation('view', 'viewFlow', { flowInstId: '=create.flowInstId', viewType: 'nodeList' }),
      operation('submit', 'submitFlow', {
        nodeInstId: '=__request_body.nodeInstId',
        userCode: 'actor',
        approvalResult: 'agree',
      }),
      operation('sync', 'callModule', {
        optApiId: 'shared-sync',
        requestParams: {
          flowInstId: { __type__: 'template', value: '=create.flowInstId' },
          mode: 'full',
        },
      }),
      operation('query', 'flowQuery', {
        queryType: 'node',
        queryParams: { nodeInstId: '=__request_body.nodeInstId' },
      }),
      operation('end', 'results', { resultType: 'state' }),
    ],
    edges: ['start', 'create', 'view', 'submit', 'sync', 'query'].map(
      (sourceNodeId, index, ids) => ({
        id: `edge-${index}`,
        sourceNodeId,
        targetNodeId: ids[index + 1] ?? 'end',
        stepOrder: '1',
        edgeType: 'T',
      }),
    ),
  };
  const document = backendDraftToGatewayDocument({
    optApiId: 'workflow-execution',
    optName: 'Workflow execution',
    taskType: 'P',
    routeUrl: '/workflow-execution',
    dataOptDescJson: native,
  });
  expect(
    document.edges.map(({ sourceHandle, targetHandle }) => [sourceHandle, targetHandle]),
  ).toEqual([
    ['request', 'input'],
    ['instance', 'input'],
    ['view', 'input'],
    ['nextNodeInstIds', 'input'],
    ['result', 'input'],
    ['records', 'result'],
  ]);
  expect(validateGateway(document)).toEqual([]);
  const mcpDocument = readMcpDraft(
    {
      schemaProps: buildGatewaySchemaProps(document),
      dataOptDescJson: native,
      taskType: 'P',
      routeUrl: '/workflow-execution',
    },
    { id: 'workflow-execution', name: 'Workflow execution' },
  );
  expect(mcpDocument.edges).toEqual(document.edges);
  expect(validateGateway(mcpDocument)).toEqual([]);
  const roundTrip = gatewayDocumentToBackendFlow(document);
  expect(roundTrip.nodes.map(({ id, type, callParams }) => ({ id, type, callParams }))).toEqual(
    native.nodes.map(({ id, type, callParams }) => ({ id, type, callParams })),
  );
  expect(
    roundTrip.edges.map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId })),
  ).toEqual(native.edges.map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId })));
});

it('keeps the native seven-node paged merge legal as a canonical execution path', () => {
  const native = nativePagedSyncFlow as BackendOptFlowDocument;
  const document = backendDraftToGatewayDocument({
    optApiId: 'paged-sync-contract',
    optName: 'Paged sync contract',
    taskType: 'P',
    routeUrl: '/paged-sync-contract',
    dataOptDescJson: native,
  });
  expect(document.nodes).toHaveLength(7);
  expect(
    document.edges.map(({ source, sourceHandle, target, targetHandle }) => ({
      source,
      sourceHandle,
      target,
      targetHandle,
    })),
  ).toEqual([
    { source: 'start', sourceHandle: 'request', target: 'count', targetHandle: 'params' },
    { source: 'count', sourceHandle: 'rows', target: 'each_page', targetHandle: 'items' },
    { source: 'each_page', sourceHandle: 'item', target: 'read', targetHandle: 'params' },
    { source: 'read', sourceHandle: 'rows', target: 'write', targetHandle: 'data' },
    { source: 'write', sourceHandle: 'result', target: 'finish', targetHandle: 'input' },
    { source: 'finish', sourceHandle: 'output', target: 'end', targetHandle: 'result' },
  ]);
  expect(validateGateway(document)).toEqual([]);
  const roundTrip = gatewayDocumentToBackendFlow(document);
  expect(roundTrip.nodes.map(({ id, type, callParams }) => ({ id, type, callParams }))).toEqual(
    native.nodes.map(({ id, type, callParams }) => ({ id, type, callParams })),
  );
  expect(
    roundTrip.edges.map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId })),
  ).toEqual(native.edges.map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId })));
});

it('preserves the explicit start -> define-data -> end execution path in the native flow', () => {
  const rows = [
    { id: 1, name: 'Alice' },
    { id: 2, name: 'Bob' },
  ];
  const document: GatewayDocumentSchema = {
    id: 'define-control',
    name: 'Define control',
    type: 'api-gateway',
    nodes: [
      { id: 'start', kind: 'start', label: 'Start', position: { x: 0, y: 0 }, config: {} },
      {
        id: 'data1',
        kind: 'define-data',
        label: 'Initialize',
        position: { x: 100, y: 0 },
        config: { jsonValue: rows },
      },
      {
        id: 'end',
        kind: 'end',
        label: 'Return',
        position: { x: 200, y: 0 },
        config: { resultType: 'raw', returnData: { __type__: 'variable', value: 'data1' } },
      },
    ],
    edges: [
      {
        id: 'start-data',
        source: 'start',
        target: 'data1',
        sourceHandle: 'request',
        targetHandle: 'input',
      },
      {
        id: 'data-end',
        source: 'data1',
        target: 'end',
        sourceHandle: 'output',
        targetHandle: 'result',
      },
    ],
  };
  const native = gatewayDocumentToBackendFlow(document);
  expect(native.nodes.map(({ id, type }) => ({ id, type }))).toEqual([
    { id: 'start', type: 'start' },
    { id: 'data1', type: 'defineData' },
    { id: 'end', type: 'results' },
  ]);
  expect(native.nodes[1]?.callParams.jsonValue).toEqual(rows);
  expect(
    native.edges.map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId })),
  ).toEqual([
    { sourceNodeId: 'start', targetNodeId: 'data1' },
    { sourceNodeId: 'data1', targetNodeId: 'end' },
  ]);
  expect(
    backendDraftToGatewayDocument({ optApiId: document.id, dataOptDescJson: native }).edges,
  ).toEqual(expect.arrayContaining(document.edges.map((edge) => expect.objectContaining(edge))));
});

it('does not invent an operator when a native node cannot be represented', () => {
  const draft = { dataOptDescJson: { nodes: [{}], edges: [] } };
  const original = structuredClone(draft);
  expect(() => backendDraftToGatewayDocument(draft)).toThrow(/GATEWAY_NATIVE_NODE_UNSUPPORTED/);
  expect(draft).toEqual(original);
});

it('preserves an unregistered native operator name without guessing its spelling', () => {
  const document = backendDraftToGatewayDocument({
    dataOptDescJson: {
      nodes: [{ id: 'opaque', type: 'ExternalHTTPFormat', callParams: { retained: 1 } }],
      edges: [],
    },
  });
  expect(document.nodes[0]?.kind).toBe('ExternalHTTPFormat');
  expect(gatewayDocumentToBackendFlow(document).nodes[0]?.type).toBe('ExternalHTTPFormat');
});

it.each([
  ['sqlQuery', 'sql-query'],
  ['flowQuery', 'flow-query'],
])('preserves registered native operator %s through a visual edit', (type, kind) => {
  const document = backendDraftToGatewayDocument({
    dataOptDescJson: {
      nodes: [{ id: 'registered', type, callParams: {} }],
      edges: [],
    },
  });
  expect(document.nodes[0]?.kind).toBe(kind);
  expect(gatewayDocumentToBackendFlow(document).nodes[0]?.type).toBe(type);
});

it('keeps API display summaries aligned across editor save and independent native read', () => {
  const document = createBranchDocument();
  const description = 'x'.repeat(255) + '😀 full detail';
  document.meta = { ...document.meta, optDesc: description, fakeData: description };
  document.extProps = { requestBody: { description }, responses: [{ description }] };
  const original = structuredClone(document);
  const normalized = applyGatewayMetaToDocument(document);
  expect(normalized.meta?.optDesc).toBe('x'.repeat(255));
  expect(normalized.meta?.fakeData).toBe(description);
  expect(normalized.extProps).toEqual(document.extProps);
  expect(normalized.nodes).toEqual(document.nodes);
  const draft = {
    optApiId: document.id,
    optDesc: normalized.meta?.optDesc,
    schemaProps: buildGatewaySchemaProps(document),
  };
  expect(backendDraftToGatewayDocument(draft).meta?.optDesc).toBe('x'.repeat(255));
  expect(readMcpDraft(draft, { id: document.id, name: document.name }).meta?.optDesc).toBe(
    'x'.repeat(255),
  );
  expect(document).toEqual(original);
});

it('updates only an existing root summary mirror when saving an editor document', () => {
  const document = createBranchDocument();
  document.meta = { ...document.meta, optDesc: 'x'.repeat(255) + '😀tail' };
  const previous = { meta: { optDesc: 'old summary', custom: 'retained' }, unrelated: 'retained' };
  const original = structuredClone(previous);
  const schema = buildGatewaySchemaProps(document, previous);
  expect(schema.meta).toEqual({ optDesc: 'x'.repeat(255), custom: 'retained' });
  expect((schema.gatewayEditorDocument as GatewayDocumentSchema).meta?.optDesc).toBe(
    'x'.repeat(255),
  );
  expect(schema.unrelated).toBe('retained');
  expect(previous).toEqual(original);
  expect(buildGatewaySchemaProps(document)).not.toHaveProperty('meta');
  expect(buildGatewaySchemaProps(document, { meta: { custom: true } }).meta).toEqual({
    custom: true,
  });
  delete document.meta.optDesc;
  expect(buildGatewaySchemaProps(document, previous).meta).toEqual({
    optDesc: null,
    custom: 'retained',
  });
});

describe('persisted optional request body metadata', () => {
  it('keeps explicit defaults for newly created documents', () => {
    expect(getGatewayDefaultMeta().requestBodyType).toBe('obj');
    expect(
      applyGatewayMetaToDocument({
        id: 'new-api',
        name: 'New API',
        type: 'api-gateway',
        nodes: [],
        edges: [],
        meta: getGatewayDefaultMeta(),
      }).meta?.requestBodyType,
    ).toBe('obj');
  });

  it('preserves absence when converting legacy backend flows', () => {
    const document = backendDraftToGatewayDocument({
      optApiId: 'legacy-api',
      taskType: 'G',
      dataOptDescJson: { nodes: [], edges: [] },
    });
    expect(document.meta).not.toHaveProperty('requestBodyType');
  });

  it.each(['G', 'P'] as const)('preserves absence through VFS and MCP reads for %s', (taskType) => {
    const document = createBranchDocument();
    document.meta = { ...document.meta, taskType };
    delete document.meta.requestBodyType;
    const draft = {
      optApiId: document.id,
      taskType,
      schemaProps: { gatewayEditorDocument: document },
    };
    const local = backendDraftToGatewayDocument(draft);
    const saved = readMcpDraft(draft, { id: document.id, name: document.name });
    expect(local.meta?.requestBodyType).toBe(saved.meta?.requestBodyType);
    expect(JSON.parse(JSON.stringify(local)).meta).not.toHaveProperty('requestBodyType');
    const roundtrip = buildGatewaySchemaProps(local).gatewayEditorDocument as GatewayDocumentSchema;
    expect(JSON.parse(JSON.stringify(roundtrip)).meta).not.toHaveProperty('requestBodyType');
  });

  it('preserves a stored explicit value and honors a different authoritative backend value', () => {
    const document = createBranchDocument();
    document.meta = { ...document.meta, requestBodyType: 'array' };
    const draft = { optApiId: document.id, schemaProps: { gatewayEditorDocument: document } };
    expect(backendDraftToGatewayDocument(draft).meta?.requestBodyType).toBe('array');
    const changed = { ...draft, requestBodyType: 'obj' };
    expect(backendDraftToGatewayDocument(changed).meta?.requestBodyType).toBe('obj');
    expect(
      readMcpDraft(changed, { id: document.id, name: document.name }).meta?.requestBodyType,
    ).toBe('obj');
    expect(document.meta.requestBodyType).toBe('array');
  });
});

it('hydrates the authoritative module without changing the artifact identity', () => {
  const document = createBranchDocument();
  document.meta = { ...document.meta, moduleId: 'old-module' };
  const hydrated = backendDraftToGatewayDocument({
    optApiId: document.id,
    moduleId: 'business-module',
    schemaProps: buildGatewaySchemaProps(document),
  });
  expect(hydrated.id).toBe(document.id);
  expect(hydrated.meta?.moduleId).toBe('business-module');
  expect(buildGatewaySchemaProps(hydrated).gatewayEditorDocument).toMatchObject({
    meta: { moduleId: 'business-module' },
  });
});

function createBranchDocument(): GatewayDocumentSchema {
  return applyGatewayMetaToDocument({
    id: 'api-branch',
    name: 'Branch API',
    type: 'api-gateway',
    meta: {
      taskType: 'P',
      routeUrl: '/orders/submit',
      requestBodyType: 'obj',
      logLevel: 7,
      exitWhenError: true,
      optDesc: '订单提交',
    },
    nodes: [
      {
        id: 'start-1',
        kind: 'start',
        label: '开始',
        position: { x: 20, y: 80 },
        config: {
          path: '/orders/submit',
          httpMethod: 'POST',
        },
      },
      {
        id: 'branch-1',
        kind: 'branch',
        label: '条件分支',
        position: { x: 280, y: 80 },
        config: {
          conditions: [
            { id: 'condition-1', name: '库存足够', expression: '${stock > 0}', order: 1 },
            { id: 'condition-2', name: '需要补货', expression: '${stock == 0}', order: 2 },
            { id: 'condition-3', name: '非法库存', expression: '${stock < 0}', order: 3 },
          ],
          elseBranch: true,
        },
      },
      {
        id: 'http-1',
        kind: 'http',
        label: 'HTTP 请求',
        position: { x: 560, y: 0 },
        config: {
          url: 'https://example.test/ok',
        },
      },
      {
        id: 'script-1',
        kind: 'script',
        label: '脚本',
        position: { x: 560, y: 80 },
        config: {
          scriptType: 'js',
          scriptText: 'return 1;',
        },
      },
      {
        id: 'query-1',
        kind: 'query',
        label: '查询',
        position: { x: 560, y: 160 },
        config: {
          description: '查询数据库中所有运行中的项目记录',
          exceptionAsError: true,
          logLevel: 'debug',
          databaseId: 'db-1',
        },
      },
      {
        id: 'end-1',
        kind: 'end',
        label: '返回结果',
        position: { x: 820, y: 80 },
        config: {
          resultType: 'data',
          returnData: 'resultData',
        },
      },
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'branch-1',
        targetHandle: 'condition',
      },
      {
        id: 'edge-2',
        source: 'branch-1',
        sourceHandle: 'condition-1',
        target: 'http-1',
        targetHandle: 'request',
      },
      {
        id: 'edge-3',
        source: 'branch-1',
        sourceHandle: 'condition-2',
        target: 'script-1',
        targetHandle: 'input',
      },
      {
        id: 'edge-4',
        source: 'branch-1',
        sourceHandle: 'condition-3',
        target: 'query-1',
        targetHandle: 'params',
      },
      {
        id: 'edge-5',
        source: 'branch-1',
        sourceHandle: 'else',
        target: 'end-1',
        targetHandle: 'result',
      },
    ],
    params: {
      orderId: 1,
    },
    viewport: { x: 10, y: 20, zoom: 1.2 },
  });
}

describe('backend-flow', () => {
  it.each(['runtime', 'stored', 'legacy'])(
    'preserves API contracts through %s hydration and shell save',
    (format) => {
      const document = createBranchDocument();
      const extProps = {
        params: [
          {
            paramName: 'lines',
            paramIn: 'body',
            type: 'array',
            items: {
              type: 'object',
              properties: { quantity: { type: 'number', minimum: 0.01 } },
            },
          },
        ],
        responses: [
          {
            statusCode: '200',
            schema: { type: 'object', properties: { requestId: { type: 'string' } } },
          },
        ],
        'x-agent': { execution: { effect: 'write', idempotent: false } },
        futureExtension: { enabled: true },
      };
      const draft = {
        optApiId: document.id,
        extProps,
        dataOptDescJson: format === 'legacy' ? document : gatewayDocumentToBackendFlow(document),
        ...(format === 'stored' ? { schemaProps: buildGatewaySchemaProps(document) } : {}),
      };
      const hydrated = backendDraftToGatewayDocument(draft);
      expect(hydrated.extProps).toEqual(extProps);
      expect(hydrated.extProps).not.toBe(extProps);
      // The shell does not supply the original draft as the second argument.
      hydrated.params = { lines: [] };
      const saved = buildGatewayExtProps(hydrated, {});
      expect(saved).toEqual(extProps);
      const reopened = backendDraftToGatewayDocument({
        ...draft,
        extProps: saved,
        schemaProps: buildGatewaySchemaProps(hydrated),
      });
      expect(buildGatewayExtProps(reopened, {})).toEqual(extProps);
    },
  );

  it('lets JSON document edits replace response contracts while retaining unrelated metadata', () => {
    const document = createBranchDocument();
    document.extProps = { responses: [], 'x-agent': { execution: { effect: 'read' } } };
    expect(
      buildGatewayExtProps(document, { responses: [{ statusCode: '200' }], custom: true }),
    ).toMatchObject({ responses: [], custom: true, 'x-agent': { execution: { effect: 'read' } } });
  });

  it('round-trips all four stage2 job orchestration kinds with explicit backend types', () => {
    const document: GatewayDocumentSchema = {
      id: 'api-job-orchestration',
      name: 'Job Orchestration',
      type: 'api-gateway',
      nodes: [
        {
          id: 'submit',
          kind: 'job-submit',
          label: '提交作业',
          position: { x: 0, y: 0 },
          config: { optApiId: 'job-b', triggerType: 'MANUAL', requestKey: 'req-1' },
        },
        {
          id: 'dependency',
          kind: 'job-dependency',
          label: '依赖',
          position: { x: 220, y: 0 },
          config: { upstreamJobIds: 'job-a,job-b', mode: 'wait', timeoutSeconds: 30 },
        },
        {
          id: 'query',
          kind: 'job-run-query',
          label: '查询实例',
          position: { x: 440, y: 0 },
          config: { jobState: 'PENDING,RUNNING', pageSize: 20 },
        },
        {
          id: 'control',
          kind: 'job-run-control',
          label: '控制实例',
          position: { x: 660, y: 0 },
          config: { runId: '${query.runId}', action: 'cancel' },
        },
      ],
      edges: [],
    };

    const flow = gatewayDocumentToBackendFlow(document);
    expect(flow.nodes.map((node) => node.type)).toEqual([
      'jobSubmit',
      'jobDependency',
      'jobRunQuery',
      'jobRunControl',
    ]);
    const rebuilt = backendDraftToGatewayDocument({
      optApiId: document.id,
      optName: document.name,
      dataOptDescJson: flow,
    });
    expect(rebuilt.nodes.map((node) => node.kind)).toEqual([
      'job-submit',
      'job-dependency',
      'job-run-query',
      'job-run-control',
    ]);
    expect(rebuilt.nodes.find((node) => node.kind === 'job-run-control')?.config.action).toBe(
      'cancel',
    );
  });

  it('treats document meta as the source of truth for HTTP taskType and routeUrl', () => {
    const document = applyGatewayMetaToDocument({
      id: 'api-http-meta',
      name: 'HTTP Meta API',
      type: 'api-gateway',
      meta: {
        taskType: 'P',
        routeUrl: '/api/orders',
      },
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: {
            httpMethod: 'GET',
            path: '/legacy-path',
          },
        },
        {
          id: 'end-1',
          kind: 'end',
          label: '结束',
          position: { x: 320, y: 0 },
          config: {},
        },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'start-1',
          sourceHandle: 'request',
          target: 'end-1',
          targetHandle: 'result',
        },
      ],
    });

    expect(document.meta).toEqual(
      expect.objectContaining({
        taskType: 'P',
        routeUrl: '/api/orders',
      }),
    );
    expect(document.nodes.find((node) => node.id === 'start-1')?.config).toEqual(
      expect.objectContaining({
        httpMethod: 'POST',
        path: '/api/orders',
      }),
    );
  });

  it('converts gateway documents into backend optFlow structures', () => {
    const flow = gatewayDocumentToBackendFlow(createBranchDocument());

    expect(flow.description).toBe('订单提交');
    expect(flow.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'start-1',
          type: 'start',
          callParams: {},
        }),
        expect.objectContaining({
          id: 'end-1',
          type: 'results',
          callParams: expect.objectContaining({
            resultType: 'data',
            returnData: 'resultData',
          }),
        }),
        expect.objectContaining({
          id: 'query-1',
          type: 'query',
          name: '查询',
          description: '查询数据库中所有运行中的项目记录',
          exceptionAsError: true,
          logLevel: 'debug',
        }),
      ]),
    );

    expect(flow.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'edge-2',
          sourceNodeId: 'branch-1',
          targetNodeId: 'http-1',
          edgeType: 'T',
          expression: '${stock > 0}',
          stepOrder: '1',
        }),
        expect.objectContaining({
          id: 'edge-5',
          sourceNodeId: 'branch-1',
          targetNodeId: 'end-1',
          expression: 'else',
          stepOrder: '4',
        }),
      ]),
    );
  });

  it('rebuilds gateway documents from backend drafts and preserves multi-branch semantics', () => {
    const original = createBranchDocument();
    const flow = gatewayDocumentToBackendFlow(original);
    const rebuilt = backendDraftToGatewayDocument({
      optApiId: 'api-branch',
      optName: 'Branch API',
      optDesc: '订单提交',
      routeUrl: '/orders/submit',
      taskType: 'P',
      requestBodyType: 'obj',
      logLevel: 7,
      exitWhenError: true,
      dataOptDescJson: flow,
      extProps: {
        params: {
          orderId: 1,
        },
      },
    });

    expect(rebuilt.meta).toEqual(
      expect.objectContaining({
        taskType: 'P',
        routeUrl: '/orders/submit',
        requestBodyType: 'obj',
        logLevel: 7,
        exitWhenError: true,
        optDesc: '订单提交',
      }),
    );

    const branchNode = rebuilt.nodes.find((node) => node.id === 'branch-1');
    expect(branchNode?.kind).toBe('branch');
    expect(branchNode?.config.conditions).toEqual([
      expect.objectContaining({ id: 'condition-1', expression: '${stock > 0}', order: 1 }),
      expect.objectContaining({ id: 'condition-2', expression: '${stock == 0}', order: 2 }),
      expect.objectContaining({ id: 'condition-3', expression: '${stock < 0}', order: 3 }),
    ]);
    expect(branchNode?.config.elseBranch).toBe(true);

    expect(rebuilt.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'edge-2', sourceHandle: 'condition-1', target: 'http-1' }),
        expect.objectContaining({ id: 'edge-5', sourceHandle: 'else', target: 'end-1' }),
      ]),
    );
    expect(rebuilt.nodes.find((node) => node.id === 'query-1')).toEqual(
      expect.objectContaining({
        label: '查询',
        config: expect.objectContaining({
          description: '查询数据库中所有运行中的项目记录',
          exceptionAsError: true,
          logLevel: 'debug',
        }),
      }),
    );
  });

  it('accepts legacy branch condition stepOrder while normalizing to order', () => {
    const legacyDocument = applyGatewayMetaToDocument({
      id: 'api-branch-legacy',
      name: 'Legacy Branch API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'branch-1',
          kind: 'branch',
          label: '条件分支',
          position: { x: 200, y: 0 },
          config: {
            conditions: [
              {
                id: 'legacy-condition',
                name: '旧顺序字段',
                expression: '${stock > 0}',
                stepOrder: 3,
              },
            ],
            elseBranch: false,
          },
        },
        {
          id: 'end-1',
          kind: 'end',
          label: '结束',
          position: { x: 400, y: 0 },
          config: {},
        },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'start-1',
          sourceHandle: 'request',
          target: 'branch-1',
          targetHandle: 'condition',
        },
        {
          id: 'edge-2',
          source: 'branch-1',
          sourceHandle: 'legacy-condition',
          target: 'end-1',
          targetHandle: 'result',
        },
      ],
    });

    expect(legacyDocument.nodes.find((node) => node.id === 'branch-1')?.config.conditions).toEqual([
      expect.objectContaining({
        id: 'legacy-condition',
        expression: '${stock > 0}',
        order: 3,
      }),
    ]);

    expect(
      gatewayDocumentToBackendFlow(legacyDocument).edges.find((edge) => edge.id === 'edge-2'),
    ).toEqual(
      expect.objectContaining({
        expression: '${stock > 0}',
        stepOrder: '3',
      }),
    );
  });

  it('prefers schemaProps gateway editor documents while merging backend metadata fields', () => {
    const storedDocument = createBranchDocument();
    const rebuilt = backendDraftToGatewayDocument({
      optApiId: 'api-stored',
      optName: 'Stored API',
      routeUrl: '/stored/debug',
      taskType: 'D',
      schemaProps: {
        gatewayEditorDocument: storedDocument,
      },
      extProps: {
        params: {
          debug: true,
        },
      },
    });

    expect(rebuilt.id).toBe('api-stored');
    expect(rebuilt.name).toBe('Stored API');
    expect(rebuilt.meta?.taskType).toBe('D');
    expect(rebuilt.meta?.routeUrl).toBe('/stored/debug');
    expect(rebuilt.params).toEqual({ debug: true });
    expect(rebuilt.viewport).toEqual({ x: 10, y: 20, zoom: 1.2 });
  });

  it('accepts legacy gateway editor documents stored in dataOptDescJson', () => {
    const rebuilt = backendDraftToGatewayDocument({
      optApiId: 'api-dataopt-legacy',
      optName: 'Legacy DataOpt API',
      routeUrl: '/legacy-dataopt/save',
      taskType: 'P',
      requestBodyType: 'obj',
      dataOptDescJson: {
        nodes: [
          {
            id: 'start-1',
            kind: 'start',
            label: '开始',
            position: { x: 0, y: 0 },
            config: {
              httpMethod: 'POST',
              path: '/old-path',
            },
          },
          {
            id: 'end-1',
            kind: 'end',
            label: '结束',
            position: { x: 200, y: 0 },
            config: {
              resultType: 'data',
              returnData: {
                __type__: 'variable',
                value: 'node_result',
              },
            },
          },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'start-1',
            sourceHandle: 'request',
            target: 'end-1',
            targetHandle: 'result',
          },
        ],
        params: {
          blankCertType: {
            type: 'string',
            description: '空白证类型',
          },
        },
      },
      schemaProps: {
        meta: {
          logLevel: 1,
        },
      },
    });

    expect(rebuilt.id).toBe('api-dataopt-legacy');
    expect(rebuilt.name).toBe('Legacy DataOpt API');
    expect(rebuilt.nodes).toHaveLength(2);
    expect(rebuilt.edges).toHaveLength(1);
    expect(rebuilt.nodes[0]?.config).toEqual(
      expect.objectContaining({
        httpMethod: 'POST',
        path: '/legacy-dataopt/save',
      }),
    );
    expect(rebuilt.params).toEqual({
      blankCertType: {
        type: 'string',
        description: '空白证类型',
      },
    });
    expect(rebuilt.meta).toEqual(
      expect.objectContaining({
        routeUrl: '/legacy-dataopt/save',
        taskType: 'P',
        requestBodyType: 'obj',
      }),
    );
  });

  it('migrates legacy stored node fields to the new backend-aligned config keys', () => {
    const rebuilt = backendDraftToGatewayDocument({
      optApiId: 'api-legacy',
      optName: 'Legacy API',
      schemaProps: {
        gatewayEditorDocument: {
          id: 'api-legacy',
          name: 'Legacy API',
          type: 'api-gateway',
          nodes: [
            {
              id: 'start-1',
              kind: 'start',
              label: '开始',
              position: { x: 0, y: 0 },
              config: {
                httpMethod: 'GET',
                path: '/legacy',
              },
            },
            {
              id: 'script-1',
              kind: 'script',
              label: '脚本',
              position: { x: 200, y: 0 },
              config: {
                code: 'return 1;',
                variableName: 'legacyResult',
              },
            },
            {
              id: 'end-1',
              kind: 'end',
              label: '结束',
              position: { x: 400, y: 0 },
              config: {
                resultType: 'data',
                resultDataName: 'legacyResult',
              },
            },
          ],
          edges: [
            {
              id: 'edge-1',
              source: 'start-1',
              sourceHandle: 'request',
              target: 'script-1',
              targetHandle: 'input',
            },
            {
              id: 'edge-2',
              source: 'script-1',
              sourceHandle: 'output',
              target: 'end-1',
              targetHandle: 'result',
            },
          ],
        },
      },
    });

    expect(rebuilt.nodes.find((node) => node.id === 'script-1')?.config).toEqual(
      expect.objectContaining({
        scriptType: 'js',
        scriptText: 'return 1;',
      }),
    );
    expect(rebuilt.nodes.find((node) => node.id === 'end-1')?.config).toEqual(
      expect.objectContaining({
        resultType: 'data',
        returnData: 'legacyResult',
      }),
    );
    expect(rebuilt.nodes.find((node) => node.id === 'script-1')?.config).not.toHaveProperty('code');
    expect(rebuilt.nodes.find((node) => node.id === 'end-1')?.config).not.toHaveProperty(
      'resultDataName',
    );
  });

  it('preserves unknown document extensions in gateway editor schema props', () => {
    const document = {
      ...createBranchDocument(),
      annotations: [
        {
          id: 'annotation-1',
          name: 'Original annotation',
        },
      ],
    };

    const schemaProps = buildGatewaySchemaProps(document);
    const storedDocument = schemaProps.gatewayEditorDocument as typeof document;
    expect(storedDocument.annotations).toEqual(document.annotations);

    const rebuilt = backendDraftToGatewayDocument({
      optApiId: document.id,
      optName: document.name,
      schemaProps,
    });
    expect(rebuilt).toHaveProperty('annotations', document.annotations);
  });

  it('preserves dataset descriptors and unknown schema props when updating the editor document', () => {
    const document = createBranchDocument();
    const existingSchemaProps = {
      dde: {
        datasets: {
          orders: {
            fields: [{ name: 'orderId', type: 'string', nullable: false }],
            sensitive: true,
          },
        },
      },
      extensionOwnedByAnotherFeature: {
        enabled: true,
      },
      gatewayEditorDocument: {
        id: 'stale-document',
      },
    };

    const schemaProps = buildGatewaySchemaProps(document, existingSchemaProps);

    expect(schemaProps.dde).toEqual(existingSchemaProps.dde);
    expect(schemaProps.extensionOwnedByAnotherFeature).toEqual(
      existingSchemaProps.extensionOwnedByAnotherFeature,
    );
    expect(schemaProps.gatewayEditorDocument).toEqual(expect.objectContaining({ id: document.id }));
  });

  it('hydrates flat job metadata from extProps.job and preserves it when taskType leaves T', () => {
    const rebuilt = backendDraftToGatewayDocument({
      optApiId: 'job-api',
      optName: 'Job API',
      taskType: 'T',
      taskCron: '0 0 * * * ?',
      extProps: {
        job: {
          upstreamDeps: ['a', 'a', 'b'],
          businessDateExpr: 'T-1',
          retryCount: 2,
          retryIntervalSeconds: 30,
          timeoutSeconds: 90,
          alertTargets: ['role-a', 'role-b'],
          futureOption: 'preserve-me',
        },
      },
      dataOptDescJson: { nodes: [], edges: [] },
    });

    expect(rebuilt.meta).toEqual(
      expect.objectContaining({
        taskType: 'T',
        jobUpstreamDeps: 'a,a,b',
        jobBusinessDateExpr: 'T-1',
        jobRetryCount: '2',
        jobRetryIntervalSeconds: '30',
        jobTimeoutSeconds: '90',
        jobAlertTargets: 'role-a,role-b',
      }),
    );

    const switched = applyGatewayMetaToDocument({
      ...rebuilt,
      meta: { ...rebuilt.meta, taskType: 'P' },
    });
    const extProps = buildGatewayExtProps(switched, {
      job: { futureOption: 'preserve-me' },
      params: { source: 'test' },
    });
    expect(extProps?.job).toEqual(
      expect.objectContaining({
        futureOption: 'preserve-me',
        upstreamDeps: ['a', 'b'],
        businessDateExpr: 'T-1',
        retryCount: 2,
        retryIntervalSeconds: 30,
        timeoutSeconds: 90,
        alertTargets: ['role-a', 'role-b'],
      }),
    );
    expect(extProps?.params).toEqual({ source: 'test' });
  });
});
