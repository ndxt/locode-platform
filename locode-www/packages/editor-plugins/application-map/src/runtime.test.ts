import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
  type ApplicationMapEdge,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import {
  applicationMapGraphToRuntime,
  applicationMapRuntimeToGraph,
  applyApplicationMapPatchBatch,
  createApplicationMapPatchBatch,
  createEdgeUpsertPatch,
  createFeatureRemovePatch,
  createFeatureUpsertPatch,
  createMenuItemRemovePatch,
  createMenuItemUpsertPatch,
  createNodePositionPatch,
  isApplicationMapRuntimeDirty,
  markApplicationMapRuntimeSaved,
} from './runtime';

function surface(id: string, x = 0): Extract<ApplicationMapNode, { kind: 'surface' }> {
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

function edge(
  id: string,
  source: string,
  target: string,
  sourceFeatureId?: string,
): ApplicationMapEdge {
  return {
    id,
    source,
    target,
    relation: 'navigates',
    origin: 'manual',
    ...(sourceFeatureId ? { sourceFeatureId } : {}),
  };
}

function graph() {
  const value = createEmptyApplicationMapGraph('runtime-v2');
  const query = {
    ...createEmptyApplicationMapFeaturePoint('query'),
    observed: {
      fingerprint: 'query',
      scannedAt: '2026-09-02T00:00:00Z',
      evidence: [
        { id: 'api-evidence', role: 'api' as const, sourceKey: 'api:query', refId: 'query-api' },
      ],
    },
  };
  value.nodes = [
    {
      id: 'app',
      kind: 'application',
      title: '应用',
      descriptionMarkdown: '',
      position: { x: 0, y: 0 },
      syncStatus: 'planned',
    },
    { ...surface('list', 300), features: [query] },
    surface('detail', 700),
  ];
  value.edges = [edge('app-list', 'app', 'list'), edge('list-detail', 'list', 'detail', query.id)];
  value.implementationResources = [
    {
      id: 'query-api',
      kind: 'api',
      title: '查询接口',
      binding: { type: 'file', refId: 'query.api', sourceKey: 'file:query.api' },
      syncStatus: 'in-sync',
    },
  ];
  return value;
}

describe('Application Map v2 runtime', () => {
  it('完整 round-trip v2 wire graph 并构建节点、关系和实现资源计数索引', () => {
    const source = graph();
    const runtime = applicationMapGraphToRuntime(source);
    expect(runtime.nodeOrder).toEqual(['app', 'list', 'detail']);
    expect(runtime.edgeOrder).toEqual(['app-list', 'list-detail']);
    expect(runtime.apiCallCountByNodeId.get('list')).toBe(1);
    expect(runtime.outgoingEdgeIdsByNodeId.get('list')).toEqual(['list-detail']);
    expect(applicationMapRuntimeToGraph(runtime)).toEqual(source);
  });

  it('功能点新增、修改和排序只产生 feature patch，并可精确撤销', () => {
    const before = applicationMapGraphToRuntime(graph());
    const addedFeature = { ...createEmptyApplicationMapFeaturePoint('create'), title: '新增申请' };
    const applied = applyApplicationMapPatchBatch(
      before,
      createApplicationMapPatchBatch(
        [createFeatureUpsertPatch('list', addedFeature, 0)],
        'add feature',
      ),
    );
    expect(applied.change?.forward.patches).toEqual([
      expect.objectContaining({ kind: 'feature', action: 'upsert', surfaceId: 'list', index: 0 }),
    ]);
    expect(applied.runtime.nodesById.get('app')).toBe(before.nodesById.get('app'));
    const list = applied.runtime.nodesById.get('list');
    expect(list?.kind === 'surface' ? list.features.map((item) => item.id) : []).toEqual([
      'create',
      'query',
    ]);
    const undone = applyApplicationMapPatchBatch(applied.runtime, applied.change!.inverse);
    expect(applicationMapRuntimeToGraph(undone.runtime)).toEqual(graph());
  });

  it('删除功能点同步移除由它发起的界面关系，撤销时恢复原顺序', () => {
    const beforeGraph = graph();
    const before = applicationMapGraphToRuntime(beforeGraph);
    const removed = applyApplicationMapPatchBatch(
      before,
      createApplicationMapPatchBatch([createFeatureRemovePatch('list', 'query')]),
    );
    expect(removed.runtime.edgesById.has('list-detail')).toBe(false);
    const restored = applyApplicationMapPatchBatch(removed.runtime, removed.change!.inverse);
    expect(applicationMapRuntimeToGraph(restored.runtime)).toEqual(beforeGraph);
  });

  it('菜单项排序使用局部 patch，删除时同步移除对应路由且可以撤销', () => {
    const beforeGraph = graph();
    beforeGraph.nodes.splice(1, 0, {
      id: 'menu',
      kind: 'menu',
      title: 'Web 菜单',
      descriptionMarkdown: '',
      position: { x: 120, y: 0 },
      items: [
        {
          id: 'root',
          title: '会议管理',
          descriptionMarkdown: '',
          origin: 'manual',
          syncStatus: 'planned',
        },
        {
          id: 'list-item',
          parentItemId: 'root',
          title: '会议列表',
          descriptionMarkdown: '',
          origin: 'manual',
          syncStatus: 'planned',
        },
      ],
      syncStatus: 'planned',
    });
    beforeGraph.edges.push({
      id: 'menu-list',
      source: 'menu',
      target: 'list',
      sourceMenuItemId: 'list-item',
      relation: 'routes',
      origin: 'manual',
    });
    const before = applicationMapGraphToRuntime(beforeGraph);
    const reordered = applyApplicationMapPatchBatch(
      before,
      createApplicationMapPatchBatch([
        createMenuItemUpsertPatch(
          'menu',
          (before.nodesById.get('menu') as Extract<ApplicationMapNode, { kind: 'menu' }>).items[1]!,
          0,
        ),
      ]),
    );
    expect(reordered.change?.forward.patches).toEqual([
      expect.objectContaining({ kind: 'menu-item', action: 'upsert', menuId: 'menu', index: 0 }),
    ]);
    expect(
      reordered.runtime.nodesById.get('menu')?.kind === 'menu'
        ? reordered.runtime.nodesById.get('menu').items.map((item) => item.id)
        : [],
    ).toEqual(['list-item', 'root']);

    const removed = applyApplicationMapPatchBatch(
      reordered.runtime,
      createApplicationMapPatchBatch([createMenuItemRemovePatch('menu', 'list-item')]),
    );
    expect(removed.runtime.edgesById.has('menu-list')).toBe(false);
    const restoredRemoval = applyApplicationMapPatchBatch(removed.runtime, removed.change!.inverse);
    const restoredOrder = applyApplicationMapPatchBatch(
      restoredRemoval.runtime,
      reordered.change!.inverse,
    );
    expect(applicationMapRuntimeToGraph(restoredOrder.runtime)).toEqual(beforeGraph);
  });

  it('一个拖动批次只递增一次版本，异步保存不会吞掉后续修改', () => {
    const before = applicationMapGraphToRuntime(graph(), { mutationVersion: 4, savedVersion: 4 });
    const moved = applyApplicationMapPatchBatch(
      before,
      createApplicationMapPatchBatch([createNodePositionPatch('list', { x: 420, y: 80 })]),
    ).runtime;
    const edited = applyApplicationMapPatchBatch(
      moved,
      createApplicationMapPatchBatch([
        createFeatureUpsertPatch(
          'list',
          { ...createEmptyApplicationMapFeaturePoint('query'), title: '查询申请' },
          0,
        ),
      ]),
    ).runtime;
    const acknowledged = markApplicationMapRuntimeSaved(edited, moved.mutationVersion);
    expect(acknowledged).toMatchObject({ mutationVersion: 6, savedVersion: 5 });
    expect(isApplicationMapRuntimeDirty(acknowledged)).toBe(true);
  });

  it('连接与重连不需要扫描 3 万节点和 6 万关系', () => {
    const value = createEmptyApplicationMapGraph('large');
    const nodeCount = 30_000;
    const edgeCount = 60_000;
    value.nodes = Array.from({ length: nodeCount }, (_, index) => surface(`node-${index}`, index));
    value.edges = Array.from({ length: edgeCount }, (_, index) =>
      edge(`edge-${index}`, `node-${index % nodeCount}`, `node-${(index + 1) % nodeCount}`),
    );
    const runtime = applicationMapGraphToRuntime(value);
    const changed = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([
        createEdgeUpsertPatch(edge('edge-30000', 'node-0', 'node-29999')),
      ]),
    ).runtime;
    expect(changed.edgeOrder).toBe(runtime.edgeOrder);
    expect(changed.outgoingEdgeIdsByNodeId.get('node-0')).toContain('edge-30000');
    expect(changed.incomingEdgeIdsByNodeId.get('node-29999')).toContain('edge-30000');
  }, 10_000);
});
