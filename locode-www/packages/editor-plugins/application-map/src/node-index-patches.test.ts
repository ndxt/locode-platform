import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import {
  resetApplicationMapApiNodeIds,
  resetApplicationMapNodeSpatialIndex,
  syncApplicationMapApiNodeIds,
  syncApplicationMapPatchesToNodeIndex,
} from './node-index-patches';
import {
  applyApplicationMapPatchBatch,
  createApplicationMapPatchBatch,
  createApplicationMapRuntime,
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

function runtime(showApiNodes: boolean) {
  const graph = createEmptyApplicationMapGraph('node-index');
  graph.showApiNodes = showApiNodes;
  graph.nodes = [node('page', 'page', 0), node('api', 'api', 500)];
  return createApplicationMapRuntime(graph);
}

describe('syncApplicationMapPatchesToNodeIndex', () => {
  it('API 总开关不改全量常驻索引，节点类型变化仍按 patch 同步', () => {
    const initial = runtime(false);
    const apiNodeIds = new Set<string>();
    resetApplicationMapApiNodeIds(apiNodeIds, initial);
    const index = new ApplicationMapNodeSpatialIndex();
    resetApplicationMapNodeSpatialIndex(index, initial);
    expect(index.size).toBe(2);
    expect(index.get('api')).toBeDefined();
    const resetSpy = vi.spyOn(index, 'reset');
    const upsertSpy = vi.spyOn(index, 'upsertNode');
    const removeSpy = vi.spyOn(index, 'removeNode');

    const showBatch = createApplicationMapPatchBatch(
      [createGraphMetaPatch({ showApiNodes: true })],
      'show api',
    );
    const shown = applyApplicationMapPatchBatch(initial, showBatch).runtime;
    syncApplicationMapApiNodeIds(apiNodeIds, shown, showBatch);
    syncApplicationMapPatchesToNodeIndex(index, initial, shown, showBatch);
    expect(index.size).toBe(2);
    expect(resetSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();

    const hideKindBatch = createApplicationMapPatchBatch(
      [createGraphMetaPatch({ showApiNodes: false })],
      'hide api',
    );
    const hidden = applyApplicationMapPatchBatch(shown, hideKindBatch).runtime;
    syncApplicationMapApiNodeIds(apiNodeIds, hidden, hideKindBatch);
    syncApplicationMapPatchesToNodeIndex(index, shown, hidden, hideKindBatch);
    expect(index.get('api')).toBeDefined();
    expect(resetSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();

    const changeKindBatch = createApplicationMapPatchBatch(
      [createNodeUpsertPatch({ ...hidden.nodesById.get('api')!, kind: 'page' })],
      'api becomes page',
    );
    const changed = applyApplicationMapPatchBatch(hidden, changeKindBatch).runtime;
    syncApplicationMapApiNodeIds(apiNodeIds, changed, changeKindBatch);
    syncApplicationMapPatchesToNodeIndex(index, hidden, changed, changeKindBatch);
    expect(index.get('api')?.kind).toBe('page');
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(apiNodeIds.has('api')).toBe(false);
  });

  it('同一 transaction 多次移动时索引使用最终 runtime 位置', () => {
    const before = runtime(true);
    const index = new ApplicationMapNodeSpatialIndex();
    resetApplicationMapNodeSpatialIndex(index, before);
    const batch = createApplicationMapPatchBatch(
      [
        createNodePositionPatch('page', { x: 100, y: 20 }),
        createNodePositionPatch('page', { x: 800, y: 40 }),
      ],
      'move twice',
    );
    const after = applyApplicationMapPatchBatch(before, batch).runtime;

    syncApplicationMapPatchesToNodeIndex(index, before, after, batch);

    expect(index.get('page')?.position).toEqual({ x: 800, y: 40 });
    expect(index.query({ minX: 700, minY: 0, maxX: 1_100, maxY: 200 })[0]?.id).toBe('page');
  });

  it('3 万节点规模下 showApiNodes transaction 不读取或重建节点索引', () => {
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
    const guardedBefore = { ...before, nodesById: blockedNodes };
    const guardedAfter = { ...after, nodesById: blockedNodes };
    const index = new ApplicationMapNodeSpatialIndex();
    const resetSpy = vi.spyOn(index, 'reset');
    const upsertSpy = vi.spyOn(index, 'upsertNode');
    const removeSpy = vi.spyOn(index, 'removeNode');

    expect(() =>
      syncApplicationMapPatchesToNodeIndex(index, guardedBefore, guardedAfter, batch),
    ).not.toThrow();
    expect(resetSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
  });
});
