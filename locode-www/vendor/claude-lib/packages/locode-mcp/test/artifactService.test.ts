import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService, LocodeBackendClient } from '../src/index.js';

test('LocodeBackendClient sends x-auth-token and unwraps Locode responses', async () => {
  let captured: { url: string; init: RequestInit } | undefined;
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    authToken: 'token-1',
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init: init ?? {} };
      return jsonResponse({ code: 0, data: { ok: true } });
    },
  });

  const result = await client.request<{ ok: boolean }>('/app/info/app1', {
    query: { pageNo: 1 },
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(captured?.url, 'https://locode.example/apis/locode/app/info/app1?pageNo=1');
  assert.equal(new Headers(captured?.init.headers).get('x-auth-token'), 'token-1');
});

test('LocodeArtifactService validates, stages, and commits page/api/flow drafts', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (
      parsed.pathname.endsWith('/page/info/draft') ||
      parsed.pathname.endsWith('/dde/info/draft') ||
      parsed.pathname.endsWith('/flow/define/draft')
    ) {
      return jsonResponse({ code: 0, data: body });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl,
  });
  const validation = service.validateArtifacts([
    { fileType: 'page', content: pageDoc },
    { fileType: 'api', content: apiDoc },
    { fileType: 'flow', content: flowDoc },
  ]);
  assert.equal(validation.ok, true);

  const stage = await service.stageArtifacts([
    { fileType: 'page', content: pageDoc },
    { fileType: 'api', content: apiDoc },
    { fileType: 'flow', content: flowDoc },
  ]);
  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);

  const commit = await service.commitStage(stage.stageId!);
  assert.equal(commit.committed.length, 3);

  const pageWrite = requests.find((request) => request.pathname.endsWith('/page/info/draft'));
  const apiWrite = requests.find((request) => request.pathname.endsWith('/dde/info/draft'));
  const flowWrite = requests.find((request) => request.pathname.endsWith('/flow/define/draft'));
  assert.equal(pageWrite?.method, 'POST');
  assert.equal(apiWrite?.method, 'POST');
  assert.equal(flowWrite?.method, 'POST');
  assert.equal((pageWrite?.body as { pageId?: string }).pageId, 'a0000001');
  assert.equal((apiWrite?.body as { optApiId?: string }).optApiId, 'a0000002');
  assert.equal((flowWrite?.body as { flowCode?: string }).flowCode, 'a0000003');
  assert.equal((apiWrite?.body as { routeUrl?: string }).routeUrl, '/test/list');
  assert.equal((apiWrite?.body as { taskType?: string }).taskType, 'G');
  assert.deepEqual(
    (apiWrite?.body as { dataOptDescJson?: { nodes?: unknown[] } }).dataOptDescJson?.nodes,
    apiDoc.nodes,
  );
  assert.deepEqual(
    (flowWrite?.body as { flowJsonDesc?: { edges?: unknown[] } }).flowJsonDesc?.edges,
    flowDoc.edges,
  );
});

test('LocodeArtifactService rejects invalid api artifacts before stage', async () => {
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    fetchImpl: async () => jsonResponse({ code: 0, data: {} }),
  });
  const stage = await service.stageArtifacts([
    { fileType: 'api', content: { id: 'bad00001', name: '错误接口', type: 'wrong' } },
  ]);
  assert.equal(stage.ok, false);
  assert.match(stage.issues[0]?.message ?? '', /api-gateway/);
  assert.equal(stage.stageId, undefined);
});

test('LocodeArtifactService reads page/api/flow backend drafts as editor JSON', async () => {
  const fetchImpl: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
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
      return jsonResponse({ code: 0, data: [{ pageId: 'page1', pageName: '页面一' }] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/module/mod1')) {
      return jsonResponse({ code: 0, data: [{ optApiId: 'api1', optName: '接口一' }] });
    }
    if (parsed.pathname.endsWith('/flow/define/module/mod1/map')) {
      return jsonResponse({ code: 0, data: [{ flowCode: 'flow1', flowName: '流程一' }] });
    }
    if (parsed.pathname.endsWith('/page/info/draft/page1')) {
      return jsonResponse({
        code: 0,
        data: {
          pageId: 'page1',
          pageName: '页面一',
          pageDefinition: JSON.stringify({ body: pageDoc.body }),
          dataStructure: JSON.stringify({ state: { count: 1 } }),
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/api/one',
          dataOptDescJson: { nodes: apiDoc.nodes, edges: apiDoc.edges },
        },
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/flow1')) {
      return jsonResponse({
        code: 0,
        data: {
          flowCode: 'flow1',
          flowName: '流程一',
          flowJsonDesc: { nodes: flowDoc.nodes, edges: flowDoc.edges },
        },
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl,
  });

  const page = await service.readFile({ fileId: 'page1', fileType: 'page' });
  const api = await service.readFile({ fileId: 'api1', fileType: 'api' });
  const flow = await service.readFile({ fileId: 'flow1', fileType: 'flow' });

  assert.equal(page.content.id, 'page1');
  assert.deepEqual(page.content.state, { count: 1 });
  assert.equal(api.content.type, 'api-gateway');
  assert.deepEqual(api.content.nodes, apiDoc.nodes);
  assert.deepEqual((api.content.meta as { routeUrl?: string }).routeUrl, '/api/one');
  assert.equal(flow.content.type, 'workflow-flow');
  assert.deepEqual(flow.content.edges, flowDoc.edges);
});

const pageDoc = {
  id: 'a0000001',
  name: '测试页面',
  body: { id: 'root', component: 'Container', children: [] },
};

const apiDoc = {
  id: 'a0000002',
  name: '测试接口',
  type: 'api-gateway',
  meta: { taskType: 'G', routeUrl: '/test/list', requestBodyType: 'obj' },
  params: {},
  nodes: [
    {
      id: 'node_start',
      kind: 'start',
      label: '开始',
      config: { httpMethod: 'GET', path: '/test/list' },
    },
    {
      id: 'node_end',
      kind: 'end',
      label: '结束',
      config: { resultType: 'data', returnData: { __type__: 'variable', value: 'node_start' } },
    },
  ],
  edges: [
    {
      id: 'edge-start-end',
      source: 'node_start',
      sourceHandle: 'request',
      target: 'node_end',
      targetHandle: 'result',
    },
  ],
};

const flowDoc = {
  id: 'a0000003',
  name: '测试流程',
  type: 'workflow-flow',
  attrs: { flowName: '测试流程' },
  nodes: [
    { id: 'node-start', type: 'start', x: 80, y: 120, properties: { nodeName: '开始' } },
    { id: 'node-end', type: 'end', x: 320, y: 120, properties: { nodeName: '结束' } },
  ],
  edges: [
    {
      id: 'edge-start-end',
      startNodeId: 'node-start',
      endNodeId: 'node-end',
      type: 'customLine',
      properties: {},
    },
  ],
};

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
