import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapDiagnostic,
  type ApplicationMapEdge,
  type ApplicationMapGraph,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import {
  applicationMapGraphToRuntime,
  applicationMapRuntimeToGraph,
  applyApplicationMapPatchBatch,
  createApplicationMapPatchBatch,
  createEdgeUpsertPatch,
  createGraphMetaPatch,
  createNodePositionPatch,
  createNodeRemovePatch,
  createNodeUpsertPatch,
  isApplicationMapRuntimeDirty,
  markApplicationMapRuntimeSaved,
} from './runtime';

function node(id: string, kind: ApplicationMapNode['kind'] = 'page'): ApplicationMapNode {
  return {
    id,
    kind,
    title: id,
    position: { x: 10, y: 20 },
    spec: createEmptyApplicationMapNodeSpec(),
    syncStatus: 'planned',
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  relation: ApplicationMapEdge['relation'] = 'contains',
): ApplicationMapEdge {
  return { id, source, target, relation, origin: 'manual' };
}

function rejectMapIteration<K, V>(map: ReadonlyMap<K, V>): ReadonlyMap<K, V> {
  return new Proxy(map, {
    get(target, property) {
      if (
        property === Symbol.iterator ||
        property === 'entries' ||
        property === 'keys' ||
        property === 'values' ||
        property === 'forEach'
      ) {
        throw new Error('global runtime map was iterated');
      }
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function indexedGraph(): ApplicationMapGraph {
  const graph = createEmptyApplicationMapGraph('app-1');
  graph.nodes = [node('application', 'application'), node('page'), node('api-1', 'api')];
  graph.edges = [
    edge('contains-page', 'application', 'page'),
    edge('calls-api', 'page', 'api-1', 'calls'),
  ];
  graph.diagnostics = [
    {
      id: 'node-diagnostic',
      severity: 'warning',
      code: 'NODE_WARNING',
      message: 'node warning',
      nodeId: 'page',
      sourceKey: 'file:page',
    },
    {
      id: 'source-diagnostic',
      severity: 'info',
      code: 'SOURCE_INFO',
      message: 'source info',
      sourceKey: 'file:page',
    },
    {
      id: 'global-diagnostic',
      severity: 'error',
      code: 'GLOBAL_ERROR',
      message: 'global error',
    },
  ];
  graph.unlinkedResources = [{ id: 'orphan', name: 'Orphan', type: 'page' }];
  return graph;
}

describe('Application Map runtime model', () => {
  it('round-trips the v1 wire graph and builds graph indexes', () => {
    const graph = indexedGraph();
    const runtime = applicationMapGraphToRuntime(graph);

    expect(runtime.nodeOrder).toEqual(['application', 'page', 'api-1']);
    expect(runtime.edgeOrder).toEqual(['contains-page', 'calls-api']);
    expect(runtime.order.nodeIds).toBe(runtime.nodeOrder);
    expect(runtime.order.edgeIds).toBe(runtime.edgeOrder);
    expect(runtime.nodeOrderIndexById.get('page')).toBe(1);
    expect(runtime.edgeOrderIndexById.get('calls-api')).toBe(1);
    expect(runtime.nodesById.get('page')?.title).toBe('page');
    expect(runtime.edgesById.get('calls-api')?.target).toBe('api-1');
    expect(runtime.outgoingEdgeIdsByNodeId.get('page')).toEqual(['calls-api']);
    expect(runtime.incomingEdgeIdsByNodeId.get('api-1')).toEqual(['calls-api']);
    expect(runtime.apiCallCountByNodeId.get('page')).toBe(1);
    expect(runtime.apiCallCountByNodeId.get('application')).toBe(0);
    expect(runtime.diagnosticsById.get('node-diagnostic')?.code).toBe('NODE_WARNING');
    expect(runtime.diagnosticsByNodeId.get('page')?.map((item) => item.id)).toEqual([
      'node-diagnostic',
    ]);
    expect(runtime.diagnosticsBySourceKey.get('file:page')?.map((item) => item.id)).toEqual([
      'node-diagnostic',
      'source-diagnostic',
    ]);
    expect(runtime.unscopedDiagnostics.map((item) => item.id)).toEqual(['global-diagnostic']);
    expect(runtime).toMatchObject({ mutationVersion: 0, savedVersion: 0, dirty: false });
    expect(applicationMapRuntimeToGraph(runtime)).toEqual(graph);

    graph.nodes[1]!.title = 'mutated input';
    const serialized = applicationMapRuntimeToGraph(runtime);
    serialized.nodes[1]!.title = 'mutated output';
    expect(runtime.nodesById.get('page')?.title).toBe('page');
  });

  it('applies an atomic batch and produces an exact inverse batch', () => {
    const graph = indexedGraph();
    const before = applicationMapGraphToRuntime(graph);
    const moduleNode = { ...node('module', 'module'), title: 'Module' };
    const diagnostic: ApplicationMapDiagnostic = {
      id: 'module-warning',
      severity: 'warning',
      code: 'MODULE_WARNING',
      message: 'module warning',
      nodeId: 'module',
    };
    const batch = createApplicationMapPatchBatch(
      [
        createNodeUpsertPatch(moduleNode, 1),
        createEdgeUpsertPatch(edge('module-api', 'module', 'api-1', 'calls')),
        createNodePositionPatch('page', { x: 300, y: 240 }),
        createGraphMetaPatch({
          name: 'Edited map',
          showApiNodes: true,
          diagnostics: [...graph.diagnostics, diagnostic],
        }),
      ],
      'edit graph',
    );

    const applied = applyApplicationMapPatchBatch(before, batch);
    expect(applied.changed).toBe(true);
    expect(applied.runtime).toMatchObject({ mutationVersion: 1, savedVersion: 0, dirty: true });
    expect(applied.runtime.nodeOrder).toEqual(['application', 'module', 'page', 'api-1']);
    expect(applied.runtime.apiCallCountByNodeId.get('module')).toBe(1);
    expect(applied.runtime.diagnosticsByNodeId.get('module')).toEqual([diagnostic]);
    expect(applied.change?.forward.label).toBe('edit graph');
    expect(applied.change?.forward.patches.map((patch) => patch.kind)).toEqual([
      'node',
      'edge',
      'position',
      'graph-meta',
    ]);

    const reversed = applyApplicationMapPatchBatch(applied.runtime, applied.change!.inverse);
    expect(applicationMapRuntimeToGraph(reversed.runtime)).toEqual(graph);
    expect(reversed.runtime.mutationVersion).toBe(2);
  });

  it('cascades incident edges on node removal and restores exact order through its inverse', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    graph.nodes = [node('a'), node('b'), node('c')];
    graph.edges = [edge('a-b', 'a', 'b'), edge('b-c', 'b', 'c'), edge('a-c', 'a', 'c')];
    const runtime = applicationMapGraphToRuntime(graph);

    const removed = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([createNodeRemovePatch('b')], 'delete b'),
    );
    expect(removed.runtime.nodeOrder).toEqual(['a', 'c']);
    expect(removed.runtime.edgeOrder).toEqual(['a-c']);
    expect(removed.change?.forward.patches).toHaveLength(3);

    const restored = applyApplicationMapPatchBatch(removed.runtime, removed.change!.inverse);
    expect(applicationMapRuntimeToGraph(restored.runtime)).toEqual(graph);
  });

  it('increments once per effective batch and tracks asynchronous saves by mutation version', () => {
    const runtime = applicationMapGraphToRuntime(indexedGraph(), {
      mutationVersion: 7,
      savedVersion: 7,
    });
    const noChange = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([
        createNodePositionPatch('page', { x: 10, y: 20 }),
        createGraphMetaPatch({ name: runtime.graphMeta.name }),
      ]),
    );
    expect(noChange).toEqual({ runtime, changed: false });

    const first = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 20, y: 30 })]),
    ).runtime;
    const savingVersion = first.mutationVersion;
    const second = applyApplicationMapPatchBatch(
      first,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 30, y: 40 })]),
    ).runtime;
    const saveResolved = markApplicationMapRuntimeSaved(second, savingVersion);
    expect(saveResolved).toMatchObject({ mutationVersion: 9, savedVersion: 8, dirty: true });
    expect(isApplicationMapRuntimeDirty(saveResolved)).toBe(true);
    expect(markApplicationMapRuntimeSaved(saveResolved)).toMatchObject({
      mutationVersion: 9,
      savedVersion: 9,
      dirty: false,
    });
  });

  it('线性构造大批 patch 的 inverse，保持操作组逆序而不反转组内语义', () => {
    const runtime = applicationMapGraphToRuntime(indexedGraph());
    const patchCount = 12_000;
    const applied = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch(
        Array.from({ length: patchCount }, (_, index) =>
          createNodePositionPatch('page', { x: index + 1, y: index + 2 }),
        ),
        'large position batch',
      ),
    );

    expect(applied.change?.inverse.patches).toHaveLength(patchCount);
    expect(applied.change?.inverse.patches[0]).toMatchObject({
      kind: 'position',
      position: { x: patchCount - 1, y: patchCount },
    });
    const reversed = applyApplicationMapPatchBatch(applied.runtime, applied.change!.inverse);
    expect(applicationMapRuntimeToGraph(reversed.runtime)).toEqual(indexedGraph());
  }, 10_000);

  it('keeps unrelated runtime indexes referentially stable for position and metadata patches', () => {
    const runtime = applicationMapGraphToRuntime(indexedGraph());
    const positioned = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 90, y: 110 })]),
    ).runtime;

    expect(positioned.nodesById).not.toBe(runtime.nodesById);
    expect(positioned.nodesById.get('application')).toBe(runtime.nodesById.get('application'));
    expect(positioned.graphMeta).toBe(runtime.graphMeta);
    expect(positioned.edgesById).toBe(runtime.edgesById);
    expect(positioned.nodeOrder).toBe(runtime.nodeOrder);
    expect(positioned.edgeOrder).toBe(runtime.edgeOrder);
    expect(positioned.nodeOrderIndexById).toBe(runtime.nodeOrderIndexById);
    expect(positioned.edgeOrderIndexById).toBe(runtime.edgeOrderIndexById);
    expect(positioned.order).toBe(runtime.order);
    expect(positioned.incomingEdgeIdsByNodeId).toBe(runtime.incomingEdgeIdsByNodeId);
    expect(positioned.outgoingEdgeIdsByNodeId).toBe(runtime.outgoingEdgeIdsByNodeId);
    expect(positioned.apiCallCountByNodeId).toBe(runtime.apiCallCountByNodeId);
    expect(positioned.diagnosticsById).toBe(runtime.diagnosticsById);
    expect(positioned.diagnosticsByNodeId).toBe(runtime.diagnosticsByNodeId);
    expect(positioned.diagnosticsBySourceKey).toBe(runtime.diagnosticsBySourceKey);

    const renamed = applyApplicationMapPatchBatch(
      positioned,
      createApplicationMapPatchBatch([createGraphMetaPatch({ name: 'Renamed' })]),
    ).runtime;
    expect(renamed.graphMeta).not.toBe(positioned.graphMeta);
    expect(renamed.nodesById).toBe(positioned.nodesById);
    expect(renamed.edgesById).toBe(positioned.edgesById);
    expect(renamed.diagnosticsById).toBe(positioned.diagnosticsById);
    expect(renamed.diagnosticsByNodeId).toBe(positioned.diagnosticsByNodeId);

    const diagnostics = [
      ...renamed.graphMeta.diagnostics,
      {
        id: 'new-diagnostic',
        severity: 'info' as const,
        code: 'NEW',
        message: 'new',
        nodeId: 'page',
      },
    ];
    const diagnosed = applyApplicationMapPatchBatch(
      renamed,
      createApplicationMapPatchBatch([createGraphMetaPatch({ diagnostics })]),
    ).runtime;
    expect(diagnosed.nodesById).toBe(renamed.nodesById);
    expect(diagnosed.edgesById).toBe(renamed.edgesById);
    expect(diagnosed.diagnosticsById).not.toBe(renamed.diagnosticsById);
    expect(diagnosed.diagnosticsByNodeId.get('page')?.map((item) => item.id)).toEqual([
      'node-diagnostic',
      'new-diagnostic',
    ]);
  });

  it('updates edge adjacency and API counts incrementally', () => {
    const runtime = applicationMapGraphToRuntime(indexedGraph());
    const updated = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([
        createEdgeUpsertPatch(edge('calls-api', 'application', 'api-1', 'calls')),
      ]),
    ).runtime;

    expect(updated.nodesById).toBe(runtime.nodesById);
    expect(updated.nodeOrder).toBe(runtime.nodeOrder);
    expect(updated.edgesById).not.toBe(runtime.edgesById);
    expect(updated.edgeOrder).toBe(runtime.edgeOrder);
    expect(updated.nodeOrderIndexById).toBe(runtime.nodeOrderIndexById);
    expect(updated.edgeOrderIndexById).toBe(runtime.edgeOrderIndexById);
    expect(updated.outgoingEdgeIdsByNodeId.get('page')).toEqual([]);
    expect(updated.outgoingEdgeIdsByNodeId.get('application')).toEqual([
      'contains-page',
      'calls-api',
    ]);
    expect(updated.incomingEdgeIdsByNodeId.get('api-1')).toEqual(['calls-api']);
    expect(updated.apiCallCountByNodeId.get('page')).toBe(0);
    expect(updated.apiCallCountByNodeId.get('application')).toBe(1);
    expect(updated.diagnosticsById).toBe(runtime.diagnosticsById);
  });

  it('keeps adjacency buckets in wire order when an edge is reordered', () => {
    const graph = createEmptyApplicationMapGraph('ordered-adjacency');
    graph.nodes = [node('a'), node('b'), node('c')];
    graph.edges = [edge('a-b', 'a', 'b'), edge('c-b', 'c', 'b'), edge('a-c', 'a', 'c')];
    const runtime = applicationMapGraphToRuntime(graph);
    const reordered = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([createEdgeUpsertPatch(graph.edges[2]!, 0)]),
    );

    expect(reordered.runtime.edgeOrder).toEqual(['a-c', 'a-b', 'c-b']);
    expect(reordered.runtime.outgoingEdgeIdsByNodeId.get('a')).toEqual(['a-c', 'a-b']);
    expect(
      reordered.runtime.edgeOrder.map((id) => reordered.runtime.edgeOrderIndexById.get(id)),
    ).toEqual([0, 1, 2]);
    expect(
      applicationMapRuntimeToGraph(
        applyApplicationMapPatchBatch(reordered.runtime, reordered.change!.inverse).runtime,
      ),
    ).toEqual(graph);
  });

  it('connects and reconnects without scanning global lookup/index maps', () => {
    const graph = createEmptyApplicationMapGraph('large-app');
    const sharedSpec = createEmptyApplicationMapNodeSpec();
    const nodeCount = 30_000;
    const edgeCount = 60_000;
    graph.nodes = Array.from({ length: nodeCount }, (_, index) => ({
      id: `node-${index}`,
      kind: 'page' as const,
      title: `Node ${index}`,
      position: { x: index, y: index },
      spec: sharedSpec,
      syncStatus: 'planned' as const,
    }));
    graph.edges = Array.from({ length: edgeCount }, (_, index) => ({
      id: `edge-${index}`,
      source: `node-${index % nodeCount}`,
      target: `node-${(index + 1) % nodeCount}`,
      relation: 'navigates' as const,
      origin: 'manual' as const,
    }));
    const runtime = applicationMapGraphToRuntime(graph);
    const guardedEdgeOrder = new Proxy(runtime.edgeOrder, {
      get(target, property, receiver) {
        if (property === Symbol.iterator || property === 'indexOf' || property === 'flatMap') {
          throw new Error('global edge order was scanned');
        }
        return Reflect.get(target, property, receiver) as unknown;
      },
    });
    const guardedRuntime = {
      ...runtime,
      order: { nodeIds: runtime.nodeOrder, edgeIds: guardedEdgeOrder },
      edgeOrder: guardedEdgeOrder,
      edgesById: rejectMapIteration(runtime.edgesById),
      incomingEdgeIdsByNodeId: rejectMapIteration(runtime.incomingEdgeIdsByNodeId),
      outgoingEdgeIdsByNodeId: rejectMapIteration(runtime.outgoingEdgeIdsByNodeId),
      apiCallCountByNodeId: rejectMapIteration(runtime.apiCallCountByNodeId),
    };

    const reconnected = applyApplicationMapPatchBatch(
      guardedRuntime,
      createApplicationMapPatchBatch([
        createEdgeUpsertPatch(edge('edge-30000', 'node-0', 'node-29999', 'calls')),
      ]),
    ).runtime;

    expect(reconnected.edgeOrder).toBe(guardedEdgeOrder);
    expect(reconnected.edgeOrderIndexById).toBe(runtime.edgeOrderIndexById);
    expect(reconnected.outgoingEdgeIdsByNodeId.get('node-0')).toContain('edge-30000');
    expect(reconnected.incomingEdgeIdsByNodeId.get('node-1')).not.toContain('edge-30000');
    expect(reconnected.incomingEdgeIdsByNodeId.get('node-29999')).toContain('edge-30000');

    const appendOrder = [...runtime.edgeOrder];
    Object.defineProperties(appendOrder, {
      indexOf: {
        value: () => {
          throw new Error('global edge order lookup was scanned');
        },
      },
      flatMap: {
        value: () => {
          throw new Error('global edge order was scanned');
        },
      },
    });
    const appendRuntime = {
      ...runtime,
      order: { nodeIds: runtime.nodeOrder, edgeIds: appendOrder },
      edgeOrder: appendOrder,
      nodesById: rejectMapIteration(runtime.nodesById),
      edgesById: rejectMapIteration(runtime.edgesById),
      edgeOrderIndexById: rejectMapIteration(runtime.edgeOrderIndexById),
      incomingEdgeIdsByNodeId: rejectMapIteration(runtime.incomingEdgeIdsByNodeId),
      outgoingEdgeIdsByNodeId: rejectMapIteration(runtime.outgoingEdgeIdsByNodeId),
      apiCallCountByNodeId: rejectMapIteration(runtime.apiCallCountByNodeId),
    };
    const connected = applyApplicationMapPatchBatch(
      appendRuntime,
      createApplicationMapPatchBatch([
        createEdgeUpsertPatch(edge('edge-new', 'node-100', 'node-200', 'navigates')),
      ]),
    ).runtime;
    expect(connected.edgeOrder.at(-1)).toBe('edge-new');
    expect(connected.edgeOrderIndexById.get('edge-new')).toBe(edgeCount);
    expect(connected.outgoingEdgeIdsByNodeId.get('node-100')).toContain('edge-new');
    expect(connected.incomingEdgeIdsByNodeId.get('node-200')).toContain('edge-new');
  });

  it('discovers node-removal cascades from adjacency indexes and keeps exact wire order', () => {
    const graph = createEmptyApplicationMapGraph('indexed-removal');
    graph.nodes = [node('a'), node('b'), node('c'), node('d')];
    graph.edges = [
      edge('a-b', 'a', 'b'),
      edge('c-d', 'c', 'd'),
      edge('b-c', 'b', 'c'),
      edge('b-b', 'b', 'b'),
    ];
    const runtime = applicationMapGraphToRuntime(graph);
    const edgeOrder = [...runtime.edgeOrder];
    Object.defineProperty(edgeOrder, 'flatMap', {
      value: () => {
        throw new Error('node removal scanned every edge');
      },
    });
    const guardedRuntime = {
      ...runtime,
      order: { nodeIds: runtime.nodeOrder, edgeIds: edgeOrder },
      edgeOrder,
      nodesById: rejectMapIteration(runtime.nodesById),
      edgesById: rejectMapIteration(runtime.edgesById),
      nodeOrderIndexById: rejectMapIteration(runtime.nodeOrderIndexById),
      edgeOrderIndexById: rejectMapIteration(runtime.edgeOrderIndexById),
      incomingEdgeIdsByNodeId: rejectMapIteration(runtime.incomingEdgeIdsByNodeId),
      outgoingEdgeIdsByNodeId: rejectMapIteration(runtime.outgoingEdgeIdsByNodeId),
      apiCallCountByNodeId: rejectMapIteration(runtime.apiCallCountByNodeId),
    };

    const removed = applyApplicationMapPatchBatch(
      guardedRuntime,
      createApplicationMapPatchBatch([createNodeRemovePatch('b')]),
    );
    expect(removed.runtime.edgeOrder).toEqual(['c-d']);
    expect(removed.runtime.edgeOrderIndexById.get('c-d')).toBe(0);
    expect(removed.change?.forward.patches).toHaveLength(4);

    const restored = applyApplicationMapPatchBatch(removed.runtime, removed.change!.inverse);
    expect(applicationMapRuntimeToGraph(restored.runtime)).toEqual(graph);
    expect(
      restored.runtime.edgeOrder.map((edgeId) => restored.runtime.edgeOrderIndexById.get(edgeId)),
    ).toEqual([0, 1, 2, 3]);
  });

  it('does not traverse or rebuild edge-side structures for a 30k-node position patch', () => {
    const nodeCount = 30_000;
    const edgeCount = 60_000;
    const graph = createEmptyApplicationMapGraph('large-app');
    const sharedSpec = createEmptyApplicationMapNodeSpec();
    graph.nodes = Array.from({ length: nodeCount }, (_, index) => ({
      id: `node-${index}`,
      kind: index === nodeCount - 1 ? ('api' as const) : ('page' as const),
      title: `Node ${index}`,
      position: { x: index, y: index },
      spec: sharedSpec,
      syncStatus: 'planned' as const,
    }));
    graph.edges = Array.from({ length: edgeCount }, (_, index) => ({
      id: `edge-${index}`,
      source: `node-${index % (nodeCount - 1)}`,
      target: `node-${nodeCount - 1}`,
      relation: 'calls' as const,
      origin: 'manual' as const,
    }));
    const runtime = applicationMapGraphToRuntime(graph);

    const positioned = applyApplicationMapPatchBatch(
      runtime,
      createApplicationMapPatchBatch([createNodePositionPatch('node-15000', { x: 42, y: 84 })]),
    ).runtime;

    expect(positioned.nodesById).not.toBe(runtime.nodesById);
    expect(positioned.nodesById.get('node-15000')?.position).toEqual({ x: 42, y: 84 });
    expect(positioned.edgesById).toBe(runtime.edgesById);
    expect(positioned.edgeOrder).toBe(runtime.edgeOrder);
    expect(positioned.incomingEdgeIdsByNodeId).toBe(runtime.incomingEdgeIdsByNodeId);
    expect(positioned.outgoingEdgeIdsByNodeId).toBe(runtime.outgoingEdgeIdsByNodeId);
    expect(positioned.apiCallCountByNodeId).toBe(runtime.apiCallCountByNodeId);
    expect(positioned.diagnosticsById).toBe(runtime.diagnosticsById);
  });

  it('keeps more than 2048 position transactions structurally shared without materializing the root map', () => {
    const nodeCount = 4_000;
    const graph = createEmptyApplicationMapGraph('persistent-position-overlays');
    const sharedSpec = createEmptyApplicationMapNodeSpec();
    graph.nodes = Array.from({ length: nodeCount }, (_, index) => ({
      id: `node-${index}`,
      kind: 'page' as const,
      title: `Node ${index}`,
      position: { x: index, y: index },
      spec: sharedSpec,
      syncStatus: 'planned' as const,
    }));

    const initial = applicationMapGraphToRuntime(graph);
    let current: typeof initial = {
      ...initial,
      nodesById: rejectMapIteration(initial.nodesById),
    };
    let checkpoint: typeof initial | undefined;

    for (let index = 0; index < 3_000; index += 1) {
      current = applyApplicationMapPatchBatch(
        current,
        createApplicationMapPatchBatch([
          createNodePositionPatch(`node-${index}`, { x: index + 10_000, y: index + 20_000 }),
        ]),
      ).runtime;
      if (index === 1_499) checkpoint = current;
    }

    expect(current.mutationVersion).toBe(3_000);
    expect(current.nodesById.size).toBe(nodeCount);
    expect(current.nodesById.get('node-0')?.position).toEqual({ x: 10_000, y: 20_000 });
    expect(current.nodesById.get('node-2999')?.position).toEqual({ x: 12_999, y: 22_999 });
    expect(current.nodesById.get('node-3999')?.position).toEqual({ x: 3_999, y: 3_999 });
    expect(checkpoint?.nodesById.get('node-1499')?.position).toEqual({ x: 11_499, y: 21_499 });
    expect(checkpoint?.nodesById.get('node-2999')?.position).toEqual({ x: 2_999, y: 2_999 });
  }, 15_000);

  it('rejects invalid graph identities and leaves the input runtime untouched on batch failure', () => {
    const duplicate = indexedGraph();
    duplicate.nodes.push(node('page'));
    expect(() => applicationMapGraphToRuntime(duplicate)).toThrow('duplicate node id');

    const runtime = applicationMapGraphToRuntime(indexedGraph());
    expect(() =>
      applyApplicationMapPatchBatch(
        runtime,
        createApplicationMapPatchBatch([
          createNodePositionPatch('page', { x: 99, y: 99 }),
          createEdgeUpsertPatch(edge('broken', 'page', 'missing')),
        ]),
      ),
    ).toThrow('missing endpoint');
    expect(applicationMapRuntimeToGraph(runtime)).toEqual(indexedGraph());
    expect(runtime.mutationVersion).toBe(0);
  });
});
