import test from 'node:test';
import assert from 'node:assert/strict';
import { compileAgentForm } from '@shenbi/schema';
import {
  LOCODE_API_READ_CONTRACT_CONTEXT_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LocodeArtifactService,
  LocodeBackendClient,
  executeLocodeArtifactTool,
} from '../src/index.js';
import { buildGatewayContractSchemas } from '../src/gatewayDraft.js';
import { mergeReviewedApiMetadata } from '../src/apiDocumentation.js';
import { inferGatewayContractSchemas } from '../src/gatewayContractInference.js';
import { parseLocodeApiWriterWorkOrder } from '../src/apiWriterWorkOrder.js';
import { readLocodeApiWriterContext } from '../src/apiWriterContext.js';
import {
  createApiWriterPilotBackend,
  createApiWriterPilotWorkOrder,
} from '../../../test/fixtures/locode-api-writer-pilot.js';

test('typed API work-order context preserves nonempty native descriptors before fresh reads', async () => {
  const order = createApiWriterPilotWorkOrder();
  order.contract.parameters = [
    {
      paramName: 'locale',
      paramIn: 'query',
      type: 'string',
      defaultValue: 'en',
      customAnnotation: { retained: true },
    },
  ];
  const original = structuredClone(order);
  assert.deepEqual(parseLocodeApiWriterWorkOrder(order), original);
  assert.equal(Object.hasOwn(order.contract, 'params'), false);

  const backend = createApiWriterPilotBackend(order);
  const service = new LocodeArtifactService({
    applicationId: order.applicationId,
    client: backend.client,
    projectGeneration: order.generation,
  });
  const context = await service.readApiWriterContext(order);

  assert.equal(context.module.moduleId, order.moduleId);
  assert.deepEqual(context.target, order.target);
  assert.ok(backend.requests.length > 0);
  assert.ok(backend.requests.every((request) => request.method === 'GET'));
  assert.deepEqual(order, original);
});

for (const invalidContract of [
  {
    name: 'OpenAPI name/in-only descriptors',
    parameters: [{ name: 'locale', in: 'query', schema: { type: 'string' } }],
    expectedError: /paramName/,
  },
  {
    name: 'body-location descriptors',
    parameters: [{ paramName: 'locale', paramIn: 'body', type: 'string' }],
    expectedError: /paramIn/,
  },
  {
    name: 'blank parameter names',
    parameters: [{ paramName: '   ', paramIn: 'query' }],
    expectedError: /paramName/,
  },
  {
    name: 'non-string response statusCode',
    responses: [{ statusCode: 200, schema: { type: 'object' } }],
    expectedError: /statusCode/,
  },
  {
    name: 'blank response status codes',
    responses: [{ statusCode: '   ' }],
    expectedError: /statusCode/,
  },
]) {
  test(`typed API work-order context rejects ${invalidContract.name} before native IO`, async () => {
    const order = createApiWriterPilotWorkOrder();
    if ('parameters' in invalidContract)
      order.contract.parameters = structuredClone(invalidContract.parameters);
    if ('responses' in invalidContract)
      order.contract.responses = structuredClone(invalidContract.responses);
    const original = structuredClone(order);
    const backend = createApiWriterPilotBackend(order);
    const service = new LocodeArtifactService({
      applicationId: order.applicationId,
      client: backend.client,
      projectGeneration: order.generation,
    });

    await assert.rejects(
      Promise.resolve().then(() => service.readApiWriterContext(order)),
      invalidContract.expectedError,
    );
    assert.deepEqual(backend.requests, []);
    assert.deepEqual(order, original);
  });
}

test('Gateway contract context exposes parameter and response schemas without a derived document', () => {
  const payload = buildGatewayContractSchemas({
    id: 'api-save',
    name: '企业主体保存',
    type: 'api-gateway',
    meta: { routeUrl: '/enterprise-entity/save', taskType: 'P', requestBodyType: 'obj' },
    params: { entName: '', enabled: true },
    contextSchema: {
      params: {
        entName: { kind: 'string', required: true, description: '企业名称' },
        enabled: { kind: 'boolean' },
      },
      response: {
        kind: 'object',
        properties: {
          id: { kind: 'string', required: true },
          saved: { kind: 'boolean' },
        },
      },
    },
    nodes: [{ id: 'start', kind: 'start', label: '开始', config: {} }],
    edges: [],
  });

  assert.deepEqual(payload.requestSchema, {
    type: 'object',
    properties: {
      entName: { type: 'string', description: '企业名称' },
      enabled: { type: 'boolean' },
    },
    required: ['entName'],
  });
  assert.deepEqual(payload.responseSchema, {
    type: 'object',
    properties: { id: { type: 'string' }, saved: { type: 'boolean' } },
    required: ['id'],
  });
  assert.equal(Object.hasOwn(payload, 'spec'), false);
});

test('explicit response schema keeps unresolved node diagnostics out of contract warnings', async () => {
  const inference = await inferGatewayContractSchemas({
    id: 'api-script-result',
    name: '脚本结果接口',
    type: 'api-gateway',
    contextSchema: {
      response: {
        kind: 'object',
        properties: {
          success: { kind: 'boolean', required: true },
        },
      },
    },
    nodes: [
      { id: 'start', kind: 'start', config: {} },
      { id: 'script', kind: 'script', config: { scriptText: 'return { success: true };' } },
      {
        id: 'end',
        kind: 'end',
        config: { returnData: { __type__: 'variable', value: 'script' } },
      },
    ],
    edges: [
      { id: 'start-script', source: 'start', target: 'script' },
      { id: 'script-end', source: 'script', target: 'end' },
    ],
  });

  assert.equal(inference.unresolvedNodes.length, 1);
  assert.deepEqual(inference.warnings, []);
});

test('Gateway contract helper falls back when response schema is missing', () => {
  const payload = buildGatewayContractSchemas({
    id: 'api-list',
    name: '列表查询',
    type: 'api-gateway',
    meta: { routeUrl: '/list', taskType: 'G' },
    params: { pageNo: 1 },
    nodes: [],
    edges: [],
  });

  assert.match(payload.warnings.join(' '), /could not be inferred reliably/);
  assert.deepEqual(payload.responseSchema, { type: 'object', additionalProperties: true });
});

test('Gateway contract inference builds metadata-backed list request and response fields', async () => {
  const document = {
    id: 'api-list',
    name: '空白证入库查询',
    type: 'api-gateway' as const,
    meta: { routeUrl: '/blank-cert-stock/query', taskType: 'G' },
    nodes: [
      { id: 'start', kind: 'start', config: {} },
      {
        id: 'stock_query',
        kind: 'query',
        config: {
          tableId: 'table-stock',
          queryType: 'list',
          queryParams: {
            '(like)certNo_lk': { __type__: 'template', value: '${__request_params.certNo}' },
          },
          isReturnPageInfo: true,
        },
      },
      {
        id: 'end',
        kind: 'end',
        config: { resultType: 'data', returnData: { __type__: 'variable', value: 'stock_query' } },
      },
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'stock_query' },
      { id: 'e2', source: 'stock_query', target: 'end' },
    ],
  };
  const inference = await inferGatewayContractSchemas(document, {
    resolveMetadataTable: async () => metadataTableContext(),
  });
  const payload = buildGatewayContractSchemas(document, inference);

  assert.deepEqual(inference.requestSchema.properties?.certNo, {
    type: 'string',
    description: '证号',
  });
  assert.equal(inference.requestSchema.properties?.pageNo?.type, 'integer');
  assert.equal(
    inference.responseSchema.properties?.objList?.items?.properties?.stockId?.description,
    '入库记录ID',
  );
  assert.deepEqual(payload.requestSchema.properties, inference.requestSchema.properties);
});

test('Gateway contract inference uses metadata fields for save and delete APIs', async () => {
  const saveDocument = {
    id: 'api-save',
    name: '空白证入库保存',
    type: 'api-gateway' as const,
    meta: { taskType: 'P', requestBodyType: 'obj' },
    nodes: [
      {
        id: 'save',
        kind: 'update',
        config: {
          tableId: 'table-stock',
          updateType: 'new',
          data: { __type__: 'variable', value: '__request_body' },
        },
      },
      {
        id: 'end',
        kind: 'end',
        config: { returnData: { __type__: 'variable', value: 'save' } },
      },
    ],
    edges: [{ id: 'e1', source: 'save', target: 'end' }],
  };
  const saveInference = await inferGatewayContractSchemas(saveDocument, {
    resolveMetadataTable: async () => metadataTableContext(),
  });
  assert.equal(saveInference.requestSchema.properties?.certNo?.description, '证号');
  assert.equal(saveInference.requestSchema.required?.includes('certNo'), true);
  assert.equal(saveInference.responseSchema.properties?.stockId?.type, 'string');

  const deleteDocument = {
    ...saveDocument,
    id: 'api-delete',
    name: '空白证入库删除',
    nodes: [
      {
        id: 'remove',
        kind: 'update',
        config: {
          tableId: 'table-stock',
          updateType: 'delete',
          data: { __type__: 'variable', value: '__request_body' },
        },
      },
      {
        id: 'end',
        kind: 'end',
        config: { returnData: { __type__: 'variable', value: 'remove' } },
      },
    ],
  };
  const deleteInference = await inferGatewayContractSchemas(deleteDocument, {
    resolveMetadataTable: async () => metadataTableContext(),
  });
  assert.deepEqual(Object.keys(deleteInference.requestSchema.properties ?? {}), ['stockId']);
  assert.equal(deleteInference.responseSchema.properties?.deletedCount?.type, 'integer');
});

test('metadata references add read-only Desc fields to responses but never write requests', async () => {
  const context = {
    ...metadataTableContext(),
    columns: [
      ...metadataTableContext().columns,
      {
        propertyName: 'status',
        columnName: 'STATUS',
        fieldType: 'varchar',
        referenceType: '1',
        referenceData: 'orderStatus',
      },
      {
        propertyName: 'ownerId',
        columnName: 'OWNER_ID',
        fieldType: 'varchar',
        reference: { kind: 'user', displayPropertyName: 'ownerName' },
      },
      {
        propertyName: 'unitId',
        columnName: 'UNIT_ID',
        fieldType: 'varchar',
        reference: { kind: 'unit' },
      },
      {
        propertyName: 'category',
        columnName: 'CATEGORY',
        fieldType: 'varchar',
        referenceType: '1',
        referenceData: JSON.stringify({ categoryName: 'name', categoryColor: 'color' }),
      },
      {
        propertyName: 'region',
        columnName: 'REGION',
        fieldType: 'varchar',
        referenceType: '4',
        referenceData: JSON.stringify({ provinceName: 'provinceCatalog' }),
      },
      {
        propertyName: 'district',
        columnName: 'DISTRICT',
        fieldType: 'varchar',
        referenceType: '4',
        referenceData: 'districtCatalog',
      },
      {
        propertyName: 'level',
        columnName: 'LEVEL',
        fieldType: 'varchar',
        referenceType: '2',
        referenceData: JSON.stringify({ A: '高级' }),
      },
      {
        propertyName: 'source',
        columnName: 'SOURCE',
        fieldType: 'varchar',
        referenceType: '3',
        referenceData: 'select code, name from source_catalog',
      },
    ],
  };
  const document = {
    id: 'api-reference-save',
    name: '引用字段保存',
    type: 'api-gateway' as const,
    nodes: [
      {
        id: 'save',
        kind: 'update',
        config: {
          tableId: 'table-stock',
          updateType: 'new',
          data: { __type__: 'variable', value: '__request_body' },
        },
      },
      {
        id: 'end',
        kind: 'end',
        config: { returnData: { __type__: 'variable', value: 'save' } },
      },
    ],
    edges: [{ id: 'e1', source: 'save', target: 'end' }],
  };
  const inference = await inferGatewayContractSchemas(document, {
    resolveMetadataTable: async () => context,
  });

  for (const propertyName of [
    'statusDesc',
    'ownerName',
    'unitIdDesc',
    'districtDesc',
    'levelDesc',
    'sourceDesc',
  ]) {
    assert.deepEqual(inference.responseSchema.properties?.[propertyName], {
      type: 'string',
      readOnly: true,
    });
    assert.equal(inference.requestSchema.properties?.[propertyName], undefined);
    assert.equal(inference.requestSchema.required?.includes(propertyName), false);
  }
  assert.equal(inference.responseSchema.properties?.ownerIdDesc, undefined);
  for (const propertyName of ['categoryName', 'categoryColor']) {
    assert.deepEqual(inference.responseSchema.properties?.[propertyName], {
      type: 'string',
      readOnly: true,
    });
    assert.equal(inference.requestSchema.properties?.[propertyName], undefined);
  }
  assert.deepEqual(inference.responseSchema.properties?.provinceName, {
    type: 'string',
    readOnly: true,
  });
  assert.equal(inference.requestSchema.properties?.provinceName, undefined);
  assert.equal(inference.responseSchema.properties?.regionDesc, undefined);
  assert.equal(inference.responseSchema.properties?.categoryDesc, undefined);
});

test('Gateway contract inference parses SQL aliases and propagates assignment fields', async () => {
  const document = {
    id: 'api-sql',
    name: '空白证统计',
    type: 'api-gateway' as const,
    meta: { taskType: 'G' },
    nodes: [
      {
        id: 'sql',
        kind: 'sql-query',
        config: {
          databaseId: 'db-1',
          querySql:
            'SELECT STOCK_ID, CERT_NO, COUNT(*) AS USE_COUNT FROM BLANK_CERT_STOCK WHERE CERT_NO = :certNo',
          queryParams: {
            certNo: { __type__: 'template', value: '${__request_params.certNo}' },
          },
          firstRowAsObject: true,
        },
      },
      {
        id: 'shape',
        kind: 'assignment',
        config: {
          targetData: { __type__: 'leftValue', value: 'sql' },
          assignType: 'property',
          property: 'checked',
          data: true,
        },
      },
      {
        id: 'end',
        kind: 'end',
        config: { returnData: { __type__: 'variable', value: 'shape' } },
      },
    ],
    edges: [
      { id: 'e1', source: 'sql', target: 'shape' },
      { id: 'e2', source: 'shape', target: 'end' },
    ],
  };
  const inference = await inferGatewayContractSchemas(document, {
    resolveMetadataTable: async () => metadataTableContext(),
  });

  assert.equal(inference.responseSchema.properties?.stockId?.description, '入库记录ID');
  assert.equal(inference.responseSchema.properties?.useCount?.type, 'integer');
  assert.equal(inference.responseSchema.properties?.checked?.type, 'boolean');
});

test('Gateway contract inference supports file responses and multiple exits', async () => {
  const fileDocument = {
    id: 'api-export',
    name: '导出',
    type: 'api-gateway' as const,
    nodes: [
      { id: 'prepare', kind: 'script', config: { scriptText: 'return input;' } },
      { id: 'export_file', kind: 'excel-out', config: {} },
      {
        id: 'end_file',
        kind: 'end',
        config: {
          resultType: 'file',
          returnData: { __type__: 'variable', value: 'export_file' },
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'prepare', target: 'export_file' },
      { id: 'e2', source: 'export_file', target: 'end_file' },
    ],
  };
  const fileInference = await inferGatewayContractSchemas(fileDocument);
  assert.equal(fileInference.responseSchema.format, 'binary');
  assert.equal(fileInference.responseContentType, 'application/octet-stream');
  assert.equal(fileInference.unresolvedNodes.length, 1);
  assert.deepEqual(fileInference.warnings, []);

  const multiExitDocument = {
    ...fileDocument,
    id: 'api-multi',
    nodes: [
      { id: 'data', kind: 'define-data', config: { jsonValue: { success: true } } },
      {
        id: 'end_ok',
        kind: 'end',
        config: { returnData: { __type__: 'variable', value: 'data' } },
      },
      {
        id: 'end_file',
        kind: 'end',
        config: { resultType: 'file' },
      },
    ],
    edges: [],
  };
  const multiExitInference = await inferGatewayContractSchemas(multiExitDocument);
  assert.equal(multiExitInference.responseSchema.oneOf?.length, 2);
});

test('canonical metadata merge preserves existing params and custom fields without interpreting unknown extensions', () => {
  const merged = mergeReviewedApiMetadata(
    { extProps: { params: { pageNo: 1 }, customFlag: true, swagger: { stale: true } } },
    { optDesc: 'Updated API description' },
  );
  const extProps = merged.extProps as Record<string, unknown>;
  assert.deepEqual(extProps.params, { pageNo: 1 });
  assert.equal(extProps.customFlag, true);
  assert.deepEqual(extProps.swagger, { stale: true });
  assert.equal(merged.optDesc, 'Updated API description');
});

test('Locode contract MCP tools expose inference but save and independently read canonical draft metadata', async () => {
  const requests: Array<{ method: string; pathname: string; body?: Record<string, unknown> }> = [];
  const apiDoc = {
    id: 'api-save',
    name: '保存接口',
    type: 'api-gateway',
    meta: { routeUrl: '/save', taskType: 'P', requestBodyType: 'obj' },
    params: { name: '' },
    contextSchema: {
      params: { name: { kind: 'string', required: true } },
      response: { kind: 'object', properties: { id: { kind: 'string' } } },
    },
    nodes: [{ id: 'start', kind: 'start', label: '开始', config: { httpMethod: 'POST' } }],
    edges: [],
  };
  let storedDraft: Record<string, unknown> = {
    optApiId: 'api-save',
    applicationId: 'app1',
    taskType: 'P',
    optName: '保存接口',
    moduleId: 'mod1',
    routeUrl: '/save',
    extProps: { params: { name: '' }, customFlag: true, swagger: { stale: true } },
    schemaProps: { gatewayEditorDocument: apiDoc },
  };
  let agentInputSchema: Record<string, unknown> = {
    type: 'object',
    properties: { name: { type: 'string' } },
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft/module/mod1')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/flow/define/module/mod1/map')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/module/mod1')) {
      return jsonResponse({
        code: 0,
        data: [{ optApiId: 'api-save', optName: '保存接口', routeUrl: '/save' }],
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api-save')) {
      return jsonResponse({
        code: 0,
        data:
          parsed.searchParams.get('include') === 'agent-input-schema'
            ? { draft: storedDraft, agentInputSchema }
            : storedDraft,
      });
    }
    if (parsed.pathname.endsWith('/app/workspace/app1/snapshot')) {
      return jsonResponse({
        code: 0,
        data: { mode: 'v2', generation: '7', revision: '0', fileTree: emptyFileTree() },
      });
    }
    if (parsed.pathname.endsWith('/app/workspace/app1/commit')) {
      storedDraft = structuredClone(body.operations[0].draft);
      return jsonResponse({ code: 0, data: { status: 'committed', revision: '1' } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl,
  });

  const toolNames = LOCODE_ARTIFACT_TOOLS.map((tool) => tool.name);
  assert.equal(toolNames.includes('api_read_contract_context'), true);
  assert.equal(toolNames.includes('api_save_contract_metadata'), true);

  const context = (await executeLocodeArtifactTool(
    service,
    LOCODE_API_READ_CONTRACT_CONTEXT_TOOL_NAME,
    { fileId: 'api-save' },
  )) as Awaited<ReturnType<LocodeArtifactService['readApiContractContext']>>;
  assert.equal(context.api.method, 'POST');
  assert.equal(context.api.path, '/save');
  assert.equal(context.requestSchema.required?.includes('name'), true);
  assert.deepEqual(context.canonicalMetadata, { params: { name: '' } });
  assert.deepEqual(context.agentForm, { supported: true });
  assert.equal(compileAgentForm(agentInputSchema).supported, true);
  assert.equal(Object.hasOwn(context, 'swagger'), false);
  assert.equal(Object.hasOwn(context, 'existingSwagger'), false);

  agentInputSchema = {
    type: 'object',
    properties: {
      body: { type: 'object', properties: { code: { type: 'string', pattern: '^[A-Z]+$' } } },
    },
  };
  const unsupported = await service.readApiContractContext({ fileId: 'api-save' });
  assert.deepEqual(unsupported.agentForm, compileAgentForm(agentInputSchema));
  assert.deepEqual(unsupported.agentForm, {
    supported: false,
    reason: 'unsupported-pattern',
    path: '$.body.code',
  });
  assert.deepEqual(unsupported.requestSchema, context.requestSchema);
  assert.equal(Object.hasOwn(unsupported.ref.raw, 'agentInputSchema'), false);
  assert.ok(requests.every((request) => request.method === 'GET'));

  const saved = (await executeLocodeArtifactTool(
    service,
    LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
    {
      fileId: 'api-save',
      reviewedMetadata: {
        requestBody: { contentType: 'application/json', schema: context.requestSchema },
      },
    },
  )) as Awaited<ReturnType<LocodeArtifactService['saveApiContractMetadata']>>;
  assert.equal(saved.fileId, 'api-save');
  assert.equal(saved.savedTo, 'draft');
  assert.equal(saved.verified, true);

  const write = requests.find(
    (request) =>
      request.method === 'POST' && request.pathname.endsWith('/app/workspace/app1/commit'),
  );
  const extProps = (write?.body?.operations as Array<{ draft: Record<string, unknown> }>)?.[0]
    ?.draft.extProps as
    | {
        customFlag?: boolean;
        swagger?: { openapi?: string };
        params?: Record<string, unknown>;
      }
    | undefined;
  assert.equal(extProps?.customFlag, true);
  assert.deepEqual(extProps?.swagger, { stale: true });
  assert.deepEqual(extProps?.params, { name: '' });
  assert.deepEqual(saved.canonicalMetadata.requestBody, {
    contentType: 'application/json',
    schema: context.requestSchema,
  });
  const writeIndex = requests.indexOf(write!);
  assert.equal(requests[writeIndex + 1]?.pathname.endsWith('/dde/info/draft/api-save'), true);
  assert.equal(requests[writeIndex + 1]?.method, 'GET');
});

function emptyFileTree(): Record<string, unknown> {
  return {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-07-10T00:00:00.000Z',
    nodes: [
      {
        id: 'local-api-node',
        remoteId: 'api-save',
        type: 'file',
        docType: 'api',
        name: '保存接口.api.json',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    tombstones: [],
  };
}

function metadataTableContext() {
  return {
    tableId: 'table-stock',
    tableName: 'BLANK_CERT_STOCK',
    tableLabelName: '空白证入库',
    columns: [
      {
        propertyName: 'stockId',
        columnName: 'STOCK_ID',
        fieldType: 'varchar',
        fieldLabelName: '入库记录ID',
        primaryKey: true,
        notNull: true,
      },
      {
        propertyName: 'certNo',
        columnName: 'CERT_NO',
        fieldType: 'varchar',
        fieldLabelName: '证号',
        notNull: true,
      },
      {
        propertyName: 'stockCount',
        columnName: 'STOCK_COUNT',
        fieldType: 'integer',
        fieldLabelName: '入库数量',
      },
    ],
  };
}

function jsonResponse(payload: unknown): Response {
  const fixtureEnvelope = payload as { data?: Record<string, unknown> };
  const fixtureData = fixtureEnvelope?.data ?? (payload as Record<string, unknown>);
  if (fixtureData && typeof fixtureData === 'object' && !Array.isArray(fixtureData)) {
    const data = fixtureData;
    if (
      data.mode === 'v2' ||
      (data.applicationId &&
        !data.moduleId &&
        !data.pageId &&
        !data.optApiId &&
        !data.flowCode &&
        !data.docId)
    )
      data.generation = '7';
  }
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function nativeDraftEnvelopeFixture(code: number, mode: 'create' | 'edit' = 'create') {
  const order = createApiWriterPilotWorkOrder(mode);
  const backend = createApiWriterPilotBackend(order);
  const reads: string[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://native-envelope.invalid',
    fetchImpl: async (input, init) => {
      const path = new URL(String(input)).pathname.replace(/^\/locode2\/api/, '');
      assert.equal(init?.method, 'GET');
      reads.push(path);
      if (path === `/dde/info/draft/${order.target.fileId}`)
        return new Response(JSON.stringify({ code, message: 'Native draft read result' }), {
          status: 200,
        });
      return new Response(JSON.stringify({ code: 0, data: await backend.client.request(path) }));
    },
  });
  return { order, client, reads };
}

test('bound writer still checks draft absence with both fresh scope reads', async () => {
  const { order, client, reads } = nativeDraftEnvelopeFixture(404);
  await readLocodeApiWriterContext(client, order.applicationId, order);
  assert.equal(reads.filter((path) => path.endsWith(`/draft/${order.target.fileId}`)).length, 2);
});

for (const code of [401, 403, 500]) {
  test(`native HTTP200/business${code} is rejected rather than treated as draft absence`, async () => {
    const { order, client } = nativeDraftEnvelopeFixture(code);
    await assert.rejects(
      readLocodeApiWriterContext(client, order.applicationId, order),
      (error: unknown) => {
        assert.ok(
          error && typeof error === 'object' && 'businessCode' in error && 'failureKind' in error,
        );
        assert.equal(error.businessCode, code);
        assert.equal(error.failureKind, 'business');
        return true;
      },
    );
  });
}

test('native HTTP200/business404 cannot replace a bound existing edit target', async () => {
  const { order, client } = nativeDraftEnvelopeFixture(404, 'edit');
  await assert.rejects(
    readLocodeApiWriterContext(client, order.applicationId, order),
    /native API edit target identity or module/,
  );
});

for (const [taskType, method, requestRoot] of [
  [undefined, null, null],
  ['unknown', null, null],
  ['S', null, null],
  ['T', null, null],
  ['M', null, null],
  ['P', 'POST', 'body'],
  ['D', 'DELETE', 'query'],
] as const) {
  test(`contract context reports native ${String(taskType)} without an editor GET fallback`, async () => {
    const reads: string[] = [];
    const service = new LocodeArtifactService({
      applicationId: 'app1',
      baseUrl: 'https://context.fixture',
      fetchImpl: async (url, init) => {
        const path = new URL(String(url)).pathname;
        reads.push(path);
        assert.equal(init?.method, 'GET');
        if (path.endsWith('/snapshot'))
          return jsonResponse({
            code: 0,
            data: { mode: 'v2', generation: '7', revision: '1', fileTree: emptyFileTree() },
          });
        if (path.endsWith('/dde/info/draft/api-save'))
          return jsonResponse({
            code: 0,
            data: {
              agentInputSchema: { type: 'object', properties: {} },
              draft: {
                optApiId: 'api-save',
                applicationId: 'app1',
                ...(taskType === undefined ? {} : { taskType }),
                schemaProps: {
                  gatewayEditorDocument: {
                    id: 'api-save',
                    type: 'api-gateway',
                    name: 'API',
                    nodes: [{ id: 'start', kind: 'start', config: { httpMethod: 'GET' } }],
                    edges: [],
                  },
                },
              },
            },
          });
        throw new Error(`Unexpected context read: ${path}`);
      },
    });
    const context = await service.readApiContractContext({ fileId: 'api-save' });
    assert.equal(context.api.method, method);
    assert.equal(context.requestRoot, requestRoot);
    assert.equal(reads.filter((path) => path.includes('/dde/info/draft/')).length, 1);
  });
}
