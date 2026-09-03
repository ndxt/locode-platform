import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME,
  LOCODE_APPLICATION_MAP_GET_TOOL_NAME,
  LOCODE_APPLICATION_MAP_STAGE_TOOL_NAME,
  LOCODE_APPLICATION_MAP_VALIDATE_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_BEGIN_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_CONTROL_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_GET_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LocodeArtifactService,
  executeLocodeArtifactTool,
} from '../src/index.js';

function graph(title = '示例应用') {
  return {
    id: 'app1_application_map',
    applicationId: 'app1',
    name: '示例应用 · 应用地图',
    layoutDirection: 'horizontal' as const,
    viewport: { x: 0, y: 0, zoom: 1 },
    showApiNodes: false,
    nodes: [
      {
        id: 'application',
        kind: 'application' as const,
        title,
        position: { x: 0, y: 0 },
        spec: {
          summaryMarkdown: '',
          implementationMarkdown: '',
          fields: [],
          acceptanceCriteria: [],
        },
        observed: {
          fingerprint: 'fingerprint',
          scannedAt: '2026-08-10T00:00:00.000Z',
          metadata: { accessToken: 'must-not-leak', safe: 'visible' },
        },
        syncStatus: 'in-sync' as const,
      },
      {
        id: 'planned-page',
        kind: 'page' as const,
        title: '规划页面',
        position: { x: 300, y: 0 },
        spec: {
          summaryMarkdown: '规划中的页面',
          implementationMarkdown: '',
          fields: [],
          acceptanceCriteria: [],
        },
        syncStatus: 'planned' as const,
      },
      {
        id: 'save-api',
        kind: 'api' as const,
        title: '保存接口',
        position: { x: 600, y: 0 },
        spec: {
          summaryMarkdown: '',
          implementationMarkdown: '',
          fields: [],
          acceptanceCriteria: [],
          api: { method: 'POST', path: '/save' },
        },
        syncStatus: 'planned' as const,
      },
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'application',
        target: 'planned-page',
        relation: 'contains' as const,
        origin: 'manual' as const,
      },
      {
        id: 'edge-api',
        source: 'planned-page',
        target: 'save-api',
        relation: 'calls' as const,
        origin: 'manual' as const,
      },
    ],
    ignoredSourceKeys: [],
    diagnostics: [],
    unlinkedResources: [],
  };
}

function graphV2(featureTitle = '查询数据') {
  return {
    id: 'app1_application_map',
    applicationId: 'app1',
    name: '示例应用 · 应用地图',
    layoutDirection: 'horizontal' as const,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'application',
        kind: 'application' as const,
        title: '示例应用',
        descriptionMarkdown: '',
        position: { x: 0, y: 0 },
        syncStatus: 'in-sync' as const,
      },
      {
        id: 'list-page',
        kind: 'surface' as const,
        surfaceKind: 'page' as const,
        title: '考勤申请列表',
        descriptionMarkdown: '',
        position: { x: 320, y: 0 },
        features: [
          {
            id: 'query-feature',
            title: featureTitle,
            descriptionMarkdown:
              '点击查询后调用考勤申请查询接口，传入查询条件，返回记录并由数据列表展示。',
            origin: 'scan' as const,
            binding: {
              type: 'action' as const,
              refId: 'query-button:onClick',
              sourceKey: 'page:list:query-button:onClick',
            },
            observed: {
              fingerprint: 'query-feature-v1',
              scannedAt: '2026-09-02T00:00:00.000Z',
              evidence: [
                {
                  id: 'query-trigger',
                  role: 'trigger' as const,
                  sourceKey: 'page:list:query-button:onClick',
                },
                {
                  id: 'query-api-call',
                  role: 'api' as const,
                  sourceKey: 'api:attendance-query',
                  refId: 'attendance-query-api',
                },
              ],
            },
            syncStatus: 'in-sync' as const,
          },
        ],
        syncStatus: 'in-sync' as const,
      },
    ],
    edges: [
      {
        id: 'application-list',
        source: 'application',
        target: 'list-page',
        relation: 'contains' as const,
        origin: 'scan' as const,
      },
    ],
    implementationResources: [
      {
        id: 'attendance-query-api',
        kind: 'api' as const,
        title: '考勤申请查询接口',
        binding: {
          type: 'file' as const,
          refId: 'attendance-query.api.json',
          sourceKey: 'file:attendance-query.api.json',
        },
        contract: { method: 'GET', path: '/attendance/applications' },
        syncStatus: 'in-sync' as const,
      },
    ],
    ignoredSourceKeys: [],
    diagnostics: [],
    unlinkedResources: [],
  };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('application map MCP tools enforce stage/commit boundaries, replay, soft baseline warnings and output sanitizing', async () => {
  let state = {
    schemaVersion: 1 as const,
    revision: 3,
    draft: graph(),
    baseline: {
      version: 1,
      confirmedAt: '2026-08-10T00:00:00.000Z',
      confirmedBy: 'tester',
      graph: graph(),
    },
  };
  let putCount = 0;
  const statusPayloads: unknown[] = [];
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/api',
    authToken: 'session-token',
    mcpStatusUrl: 'https://agent.example/status',
    mcpStatusScope: 'scope-1',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      if (parsed.hostname === 'agent.example') {
        statusPayloads.push(JSON.parse(String(init?.body)) as unknown);
        return jsonResponse({ ok: true });
      }
      if (parsed.pathname.endsWith('/app/module/applicationMap/app1')) {
        if ((init?.method ?? 'GET') === 'PUT') {
          putCount += 1;
          const body = JSON.parse(String(init?.body)) as {
            expectedRevision: number;
            draft: ReturnType<typeof graph>;
          };
          assert.equal(body.expectedRevision, state.revision);
          state = { ...state, revision: state.revision + 1, draft: body.draft };
        }
        return jsonResponse({ code: 0, data: state });
      }
      throw new Error(`Unexpected request: ${parsed.pathname}`);
    },
  });

  const toolNames = LOCODE_ARTIFACT_TOOLS.map((tool) => tool.name);
  assert.equal(toolNames.includes('application_map_get'), true);
  assert.equal(toolNames.includes('application_map_validate'), true);
  assert.equal(toolNames.includes('application_map_stage'), true);
  assert.equal(toolNames.includes('application_map_commit'), true);

  const read = (await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_GET_TOOL_NAME, {
    nodeIds: ['application'],
    depth: 0,
    includeBaseline: true,
  })) as Record<string, unknown>;
  assert.equal((read.summary as Record<string, unknown>).revision, 3);
  const readDraft = read.draft as ReturnType<typeof graph>;
  assert.equal(readDraft.nodes.length, 1);
  assert.equal('accessToken' in (readDraft.nodes[0]!.observed!.metadata ?? {}), false);

  const folded = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_GET_TOOL_NAME,
    {},
  )) as { draft: ReturnType<typeof graph> };
  assert.equal(
    folded.draft.nodes.some((node) => node.kind === 'api'),
    false,
  );
  const expanded = (await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_GET_TOOL_NAME, {
    includeApiNodes: true,
  })) as { draft: ReturnType<typeof graph> };
  assert.equal(
    expanded.draft.nodes.some((node) => node.kind === 'api'),
    true,
  );

  const proposal = graph('已调整应用');
  const validation = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_VALIDATE_TOOL_NAME,
    { schemaVersion: 1, expectedRevision: 3, draft: proposal },
  )) as { ok: boolean; issues: Array<{ code: string; severity: string }> };
  assert.equal(validation.ok, true);
  assert.equal(
    validation.issues.some(
      (issue) => issue.code === 'MAP_BASELINE_DEVIATION' && issue.severity === 'warning',
    ),
    true,
  );

  const staged = (await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_STAGE_TOOL_NAME, {
    schemaVersion: 1,
    expectedRevision: 3,
    draft: proposal,
  })) as { stageId: string };
  assert.ok(staged.stageId);
  assert.equal(putCount, 0, 'stage must not write the map');

  const committed = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME,
    { stageId: staged.stageId },
  )) as { replayed: boolean; state: { revision: number } };
  assert.equal(committed.replayed, false);
  assert.equal(committed.state.revision, 4);
  assert.equal(putCount, 1);
  assert.equal(
    statusPayloads.some(
      (payload) =>
        (payload as { workspaceChange?: { reason?: string } }).workspaceChange?.reason ===
        'application-map-updated',
    ),
    true,
  );

  const replay = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME,
    { stageId: staged.stageId },
  )) as { replayed: boolean };
  assert.equal(replay.replayed, true);
  assert.equal(putCount, 1, 'replay must not write again');
});

test('application map MCP commit rejects a stage after the server revision changes', async () => {
  let state = { schemaVersion: 1 as const, revision: 1, draft: graph() };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/api',
    authToken: 'session-token',
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/app/module/applicationMap/app1')) {
        return jsonResponse({ code: 0, data: state });
      }
      throw new Error(`Unexpected request: ${parsed.pathname}`);
    },
  });
  const staged = (await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_STAGE_TOOL_NAME, {
    schemaVersion: 1,
    expectedRevision: 1,
    draft: graph('提案'),
  })) as { stageId: string };
  state = { ...state, revision: 2 };
  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME, {
        stageId: staged.stageId,
      }),
    /APPLICATION_MAP_STAGE_STALE/,
  );
});

test('application map MCP v2 filters feature context and reports feature/resource diffs', async () => {
  let state = { schemaVersion: 2 as const, revision: 7, draft: graphV2() };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/api',
    authToken: 'session-token',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      if (!parsed.pathname.endsWith('/app/module/applicationMap/app1')) {
        throw new Error(`Unexpected request: ${parsed.pathname}`);
      }
      if ((init?.method ?? 'GET') === 'PUT') {
        const body = JSON.parse(String(init?.body)) as {
          expectedRevision: number;
          schemaVersion: number;
          draft: ReturnType<typeof graphV2>;
        };
        assert.equal(body.schemaVersion, 2);
        state = { schemaVersion: 2, revision: state.revision + 1, draft: body.draft };
      }
      return jsonResponse({ code: 0, data: state });
    },
  });

  const focused = (await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_GET_TOOL_NAME, {
    featureIds: ['query-feature'],
  })) as {
    summary: Record<string, number>;
    draft: ReturnType<typeof graphV2>;
    projection: { kind: string; stageable: boolean };
  };
  assert.equal(focused.summary.schemaVersion, 2);
  assert.equal(focused.summary.featureCount, 1);
  assert.equal(focused.summary.implementationResourceCount, 1);
  assert.deepEqual(
    focused.draft.implementationResources.map((item) => item.id),
    ['attendance-query-api'],
  );
  assert.deepEqual(focused.projection, { kind: 'focused', stageable: false });

  const full = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_GET_TOOL_NAME,
    {},
  )) as {
    draft: ReturnType<typeof graphV2>;
    projection: { kind: string; stageable: boolean };
  };
  assert.deepEqual(full.projection, { kind: 'full', stageable: true });
  assert.deepEqual(
    full.draft.implementationResources.map((item) => item.id),
    ['attendance-query-api'],
  );

  const proposal = graphV2('检索考勤申请');
  const staged = (await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_STAGE_TOOL_NAME, {
    schemaVersion: 2,
    expectedRevision: 7,
    draft: proposal,
  })) as { stageId: string; draftDiff: { changedFeatureIds: string[] } };
  assert.deepEqual(staged.draftDiff.changedFeatureIds, ['query-feature']);
  const committed = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME,
    { stageId: staged.stageId },
  )) as { state: { schemaVersion: number; revision: number } };
  assert.equal(committed.state.schemaVersion, 2);
  assert.equal(committed.state.revision, 8);

  const mixed = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_VALIDATE_TOOL_NAME,
    { schemaVersion: 1, expectedRevision: 8, draft: graph() },
  )) as { ok: boolean; issues: Array<{ code: string }> };
  assert.equal(mixed.ok, false);
  assert.equal(
    mixed.issues.some((item) => item.code === 'MAP_SCHEMA_VERSION_MISMATCH'),
    true,
  );
});

test('progressive application map plan checkpoints one page at a time and stages without changing the formal revision', async () => {
  let state = { schemaVersion: 2 as const, revision: 12, draft: graphV2() };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/api',
    authToken: 'session-token',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/app/module/applicationMap/app1')) {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { draft: ReturnType<typeof graphV2> };
          state = { ...state, revision: state.revision + 1, draft: body.draft };
        }
        return jsonResponse({ code: 0, data: state });
      }
      throw new Error(`Unexpected request: ${parsed.pathname}`);
    },
  });

  const toolNames = LOCODE_ARTIFACT_TOOLS.map((tool) => tool.name);
  for (const name of [
    'application_map_plan_begin',
    'application_map_plan_get',
    'application_map_plan_apply_patch',
    'application_map_plan_control',
    'application_map_plan_stage',
  ]) {
    assert.equal(toolNames.includes(name), true, `${name} should be registered`);
  }

  const begun = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_BEGIN_TOOL_NAME,
    {
      mode: 'continue',
      scope: { rootNodeIds: ['list-page'] },
      requirementsSummary: '完善考勤申请列表及其查询接口。',
    },
  )) as { session: { planId: string; baseRevision: number; proposalRevision: number } };
  assert.equal(begun.session.baseRevision, 12);
  assert.equal(begun.session.proposalRevision, 0);

  const pagePatch = {
    patchId: 'plan-page-list-v1',
    expectedProposalRevision: 0,
    node: {
      id: 'list-page',
      pageType: 'list',
      features: [
        {
          id: 'query-feature',
          title: '查询考勤申请',
          descriptionMarkdown: '输入查询条件，调用接口并刷新考勤申请列表。',
          implementationResourceIds: ['attendance-query-api', 'planned-export-api'],
        },
      ],
    },
    implementationResources: [
      {
        id: 'planned-export-api',
        title: '导出考勤申请接口',
        descriptionMarkdown: '按当前条件导出。',
        contract: { method: 'GET', path: '/attendance/applications/export' },
      },
    ],
  };
  const patched = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
    {
      planId: begun.session.planId,
      patch: pagePatch,
    },
  )) as {
    session: {
      proposalRevision: number;
      proposal: ReturnType<typeof graphV2>;
      nodeStates: Record<string, { status: string }>;
    };
  };
  assert.equal(patched.session.proposalRevision, 1);
  assert.equal(patched.session.nodeStates['list-page']?.status, 'completed');
  const plannedResource = patched.session.proposal.implementationResources.find(
    (resource) => resource.id === 'planned-export-api',
  );
  assert.equal(plannedResource?.binding, undefined);
  const patchedFeature = patched.session.proposal.nodes
    .find((node) => node.id === 'list-page')
    ?.features?.find((feature) => feature.id === 'query-feature');
  assert.equal(patchedFeature?.binding?.sourceKey, 'page:list:query-button:onClick');
  assert.equal(patchedFeature?.observed?.fingerprint, 'query-feature-v1');

  const replayed = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
    {
      planId: begun.session.planId,
      patch: pagePatch,
    },
  )) as { session: { proposalRevision: number } };
  assert.equal(replayed.session.proposalRevision, 1, 'idempotent replay must not advance revision');

  await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_PLAN_CONTROL_TOOL_NAME, {
    planId: begun.session.planId,
    action: 'pause',
  });
  const paused = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_GET_TOOL_NAME,
    { planId: begun.session.planId },
  )) as { session: { status: string } };
  assert.equal(paused.session.status, 'paused');
  await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_PLAN_CONTROL_TOOL_NAME, {
    planId: begun.session.planId,
    action: 'resume',
  });

  const staged = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_STAGE_TOOL_NAME,
    { planId: begun.session.planId },
  )) as {
    session: { status: string; stageId?: string };
    stage: { ok: boolean; stageId?: string };
  };
  assert.equal(staged.stage.ok, true);
  assert.ok(staged.stage.stageId);
  assert.equal(staged.session.status, 'staged');
  assert.equal(staged.session.stageId, staged.stage.stageId);
  assert.equal(state.revision, 12, 'planning and staging must not write the formal map');

  await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME, {
    stageId: staged.stage.stageId,
  });
  assert.equal(state.revision, 13);
  const cleared = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_GET_TOOL_NAME,
    { planId: begun.session.planId },
  )) as { session?: unknown };
  assert.equal(cleared.session, undefined, 'a committed plan must not reappear after refresh');
});

test('document planning turns an empty v2 map into a non-empty staged canvas preview', async () => {
  const emptyDraft = graphV2();
  emptyDraft.nodes = [];
  emptyDraft.edges = [];
  emptyDraft.implementationResources = [];
  let state = { schemaVersion: 2 as const, revision: 0, draft: emptyDraft };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/api',
    authToken: 'session-token',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/app/module/applicationMap/app1')) {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { draft: ReturnType<typeof graphV2> };
          state = { ...state, revision: state.revision + 1, draft: body.draft };
        }
        return jsonResponse({ code: 0, data: state });
      }
      throw new Error(`Unexpected request: ${parsed.pathname}`);
    },
  });
  const skeleton = {
    ...emptyDraft,
    nodes: [
      {
        id: 'application',
        kind: 'application' as const,
        title: '待办事项跟踪管理系统',
        descriptionMarkdown: '',
        position: { x: 0, y: 0 },
        syncStatus: 'planned' as const,
      },
      {
        id: 'todo-list',
        kind: 'surface' as const,
        surfaceKind: 'page' as const,
        title: '待办事项列表',
        descriptionMarkdown: '',
        position: { x: 320, y: 0 },
        features: [],
        syncStatus: 'planned' as const,
      },
      {
        id: 'todo-detail',
        kind: 'surface' as const,
        surfaceKind: 'page' as const,
        title: '待办事项详情',
        descriptionMarkdown: '',
        position: { x: 640, y: 0 },
        features: [],
        syncStatus: 'planned' as const,
      },
    ],
    edges: [
      {
        id: 'application-list',
        source: 'application',
        target: 'todo-list',
        relation: 'contains' as const,
        origin: 'ai' as const,
        syncStatus: 'planned' as const,
      },
    ],
  };

  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_PLAN_BEGIN_TOOL_NAME, {
      mode: 'document',
      requirementsSummary: '不能把空计划当作成功方案。',
    }),
    /at least one surface or menu tree/,
  );

  const begun = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_BEGIN_TOOL_NAME,
    {
      mode: 'document',
      requirementsSummary: '从需求文档规划待办事项列表和详情。',
      initialProposal: skeleton,
    },
  )) as { session: { planId: string; activeNodeId?: string; proposalRevision: number } };
  assert.equal(begun.session.activeNodeId, 'todo-list');

  const first = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
    {
      planId: begun.session.planId,
      patch: {
        patchId: 'todo-list-patch',
        expectedProposalRevision: 0,
        node: {
          id: 'todo-list',
          pageType: 'list',
          features: [
            {
              id: 'query-todos',
              title: '查询待办事项',
              descriptionMarkdown: '输入筛选条件后查询数据，并由列表展示结果。',
            },
          ],
        },
      },
    },
  )) as { session: { activeNodeId?: string; proposalRevision: number } };
  assert.equal(first.session.activeNodeId, 'todo-detail');
  assert.equal(first.session.proposalRevision, 1);

  await executeLocodeArtifactTool(service, LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME, {
    planId: begun.session.planId,
    patch: {
      patchId: 'todo-detail-patch',
      expectedProposalRevision: 1,
      node: {
        id: 'todo-detail',
        pageType: 'detail',
        features: [
          {
            id: 'view-todo',
            title: '查看待办详情',
            descriptionMarkdown: '进入页面后加载待办事项，并由详情组件展示。',
          },
        ],
      },
    },
  });

  const staged = (await executeLocodeArtifactTool(
    service,
    LOCODE_APPLICATION_MAP_PLAN_STAGE_TOOL_NAME,
    { planId: begun.session.planId },
  )) as {
    session: { status: string; stageId?: string; proposal: ReturnType<typeof graphV2> };
    stage: { ok: boolean; stageId?: string };
  };
  assert.equal(staged.stage.ok, true);
  assert.equal(staged.session.status, 'staged');
  assert.ok(staged.session.stageId);
  assert.equal(staged.session.proposal.nodes.length, 3);
  assert.equal(
    staged.session.proposal.nodes
      .filter((node) => node.kind === 'surface')
      .flatMap((node) => node.features).length,
    2,
  );
  assert.equal(state.revision, 0, 'the staged preview must not write the formal map');
});
