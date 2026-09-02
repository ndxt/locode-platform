import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import {
  resetApplicationMapNodeSpatialIndex,
  syncApplicationMapPatchesToNodeIndex,
} from './node-index-patches';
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
  const graph = createEmptyApplicationMapGraph('node-index');
  graph.nodes = [node('list', 0), node('detail', 500)];
  return createApplicationMapRuntime(graph);
}

describe('syncApplicationMapPatchesToNodeIndex v2', () => {
  it('功能点 patch 不改变固定尺寸节点的空间索引', () => {
    const before = runtime();
    const index = new ApplicationMapNodeSpatialIndex();
    resetApplicationMapNodeSpatialIndex(index, before);
    const upsert = vi.spyOn(index, 'upsertNode');
    const batch = createApplicationMapPatchBatch([
      createFeatureUpsertPatch('list', createEmptyApplicationMapFeaturePoint('query')),
    ]);
    const after = applyApplicationMapPatchBatch(before, batch).runtime;
    syncApplicationMapPatchesToNodeIndex(index, before, after, batch);
    expect(upsert).not.toHaveBeenCalled();
    expect(index.get('list')?.position).toEqual({ x: 0, y: 0 });
  });

  it('同一 transaction 多次移动时索引使用最终位置', () => {
    const before = runtime();
    const index = new ApplicationMapNodeSpatialIndex();
    resetApplicationMapNodeSpatialIndex(index, before);
    const batch = createApplicationMapPatchBatch([
      createNodePositionPatch('list', { x: 100, y: 20 }),
      createNodePositionPatch('list', { x: 800, y: 40 }),
    ]);
    const after = applyApplicationMapPatchBatch(before, batch).runtime;
    syncApplicationMapPatchesToNodeIndex(index, before, after, batch);
    expect(index.get('list')?.position).toEqual({ x: 800, y: 40 });
  });
});
