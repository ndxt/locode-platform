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
  type WorkflowLayoutDocument,
  type WorkflowLayoutPort,
  type WorkflowLayoutQuality,
} from '@shenbi/workflow-layout/geometry';
import type { WorkflowLayoutOptions, WorkflowLayoutResult } from '@shenbi/workflow-layout';
import { isRecord } from '../src/utils.js';
import { inspectWorkflowLayout as inspectPortable } from '../../../../../skills/locode-flow/scripts/workflow-layout.mjs';
import { workflowLayoutCases } from '../../../../../packages/locode-skills/test/workflow-layout-fixtures.mjs';

for (const fixture of workflowLayoutCases) {
  test(`portable and MCP geometry agree: ${fixture.name}`, () => {
    assert.deepEqual(inspectWorkflowLayout(fixture.document), inspectPortable(fixture.document));
  });
  if (fixture.codes.includes('FLOW_LAYOUT_EDGE_NODE_HIT')) {
    test(`new draft validation rejects node penetration: ${fixture.name}`, () => {
      const validation = service().validateArtifacts([
        { fileType: 'flow', content: fixture.document },
      ]);
      assert.ok(
        validation.issues.some(
          (issue) => issue.code === 'FLOW_LAYOUT_EDGE_NODE_HIT' && issue.severity === 'error',
        ),
      );
    });
  }
  if (fixture.codes.includes('FLOW_LAYOUT_INVALID_ELEMENT_METADATA')) {
    test(`MCP rejects invalid ownership: ${fixture.name}`, async () => {
      const validation = service().validateArtifacts([
        { fileType: 'flow', content: fixture.document },
      ]);
      assert.ok(
        validation.issues.some(
          (issue) =>
            issue.code === 'FLOW_LAYOUT_INVALID_ELEMENT_METADATA' && issue.severity === 'error',
        ),
      );
      const runtime = new LocodeMultiApplicationRuntime({
        fetchImpl: async () => {
          throw new Error('Invalid ownership must not access the backend');
        },
      });
      await assert.rejects(() =>
        runtime.executeTool('flow_layout', { document: fixture.document }),
      );
    });
  }
}

const port = (side: WorkflowLayoutPort['side']) => ({ side, offset: 0.5, mode: 'auto' as const });
const route = (from: number, to: number) => ({
  version: 1 as const,
  mode: 'auto' as const,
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
  layout: { version: 1 as const, direction: 'vertical' as const, engineVersion: 'fixture' },
});
const service = () =>
  new LocodeArtifactService({ applicationId: '__validation__', baseUrl: 'https://locode.example' });

async function executeLayoutPair<T extends WorkflowLayoutDocument>(
  input: { document: T } & WorkflowLayoutOptions,
): Promise<WorkflowLayoutResult<T>> {
  const before = JSON.stringify(input);
  const runtime = new LocodeMultiApplicationRuntime({
    fetchImpl: async () => {
      throw new Error('Layout preview must not access project data');
    },
  });
  const external = (await runtime.executeTool('flow_layout', input)) as WorkflowLayoutResult<T>;
  const tool = createLocodeArtifactRuntimeTools(service()).find(
    (entry) => entry.name === LOCODE_FLOW_LAYOUT_TOOL_NAME,
  )!;
  const execution = tool.execute(input, {
    services: {
      sessionId: 'protected-layout',
      currentDirectory: '/workspace',
      permissionChannel: { request: async () => ({ behavior: 'allow' }) },
    },
  } as never);
  let state = await execution.next();
  while (!state.done) state = await execution.next();
  assert.deepEqual(JSON.parse(state.value.content), external);
  assert.equal(JSON.stringify(input), before);
  return external;
}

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

test('default optimization protects legacy ownership and returns the same external/embedded candidate contract', async () => {
  const source = document();
  const result = await executeLayoutPair({ document: source });
  assert.equal(result.status, 'unchanged');
  assert.deepEqual(result.document, source);
  assert.deepEqual(result.changes.nodeIds, []);
  assert.ok(result.protection.some((entry) => entry.kind === 'node' && entry.id === 'work'));
  assert.ok(Number.isFinite(result.metrics.before.score));
  assert.ok(Number.isFinite(result.metrics.after.score));
  assert.equal(
    result.document.nodes.some((node) => 'layout' in node),
    false,
  );
});

test('new topology explicitly requests full rearrangement and reports changes without writes', async () => {
  const source = {
    ...document(),
    nodes: document().nodes.map((node) => ({ ...node, x: 0, y: 0 })),
    edges: document().edges.map((edge) => ({ ...edge, layout: undefined })),
  };
  const result = await executeLayoutPair({
    document: source,
    operation: 'rearrange',
    scope: { type: 'all' },
  });
  assert.equal(result.status, 'candidate');
  assert.ok(result.changes.nodeIds.length > 0);
  assert.deepEqual(
    result.quality.issues.filter((issue) => issue.severity === 'error'),
    [],
  );
  assert.deepEqual(result.document.attrs, { ...source.attrs, layoutDirection: 'vertical' });
  assert.deepEqual(
    result.document.edges.map((edge) => edge.id),
    source.edges.map((edge) => edge.id),
  );
});

test('selection keeps outside elements and fixed nodes unchanged even when manual routes reset', async () => {
  const source = {
    ...document(),
    viewport: { x: 19, y: 23, zoom: 0.7 },
    nodes: document().nodes.map((node) => ({
      ...node,
      layout: { version: 1 as const, mode: 'auto' as const, fixed: node.id === 'work' },
    })),
  };
  const result = await executeLayoutPair({
    document: source,
    operation: 'rearrange',
    scope: { type: 'selection', nodeIds: ['work'] },
    manualRoutes: 'reset',
  });
  assert.deepEqual(result.document.nodes, source.nodes);
  assert.deepEqual(result.document.viewport, source.viewport);
  assert.deepEqual(
    result.document.edges.map((edge) => edge.layout),
    source.edges.map((edge) => edge.layout),
  );
  assert.deepEqual(
    result.document.edges.map((edge) => [
      edge.id,
      edge.startNodeId,
      edge.endNodeId,
      edge.properties,
    ]),
    source.edges.map((edge) => [edge.id, edge.startNodeId, edge.endNodeId, edge.properties]),
  );
  assert.ok(result.protection.some((entry) => entry.id === 'work' && entry.kind === 'node'));
});

test('route operation keeps all positions and preserves manually drawn edges by default', async () => {
  const source = {
    ...document(),
    edges: document().edges.map((edge) => ({
      ...edge,
      layout: { ...edge.layout, mode: 'manual' as const },
    })),
  };
  const result = await executeLayoutPair({ document: source, operation: 'route' });
  assert.deepEqual(result.document.nodes, source.nodes);
  assert.deepEqual(result.document.edges, source.edges);
  assert.deepEqual(result.changes.nodeIds, []);
});

test('group and stage selections keep fixed containers and their contents protected on both runtimes', async () => {
  const fixed = { version: 1 as const, mode: 'auto' as const, fixed: true };
  const source = {
    ...document(),
    nodes: document().nodes.map((node) => ({
      ...node,
      properties: { ...node.properties, groupId: 'group-1', stageCode: 'stage-1' },
      layout: { version: 1 as const, mode: 'auto' as const },
    })),
    groups: [{ id: 'group-1', x: 0, y: -80, width: 300, height: 450, layout: fixed }],
    stages: [
      {
        stageCode: 'stage-1',
        laneX: -20,
        laneY: -100,
        laneWidth: 340,
        laneHeight: 490,
        layout: fixed,
      },
    ],
  };
  for (const scope of [
    { type: 'selection' as const, groupIds: ['group-1'] },
    { type: 'selection' as const, stageIds: ['stage-1'] },
  ]) {
    const result = await executeLayoutPair({ document: source, operation: 'rearrange', scope });
    assert.deepEqual(result.document.nodes, source.nodes);
    assert.deepEqual(result.document.groups, source.groups);
    assert.deepEqual(result.document.stages, source.stages);
    assert.deepEqual(result.changes.nodeIds, []);
    assert.ok(result.protection.some((entry) => entry.kind === 'group' && entry.id === 'group-1'));
    assert.ok(result.protection.some((entry) => entry.kind === 'stage' && entry.id === 'stage-1'));
  }
});

test('invalid, empty or direction-changing selections do not fall back to full rearrangement', async () => {
  for (const options of [
    { scope: { type: 'selection' as const, nodeIds: ['missing'] } },
    { scope: { type: 'selection' as const } },
    { scope: { type: 'selection' as const, nodeIds: ['work'] }, direction: 'horizontal' as const },
  ]) {
    const source = document();
    const result = await executeLayoutPair({
      document: source,
      operation: 'rearrange',
      ...options,
    });
    assert.equal(result.status, options.scope.nodeIds?.length ? 'blocked' : 'unchanged');
    assert.deepEqual(result.document, source);
    assert.deepEqual(result.changes.nodeIds, []);
    assert.ok(result.quality.issues.length > 0);
  }
});

test('tool schema rejects malformed ownership and unknown operations before treating nodes as automatic', async () => {
  const runtime = new LocodeMultiApplicationRuntime({
    fetchImpl: async () => {
      throw new Error('Invalid layout input must not access the backend');
    },
  });
  for (const input of [
    { document: document(), operation: 'replace-everything' },
    {
      document: {
        ...document(),
        nodes: document().nodes.map((node) => ({ ...node, layout: { mode: 'auto' } })),
      },
    },
    {
      document: {
        ...document(),
        groups: [{ id: 'g', layout: { version: 1, mode: 'auto', fixed: 'false' } }],
      },
    },
  ]) {
    await assert.rejects(() => runtime.executeTool('flow_layout', input));
  }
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
      projectGeneration: '7',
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
              generation: '7',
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
            ? { generation: '7', applicationId: 'app1', topUnit: 'tenant' }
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

test('backend transition layout and custom ports survive ID remapping without fabricating handles', () => {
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
  assert.equal(Object.hasOwn(edge, 'sourceHandle'), false);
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

test('element ownership is stored on its backend record without IDs and survives independent readback', () => {
  const elementLayout = { version: 1, mode: 'manual', fixed: true };
  const source = {
    ...document(),
    nodes: document().nodes.map((node) =>
      node.id === 'work' ? { ...node, layout: elementLayout } : node,
    ),
    groups: [{ id: 'group-1', name: '分组', layout: elementLayout }],
    stages: [{ stageCode: 'stage-1', stageName: '阶段', layout: elementLayout }],
  };
  const backend = flowDocumentToBackendFormat(source);
  const nodes = backend.nodeList as Array<Record<string, unknown>>;
  const groups = backend.groups as Array<Record<string, unknown>>;
  const stages = backend.stages as Array<Record<string, unknown>>;
  for (const record of [nodes[1]!, groups[0]!, stages[0]!]) {
    assert.deepEqual(record.editorLayout, elementLayout);
    assert.equal('layout' in record, false);
    assert.doesNotMatch(JSON.stringify(record.editorLayout), /"(?:id|nodeId|groupId|stageCode)"/);
  }
  nodes[1]!.nodeId = 'remapped-node';
  groups[0]!.id = 'remapped-group';
  stages[0]!.stageCode = 'remapped-stage';
  const result = backendFormatToFlowDocument(backend, source.id, source.name);
  const returnedNodes = result.nodes as Array<Record<string, unknown>>;
  const returnedGroups = result.groups as Array<Record<string, unknown>>;
  const returnedStages = result.stages as Array<Record<string, unknown>>;
  assert.equal(returnedNodes[1]!.id, 'remapped-node');
  for (const record of [returnedNodes[1]!, returnedGroups[0]!, returnedStages[0]!]) {
    assert.deepEqual(record.layout, elementLayout);
    assert.equal('editorLayout' in record, false);
  }
  assert.equal('layout' in returnedNodes[0]!, false);
  assert.equal('editorLayout' in nodes[0]!, false);
});

test('pinning one legacy node preserves all collections without root layout metadata', () => {
  const source = {
    ...document(),
    layout: undefined,
    nodes: document().nodes.map((node) =>
      node.id === 'work' ? { ...node, layout: { version: 1, mode: 'manual', fixed: true } } : node,
    ),
    edges: document().edges.map((edge) => ({ ...edge, layout: undefined })),
    groups: [{ id: 'group-1', name: '分组' }],
    stages: [{ stageCode: 'stage-1', stageName: '阶段' }],
    variables: [{ variableName: 'result', defaultValue: 'pending' }],
    roles: [{ roleCode: 'reviewer' }],
    organizes: [{ unitCode: 'department' }],
  };
  const backend = flowDocumentToBackendFormat(source);
  assert.equal('editorLayout' in backend, false);
  const result = backendFormatToFlowDocument(backend, source.id, source.name);
  for (const key of ['groups', 'stages', 'variables', 'roles', 'organizes'] as const) {
    assert.deepEqual(backend[key], source[key]);
    assert.deepEqual(result[key], source[key]);
  }
  const restored = result.nodes[1];
  assert.ok(isRecord(restored));
  assert.deepEqual(restored.layout, { version: 1, mode: 'manual', fixed: true });
  assert.equal('layout' in result, false);
});

test('legacy container layout remains readable without materializing missing ownership', () => {
  const backend = flowDocumentToBackendFormat(document());
  backend.groups = [{ id: 'group-1', layout: { version: 1, mode: 'auto', fixed: false } }];
  backend.stages = [{ stageCode: 'stage-1' }];
  const result = backendFormatToFlowDocument(backend, 'flow1', '布局回归');
  assert.deepEqual(result.groups, backend.groups);
  assert.deepEqual(result.stages, backend.stages);
  const rewritten = flowDocumentToBackendFormat(result);
  assert.deepEqual(rewritten.groups, [
    { id: 'group-1', editorLayout: { version: 1, mode: 'auto', fixed: false } },
  ]);
  assert.deepEqual(rewritten.stages, backend.stages);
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
    expectedGeneration: '7',
    operations: [
      {
        kind: 'upsert',
        fileType: 'flow',
        draft: {
          flowCode: 'flow1',
          flowName: invalid.name,
          moduleId: 'business',
          flowJsonDesc: flowDocumentToBackendFormat(invalid),
        },
      },
    ],
  };
  await repository.put(record);
  let writes = 0;
  const host = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    stageRepository: repository,
    fetchImpl: async (_url, init) => {
      if (init?.method && init.method !== 'GET') writes++;
      return new Response(
        JSON.stringify({
          code: 0,
          data: { generation: '7', applicationId: 'app1', topUnit: 'tenant' },
        }),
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
