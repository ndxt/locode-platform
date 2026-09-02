import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import {
  APPLICATION_MAP_SYNCHRONOUS_EDGE_REINDEX_LIMIT,
  resetApplicationMapEdgeSpatialIndex,
  syncApplicationMapPatchesToEdgeIndex,
} from './edge-index-patches';
import {
  applyApplicationMapPatchBatch,
  createApplicationMapPatchBatch,
  createApplicationMapRuntime,
  createEdgeUpsertPatch,
  createGraphMetaPatch,
  createNodePositionPatch,
  createNodeUpsertPatch,
} from './runtime';

function node(id: string, kind: ApplicationMapNode['kind'], x: number): ApplicationMapNode {
  return {
    id,
    kind,
    title: id,
    position: { x, y: 0 },
    spec: createEmptyApplicationMapNodeSpec(),
    syncStatus: 'planned',
  };
}

function runtime(showApiNodes = true) {
  const graph = createEmptyApplicationMapGraph('edge-index-patches');
  graph.showApiNodes = showApiNodes;
  graph.nodes = [node('page', 'page', 0), node('api', 'api', 500)];
  graph.edges = [
    { id: 'calls', source: 'page', target: 'api', relation: 'calls', origin: 'manual' },
  ];
  return createApplicationMapRuntime(graph);
}

describe('syncApplicationMapPatchesToEdgeIndex', () => {
  it('API 显隐切换不改全量常驻的节点及连线索引', () => {
    const visible = runtime(true);
    const index = new ApplicationMapEdgeSpatialIndex();
    resetApplicationMapEdgeSpatialIndex(index, visible);
    expect(index.size).toBe(1);
    const resetSpy = vi.spyOn(index, 'reset');
    const upsertNodeSpy = vi.spyOn(index, 'upsertNode');
    const removeNodeSpy = vi.spyOn(index, 'removeNode');

    const hideBatch = createApplicationMapPatchBatch(
      [createGraphMetaPatch({ showApiNodes: false })],
      'hide api',
    );
    const hidden = applyApplicationMapPatchBatch(visible, hideBatch).runtime;
    syncApplicationMapPatchesToEdgeIndex(index, visible, hidden, hideBatch);
    expect(index.size).toBe(1);
    expect(index.getNode('page')).toBeDefined();
    expect(index.getNode('api')).toBeDefined();
    expect(resetSpy).not.toHaveBeenCalled();
    expect(removeNodeSpy).not.toHaveBeenCalled();

    const showBatch = createApplicationMapPatchBatch(
      [createGraphMetaPatch({ showApiNodes: true })],
      'show api',
    );
    const shown = applyApplicationMapPatchBatch(hidden, showBatch).runtime;
    syncApplicationMapPatchesToEdgeIndex(index, hidden, shown, showBatch);
    expect(index.get('calls')).toBeDefined();
    expect(resetSpy).not.toHaveBeenCalled();
    expect(upsertNodeSpy).not.toHaveBeenCalled();
  });

  it('同一 transaction 多次改同一记录时以最终 runtime 为准', () => {
    const before = runtime(true);
    const index = new ApplicationMapEdgeSpatialIndex();
    resetApplicationMapEdgeSpatialIndex(index, before);
    const batch = createApplicationMapPatchBatch(
      [
        createNodePositionPatch('page', { x: 100, y: 10 }),
        createNodeUpsertPatch({ ...before.nodesById.get('page')!, position: { x: 220, y: 30 } }),
        createEdgeUpsertPatch({
          ...before.edgesById.get('calls')!,
          target: 'page',
          relation: 'custom',
        }),
        createEdgeUpsertPatch({
          ...before.edgesById.get('calls')!,
          source: 'page',
          target: 'api',
          relation: 'calls',
          label: '最终连线',
        }),
      ],
      'multi patch',
    );
    const after = applyApplicationMapPatchBatch(before, batch).runtime;

    syncApplicationMapPatchesToEdgeIndex(index, before, after, batch);

    expect(index.get('calls')?.edge).toEqual(after.edgesById.get('calls'));
    expect(index.get('calls')?.geometry.source).toEqual({ x: 468, y: 90 });
  });

  it('3 万节点 / 6 万连线规模下 showApiNodes transaction 不读取或重建边索引', () => {
    const before = runtime(false);
    const batch = createApplicationMapPatchBatch(
      [createGraphMetaPatch({ showApiNodes: true })],
      'show api at scale',
    );
    const after = applyApplicationMapPatchBatch(before, batch).runtime;
    const blockedNodes = {
      size: 30_000,
      get: () => {
        throw new Error('showApiNodes must not traverse nodesById');
      },
    } as unknown as typeof before.nodesById;
    const blockedEdges = {
      size: 60_000,
      get: () => {
        throw new Error('showApiNodes must not traverse edgesById');
      },
    } as unknown as typeof before.edgesById;
    const guardedBefore = { ...before, nodesById: blockedNodes, edgesById: blockedEdges };
    const guardedAfter = { ...after, nodesById: blockedNodes, edgesById: blockedEdges };
    const index = new ApplicationMapEdgeSpatialIndex();
    const resetSpy = vi.spyOn(index, 'reset');
    const upsertNodeSpy = vi.spyOn(index, 'upsertNode');
    const removeNodeSpy = vi.spyOn(index, 'removeNode');
    const upsertEdgeSpy = vi.spyOn(index, 'upsertEdge');
    const removeEdgeSpy = vi.spyOn(index, 'removeEdge');

    expect(() =>
      syncApplicationMapPatchesToEdgeIndex(index, guardedBefore, guardedAfter, batch),
    ).not.toThrow();
    expect(resetSpy).not.toHaveBeenCalled();
    expect(upsertNodeSpy).not.toHaveBeenCalled();
    expect(removeNodeSpy).not.toHaveBeenCalled();
    expect(upsertEdgeSpy).not.toHaveBeenCalled();
    expect(removeEdgeSpy).not.toHaveBeenCalled();
  });

  it('高扇出节点落点不会在 pointer-up 同步重建全部连线', () => {
    const graph = createEmptyApplicationMapGraph('hub-drop');
    const edgeCount = APPLICATION_MAP_SYNCHRONOUS_EDGE_REINDEX_LIMIT + 1;
    graph.nodes = [
      node('hub', 'page', 0),
      ...Array.from({ length: edgeCount }, (_, index) =>
        node(`leaf-${index}`, 'page', 800 + index),
      ),
    ];
    graph.edges = Array.from({ length: edgeCount }, (_, index) => ({
      id: `edge-${index}`,
      source: 'hub',
      target: `leaf-${index}`,
      relation: 'navigates' as const,
      origin: 'manual' as const,
    }));
    const before = createApplicationMapRuntime(graph);
    const index = new ApplicationMapEdgeSpatialIndex();
    resetApplicationMapEdgeSpatialIndex(index, before);
    const upsertNodesSpy = vi.spyOn(index, 'upsertNodes');
    const batch = createApplicationMapPatchBatch(
      [createNodePositionPatch('hub', { x: 320, y: 160 })],
      'move nodes',
    );
    const after = applyApplicationMapPatchBatch(before, batch).runtime;

    expect(syncApplicationMapPatchesToEdgeIndex(index, before, after, batch)).toBe(false);
    expect(index.getLastIncidentLimitCheckVisitCount()).toBe(edgeCount);
    expect(upsertNodesSpy).not.toHaveBeenCalled();
    expect(index.getNode('hub')?.position).toEqual({ x: 0, y: 0 });
  });
});
