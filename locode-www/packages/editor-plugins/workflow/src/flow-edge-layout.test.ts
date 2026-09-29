import { describe, expect, it } from 'vitest';
import {
  moveFlowEdgeSegment,
  updateFlowEdgeAnchors,
  patchFlowEdgeProperties,
} from './flow-edge-layout';
import { flowDocumentToGraph } from './flow-document';
import type { FlowDocumentSchema } from './types';

describe('manual orthogonal workflow routes', () => {
  it('moves an interior segment on an eight pixel grid and retains fixed endpoints', () => {
    const points = [
      { x: 10, y: 20 },
      { x: 10, y: 80 },
      { x: 100, y: 80 },
      { x: 100, y: 140 },
    ];
    const moved = moveFlowEdgeSegment(points, 1, 101);
    expect(moved).toEqual([
      { x: 10, y: 20 },
      { x: 10, y: 104 },
      { x: 100, y: 104 },
      { x: 100, y: 140 },
    ]);
    expect(points[1]!.y).toBe(80);
  });

  it('creates endpoint leads when moving a single straight segment', () => {
    const points = [
      { x: 40, y: 20 },
      { x: 40, y: 140 },
    ];
    const moved = moveFlowEdgeSegment(points, 0, 91);
    expect(moved[0]).toEqual(points[0]);
    expect(moved.at(-1)).toEqual(points.at(-1));
    expect(moved.some((point) => point.x === 88)).toBe(true);
    for (let index = 1; index < moved.length; index++)
      expect(
        moved[index]!.x === moved[index - 1]!.x || moved[index]!.y === moved[index - 1]!.y,
      ).toBe(true);
  });

  it('reanchors moved nodes while retaining the manual interior route', () => {
    const document: FlowDocumentSchema = {
      id: 'manual',
      name: '',
      type: 'workflow-flow',
      attrs: {},
      nodes: [
        { id: 'a', type: 'commonly', x: 0, y: 0, properties: {} },
        { id: 'b', type: 'commonly', x: 200, y: 200, properties: {} },
      ],
      edges: [
        {
          id: 'ab',
          startNodeId: 'a',
          endNodeId: 'b',
          properties: {},
          layout: {
            version: 1,
            mode: 'manual',
            sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
            targetPort: { side: 'top', offset: 0.5, mode: 'auto' },
            points: [
              { x: 68, y: 58 },
              { x: 68, y: 100 },
              { x: 268, y: 100 },
              { x: 268, y: 200 },
            ],
          },
        },
      ],
    };
    const graph = flowDocumentToGraph(document);
    graph.nodes[0]!.position.x += 40;
    const edges = updateFlowEdgeAnchors(graph.edges, graph.nodes, 'vertical');
    expect(edges[0]!.data?.layout?.mode).toBe('manual');
    expect(edges[0]!.data?.layout?.points).toEqual([
      { x: 108, y: 58 },
      { x: 108, y: 100 },
      { x: 268, y: 100 },
      { x: 268, y: 200 },
    ]);
  });
  it('preserves manual route metadata when editing transition name or condition', () => {
    const layout = {
      version: 1 as const,
      mode: 'manual' as const,
      sourcePort: { side: 'bottom' as const, offset: 0.5, mode: 'manual' as const },
      targetPort: { side: 'top' as const, offset: 0.5, mode: 'auto' as const },
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 100 },
      ],
      labelPoint: { x: 0, y: 50 },
    };
    const edge = {
      id: 'ab',
      source: 'a',
      target: 'b',
      data: {
        properties: { transName: 'Old', transCondition: 'x=1' },
        layout,
        waypoints: layout.points,
        labelPoint: layout.labelPoint,
      },
    };
    const updated = patchFlowEdgeProperties(edge, { transName: 'New', transCondition: 'x==2' });
    expect(updated.label).toBe('New');
    expect(updated.data?.properties.transCondition).toBe('x==2');
    expect(updated.data?.layout).toBe(layout);
    expect(updated.data?.waypoints).toBe(layout.points);
    expect(updated.data?.labelPoint).toBe(layout.labelPoint);
  });
});
