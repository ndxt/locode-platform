import { describe, expect, it } from 'vitest';
import { type ApplicationMapEdge, type ApplicationMapNode } from '@shenbi/application-map';
import {
  APPLICATION_MAP_CANVAS_EDGE_LIMIT,
  APPLICATION_MAP_TRANSIENT_EDGE_LIMIT,
  queryApplicationMapCanvasEdges,
} from './ApplicationMapCanvasEdges';
import {
  APPLICATION_MAP_EDGE_HIT_TEST_CANDIDATE_LIMIT,
  ApplicationMapEdgeSpatialIndex,
} from './edge-spatial-index';
import { getApplicationMapNodeSize } from './edge-geometry';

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

const edge: ApplicationMapEdge = {
  id: 'a-b',
  source: 'a',
  target: 'b',
  relation: 'navigates',
  origin: 'manual',
};
const NODE_CENTER_Y = getApplicationMapNodeSize(node('size', 0, 0)).height / 2;

describe('queryApplicationMapCanvasEdges', () => {
  it('拖动超出旧索引包围盒后仍按新几何可见', () => {
    const index = new ApplicationMapEdgeSpatialIndex([node('a', 0, 0), node('b', 500, 0)], [edge]);
    const farViewport = { minX: 9_600, minY: -200, maxX: 10_400, maxY: 400 };
    expect(index.query(farViewport)).toEqual([]);

    const result = queryApplicationMapCanvasEdges(
      index,
      farViewport,
      undefined,
      new Map([['b', { x: 10_000, y: 0 }]]),
    );

    expect(result.map((item) => item.edge.id)).toEqual(['a-b']);
    expect(result[0]?.geometry.target).toEqual({ x: 10_000, y: NODE_CENTER_Y });
  });

  it('动态覆盖层不重复绘制旧几何且遵守交互边隐藏集', () => {
    const index = new ApplicationMapEdgeSpatialIndex([node('a', 0, 0), node('b', 500, 0)], [edge]);
    const viewport = { minX: -200, minY: -200, maxX: 1_000, maxY: 400 };
    const transient = new Map([['b', { x: 700, y: 100 }]]);

    const visible = queryApplicationMapCanvasEdges(index, viewport, undefined, transient);
    expect(visible).toHaveLength(1);
    expect(visible[0]?.geometry.target).toEqual({ x: 700, y: 100 + NODE_CENTER_Y });
    expect(queryApplicationMapCanvasEdges(index, viewport, new Set(['a-b']), transient)).toEqual(
      [],
    );
    expect(
      queryApplicationMapCanvasEdges(index, viewport, undefined, transient, new Set(['b'])),
    ).toEqual([]);
    expect(index.hitTest({ x: 248, y: 60 }, 12, new Set(['b']))).toBeUndefined();
  });

  it('3 万节点 / 6 万星型边拖动时使用固定访问预算', () => {
    const nodeCount = 30_000;
    const edgeCount = 60_000;
    const nodes = Array.from({ length: nodeCount }, (_, index) =>
      node(index === 0 ? 'hub' : `leaf-${index}`, index === 0 ? 0 : 420, 0),
    );
    const edges = Array.from({ length: edgeCount }, (_, index) => ({
      ...edge,
      id: `hub-edge-${index}`,
      source: 'hub',
      target: `leaf-${(index % (nodeCount - 1)) + 1}`,
    }));
    const index = new ApplicationMapEdgeSpatialIndex(nodes, edges);
    expect(index.getStats().edgeCount).toBe(edgeCount);

    const viewport = { minX: -200, minY: -200, maxX: 1_000, maxY: 400 };
    const idleVisible = queryApplicationMapCanvasEdges(index, viewport);
    expect(index.getLastQueryStats()).toMatchObject({ truncated: true });
    expect(index.getLastQueryStats().membershipVisits).toBeLessThanOrEqual(
      APPLICATION_MAP_CANVAS_EDGE_LIMIT,
    );
    expect(idleVisible.length).toBeLessThanOrEqual(APPLICATION_MAP_CANVAS_EDGE_LIMIT);

    expect(index.hitTest({ x: 248, y: NODE_CENTER_Y }, 12)).toBeDefined();
    expect(index.getLastQueryStats()).toMatchObject({ truncated: true });
    expect(index.getLastQueryStats().membershipVisits).toBeLessThanOrEqual(
      APPLICATION_MAP_EDGE_HIT_TEST_CANDIDATE_LIMIT,
    );

    const visible = queryApplicationMapCanvasEdges(
      index,
      viewport,
      undefined,
      new Map([['hub', { x: 100, y: 40 }]]),
    );
    const queryStats = index.getLastQueryStats();

    expect(queryStats.truncated).toBe(true);
    expect(index.getLastIncidentLimitCheckVisitCount()).toBeLessThanOrEqual(
      APPLICATION_MAP_TRANSIENT_EDGE_LIMIT + 1,
    );
    expect(queryStats.membershipVisits).toBeLessThanOrEqual(APPLICATION_MAP_TRANSIENT_EDGE_LIMIT);
    expect(queryStats.uniqueCandidateCount).toBeLessThanOrEqual(
      APPLICATION_MAP_TRANSIENT_EDGE_LIMIT,
    );
    expect(visible.length).toBeLessThanOrEqual(APPLICATION_MAP_CANVAS_EDGE_LIMIT);

    const autoPannedVisible = queryApplicationMapCanvasEdges(
      index,
      { minX: 9_600, minY: -200, maxX: 10_400, maxY: 400 },
      undefined,
      new Map([['hub', { x: 10_000, y: 0 }]]),
    );
    expect(autoPannedVisible.length).toBeGreaterThan(0);
    expect(autoPannedVisible[0]?.geometry.source.x).toBeGreaterThanOrEqual(10_000);
  }, 30_000);
});
