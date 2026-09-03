import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapFeaturePoint,
  applyApplicationMapPlanPatch,
  beginApplicationMapPlan,
  controlApplicationMapPlan,
  diffApplicationMapGraphs,
  failApplicationMapPlanActiveNode,
  fingerprintApplicationMapValue,
  markApplicationMapPlanStaged,
  mergeObservedApplicationMap,
  normalizeApplicationMapGraph,
  normalizeApplicationMapState,
  rebaseApplicationMapPlan,
  validateApplicationMapGraph,
  type ApplicationMapNode,
} from './index';

function node(id: string, sourceKey?: string): Extract<ApplicationMapNode, { kind: 'surface' }> {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: id,
    descriptionMarkdown: '',
    position: { x: 0, y: 0 },
    features: [],
    ...(sourceKey
      ? {
          binding: { type: 'file' as const, refId: id, fileId: id, sourceKey },
          observed: {
            fingerprint: fingerprintApplicationMapValue(id),
            scannedAt: '2026-01-01T00:00:00Z',
          },
        }
      : {}),
    syncStatus: sourceKey ? 'in-sync' : 'planned',
  };
}

describe('application map contract', () => {
  it('accepts cyclic graphs and rejects broken edges', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    graph.nodes = [node('a'), node('b')];
    graph.edges = [
      { id: 'a-b', source: 'a', target: 'b', relation: 'navigates', origin: 'manual' },
      { id: 'b-a', source: 'b', target: 'a', relation: 'navigates', origin: 'manual' },
    ];
    expect(validateApplicationMapGraph(graph).ok).toBe(true);
    graph.edges.push({
      id: 'broken',
      source: 'a',
      target: 'missing',
      relation: 'routes',
      origin: 'scan',
    });
    expect(validateApplicationMapGraph(graph).issues.map((item) => item.code)).toContain(
      'MAP_EDGE_TARGET_MISSING',
    );
  });

  it('rejects feature evidence that references a missing implementation resource', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    const surface = node('surface-1');
    surface.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('feature-1'),
        observed: {
          fingerprint: 'feature-1',
          scannedAt: '2026-09-02T00:00:00Z',
          evidence: [
            {
              id: 'evidence-api-1',
              role: 'api',
              sourceKey: 'api:missing-api',
              refId: 'missing-api',
              label: '查询接口',
            },
          ],
        },
      },
    ];
    graph.nodes = [surface];

    expect(validateApplicationMapGraph(graph).issues.map((item) => item.code)).toContain(
      'MAP_FEATURE_RESOURCE_MISSING',
    );
  });

  it('rejects a transition whose source feature belongs to another surface', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    const first = node('surface-1');
    const second = node('surface-2');
    first.features = [createEmptyApplicationMapFeaturePoint('feature-1')];
    graph.nodes = [first, second];
    graph.edges = [
      {
        id: 'edge-1',
        source: 'surface-2',
        target: 'surface-1',
        sourceFeatureId: 'feature-1',
        relation: 'opens',
        origin: 'scan',
      },
    ];

    expect(validateApplicationMapGraph(graph).issues.map((item) => item.code)).toContain(
      'MAP_EDGE_FEATURE_SOURCE_MISMATCH',
    );
  });

  it('rejects malformed nested contract data without throwing', () => {
    const graph = createEmptyApplicationMapGraph('app-1') as unknown as Record<string, unknown>;
    graph.viewport = { x: 0, y: 0, zoom: 0 };
    graph.nodes = [
      {
        ...node('bad-node'),
        syncStatus: 'unknown',
        descriptionMarkdown: 42,
      },
    ];
    graph.diagnostics = [null];

    const result = validateApplicationMapGraph(graph as never);
    expect(result.ok).toBe(false);
    expect(result.issues.map((item) => item.code)).toEqual(
      expect.arrayContaining([
        'MAP_VIEWPORT_INVALID',
        'MAP_NODE_DESCRIPTION_INVALID',
        'MAP_NODE_SYNC_STATUS_INVALID',
        'MAP_DIAGNOSTIC_ITEM_INVALID',
      ]),
    );
  });

  it('reports deterministic graph differences', () => {
    const before = createEmptyApplicationMapGraph('app-1');
    before.nodes = [node('a')];
    const after = createEmptyApplicationMapGraph('app-1');
    after.nodes = [{ ...node('a'), title: 'changed' }, node('b')];
    expect(diffApplicationMapGraphs(before, after)).toMatchObject({
      addedNodeIds: ['b'],
      changedNodeIds: ['a'],
    });
  });

  it('reports reordered feature points as feature changes without changing the surface record', () => {
    const before = createEmptyApplicationMapGraph('app-1');
    const surface = node('surface');
    surface.features = [
      createEmptyApplicationMapFeaturePoint('feature-a'),
      createEmptyApplicationMapFeaturePoint('feature-b'),
    ];
    before.nodes = [surface];
    const after = structuredClone(before);
    if (after.nodes[0]?.kind === 'surface') after.nodes[0].features.reverse();

    expect(diffApplicationMapGraphs(before, after)).toMatchObject({
      changedNodeIds: [],
      changedFeatureIds: ['feature-a', 'feature-b'],
    });
  });

  it('preserves manual content and layout while replacing observed facts', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    const currentNode = node('page-1', 'file:page-1');
    currentNode.title = '人工页面名';
    currentNode.position = { x: 240, y: 80 };
    currentNode.descriptionMarkdown = '人工说明';
    currentNode.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('feature-query'),
        title: '人工查询',
        descriptionMarkdown: '人工说明',
        origin: 'scan',
        binding: { type: 'action', refId: 'query', sourceKey: 'action:query' },
        observed: { fingerprint: 'before', scannedAt: '2026-01-01T00:00:00Z', evidence: [] },
        syncStatus: 'in-sync',
      },
    ];
    current.nodes = [currentNode, node('planned')];

    const scanned = createEmptyApplicationMapGraph('app-1');
    const changed = node('scan-page', 'file:page-1');
    changed.observed = {
      fingerprint: 'changed',
      scannedAt: '2026-02-01T00:00:00Z',
      title: '真实页面名',
    };
    changed.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('scanner-query'),
        title: '扫描查询',
        origin: 'scan',
        binding: { type: 'action', refId: 'query', sourceKey: 'action:query' },
        observed: { fingerprint: 'after', scannedAt: '2026-02-01T00:00:00Z', evidence: [] },
        syncStatus: 'in-sync',
      },
    ];
    scanned.nodes = [changed, node('page-2', 'file:page-2')];

    const merged = mergeObservedApplicationMap(current, scanned);
    const kept = merged.nodes.find((item) => item.binding?.sourceKey === 'file:page-1');
    expect(kept).toMatchObject({
      title: '人工页面名',
      position: { x: 240, y: 80 },
      syncStatus: 'drift',
      descriptionMarkdown: '人工说明',
      observed: { title: '真实页面名' },
    });
    expect(merged.nodes.find((item) => item.id === 'planned')?.syncStatus).toBe('planned');
    expect(kept?.kind === 'surface' ? kept.features[0] : undefined).toMatchObject({
      id: 'feature-query',
      title: '人工查询',
      descriptionMarkdown: '人工说明',
      syncStatus: 'drift',
    });
    expect(merged.nodes.find((item) => item.binding?.sourceKey === 'file:page-2')?.syncStatus).toBe(
      'unreviewed',
    );
  });

  it('honors ignored source keys during rescans', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    current.ignoredSourceKeys = ['file:hidden'];
    const scanned = createEmptyApplicationMapGraph('app-1');
    scanned.nodes = [node('hidden', 'file:hidden')];
    expect(mergeObservedApplicationMap(current, scanned).nodes).toHaveLength(0);
  });

  it('does not restore transitions from an ignored scanned feature', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    const source = node('source', 'file:source');
    const target = node('target', 'file:target');
    current.nodes = [source, target];
    current.ignoredSourceKeys = ['action:source:open-target'];

    const scanned = createEmptyApplicationMapGraph('app-1');
    const scannedSource = node('scanned-source', 'file:source');
    const scannedTarget = node('scanned-target', 'file:target');
    scannedSource.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('scanned-open-target'),
        origin: 'scan',
        binding: {
          type: 'action',
          refId: 'open-target',
          sourceKey: 'action:source:open-target',
        },
      },
    ];
    scanned.nodes = [scannedSource, scannedTarget];
    scanned.edges = [
      {
        id: 'open-target-edge',
        source: scannedSource.id,
        target: scannedTarget.id,
        sourceFeatureId: 'scanned-open-target',
        relation: 'opens',
        origin: 'scan',
        sourceKey: 'transition:source:open-target',
      },
    ];

    const merged = mergeObservedApplicationMap(current, scanned);
    expect(merged.nodes[0]?.kind === 'surface' ? merged.nodes[0].features : []).toHaveLength(0);
    expect(merged.edges).toHaveLength(0);
    expect(validateApplicationMapGraph(merged).ok).toBe(true);
  });

  it('remaps scanned edges onto an already-bound planning node without losing review state', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    const planned = node('planned-page', 'file:page-1');
    planned.observed = undefined;
    planned.syncStatus = 'unreviewed';
    current.nodes = [planned];

    const scanned = createEmptyApplicationMapGraph('app-1');
    scanned.nodes = [node('scanner-page-id', 'file:page-1'), node('surface-2', 'file:page-2')];
    scanned.edges = [
      {
        id: 'scanner-edge',
        source: 'scanner-page-id',
        target: 'surface-2',
        relation: 'contains',
        origin: 'scan',
        sourceKey: 'schema-edge:page-1:body',
        syncStatus: 'in-sync',
      },
    ];

    const firstMerge = mergeObservedApplicationMap(current, scanned);
    expect(firstMerge.nodes.find((item) => item.id === 'planned-page')?.syncStatus).toBe(
      'unreviewed',
    );
    expect(firstMerge.edges[0]).toMatchObject({
      source: 'planned-page',
      target: 'surface-2',
      syncStatus: 'unreviewed',
    });

    const secondMerge = mergeObservedApplicationMap(firstMerge, scanned);
    expect(secondMerge.edges[0]?.syncStatus).toBe('unreviewed');
  });

  it('preserves composite modal surfaces without moving their type onto edges', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    const source = node('source');
    const target = { ...node('dialog'), surfaceKind: 'modal' as const };
    graph.nodes = [source, target];
    graph.edges = [
      {
        id: 'open-dialog',
        source: source.id,
        target: target.id,
        relation: 'opens',
        label: '新增申请',
        origin: 'scan',
      },
    ];

    const normalized = normalizeApplicationMapGraph(graph);
    expect(normalized.nodes.find((item) => item.id === target.id)).toMatchObject({
      surfaceKind: 'modal',
    });
    expect(normalized.edges[0]).toMatchObject({
      id: 'open-dialog',
      label: '新增申请',
    });
    expect(normalized.edges[0]).not.toHaveProperty('presentation');
  });

  it('deterministically folds legacy v2 menu nodes into one menu tree per entry', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    const legacyNode = (id: string, title: string, x: number) => ({
      id,
      kind: 'menu',
      title,
      descriptionMarkdown: `${title}说明`,
      position: { x, y: 80 },
      syncStatus: 'in-sync',
      binding: { type: 'menu', refId: id, sourceKey: `menu:${id}` },
    });
    graph.nodes = [
      {
        id: 'entry',
        kind: 'entry',
        title: 'Web 应用入口',
        descriptionMarkdown: '',
        position: { x: 0, y: 0 },
        syncStatus: 'in-sync',
      },
      legacyNode('menu-root', '会议管理', 120),
      legacyNode('menu-list', '会议列表', 320),
      node('meeting-page'),
    ] as never;
    graph.edges = [
      {
        id: 'entry-menu',
        source: 'entry',
        target: 'menu-root',
        relation: 'contains',
        origin: 'scan',
      },
      {
        id: 'menu-child',
        source: 'menu-root',
        target: 'menu-list',
        relation: 'contains',
        origin: 'scan',
      },
      {
        id: 'menu-page',
        source: 'menu-list',
        target: 'meeting-page',
        relation: 'routes',
        origin: 'scan',
      },
    ];

    const normalized = normalizeApplicationMapGraph(graph);
    const menus = normalized.nodes.filter((item) => item.kind === 'menu');
    expect(menus).toHaveLength(1);
    expect(menus[0]?.position).toEqual({ x: 120, y: 80 });
    expect(menus[0]?.items).toEqual([
      expect.objectContaining({ id: 'menu-root', title: '会议管理' }),
      expect.objectContaining({
        id: 'menu-list',
        title: '会议列表',
        parentItemId: 'menu-root',
      }),
    ]);
    expect(normalized.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'entry', target: menus[0]?.id, relation: 'contains' }),
        expect.objectContaining({
          source: menus[0]?.id,
          target: 'meeting-page',
          relation: 'routes',
          sourceMenuItemId: 'menu-list',
        }),
      ]),
    );
    expect(validateApplicationMapGraph(normalized)).toMatchObject({ ok: true });

    const normalizedState = normalizeApplicationMapState({
      schemaVersion: 2,
      revision: 9,
      draft: graph,
      baseline: { version: 3, graph: structuredClone(graph) },
    });
    expect(normalizedState.revision).toBe(9);
    expect(normalizedState.draft.nodes.find((item) => item.kind === 'menu')?.id).toBe(
      normalizedState.baseline?.graph.nodes.find((item) => item.kind === 'menu')?.id,
    );
  });

  it('remaps both planned and observed API references when a rescan reuses a bound resource', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    const currentSurface = node('current-page', 'file:page');
    currentSurface.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('current-feature'),
        binding: { type: 'action', refId: 'query', sourceKey: 'action:query' },
        implementationResourceIds: ['kept-api-id'],
      },
    ];
    current.nodes = [currentSurface];
    current.implementationResources = [
      {
        id: 'kept-api-id',
        kind: 'api',
        title: '查询接口',
        binding: { type: 'file', refId: 'api-file', sourceKey: 'file:api-file' },
        syncStatus: 'in-sync',
      },
    ];

    const scanned = createEmptyApplicationMapGraph('app-1');
    const scannedSurface = node('scanned-page', 'file:page');
    scannedSurface.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('scanned-feature'),
        binding: { type: 'action', refId: 'query', sourceKey: 'action:query' },
        implementationResourceIds: ['scanner-api-id'],
        observed: {
          fingerprint: 'query',
          scannedAt: '2026-09-03T00:00:00Z',
          evidence: [
            {
              id: 'api-call',
              role: 'api',
              sourceKey: 'file:api-file',
              refId: 'scanner-api-id',
            },
          ],
        },
      },
    ];
    scanned.nodes = [scannedSurface];
    scanned.implementationResources = [
      {
        id: 'scanner-api-id',
        kind: 'api',
        title: '查询接口',
        binding: { type: 'file', refId: 'api-file', sourceKey: 'file:api-file' },
        syncStatus: 'in-sync',
      },
    ];

    const merged = mergeObservedApplicationMap(current, scanned);
    const feature = merged.nodes[0]?.kind === 'surface' ? merged.nodes[0].features[0] : undefined;
    expect(feature?.implementationResourceIds).toEqual(['kept-api-id']);
    expect(feature?.observed?.evidence.find((item) => item.role === 'api')?.refId).toBe(
      'kept-api-id',
    );
    expect(validateApplicationMapGraph(merged).ok).toBe(true);
  });

  it('checkpoints one page per planning patch, preserves scanner facts and rejects stale or unsafe input', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    const page = node('page-1', 'file:page-1');
    page.features = [
      {
        ...createEmptyApplicationMapFeaturePoint('feature-1'),
        binding: { type: 'action', refId: 'query', sourceKey: 'action:query' },
        observed: { fingerprint: 'scan', scannedAt: '2026-09-03T00:00:00Z', evidence: [] },
      },
    ];
    graph.nodes = [page];
    let session = beginApplicationMapPlan({
      planId: 'plan-1',
      state: { schemaVersion: 2, revision: 8, draft: graph },
      mode: 'continue',
      scope: { rootNodeIds: ['page-1'] },
      now: 1_000,
    });
    const patch = {
      patchId: 'patch-1',
      expectedProposalRevision: 0,
      node: {
        id: 'page-1',
        title: '申请列表',
        pageType: 'list',
        features: [
          {
            id: 'feature-1',
            title: '查询申请',
            descriptionMarkdown: '输入条件，调用查询接口并刷新列表。',
            implementationResourceIds: ['planned-api'],
          },
        ],
      },
      implementationResources: [
        {
          id: 'planned-api',
          title: '查询申请接口',
          contract: { method: 'GET', path: '/applications' },
        },
      ],
    } as const;
    session = applyApplicationMapPlanPatch(session, patch, 2_000);
    expect(session.proposalRevision).toBe(1);
    expect(session.proposal.implementationResources[0]?.binding).toBeUndefined();
    const updated = session.proposal.nodes[0];
    expect(updated).toMatchObject({ pageType: 'list' });
    expect(updated?.kind === 'surface' ? updated.features[0]?.binding : undefined).toEqual(
      page.features[0]?.binding,
    );
    expect(updated?.kind === 'surface' ? updated.features[0]?.observed : undefined).toEqual(
      page.features[0]?.observed,
    );
    expect(applyApplicationMapPlanPatch(session, patch, 2_100).proposalRevision).toBe(1);
    expect(() =>
      applyApplicationMapPlanPatch(
        session,
        { ...patch, patchId: 'late', expectedProposalRevision: 0 },
        2_200,
      ),
    ).toThrow(/stale/i);
    expect(() =>
      applyApplicationMapPlanPatch(
        session,
        {
          ...patch,
          patchId: 'unsafe',
          expectedProposalRevision: 1,
          node: { ...patch.node, binding: { fabricated: true } } as never,
        },
        2_300,
      ),
    ).toThrow(/cannot modify or fabricate binding/);
    expect(controlApplicationMapPlan(session, 'pause', 2_400).status).toBe('paused');
    const stagedSession = markApplicationMapPlanStaged(session, 'stage-1', 2_500);
    expect(stagedSession.stageId).toBe('stage-1');
    expect(controlApplicationMapPlan(stagedSession, 'discard', 2_600).status).toBe('discarded');
  });

  it('rejects malformed AI planning patches before reading nested node fields', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    graph.nodes = [node('page-1')];
    const session = beginApplicationMapPlan({
      planId: 'malformed-patch-plan',
      state: { schemaVersion: 2, revision: 0, draft: graph },
      mode: 'document',
    });

    expect(() =>
      applyApplicationMapPlanPatch(session, {
        patchId: 'missing-node',
        expectedProposalRevision: 0,
      } as never),
    ).toThrow(/patch\.node is required/);
    expect(() =>
      applyApplicationMapPlanPatch(session, {
        patchId: 'invalid-feature',
        expectedProposalRevision: 0,
        node: { id: 'page-1', features: [{ id: 'feature-1' }] },
      } as never),
    ).toThrow(/features\[0\]\.title must be a string/);
  });

  it('accepts only a lightweight initial skeleton and creates a stable serial node queue', () => {
    const base = createEmptyApplicationMapGraph('app-1');
    const skeleton = structuredClone(base);
    skeleton.nodes = [
      {
        id: 'app',
        kind: 'application',
        title: '申请中心',
        descriptionMarkdown: '',
        position: { x: 0, y: 0 },
        syncStatus: 'planned',
      },
      node('page-a'),
      node('page-b'),
    ];
    skeleton.edges = [
      {
        id: 'app-page-a',
        source: 'app',
        target: 'page-a',
        relation: 'contains',
        origin: 'ai',
        syncStatus: 'planned',
      },
    ];
    const state = { schemaVersion: 2 as const, revision: 0, draft: base };
    expect(() =>
      beginApplicationMapPlan({
        planId: 'empty-document-plan',
        state,
        mode: 'document',
      }),
    ).toThrow(/at least one surface or menu tree/);
    let session = beginApplicationMapPlan({
      planId: 'serial-plan',
      state,
      mode: 'document',
      initialProposal: skeleton,
      now: 1_000,
    });
    expect(session.nodeOrder).toEqual(['page-a', 'page-b']);
    expect(session.activeNodeId).toBe('page-a');
    expect(session.nodeStates['page-a']).toMatchObject({ status: 'generating', attempt: 1 });
    expect(session.nodeStates['page-b']).toMatchObject({ status: 'waiting', attempt: 0 });

    const withFeatures = structuredClone(skeleton);
    const page = withFeatures.nodes.find((item) => item.id === 'page-a');
    if (page?.kind === 'surface') {
      page.features = [createEmptyApplicationMapFeaturePoint('too-early')];
    }
    expect(() =>
      beginApplicationMapPlan({
        planId: 'invalid-features',
        state,
        mode: 'document',
        initialProposal: withFeatures,
      }),
    ).toThrow(/lightweight skeleton|cannot include features/);
    const withApi = structuredClone(skeleton);
    withApi.implementationResources.push({
      id: 'api-too-early',
      kind: 'api',
      title: '不应在骨架出现',
      syncStatus: 'planned',
    });
    expect(() =>
      beginApplicationMapPlan({
        planId: 'invalid-api',
        state,
        mode: 'document',
        initialProposal: withApi,
      }),
    ).toThrow(/implementationResources/);

    expect(() =>
      applyApplicationMapPlanPatch(
        session,
        {
          patchId: 'out-of-order',
          expectedProposalRevision: 0,
          node: { id: 'page-b', descriptionMarkdown: '越过当前节点' },
        },
        1_500,
      ),
    ).toThrow(/out of order/);
    expect(() =>
      applyApplicationMapPlanPatch(
        session,
        {
          patchId: 'unowned-resource',
          expectedProposalRevision: 0,
          node: { id: 'page-a', features: [] },
          implementationResources: [{ id: 'orphan-api', title: '孤立接口' }],
        },
        1_600,
      ),
    ).toThrow(/not referenced/);

    const firstPatch = {
      patchId: 'page-a-complete',
      expectedProposalRevision: 0,
      node: {
        id: 'page-a',
        pageType: 'list',
        features: [
          {
            id: 'query-a',
            title: '查询申请',
            descriptionMarkdown: '查询并刷新列表。',
          },
        ],
      },
    } as const;
    session = applyApplicationMapPlanPatch(session, firstPatch, 2_000);
    expect(session.activeNodeId).toBe('page-b');
    expect(session.nodeStates['page-a']?.status).toBe('completed');
    expect(session.nodeStates['page-b']).toMatchObject({ status: 'generating', attempt: 1 });
    expect(() =>
      applyApplicationMapPlanPatch(
        session,
        {
          ...firstPatch,
          expectedProposalRevision: 1,
          node: { id: 'page-a', descriptionMarkdown: '复用 ID 但内容不同' },
        },
        2_050,
      ),
    ).toThrow(/already used with different content/);

    session = controlApplicationMapPlan(session, 'pause', 2_100);
    expect(session.nodeStates['page-b']?.status).toBe('waiting');
    session = controlApplicationMapPlan(session, 'resume', 2_200);
    expect(session.nodeStates['page-b']).toMatchObject({ status: 'generating', attempt: 2 });
    session = failApplicationMapPlanActiveNode(session, '模型中断', 2_300);
    expect(session.status).toBe('paused');
    expect(session.nodeStates['page-b']).toMatchObject({ status: 'failed', error: '模型中断' });
    session = controlApplicationMapPlan(session, 'resume', 2_400);
    expect(session.nodeStates['page-b']).toMatchObject({ status: 'generating', attempt: 3 });
    session = applyApplicationMapPlanPatch(
      session,
      {
        patchId: 'page-b-complete',
        expectedProposalRevision: 1,
        node: { id: 'page-b', pageType: 'form', features: [] },
      },
      2_500,
    );
    expect(session.activeNodeId).toBeUndefined();
    expect(Object.values(session.nodeStates).every((item) => item.status === 'completed')).toBe(
      true,
    );
  });

  it('plans a menu tree serially while preserving item hierarchy invariants', () => {
    const base = createEmptyApplicationMapGraph('app-1');
    const skeleton = structuredClone(base);
    skeleton.nodes = [
      {
        id: 'menu-tree',
        kind: 'menu',
        title: 'Web 菜单',
        descriptionMarkdown: '',
        position: { x: 120, y: 80 },
        items: [],
        syncStatus: 'planned',
      },
    ];
    let session = beginApplicationMapPlan({
      planId: 'menu-plan',
      state: { schemaVersion: 2, revision: 0, draft: base },
      mode: 'document',
      initialProposal: skeleton,
      now: 1_000,
    });
    expect(session.nodeOrder).toEqual(['menu-tree']);
    session = applyApplicationMapPlanPatch(
      session,
      {
        patchId: 'menu-patch',
        expectedProposalRevision: 0,
        node: {
          id: 'menu-tree',
          kind: 'menu',
          items: [
            { id: 'root', title: '会议管理', descriptionMarkdown: '' },
            {
              id: 'list',
              parentItemId: 'root',
              title: '会议列表',
              descriptionMarkdown: '进入会议列表。',
            },
          ],
        },
      },
      1_500,
    );
    const menu = session.proposal.nodes[0];
    expect(menu?.kind === 'menu' ? menu.items : []).toEqual([
      expect.objectContaining({ id: 'root', origin: 'ai', syncStatus: 'planned' }),
      expect.objectContaining({ id: 'list', parentItemId: 'root' }),
    ]);

    const retry = controlApplicationMapPlan(
      beginApplicationMapPlan({
        planId: 'cycle-plan',
        state: { schemaVersion: 2, revision: 0, draft: skeleton },
        mode: 'continue',
        scope: { rootNodeIds: ['menu-tree'] },
      }),
      'resume',
      2_000,
    );
    expect(() =>
      applyApplicationMapPlanPatch(
        retry,
        {
          patchId: 'cycle',
          expectedProposalRevision: 0,
          node: {
            id: 'menu-tree',
            kind: 'menu',
            items: [
              { id: 'a', parentItemId: 'b', title: 'A', descriptionMarkdown: '' },
              { id: 'b', parentItemId: 'a', title: 'B', descriptionMarkdown: '' },
            ],
          },
        },
        2_500,
      ),
    ).toThrow(/cycle/);
  });

  it('safely rebases non-overlapping fields and pauses only same-field conflicts', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    graph.nodes = [node('page-a'), node('page-b')];
    let session = beginApplicationMapPlan({
      planId: 'plan-rebase',
      state: { schemaVersion: 2, revision: 1, draft: graph },
      mode: 'continue',
      scope: { rootNodeIds: ['page-a'] },
    });
    session = applyApplicationMapPlanPatch(session, {
      patchId: 'page-a-patch',
      expectedProposalRevision: 0,
      node: { id: 'page-a', descriptionMarkdown: 'AI 说明' },
    });
    const nonOverlapping = structuredClone(graph);
    nonOverlapping.nodes[1]!.title = '人工修改 B';
    const rebased = rebaseApplicationMapPlan(session, {
      schemaVersion: 2,
      revision: 2,
      draft: nonOverlapping,
    });
    expect(rebased.status).toBe('active');
    expect(rebased.baseRevision).toBe(2);
    expect(rebased.proposal.nodes.find((item) => item.id === 'page-b')?.title).toBe('人工修改 B');

    const sameNodeDifferentField = structuredClone(graph);
    sameNodeDifferentField.nodes[0]!.title = '人工修改 A';
    const sameNodeRebased = rebaseApplicationMapPlan(session, {
      schemaVersion: 2,
      revision: 2,
      draft: sameNodeDifferentField,
    });
    expect(sameNodeRebased.status).toBe('active');
    expect(sameNodeRebased.proposal.nodes.find((item) => item.id === 'page-a')).toMatchObject({
      title: '人工修改 A',
      descriptionMarkdown: 'AI 说明',
    });

    const conflicting = structuredClone(graph);
    if (conflicting.nodes[0]?.kind === 'surface') {
      conflicting.nodes[0].descriptionMarkdown = '人工说明';
    }
    const conflict = rebaseApplicationMapPlan(session, {
      schemaVersion: 2,
      revision: 2,
      draft: conflicting,
    });
    expect(conflict.status).toBe('conflicted');
    expect(conflict.conflicts).toContain('node:page-a:descriptionMarkdown');
  });
});
