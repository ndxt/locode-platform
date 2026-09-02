import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  diffApplicationMapGraphs,
  fingerprintApplicationMapValue,
  mergeObservedApplicationMap,
  validateApplicationMapGraph,
  type ApplicationMapNode,
} from './index';

function node(id: string, sourceKey?: string): ApplicationMapNode {
  return {
    id,
    kind: 'page',
    title: id,
    position: { x: 0, y: 0 },
    spec: createEmptyApplicationMapNodeSpec(),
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

  it('rejects malformed nested contract data without throwing', () => {
    const graph = createEmptyApplicationMapGraph('app-1') as unknown as Record<string, unknown>;
    graph.viewport = { x: 0, y: 0, zoom: 0 };
    graph.nodes = [
      {
        ...node('bad-node'),
        syncStatus: 'unknown',
        spec: {
          summaryMarkdown: '',
          implementationMarkdown: '',
          fields: [{ id: '', name: 42 }],
          acceptanceCriteria: [],
        },
      },
    ];
    graph.diagnostics = [null];

    const result = validateApplicationMapGraph(graph as never);
    expect(result.ok).toBe(false);
    expect(result.issues.map((item) => item.code)).toEqual(
      expect.arrayContaining([
        'MAP_VIEWPORT_INVALID',
        'MAP_NODE_SPEC_INVALID',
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

  it('preserves manual content and layout while replacing observed facts', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    const currentNode = node('page-1', 'file:page-1');
    currentNode.title = '人工页面名';
    currentNode.position = { x: 240, y: 80 };
    currentNode.spec.summaryMarkdown = '人工说明';
    current.nodes = [currentNode, node('planned')];

    const scanned = createEmptyApplicationMapGraph('app-1');
    const changed = node('scan-page', 'file:page-1');
    changed.observed = {
      fingerprint: 'changed',
      scannedAt: '2026-02-01T00:00:00Z',
      title: '真实页面名',
    };
    scanned.nodes = [changed, node('page-2', 'file:page-2')];

    const merged = mergeObservedApplicationMap(current, scanned);
    const kept = merged.nodes.find((item) => item.binding?.sourceKey === 'file:page-1');
    expect(kept).toMatchObject({
      title: '人工页面名',
      position: { x: 240, y: 80 },
      syncStatus: 'drift',
      spec: { summaryMarkdown: '人工说明' },
      observed: { title: '真实页面名' },
    });
    expect(merged.nodes.find((item) => item.id === 'planned')?.syncStatus).toBe('planned');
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

  it('remaps scanned edges onto an already-bound planning node without losing review state', () => {
    const current = createEmptyApplicationMapGraph('app-1');
    const planned = node('planned-page', 'file:page-1');
    planned.observed = undefined;
    planned.syncStatus = 'unreviewed';
    current.nodes = [planned];

    const scanned = createEmptyApplicationMapGraph('app-1');
    scanned.nodes = [
      node('scanner-page-id', 'file:page-1'),
      node('module-1', 'schema:page-1:body'),
    ];
    scanned.edges = [
      {
        id: 'scanner-edge',
        source: 'scanner-page-id',
        target: 'module-1',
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
      target: 'module-1',
      syncStatus: 'unreviewed',
    });

    const secondMerge = mergeObservedApplicationMap(firstMerge, scanned);
    expect(secondMerge.edges[0]?.syncStatus).toBe('unreviewed');
  });
});
