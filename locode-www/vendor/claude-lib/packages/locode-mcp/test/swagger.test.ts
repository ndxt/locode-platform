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
  assert.deepEqual(payload.spec.paths['/enterprise-entity/save']?.post?.requestBody, {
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
    payload.spec.paths['/enterprise-entity/save']?.post?.responses?.['200']?.content?.[
      'application/json'
    ]?.schema,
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
    '未配置 response 结构，Swagger 响应使用通用 object schema。',
  ]);
  assert.deepEqual(
    payload.spec.paths['/list']?.get?.responses?.['200']?.content?.['application/json']?.schema,
    { type: 'object', additionalProperties: true },
  );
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
    if (parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: { locodeIde: { fileTree: emptyFileTree() } } });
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
  assert.equal(toolNames.includes(LOCODE_SWAGGER_READ_API_CONTEXT_TOOL_NAME), true);
  assert.equal(toolNames.includes(LOCODE_SWAGGER_SAVE_API_DOCUMENT_TOOL_NAME), true);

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

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
