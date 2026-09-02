import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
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
  createFeatureUpsertPatch,
  createNodePositionPatch,
} from './runtime';

function node(id: string, x: number): ApplicationMapNode {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: id,
    descriptionMarkdown: '',
    position: { x, y: 0 },
    features: [],
    syncStatus: 'planned',
  };
}
function runtime() {
  const graph = createEmptyApplicationMapGraph('edge-index');
  graph.nodes = [node('list', 0), node('detail', 500)];
  graph.edges = [
    { id: 'open-detail', source: 'list', target: 'detail', relation: 'opens', origin: 'manual' },
  ];
  return createApplicationMapRuntime(graph);
}

describe('syncApplicationMapPatchesToEdgeIndex v2', () => {
  it('功能点文案变更不重建静态连线几何', () => {
    const before = runtime();
    const index = new ApplicationMapEdgeSpatialIndex();
    resetApplicationMapEdgeSpatialIndex(index, before);
    const upsertEdge = vi.spyOn(index, 'upsertEdge');
    const batch = createApplicationMapPatchBatch([
      createFeatureUpsertPatch('list', createEmptyApplicationMapFeaturePoint('query')),
    ]);
    const after = applyApplicationMapPatchBatch(before, batch).runtime;
    expect(syncApplicationMapPatchesToEdgeIndex(index, before, after, batch)).toBe(true);
    expect(upsertEdge).not.toHaveBeenCalled();
  });

  it('高扇出节点落点仍切换到后台索引准备', () => {
    const graph = createEmptyApplicationMapGraph('hub');
    const edgeCount = APPLICATION_MAP_SYNCHRONOUS_EDGE_REINDEX_LIMIT + 1;
    graph.nodes = [
      node('hub', 0),
      ...Array.from({ length: edgeCount }, (_, i) => node(`leaf-${i}`, 800 + i)),
    ];
    graph.edges = Array.from({ length: edgeCount }, (_, i) => ({
      id: `edge-${i}`,
      source: 'hub',
      target: `leaf-${i}`,
      relation: 'navigates' as const,
      origin: 'manual' as const,
    }));
    const before = createApplicationMapRuntime(graph);
    const index = new ApplicationMapEdgeSpatialIndex();
    resetApplicationMapEdgeSpatialIndex(index, before);
    const batch = createApplicationMapPatchBatch([
      createNodePositionPatch('hub', { x: 120, y: 80 }),
    ]);
    const after = applyApplicationMapPatchBatch(before, batch).runtime;
    expect(syncApplicationMapPatchesToEdgeIndex(index, before, after, batch)).toBe(false);
  });
});
