import { describe, expect, it } from 'vitest';
import {
  getWorkflowPortAnchor,
  inspectWorkflowLayout,
  layoutWorkflow,
  routeSegments,
  routeWorkflow,
  segmentHitsWorkflowNode,
  type WorkflowLayoutDocument,
  type WorkflowLayoutPort,
} from './index';

describe('endpoint bodies remain routing obstacles', () => {
  it.each(['commonly', 'branch'])(
    'routes a return edge around both %s endpoints without moving them',
    async (type) => {
      const input: WorkflowLayoutDocument = {
        nodes: [
          { id: 'a', type, x: 0, y: 0 },
          { id: 'b', type, x: 0, y: 240 },
        ],
        edges: [
          { id: 'forward', startNodeId: 'a', endNodeId: 'b' },
          { id: 'return', startNodeId: 'b', endNodeId: 'a' },
        ],
      };
      const result = await routeWorkflow(input);
      expect(result.status).toBe('candidate');
      expect(result.document.nodes).toEqual(input.nodes);
      expect(result.quality.edgeNodeHits).toBe(0);
      expect(result.quality.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
      const back = result.document.edges[1]!.layout!;
      expect(
        back.points.some((point) => point.x < 0 || point.x > (type === 'branch' ? 32 : 136)),
      ).toBe(true);
      for (const [a, b] of routeSegments(back.points))
        for (const node of input.nodes) expect(segmentHitsWorkflowNode(a, b, node)).toBe(false);
    },
  );

  it.each(['vertical', 'horizontal'] as const)(
    'routes a %s backwards link using the unchanged boundary ports',
    async (direction) => {
      const input: WorkflowLayoutDocument = {
        layout: { version: 1, direction, engineVersion: 'test' },
        nodes: [
          { id: 'a', type: 'commonly', x: 0, y: 0 },
          {
            id: 'b',
            type: 'commonly',
            x: direction === 'horizontal' ? 260 : 0,
            y: direction === 'vertical' ? 260 : 0,
          },
        ],
        edges: [{ id: 'back', startNodeId: 'b', endNodeId: 'a' }],
      };
      const result = await routeWorkflow(input);
      expect(result.status).toBe('candidate');
      expect(result.document.nodes).toEqual(input.nodes);
      expect(result.document.edges[0]!.layout!.sourcePort.side).toBe(
        direction === 'vertical' ? 'bottom' : 'right',
      );
      expect(result.quality.edgeNodeHits + result.quality.nodeOverlaps).toBe(0);
    },
  );

  it.each(['commonly', 'branch'])(
    'creates a nondegenerate %s self loop in route and full rearrange modes',
    async (type) => {
      const input: WorkflowLayoutDocument = {
        nodes: [{ id: 'a', type, x: 0, y: 0 }],
        edges: [{ id: 'loop', startNodeId: 'a', endNodeId: 'a' }],
      };
      for (const operation of ['route', 'rearrange'] as const) {
        const result = await layoutWorkflow(input, { operation });
        expect(result.status).toBe('candidate');
        expect(result.quality.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
        const points = result.document.edges[0]!.layout!.points;
        expect(
          Math.max(...points.map((point) => point.x)) - Math.min(...points.map((point) => point.x)),
        ).toBeGreaterThan(1);
        expect(
          Math.max(...points.map((point) => point.y)) - Math.min(...points.map((point) => point.y)),
        ).toBeGreaterThan(1);
        for (const [a, b] of routeSegments(points))
          expect(segmentHitsWorkflowNode(a, b, result.document.nodes[0]!)).toBe(false);
      }
    },
  );

  it('rejects previously accepted hand routes through their own source and target bodies', async () => {
    const input: WorkflowLayoutDocument = {
      nodes: [
        { id: 'a', type: 'commonly', x: 0, y: 0 },
        { id: 'b', type: 'commonly', x: 0, y: 240 },
      ],
      edges: [
        {
          id: 'bad',
          startNodeId: 'b',
          endNodeId: 'a',
          layout: {
            version: 1,
            mode: 'manual',
            sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
            targetPort: { side: 'top', offset: 0.5, mode: 'manual' },
            points: [
              { x: 68, y: 298 },
              { x: 68, y: 314 },
              { x: 68, y: -16 },
              { x: 68, y: 0 },
            ],
          },
        },
      ],
    };
    const quality = inspectWorkflowLayout(input);
    expect(quality.edgeNodeHits).toBe(2);
    expect(
      quality.issues
        .filter((issue) => issue.code === 'FLOW_LAYOUT_EDGE_NODE_HIT')
        .map((issue) => issue.nodeIds[0])
        .sort(),
    ).toEqual(['a', 'b']);
    const result = await routeWorkflow(input);
    expect(result.status).toBe('blocked');
    expect(result.document).toEqual(input);
  });

  it('accepts circle stubs on all sides and distributed offsets while rejecting inward movement', () => {
    const node = { id: 'r', type: 'branch', x: 10, y: 20 };
    for (const side of ['top', 'right', 'bottom', 'left'] as const)
      for (const offset of [0.08, 0.16, 0.5, 0.84, 0.92]) {
        const port: WorkflowLayoutPort = { side, offset, mode: 'manual' },
          anchor = getWorkflowPortAnchor(node, port);
        const dx = side === 'left' ? -16 : side === 'right' ? 16 : 0,
          dy = side === 'top' ? -16 : side === 'bottom' ? 16 : 0;
        expect(segmentHitsWorkflowNode(anchor, { x: anchor.x + dx, y: anchor.y + dy }, node)).toBe(
          false,
        );
        expect(segmentHitsWorkflowNode(anchor, { x: anchor.x - dx, y: anchor.y - dy }, node)).toBe(
          true,
        );
      }
  });
});
