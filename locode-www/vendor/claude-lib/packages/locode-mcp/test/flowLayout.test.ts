import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeMultiApplicationRuntime } from '../src/multiApplicationRuntime.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from '../src/flowDraft.js';
import { LOCODE_FLOW_LAYOUT_TOOL_NAME, LOCODE_TOOLS } from '../src/toolDefinitions.js';
import { createStageRecord, MemoryStageRepository } from '../src/stageRepository.js';
import {
  inspectWorkflowLayout,
  type WorkflowLayoutQuality,
} from '@shenbi/workflow-layout/geometry';
import { isRecord } from '../src/utils.js';
import { inspectWorkflowLayout as inspectPortable } from '../../../../../skills/locode-flow/scripts/workflow-layout.mjs';
import { workflowLayoutCases } from '../../../../../packages/locode-skills/test/workflow-layout-fixtures.mjs';

for (const fixture of workflowLayoutCases) {
  test(`portable and MCP geometry agree: ${fixture.name}`, () => {
    assert.deepEqual(inspectWorkflowLayout(fixture.document), inspectPortable(fixture.document));
  });
}

const port = (side: string) => ({ side, offset: 0.5, mode: 'auto' });
const route = (from: number, to: number) => ({
  version: 1,
  mode: 'auto',
  sourcePort: port('bottom'),
  targetPort: port('top'),
  points: [
    { x: 116, y: from },
    { x: 116, y: to },
  ],
});
const document = () => ({
  id: 'flow1',
  name: '布局回归',
  type: 'workflow-flow' as const,
  attrs: { moduleId: 'business', flowDesc: '保留描述' },
  nodes: [
    { id: 'start', type: 'start', x: 100, y: 0, properties: {} },
    {
      id: 'work',
      type: 'auto',
      x: 48,
      y: 100,
      properties: { optType: 'S', optParam: 'return true' },
    },
    { id: 'end', type: 'end', x: 100, y: 240, properties: {} },
  ],
  edges: [
    { id: 'a', startNodeId: 'start', endNodeId: 'work', properties: {}, layout: route(32, 100) },
    { id: 'b', startNodeId: 'work', endNodeId: 'end', properties: {}, layout: route(158, 240) },
  ],
  layout: { version: 1, direction: 'vertical', engineVersion: 'fixture' },
});
const service = () =>
  new LocodeArtifactService({ applicationId: '__validation__', baseUrl: 'https://locode.example' });

test('flow_layout is exposed and external/embedded calls return the same complete pure transformation', async () => {
  assert.ok(LOCODE_TOOLS.some((tool) => tool.name === 'flow_layout'));
  let networkCalls = 0;
  const runtime = new LocodeMultiApplicationRuntime({
    fetchImpl: async () => {
      networkCalls++;
      throw new Error('Unexpected backend access');
    },
  });
  const input = {
    document: { ...document(), variables: [{ name: 'business', token: 'caller-owned-data' }] },
    direction: 'vertical',
  };
  const before = JSON.stringify(input);
  const external = (await runtime.executeTool('flow_layout', input)) as {
    document: typeof input.document;
    quality: WorkflowLayoutQuality;
    version: string;
  };
  const tool = createLocodeArtifactRuntimeTools(service()).find(
    (entry) => entry.name === LOCODE_FLOW_LAYOUT_TOOL_NAME,
  )!;
  assert.deepEqual(tool.effects, { workspace: 'none', external: 'none' });
  const execution = tool.execute(input, {
    services: {
      sessionId: 'layout',
      currentDirectory: '/workspace',
      permissionChannel: { request: async () => ({ behavior: 'allow' }) },
    },
  } as never);
  let state = await execution.next();
  while (!state.done) state = await execution.next();
  const embedded = JSON.parse(state.value.content);
  assert.deepEqual(embedded, external);
  assert.equal(external.document.variables[0].token, 'caller-owned-data');
  assert.deepEqual(external.document.attrs, input.document.attrs);
  assert.equal(JSON.stringify(input), before);
  assert.equal(networkCalls, 0);
  assert.equal(external.quality.nodeOverlaps, 0);
  assert.equal(external.quality.edgeNodeHits, 0);
  assert.deepEqual(
    external.quality.issues.filter((issue) => issue.severity === 'error'),
    [],
  );
});

test('new flow validation rejects overlapping nodes and missing paths instead of trusting layout hints', () => {
  const good = document();
  assert.equal(service().validateArtifacts([{ fileType: 'flow', content: good }]).ok, true);
  const invalid = document();
  invalid.nodes[1]!.x = 100;
  invalid.nodes[1]!.y = 10;
  const overlap = service().validateArtifacts([{ fileType: 'flow', content: invalid }]);
  assert.ok(
    overlap.issues.some(
      (issue) => issue.code === 'FLOW_LAYOUT_NODE_OVERLAP' && issue.severity === 'error',
    ),
  );
  const missing = { ...good, edges: good.edges.map((edge) => ({ ...edge, layout: undefined })) };
  assert.ok(
    service()
      .validateArtifacts([{ fileType: 'flow', content: missing }])
      .issues.some(
        (issue) => issue.code === 'FLOW_LAYOUT_UNROUTED_EDGE' && issue.severity === 'error',
      ),
  );
});

test('context validation and staging gate new geometry but preserve existing drawings as warnings', async () => {
  const invalid = document();
  invalid.nodes[1]!.x = 100;
  invalid.nodes[1]!.y = 10;
  const before = JSON.stringify(invalid);
  for (const existing of [false, true]) {
    let writes = 0;
    const host = new LocodeArtifactService({
      applicationId: 'app1',
      baseUrl: 'https://locode.example',
      fetchImpl: async (url, init) => {
        if (init?.method && init.method !== 'GET') writes++;
        const path = new URL(String(url)).pathname;
        const file = {
          id: 'workspace-file',
          remoteId: 'flow1',
          type: 'file',
          fileType: 'flow',
          name: '布局回归',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        };
        const data = path.endsWith('/snapshot')
          ? {
              mode: 'v2',
              revision: '1',
              fileTree: {
                version: 1,
                applicationId: 'app1',
                updatedAt: 1,
                nodes: existing ? [file] : [],
                tombstones: [],
              },
            }
          : path.endsWith('/app/info/app1')
            ? { applicationId: 'app1', topUnit: 'tenant' }
            : [];
        return new Response(JSON.stringify({ code: 0, data }), {
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    const artifacts = [{ fileType: 'flow' as const, fileId: 'flow1', content: invalid }];
    const validation = await host.validateArtifactsWithContext(artifacts);
    assert.equal(validation.ok, existing, JSON.stringify(validation));
    const staged = await host.stageArtifacts(artifacts);
    assert.equal(staged.ok, existing, JSON.stringify(staged));
    assert.equal(Boolean(staged.stageId), existing);
    assert.equal(
      staged.issues.find((issue) => issue.code === 'FLOW_LAYOUT_NODE_OVERLAP')?.severity,
      existing ? 'warning' : 'error',
    );
    assert.equal(writes, 0);
  }
  assert.equal(JSON.stringify(invalid), before);
});

test('backend transition layout and legacy ports survive ID remapping without carrying old IDs', () => {
  const source = document();
  const explicit = {
    ...source,
    nodes: source.nodes.map((node) => ({
      ...node,
      ports:
        node.id === 'start'
          ? [{ id: 'legacy-port', kind: 'source', side: 'right', offset: 0.4, mode: 'manual' }]
          : undefined,
    })),
  };
  const backend = flowDocumentToBackendFormat(explicit);
  const transitions = backend.transList as Array<Record<string, unknown>>;
  transitions[0]!.transId = 'published-edge';
  assert.doesNotMatch(
    JSON.stringify(transitions[0]!.editorLayout),
    /"(?:id|sourceHandle|targetHandle)"/,
  );
  const result = backendFormatToFlowDocument(backend, source.id, source.name);
  const edge = result.edges[0];
  const node = result.nodes[0];
  assert.ok(isRecord(edge));
  assert.ok(isRecord(node) && Array.isArray(node.ports));
  const legacyPort: unknown = node.ports[0];
  assert.ok(isRecord(legacyPort));
  assert.deepEqual(result.layout, source.layout);
  assert.deepEqual(edge.layout, source.edges[0]!.layout);
  assert.equal(edge.sourceHandle, 'source:published-edge');
  assert.equal(legacyPort.id, 'legacy-port');
  assert.deepEqual(result.attrs?.flowDesc, source.attrs.flowDesc);
});

test('layout draft roundtrip preserves groups, stage membership and workflow declarations', () => {
  const source = {
    ...document(),
    nodes: document().nodes.map((node) => ({
      ...node,
      properties: { ...node.properties, groupId: 'review-group', stageCode: 'review-stage' },
    })),
    groups: [
      {
        id: 'review-group',
        name: '审核',
        entryNodeId: 'start',
        exits: [{ id: 'done', nodeId: 'end' }],
        x: 10,
        y: 0,
        width: 240,
        height: 340,
      },
    ],
    stages: [{ stageCode: 'review-stage', stageName: '审批阶段', stageOrder: 1 }],
    variables: [{ variableName: 'result', defaultValue: 'pending' }],
    roles: [{ roleCode: 'reviewer', roleName: '审批员' }],
    organizes: [{ unitCode: 'department', unitName: '业务部门' }],
  };
  const before = JSON.stringify(source);
  const backend = flowDocumentToBackendFormat(source);
  const result = backendFormatToFlowDocument(backend, source.id, source.name);
  for (const key of ['groups', 'stages', 'variables', 'roles', 'organizes'] as const) {
    assert.deepEqual(backend[key], source[key]);
    assert.deepEqual(result[key], source[key]);
  }
  const node = result.nodes[1];
  const edge = result.edges[0];
  assert.ok(isRecord(node) && isRecord(node.properties));
  assert.ok(isRecord(edge));
  assert.equal(node.properties.groupId, 'review-group');
  assert.equal(node.properties.stageCode, 'review-stage');
  assert.deepEqual(edge.layout, source.edges[0]!.layout);
  assert.equal(JSON.stringify(source), before);
});

test('frozen create payload is geometrically checked while completed receipt replay stays idempotent', async () => {
  const valid = document();
  const invalid = document();
  invalid.edges[0]!.layout.points = [
    { x: 116, y: 32 },
    { x: 116, y: 280 },
  ];
  assert.ok(inspectWorkflowLayout(invalid as never).edgeNodeHits > 0);
  const repository = new MemoryStageRepository();
  const record = createStageRecord({
    id: 'frozen-layout',
    kind: 'artifact',
    applicationId: 'app1',
    payload: [
      {
        input: { fileType: 'flow', content: valid },
        fileId: 'flow1',
        moduleId: 'business',
        operation: 'create',
      },
    ],
  });
  record.preparedRequest = {
    operations: [
      {
        kind: 'upsert',
        fileType: 'flow',
        draft: { flowCode: 'flow1', flowJsonDesc: flowDocumentToBackendFormat(invalid) },
      },
    ],
  };
  await repository.put(record);
  let writes = 0;
  const host = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    stageRepository: repository,
    fetchImpl: async (_url, init) => {
      if (init?.method && init.method !== 'GET') writes++;
      return new Response(
        JSON.stringify({ code: 0, data: { applicationId: 'app1', topUnit: 'tenant' } }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  await assert.rejects(() => host.commitStage(record.id), /FLOW_LAYOUT_EDGE_NODE_HIT/);
  assert.equal(writes, 0);
  record.state = 'completed';
  record.result = { stageId: record.id, committed: [] };
  await repository.update(record);
  assert.equal((await host.commitStage(record.id)).replayed, true);
  assert.equal(writes, 0);
});
