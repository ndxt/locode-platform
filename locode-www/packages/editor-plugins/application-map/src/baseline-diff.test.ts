import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
  type ApplicationMapEdge,
  type ApplicationMapGraphDiff,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { ApplicationMapBaselineDiffIndex } from './baseline-diff';
import {
  applyApplicationMapPatchBatch,
  applicationMapGraphToRuntime,
  createApplicationMapPatchBatch,
  createEdgeUpsertPatch,
  createFeatureUpsertPatch,
  createMenuItemUpsertPatch,
  createNodePositionPatch,
  createNodeUpsertPatch,
  type ApplicationMapRuntime,
} from './runtime';

function node(id: string): ApplicationMapNode {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: id,
    position: { x: 0, y: 0 },
    descriptionMarkdown: '',
    features: [],
    syncStatus: 'planned',
  };
}

function edge(id: string, source: string, target: string): ApplicationMapEdge {
  return { id, source, target, relation: 'navigates', origin: 'manual' };
}

function emptyDiff(patch: Partial<ApplicationMapGraphDiff> = {}): ApplicationMapGraphDiff {
  return {
    addedNodeIds: [],
    removedNodeIds: [],
    changedNodeIds: [],
    addedFeatureIds: [],
    removedFeatureIds: [],
    changedFeatureIds: [],
    addedMenuItemIds: [],
    removedMenuItemIds: [],
    changedMenuItemIds: [],
    addedEdgeIds: [],
    removedEdgeIds: [],
    changedEdgeIds: [],
    addedResourceIds: [],
    removedResourceIds: [],
    changedResourceIds: [],
    ...patch,
  };
}

describe('ApplicationMapBaselineDiffIndex', () => {
  it('构造阶段只建立对象索引，首次触及记录时才计算基线指纹', () => {
    let specificationReads = 0;
    let edgeLabelReads = 0;
    const tracked = node('tracked');
    const specification = tracked.descriptionMarkdown;
    Object.defineProperty(tracked, 'descriptionMarkdown', {
      enumerable: true,
      get: () => {
        specificationReads += 1;
        return specification;
      },
    });
    const trackedEdge = edge('tracked-edge', 'tracked', 'tracked');
    Object.defineProperty(trackedEdge, 'label', {
      enumerable: true,
      get: () => {
        edgeLabelReads += 1;
        return '关联';
      },
    });
    const baseline = createEmptyApplicationMapGraph('baseline');
    baseline.nodes = [tracked];
    baseline.edges = [trackedEdge];
    const tracker = new ApplicationMapBaselineDiffIndex(
      baseline,
      emptyDiff({ changedNodeIds: ['tracked'], changedEdgeIds: ['tracked-edge'] }),
    );

    expect(specificationReads).toBe(0);
    expect(edgeLabelReads).toBe(0);
    expect(tracker.snapshot().getNodeStatus('tracked')).toBe('changed');

    const current = node('tracked');
    const currentEdge = { ...edge('tracked-edge', 'tracked', 'tracked'), label: '关联' };
    const runtime = {
      nodesById: new Map([['tracked', current]]),
      edgesById: new Map([['tracked-edge', currentEdge]]),
    } as unknown as ApplicationMapRuntime;
    tracker.apply(runtime, createApplicationMapPatchBatch([createNodeUpsertPatch(current)]));

    expect(specificationReads).toBeGreaterThan(0);
    expect(edgeLabelReads).toBe(0);
    expect(tracker.snapshot().getNodeStatus('tracked')).toBe('same');

    tracker.apply(runtime, createApplicationMapPatchBatch([createEdgeUpsertPatch(currentEdge)]));
    expect(edgeLabelReads).toBeGreaterThan(0);
    expect(tracker.snapshot().changedEdgeCount).toBe(0);
  });

  it('仅根据 patch 中触及的节点和边增量维护差异', () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    baseline.nodes = [node('a'), node('b')];
    baseline.edges = [edge('a-b', 'a', 'b')];
    let runtime = applicationMapGraphToRuntime(baseline);
    const tracker = new ApplicationMapBaselineDiffIndex(baseline, emptyDiff());
    expect(tracker.snapshot().clean).toBe(true);

    const move = createApplicationMapPatchBatch([createNodePositionPatch('a', { x: 120, y: 40 })]);
    runtime = applyApplicationMapPatchBatch(runtime, move).runtime;
    tracker.apply(runtime, move);
    expect(tracker.snapshot()).toMatchObject({
      changedNodeCount: 1,
      totalChangedNodeCount: 1,
      totalChangedEdgeCount: 0,
      clean: false,
    });
    expect(tracker.snapshot().getNodeStatus('a')).toBe('changed');

    const additions = createApplicationMapPatchBatch([
      createNodeUpsertPatch(node('c')),
      createEdgeUpsertPatch(edge('b-c', 'b', 'c')),
    ]);
    runtime = applyApplicationMapPatchBatch(runtime, additions).runtime;
    tracker.apply(runtime, additions);
    expect(tracker.snapshot()).toMatchObject({ addedNodeCount: 1, addedEdgeCount: 1 });
    expect(tracker.snapshot().getNodeStatus('c')).toBe('added');

    const restore = createApplicationMapPatchBatch([createNodePositionPatch('a', { x: 0, y: 0 })]);
    runtime = applyApplicationMapPatchBatch(runtime, restore).runtime;
    tracker.apply(runtime, restore);
    expect(tracker.snapshot().getNodeStatus('a')).toBe('same');
  });

  it('单独跟踪功能点内容与顺序变化，并将所属界面标记为已变化', () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    const surface = node('surface');
    if (surface.kind !== 'surface') throw new Error('expected surface');
    surface.features = [
      createEmptyApplicationMapFeaturePoint('feature-a'),
      createEmptyApplicationMapFeaturePoint('feature-b'),
    ];
    baseline.nodes = [surface];
    let runtime = applicationMapGraphToRuntime(baseline);
    const tracker = new ApplicationMapBaselineDiffIndex(baseline, emptyDiff(), runtime);

    const moved = createApplicationMapPatchBatch([
      createFeatureUpsertPatch('surface', surface.features[0]!, 1),
    ]);
    runtime = applyApplicationMapPatchBatch(runtime, moved).runtime;
    tracker.apply(runtime, moved);

    expect(tracker.snapshot()).toMatchObject({
      changedNodeCount: 0,
      changedFeatureCount: 2,
      totalChangedItemCount: 2,
      clean: false,
    });
    expect(tracker.snapshot().getNodeStatus('surface')).toBe('changed');

    const restored = createApplicationMapPatchBatch([
      createFeatureUpsertPatch('surface', surface.features[0]!, 0),
    ]);
    runtime = applyApplicationMapPatchBatch(runtime, restored).runtime;
    tracker.apply(runtime, restored);
    expect(tracker.snapshot()).toMatchObject({ clean: true, changedFeatureCount: 0 });
  });

  it('保留 Worker 给出的功能点和实现资源初始差异', () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    const surface = node('surface');
    if (surface.kind !== 'surface') throw new Error('expected surface');
    surface.features = [createEmptyApplicationMapFeaturePoint('feature-a')];
    baseline.nodes = [surface];
    const runtime = applicationMapGraphToRuntime(baseline);
    const tracker = new ApplicationMapBaselineDiffIndex(
      baseline,
      emptyDiff({ changedFeatureIds: ['feature-a'], addedResourceIds: ['resource-a'] }),
      runtime,
    );

    expect(tracker.snapshot()).toMatchObject({
      changedFeatureCount: 1,
      addedResourceCount: 1,
      totalChangedItemCount: 2,
      clean: false,
    });
    expect(tracker.snapshot().getNodeStatus('surface')).toBe('changed');
  });

  it('单独跟踪菜单项内容与顺序变化，并将所属菜单树标记为已变化', () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    const menu: ApplicationMapNode = {
      id: 'menu',
      kind: 'menu',
      title: 'Web 菜单',
      descriptionMarkdown: '',
      position: { x: 0, y: 0 },
      items: [
        {
          id: 'item-a',
          title: 'A',
          descriptionMarkdown: '',
          origin: 'manual',
          syncStatus: 'planned',
        },
        {
          id: 'item-b',
          title: 'B',
          descriptionMarkdown: '',
          origin: 'manual',
          syncStatus: 'planned',
        },
      ],
      syncStatus: 'planned',
    };
    baseline.nodes = [menu];
    let runtime = applicationMapGraphToRuntime(baseline);
    const tracker = new ApplicationMapBaselineDiffIndex(baseline, emptyDiff(), runtime);
    const moved = createApplicationMapPatchBatch([
      createMenuItemUpsertPatch('menu', menu.items[0]!, 1),
    ]);
    runtime = applyApplicationMapPatchBatch(runtime, moved).runtime;
    tracker.apply(runtime, moved);
    expect(tracker.snapshot()).toMatchObject({
      changedNodeCount: 0,
      changedMenuItemCount: 2,
      totalChangedMenuItemCount: 2,
      totalChangedItemCount: 2,
      clean: false,
    });
    expect(tracker.snapshot().getNodeStatus('menu')).toBe('changed');

    const restored = createApplicationMapPatchBatch([
      createMenuItemUpsertPatch('menu', menu.items[0]!, 0),
    ]);
    runtime = applyApplicationMapPatchBatch(runtime, restored).runtime;
    tracker.apply(runtime, restored);
    expect(tracker.snapshot()).toMatchObject({ clean: true, changedMenuItemCount: 0 });
  });

  it('异步 fork 在取消时不污染已发布的 baseline tracker', async () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    baseline.nodes = Array.from({ length: 2_000 }, (_, index) => node(`node-${index}`));
    const runtime = applicationMapGraphToRuntime(baseline);
    const tracker = await ApplicationMapBaselineDiffIndex.createAsync(baseline, emptyDiff(), {
      chunkSize: 100,
      yieldControl: async () => undefined,
    });
    const patches = baseline.nodes.map((item, index) =>
      createNodePositionPatch(item.id, { x: index + 1, y: index + 2 }),
    );
    const movedRuntime = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch(patches),
    ).runtime;
    const controller = new AbortController();
    let yields = 0;
    const pending = tracker.forkAndApplyAsync(
      movedRuntime,
      createApplicationMapPatchBatch(patches),
      {
        signal: controller.signal,
        chunkSize: 100,
        yieldControl: async () => {
          yields += 1;
          if (yields === 3) controller.abort();
        },
      },
    );

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(tracker.snapshot()).toMatchObject({ clean: true, changedNodeCount: 0 });
  });
});
