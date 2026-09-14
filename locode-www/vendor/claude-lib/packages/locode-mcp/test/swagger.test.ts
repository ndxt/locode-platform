import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCODE_SWAGGER_READ_API_CONTEXT_TOOL_NAME,
  LOCODE_SWAGGER_SAVE_API_DOCUMENT_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LocodeArtifactService,
  executeLocodeArtifactTool,
} from '../src/index.js';
import { buildGatewaySwaggerDocument, mergeGatewaySwaggerExtProps } from '../src/gatewayDraft.js';
import { inferGatewaySwaggerSchemas } from '../src/gatewaySwaggerInference.js';

test('Gateway swagger helper builds OpenAPI 3.0 from params and response schemas', () => {
  const payload = buildGatewaySwaggerDocument(
    {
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
    },
    { fileId: 'api-save', name: '企业主体保存', method: 'POST', path: '/enterprise-entity/save' },
  );

  assert.equal(payload.openapi, '3.0.3');
  assert.equal(payload.source, 'locode-gateway');
  assert.equal(payload.spec.openapi, '3.0.3');
  assert.equal(payload.spec.paths['/dde/run/api-save']?.post?.operationId, 'api-save');
  assert.equal(
    payload.spec.paths['/dde/run/api-save']?.post?.['x-locode-route-url'],
    '/enterprise-entity/save',
  );
  assert.deepEqual(payload.spec.paths['/dde/run/api-save']?.post?.requestBody, {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            entName: { type: 'string', description: '企业名称' },
            enabled: { type: 'boolean' },
          },
          required: ['entName'],
        },
      },
    },
  });
  assert.deepEqual(
    payload.spec.paths['/dde/run/api-save']?.post?.responses?.['200']?.content?.['application/json']
      ?.schema,
    {
      type: 'object',
      properties: {
        id: { type: 'string' },
        saved: { type: 'boolean' },
      },
      required: ['id'],
    },
  );
});

test('explicit response schema keeps unresolved node diagnostics out of Swagger warnings', async () => {
  const inference = await inferGatewaySwaggerSchemas({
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

test('Gateway swagger helper falls back when response schema is missing', () => {
  const payload = buildGatewaySwaggerDocument(
    {
      id: 'api-list',
      name: '列表查询',
      type: 'api-gateway',
      meta: { routeUrl: '/list', taskType: 'G' },
      params: { pageNo: 1 },
      nodes: [],
      edges: [],
    },
    { fileId: 'api-list', name: '列表查询', method: 'GET', path: '/list' },
  );

  assert.deepEqual(payload.warnings, [
    '响应字段结构未能推导，Swagger 使用通用 object 占位；接口运行不受影响，但文档无法展示返回字段。',
  ]);
  assert.deepEqual(
    payload.spec.paths['/dde/run/api-list']?.get?.responses?.['200']?.content?.['application/json']
      ?.schema,
    { type: 'object', additionalProperties: true },
  );
});

test('Gateway swagger inference builds metadata-backed list request and response fields', async () => {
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
  const inference = await inferGatewaySwaggerSchemas(document, {
    resolveMetadataTable: async () => metadataTableContext(),
  });
  const payload = buildGatewaySwaggerDocument(document, {
    fileId: 'api-list',
    name: document.name,
    method: 'GET',
    path: '/blank-cert-stock/query',
    inference,
  });

  assert.deepEqual(inference.requestSchema.properties?.certNo, {
    type: 'string',
    description: '证号',
  });
  assert.equal(inference.requestSchema.properties?.pageNo?.type, 'integer');
  assert.equal(
    inference.responseSchema.properties?.objList?.items?.properties?.stockId?.description,
    '入库记录ID',
  );
  assert.equal(
    payload.spec.paths['/dde/run/api-list']?.get?.parameters?.some(
      (parameter: { name?: string }) => parameter.name === 'certNo',
    ),
    true,
  );
});

test('Gateway swagger inference uses metadata fields for save and delete APIs', async () => {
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
  const saveInference = await inferGatewaySwaggerSchemas(saveDocument, {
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
  const deleteInference = await inferGatewaySwaggerSchemas(deleteDocument, {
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
  const inference = await inferGatewaySwaggerSchemas(document, {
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

test('Gateway swagger inference parses SQL aliases and propagates assignment fields', async () => {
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
  const inference = await inferGatewaySwaggerSchemas(document, {
    resolveMetadataTable: async () => metadataTableContext(),
  });

  assert.equal(inference.responseSchema.properties?.stockId?.description, '入库记录ID');
  assert.equal(inference.responseSchema.properties?.useCount?.type, 'integer');
  assert.equal(inference.responseSchema.properties?.checked?.type, 'boolean');
});

test('Gateway swagger inference supports file responses and multiple exits', async () => {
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
  const fileInference = await inferGatewaySwaggerSchemas(fileDocument);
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
  const multiExitInference = await inferGatewaySwaggerSchemas(multiExitDocument);
  assert.equal(multiExitInference.responseSchema.oneOf?.length, 2);
});

test('Gateway swagger extProps merge preserves existing params and custom fields', () => {
  const merged = mergeGatewaySwaggerExtProps(
    { params: { pageNo: 1 }, customFlag: true, swagger: { stale: true } },
    {
      openapi: '3.0.3',
      source: 'locode-gateway',
      generatedAt: '2026-07-10T00:00:00.000Z',
      spec: { openapi: '3.0.3', info: { title: 'A', version: '1.0.0' }, paths: {} },
    },
  );

  assert.deepEqual(merged.params, { pageNo: 1 });
  assert.equal(merged.customFlag, true);
  assert.equal((merged.swagger as { source?: string }).source, 'locode-gateway');
});

test('Locode swagger MCP tools read context and save extProps.swagger', async () => {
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
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({ code: 0, data: { applicationId: 'app1', appName: '测试应用' } });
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
        data: {
          optApiId: 'api-save',
          optName: '保存接口',
          moduleId: 'mod1',
          routeUrl: '/save',
          extProps: { params: { name: '' }, customFlag: true },
          schemaProps: { gatewayEditorDocument: apiDoc },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/app/workspace/app1/snapshot')) {
      return jsonResponse({
        code: 0,
        data: { mode: 'v2', revision: '0', fileTree: emptyFileTree() },
      });
    }
    if (parsed.pathname.endsWith('/app/workspace/app1/commit')) {
      return jsonResponse({ code: 0, data: { status: 'committed', revision: '1' } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl,
  });

  const toolNames = LOCODE_ARTIFACT_TOOLS.map((tool) => tool.name);
  assert.equal(toolNames.includes('swagger_read_api_context'), true);
  assert.equal(toolNames.includes('swagger_save_api_document'), true);

  const context = (await executeLocodeArtifactTool(
    service,
    LOCODE_SWAGGER_READ_API_CONTEXT_TOOL_NAME,
    { fileId: 'api-save' },
  )) as Awaited<ReturnType<LocodeArtifactService['readApiSwaggerContext']>>;
  assert.equal(context.api.method, 'POST');
  assert.equal(context.api.path, '/save');
  assert.equal(context.requestSchema.required?.includes('name'), true);

  const saved = (await executeLocodeArtifactTool(
    service,
    LOCODE_SWAGGER_SAVE_API_DOCUMENT_TOOL_NAME,
    { fileId: 'api-save' },
  )) as Awaited<ReturnType<LocodeArtifactService['saveApiSwaggerDocument']>>;
  assert.equal(saved.fileId, 'api-save');
  assert.equal(saved.swagger.openapi, '3.0.3');

  const write = requests.find(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/dde/info/draft'),
  );
  const extProps = write?.body?.extProps as
    | {
        customFlag?: boolean;
        swagger?: { openapi?: string };
        params?: Record<string, unknown>;
      }
    | undefined;
  assert.equal(extProps?.customFlag, true);
  assert.equal(extProps?.swagger?.openapi, '3.0.3');
  assert.deepEqual(extProps?.params, { name: '' });
});

function emptyFileTree(): Record<string, unknown> {
  return {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-07-10T00:00:00.000Z',
    nodes: [],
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
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
