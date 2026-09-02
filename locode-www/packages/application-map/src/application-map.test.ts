import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapFeaturePoint,
  diffApplicationMapGraphs,
  fingerprintApplicationMapValue,
  mergeObservedApplicationMap,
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
});
