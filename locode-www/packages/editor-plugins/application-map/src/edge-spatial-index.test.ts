import { describe, expect, it } from 'vitest';
import { type ApplicationMapEdge, type ApplicationMapNode } from '@shenbi/application-map';
import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import { getApplicationMapBezierGeometry, getApplicationMapNodeSize } from './edge-geometry';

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

describe('ApplicationMapEdgeSpatialIndex', () => {
  it('只返回视口和 overscan 命中的连线', () => {
    const nodes = [node('a', 0, 0), node('b', 500, 0), node('c', 10_000, 10_000)];
    const index = new ApplicationMapEdgeSpatialIndex(nodes, [edge('a-b', 'a', 'b')], 256);
    index.upsertEdge(edge('b-c', 'b', 'c'));

    expect(
      index.query({ minX: -100, minY: -100, maxX: 1_000, maxY: 500 }).map((item) => item.edge.id),
    ).toEqual(['a-b', 'b-c']);
    expect(
      index
        .query({ minX: 9_500, minY: 9_500, maxX: 11_000, maxY: 11_000 })
        .map((item) => item.edge.id),
    ).toEqual(['b-c']);
  });

  it('移动单个节点时只重建相邻连线几何并支持扩大命中区', () => {
    const nodes = [node('a', 0, 0), node('b', 500, 0), node('c', 1_000, 0)];
    const index = new ApplicationMapEdgeSpatialIndex(nodes, [
      edge('a-b', 'a', 'b'),
      edge('b-c', 'b', 'c'),
    ]);
    const untouchedBefore = index.get('b-c')?.geometry;
    const movedBefore = index.get('a-b')?.geometry;

    index.updateNodePosition('a', { x: 0, y: 200 });

    expect(index.get('a-b')?.geometry).not.toBe(movedBefore);
    expect(index.get('b-c')?.geometry).toBe(untouchedBefore);
    const moved = index.get('a-b')!;
    expect(index.hitTest(moved.geometry.label, 24)?.edge.id).toBe('a-b');
  });

  it('可按拖动节点集合增量读取并去重相邻连线', () => {
    const nodes = [node('a', 0, 0), node('b', 500, 0), node('c', 1_000, 0)];
    const index = new ApplicationMapEdgeSpatialIndex(nodes, [
      edge('a-b', 'a', 'b'),
      edge('b-c', 'b', 'c'),
    ]);

    expect(index.getIncidentEdges(['a', 'b']).map((item) => item.edge.id)).toEqual(['a-b', 'b-c']);
    expect(index.getIncidentEdges(['missing'])).toEqual([]);
  });

  it('批量移动连线两端时生成最终端点', () => {
    const nodes = [node('a', 0, 0), node('b', 500, 0), node('c', 1_000, 0)];
    const index = new ApplicationMapEdgeSpatialIndex(nodes, [
      edge('a-b', 'a', 'b'),
      edge('b-c', 'b', 'c'),
    ]);
    const untouchedBefore = index.get('b-c')?.geometry;

    index.upsertNodes([
      { ...nodes[0]!, position: { x: 100, y: 200 } },
      { ...nodes[1]!, position: { x: 700, y: 300 } },
    ]);

    const halfHeight = getApplicationMapNodeSize(nodes[0]!).height / 2;
    expect(index.get('a-b')?.geometry.source).toEqual({ x: 348, y: 200 + halfHeight });
    expect(index.get('a-b')?.geometry.target).toEqual({ x: 700, y: 300 + halfHeight });
    // b-c is incident to b and must move, while every cable is rebuilt at most
    // once by the deduplicated incident id set.
    expect(index.get('b-c')?.geometry).not.toBe(untouchedBefore);
  });

  it('增删节点和边不会留下空间索引脏数据', () => {
    const a = node('a', 0, 0);
    const b = node('b', 500, 0);
    const index = new ApplicationMapEdgeSpatialIndex([a, b], [edge('a-b', 'a', 'b')]);
    expect(index.size).toBe(1);

    index.removeNode('a');
    expect(index.size).toBe(0);
    expect(index.query({ minX: -1_000, minY: -1_000, maxX: 1_000, maxY: 1_000 })).toEqual([]);

    index.upsertNode(a);
    index.upsertEdge(edge('a-b', 'a', 'b'));
    expect(index.size).toBe(1);
    index.removeEdge('a-b');
    expect(index.size).toBe(0);
  });

  it('静态层和交互层共享完全相同的 cubic Bézier 几何', () => {
    const source = node('source', 20, 40);
    const target = node('target', 700, 220);
    const first = getApplicationMapBezierGeometry(source, target);
    const second = getApplicationMapBezierGeometry(source, target);
    expect(second).toEqual(first);
    expect(first.source.x).toBe(268);
    expect(first.target.x).toBe(700);
  });

  it('长连线进入粗粒度网格而不是展开包围盒或每帧全量扫描', () => {
    const index = new ApplicationMapEdgeSpatialIndex(
      [node('a', 0, 0), node('b', 20_000_000, 10_000_000)],
      [edge('very-long', 'a', 'b')],
    );
    const stats = index.getStats();
    expect(stats.edgeCount).toBe(1);
    expect(stats.overflowEdgeCount).toBe(0);
    expect(stats.maximumMembershipsPerEdge).toBeLessThanOrEqual(128);
    expect(stats.edgesByLevel.slice(1).some((count) => count === 1)).toBe(true);
  });

  it('重复网格 membership 不会耗尽唯一候选预算', () => {
    const nodes = [
      node('long-source', 0, 0),
      node('long-target', 1_500, 0),
      node('local-source', 1_200, 0),
      node('local-target', 1_500, 120),
    ];
    const index = new ApplicationMapEdgeSpatialIndex(
      nodes,
      [edge('long', 'long-source', 'long-target'), edge('local', 'local-source', 'local-target')],
      256,
    );

    const result = index.query({ minX: -500, minY: -500, maxX: 2_000, maxY: 500 }, undefined, 2);

    expect(result.map((item) => item.edge.id)).toEqual(['long', 'local']);
    expect(index.getLastQueryStats()).toEqual({
      membershipVisits: 2,
      uniqueCandidateCount: 2,
      truncated: false,
    });
  });

  it('隐藏 API 星型边超出预算时不会饿死同网格内的可见边', () => {
    const hiddenEdgeCount = 300;
    const nodes = [
      node('api-hub', 0, 0),
      ...Array.from({ length: hiddenEdgeCount }, (_, index) => node(`api-${index}`, 500, 0)),
      node('visible-source', 0, 100),
      node('visible-target', 500, 100),
    ];
    const edges = [
      ...Array.from({ length: hiddenEdgeCount }, (_, index) =>
        edge(`api-edge-${index}`, 'api-hub', `api-${index}`),
      ),
      edge('visible', 'visible-source', 'visible-target'),
    ];
    const hiddenNodeIds = new Set(['api-hub']);
    const hiddenEdgeIds = new Set(edges.slice(0, hiddenEdgeCount).map((item) => item.id));
    const index = new ApplicationMapEdgeSpatialIndex(nodes, edges, 256);
    const viewport = { minX: -100, minY: -100, maxX: 700, maxY: 300 };

    expect(index.query(viewport, undefined, 4, hiddenNodeIds).map((item) => item.edge.id)).toEqual([
      'visible',
    ]);
    expect(index.getLastQueryStats()).toEqual({
      membershipVisits: 1,
      uniqueCandidateCount: 1,
      truncated: false,
    });
    expect(index.query(viewport, hiddenEdgeIds, 4).map((item) => item.edge.id)).toEqual([
      'visible',
    ]);
    expect(index.getLastQueryStats()).toEqual({
      membershipVisits: 1,
      uniqueCandidateCount: 1,
      truncated: false,
    });

    const visibleGeometry = index.get('visible')!.geometry;
    expect(index.hitTest(visibleGeometry.label, 24, hiddenNodeIds, 4)?.edge.id).toBe('visible');
  });
});
