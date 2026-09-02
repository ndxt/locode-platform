import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  type ApplicationMapEdge,
  type ApplicationMapGraphDiff,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { ApplicationMapBaselineDiffIndex } from './baseline-diff';
import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import { ApplicationMapPatchHistory } from './history';
import {
  prepareApplicationMapLayoutCommit,
  prepareApplicationMapLayoutHistoryStep,
} from './layout-transaction';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import { getApplicationMapNodeSize } from './edge-geometry';
import {
  applicationMapGraphToRuntime,
  applicationMapRuntimeToGraph,
  applyApplicationMapPatchBatch,
} from './runtime';

function node(id: string, x: number, y: number): ApplicationMapNode {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: id,
    position: { x, y },
    descriptionMarkdown: '',
    features: [],
    syncStatus: 'planned',
  };
}

function edge(id: string, source: string, target: string): ApplicationMapEdge {
  return { id, source, target, relation: 'navigates', origin: 'manual' };
}

function emptyDiff(): ApplicationMapGraphDiff {
  return {
    addedNodeIds: [],
    removedNodeIds: [],
    changedNodeIds: [],
    addedFeatureIds: [],
    removedFeatureIds: [],
    changedFeatureIds: [],
    addedEdgeIds: [],
    removedEdgeIds: [],
    changedEdgeIds: [],
    addedResourceIds: [],
    removedResourceIds: [],
    changedResourceIds: [],
  };
}

describe('Application Map auto-layout transaction preparation', () => {
  it('旁路准备完整事务，并在采用前保持 runtime、history、baseline 和索引不变', async () => {
    const graph = createEmptyApplicationMapGraph('layout-commit');
    graph.nodes = [node('a', 0, 0), node('b', 400, 0)];
    graph.edges = [edge('a-b', 'a', 'b')];
    const runtime = applicationMapGraphToRuntime(graph);
    const liveNodeIndex = new ApplicationMapNodeSpatialIndex(graph.nodes);
    const liveEdgeIndex = new ApplicationMapEdgeSpatialIndex(graph.nodes, graph.edges);
    const liveBaseline = new ApplicationMapBaselineDiffIndex(graph, emptyDiff());
    const history = new ApplicationMapPatchHistory();
    let yields = 0;

    const prepared = await prepareApplicationMapLayoutCommit(
      runtime,
      {
        direction: 'vertical',
        positions: [
          { id: 'a', x: 100, y: 200 },
          { id: 'b', x: 100, y: 500 },
        ],
      },
      {
        currentNodeIndex: liveNodeIndex,
        currentEdgeIndex: liveEdgeIndex,
        currentBaselineDiffIndex: liveBaseline,
        chunkSize: 1,
        yieldControl: async () => {
          yields += 1;
        },
      },
    );

    expect(prepared).toBeDefined();
    if (!('historyEntry' in prepared)) throw new Error('Expected an effective layout mutation');
    expect(yields).toBeGreaterThan(10);
    expect(runtime.nodesById.get('a')?.position).toEqual({ x: 0, y: 0 });
    expect(liveNodeIndex.get('a')?.position).toEqual({ x: 0, y: 0 });
    const halfHeight = getApplicationMapNodeSize(graph.nodes[0]!).height / 2;
    expect(liveEdgeIndex.get('a-b')?.geometry.source).toEqual({ x: 248, y: halfHeight });
    expect(liveBaseline.snapshot().clean).toBe(true);
    expect(history.snapshot()).toMatchObject({ undoCount: 0, retainedBytes: 0 });

    expect(prepared.result.bounds).toEqual({
      x: 100,
      y: 200,
      width: 248,
      height: 300 + getApplicationMapNodeSize(graph.nodes[1]!).height,
    });
    expect(prepared.nodeIndex.get('a')?.position).toEqual({ x: 100, y: 200 });
    expect(prepared.edgeIndex.get('a-b')?.geometry.source).toEqual({
      x: 348,
      y: 200 + halfHeight,
    });
    expect(prepared.baselineDiffIndex?.snapshot()).toMatchObject({ changedNodeCount: 2 });

    let publishCount = 0;
    history.recordPrepared(prepared.historyEntry);
    liveNodeIndex.replaceWith(prepared.nodeIndex);
    liveEdgeIndex.replaceWith(prepared.edgeIndex);
    const publishedRuntime = prepared.result.runtime;
    publishCount += 1;

    expect(publishCount).toBe(1);
    expect(history.snapshot()).toMatchObject({ undoCount: 1, redoCount: 0 });
    expect(liveNodeIndex.get('a')?.position).toEqual({ x: 100, y: 200 });
    const reversed = applyApplicationMapPatchBatch(
      publishedRuntime,
      prepared.result.change.inverse,
    );
    expect(applicationMapRuntimeToGraph(reversed.runtime)).toEqual(graph);
  });

  it('3 万节点准备可取消，取消前不发布也不触碰 live history/index', async () => {
    const graph = createEmptyApplicationMapGraph('large-layout-cancel');
    graph.nodes = Array.from({ length: 30_000 }, (_, index) => node(`node-${index}`, index, index));
    const runtime = applicationMapGraphToRuntime(graph);
    const liveNodeIndex = new ApplicationMapNodeSpatialIndex([graph.nodes[0]!]);
    const liveEdgeIndex = new ApplicationMapEdgeSpatialIndex([graph.nodes[0]!], []);
    const history = new ApplicationMapPatchHistory();
    const controller = new AbortController();
    let yields = 0;
    let publishCount = 0;

    const pending = prepareApplicationMapLayoutCommit(
      runtime,
      {
        direction: 'horizontal',
        positions: graph.nodes.map((item, index) => ({
          id: item.id,
          x: index * 2,
          y: index * 3,
        })),
      },
      {
        currentNodeIndex: liveNodeIndex,
        currentEdgeIndex: liveEdgeIndex,
        signal: controller.signal,
        chunkSize: 256,
        yieldControl: async () => {
          yields += 1;
          if (yields === 3) controller.abort();
        },
      },
    ).then(() => {
      publishCount += 1;
    });

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(yields).toBe(3);
    expect(publishCount).toBe(0);
    expect(runtime.nodesById.get('node-999')?.position).toEqual({ x: 999, y: 999 });
    expect(liveNodeIndex.size).toBe(1);
    expect(liveEdgeIndex.size).toBe(0);
    expect(history.snapshot()).toMatchObject({ undoCount: 0, redoCount: 0, retainedBytes: 0 });
  }, 20_000);

  it('自动布局撤销在旁路分块准备完成后才移动历史并替换在线索引', async () => {
    const graph = createEmptyApplicationMapGraph('layout-history');
    graph.nodes = [node('a', 0, 0), node('b', 400, 0)];
    graph.edges = [edge('a-b', 'a', 'b')];
    const initialRuntime = applicationMapGraphToRuntime(graph);
    const committed = await prepareApplicationMapLayoutCommit(
      initialRuntime,
      {
        direction: 'vertical',
        positions: [
          { id: 'a', x: 100, y: 200 },
          { id: 'b', x: 100, y: 500 },
        ],
      },
      {
        currentNodeIndex: new ApplicationMapNodeSpatialIndex(graph.nodes),
        currentEdgeIndex: new ApplicationMapEdgeSpatialIndex(graph.nodes, graph.edges),
        chunkSize: 1,
        yieldControl: async () => undefined,
      },
    );
    if (!('historyEntry' in committed)) throw new Error('Expected an effective layout mutation');

    const history = new ApplicationMapPatchHistory();
    history.recordPrepared(committed.historyEntry);
    const liveNodeIndex = committed.nodeIndex;
    const liveEdgeIndex = committed.edgeIndex;
    const entry = history.peekUndo();
    if (!entry) throw new Error('Expected an undo entry');
    let yields = 0;

    const prepared = await prepareApplicationMapLayoutHistoryStep(
      committed.result.runtime,
      entry.inverse,
      {
        currentNodeIndex: liveNodeIndex,
        currentEdgeIndex: liveEdgeIndex,
        chunkSize: 1,
        yieldControl: async () => {
          yields += 1;
        },
      },
    );

    expect(yields).toBeGreaterThan(5);
    expect(history.snapshot()).toMatchObject({ undoCount: 1, redoCount: 0 });
    expect(liveNodeIndex.get('a')?.position).toEqual({ x: 100, y: 200 });
    expect(applicationMapRuntimeToGraph(prepared.result.runtime)).toEqual(graph);

    expect(history.adoptPreparedStep(entry, 'undo')).toBe(true);
    liveNodeIndex.replaceWith(prepared.nodeIndex);
    liveEdgeIndex.replaceWith(prepared.edgeIndex);
    expect(history.snapshot()).toMatchObject({ undoCount: 0, redoCount: 1 });
    expect(liveNodeIndex.get('a')?.position).toEqual({ x: 0, y: 0 });
    expect(liveEdgeIndex.get('a-b')?.geometry.source).toEqual({
      x: 248,
      y: getApplicationMapNodeSize(graph.nodes[0]!).height / 2,
    });
  });
});
