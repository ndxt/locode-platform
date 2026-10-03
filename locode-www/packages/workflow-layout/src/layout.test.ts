import { describe, expect, it } from 'vitest';
import {
  getWorkflowNodeSize,
  getWorkflowPortAnchor,
  inspectWorkflowLayout,
  layoutWorkflow,
  routeWorkflow,
  type WorkflowLayoutDocument,
} from './index';

function graph(types: string[], links: Array<[number, number, string?]>): WorkflowLayoutDocument {
  return {
    attrs: { layoutDirection: 'vertical', custom: { retain: true } },
    nodes: types.map((type, index) => ({
      id: `n${index}`,
      type,
      x: 0,
      y: 0,
      layout: { version: 1, mode: 'auto' },
      properties: {
        nodeName: `节点${index}`,
        nodeCode: String(index),
        operation: `handler${index}`,
      },
    })),
    edges: links.map(([a, b, name], index) => ({
      id: `e${index}`,
      startNodeId: `n${a}`,
      endNodeId: `n${b}`,
      properties: {
        transName: name ?? `出口${index}`,
        transCondition: `result=='${index}'`,
        custom: { index },
      },
    })),
  };
}

function business(document: WorkflowLayoutDocument) {
  return {
    attrs: document.attrs,
    nodes: document.nodes.map(({ id, type, properties }) => ({ id, type, properties })),
    edges: document.edges.map(({ id, startNodeId, endNodeId, properties }) => ({
      id,
      startNodeId,
      endNodeId,
      properties,
    })),
  };
}
function assertOrthogonal(document: WorkflowLayoutDocument) {
  for (const edge of document.edges) {
    expect(edge.layout?.points.length).toBeGreaterThanOrEqual(2);
    const points = edge.layout!.points;
    for (let i = 1; i < points.length; i++)
      expect(
        Math.min(
          Math.abs(points[i]!.x - points[i - 1]!.x),
          Math.abs(points[i]!.y - points[i - 1]!.y),
        ),
      ).toBeLessThan(0.01);
  }
}
describe('shared workflow layout', () => {
  it.each(['vertical', 'horizontal'] as const)(
    'lays out a %s graph deterministically and preserves business data',
    async (direction) => {
      const input = graph(
        ['start', 'commonly', 'end'],
        [
          [0, 1],
          [1, 2],
        ],
      );
      const before = JSON.stringify(input);
      const first = await layoutWorkflow(input, { direction, operation: 'rearrange' });
      expect(first).toEqual(await layoutWorkflow(input, { direction, operation: 'rearrange' }));
      expect(JSON.stringify(input)).toBe(before);
      expect(business(first.document)).toEqual({
        ...business(input),
        attrs: { ...input.attrs, layoutDirection: direction },
      });
      expect(Object.hasOwn(first.document.attrs ?? {}, 'stageLayoutDirection')).toBe(false);
      expect(first.quality.issues).toEqual([]);
      const axis = direction === 'vertical' ? 'y' : 'x';
      expect(first.document.nodes[0]![axis]).toBeLessThan(first.document.nodes[1]![axis]);
      expect(first.document.nodes[1]![axis]).toBeLessThan(first.document.nodes[2]![axis]);
      assertOrthogonal(first.document);
    },
  );

  it.each([1, 2, 3, 5, 8])(
    'routes %i branch exits without duplicate anchors or overlapping nodes',
    async (count) => {
      const input = graph(
        ['start', 'branch', ...Array<string>(count).fill('commonly'), 'end'],
        [
          [0, 1],
          ...Array.from({ length: count }, (_, index): [number, number] => [1, index + 2]),
          ...Array.from({ length: count }, (_, index): [number, number] => [index + 2, count + 2]),
        ],
      );
      const { document, quality } = await layoutWorkflow(input);
      const anchors = document.edges
        .filter((edge) => edge.startNodeId === 'n1')
        .map((edge) => edge.layout!.points[0]);
      expect(new Set(anchors.map((point) => `${point!.x}:${point!.y}`)).size).toBe(count);
      expect(quality.nodeOverlaps).toBe(0);
      expect(quality.edgeNodeHits).toBe(0);
      expect(quality.issues.filter((issue) => issue.code === 'FLOW_LAYOUT_UNROUTED_EDGE')).toEqual(
        [],
      );
      assertOrthogonal(document);
    },
  );

  it('separates a correction loop from its main acceptance path, using a compact readable layout', async () => {
    // Sanitized topology: main path, optional correction chain, correction loop and timeout exit.
    const input = graph(
      [
        'start',
        'end',
        'commonly',
        'commonly',
        'auto',
        'commonly',
        'commonly',
        'commonly',
        'commonly',
        'commonly',
        'commonly',
        'commonly',
        'auto',
        'branch',
        'branch',
      ],
      [
        [2, 3, '核对完成'],
        [3, 4, '审核完成'],
        [13, 5, '需要补正'],
        [5, 6, '通知完毕'],
        [13, 8, '不需要补正'],
        [7, 8, '审核完毕'],
        [8, 9, '受理完毕'],
        [9, 10, '完成'],
        [14, 11, '超过30天未补件'],
        [6, 12, '完成'],
        [14, 7, '补件完成'],
        [0, 2, '登记完成'],
        [14, 6, '继续补件'],
        [10, 1, '完成'],
        [11, 1, '退件'],
        [4, 13, '结果分流'],
        [12, 14, '结果分流'],
      ],
    );
    const { document, quality } = await layoutWorkflow(input);
    expect(quality.nodeOverlaps).toBe(0);
    expect(quality.edgeNodeHits).toBe(0);
    expect(quality.labelCollisions).toBe(0);
    expect(quality.crossings).toBe(0);
    expect(quality.bounds.height).toBeLessThanOrEqual(2008 * 0.75);
    const mainCenters = [8, 9, 10].map((index) => {
      const node = document.nodes[index]!;
      return node.x + getWorkflowNodeSize(node).width / 2;
    });
    expect(Math.max(...mainCenters) - Math.min(...mainCenters)).toBeLessThan(0.01);
    expect(business(document)).toEqual(business(input));
    assertOrthogonal(document);
  });

  it('keeps manually routed paths, including mode and label position, on a read-only reroute', async () => {
    const { document } = await layoutWorkflow(
      graph(
        ['start', 'commonly', 'end'],
        [
          [0, 1],
          [1, 2],
        ],
      ),
    );
    document.edges[0]!.layout!.mode = 'manual';
    document.edges[0]!.layout!.sourcePort.mode = 'manual';
    const before = JSON.stringify(document.edges[0]!.layout);
    const result = await routeWorkflow(document);
    expect(JSON.stringify(result.document.edges[0]!.layout)).toBe(before);
    expect(result.document.nodes.map(({ x, y }) => ({ x, y }))).toEqual(
      document.nodes.map(({ x, y }) => ({ x, y })),
    );
  });

  it('retains legacy node manual ports without edge layout, including on cycle edges', async () => {
    const input = graph(
      ['commonly', 'commonly'],
      [
        [0, 1],
        [1, 0],
      ],
    );
    input.nodes[1]!.y = 240;
    input.nodes[0]!.ports = [
      { id: 'legacy-source', kind: 'source', side: 'right', offset: 0.7, mode: 'manual' },
      { id: 'legacy-target', kind: 'target', side: 'left', offset: 0.3, mode: 'manual' },
    ];
    input.nodes[1]!.ports = [
      { id: 'legacy-return', kind: 'source', side: 'left', offset: 0.7, mode: 'manual' },
    ];
    input.edges[0]!.sourceHandle = 'legacy-source';
    input.edges[1]!.sourceHandle = 'legacy-return';
    input.edges[1]!.targetHandle = 'legacy-target';
    const result = await routeWorkflow(input);
    expect(result.document.edges[0]!.layout?.sourcePort).toEqual({
      side: 'right',
      offset: 0.7,
      mode: 'manual',
    });
    expect(result.document.edges[1]!.layout?.sourcePort).toEqual({
      side: 'left',
      offset: 0.7,
      mode: 'manual',
    });
    expect(result.document.edges[1]!.layout?.targetPort).toEqual({
      side: 'left',
      offset: 0.3,
      mode: 'manual',
    });
    expect(
      result.document.nodes[0]!.ports?.find(
        (entry) => entry.id === result.document.edges[0]!.sourceHandle,
      ),
    ).toMatchObject({ side: 'right', offset: 0.7, mode: 'manual' });
    expect(result.document.nodes.map(({ x, y }) => ({ x, y }))).toEqual(
      input.nodes.map(({ x, y }) => ({ x, y })),
    );
    assertOrthogonal(result.document);
    const automatic = await layoutWorkflow(input, {
      operation: 'rearrange',
      manualRoutes: 'reset',
    });
    expect(
      automatic.document.edges.every(
        (edge) =>
          edge.layout?.sourcePort.mode === 'auto' && edge.layout?.targetPort.mode === 'auto',
      ),
    ).toBe(true);
  });

  it('uses actual circle anchors for eight distributed ports', () => {
    const node = { id: 'r', type: 'branch', x: 12, y: 28 };
    for (const side of ['top', 'right', 'bottom', 'left'] as const)
      for (let i = 0; i < 8; i++) {
        const point = getWorkflowPortAnchor(node, { side, offset: 0.08 + (i * 0.84) / 7 });
        expect(Math.hypot(point.x - 28, point.y - 44)).toBeCloseTo(16, 8);
      }
  });

  it('bridges ELK pixel-rounded ports to fractional circle anchors orthogonally', async () => {
    const input = graph(
      [
        'start',
        'end',
        'auto',
        'auto',
        'auto',
        'auto',
        'commonly',
        'commonly',
        'commonly',
        'auto',
        'commonly',
        'branch',
        'branch',
        'branch',
        'branch',
        'branch',
        'branch',
      ],
      [
        [0, 2],
        [11, 3],
        [12, 4],
        [13, 10],
        [14, 6],
        [12, 7],
        [15, 3],
        [6, 1],
        [14, 1],
        [13, 1],
        [11, 1],
        [16, 5],
        [16, 3],
        [10, 9],
        [15, 1],
        [2, 11],
        [3, 12],
        [4, 13],
        [5, 14],
        [7, 15],
        [9, 16],
      ],
    );
    const result = await layoutWorkflow(input);
    assertOrthogonal(result.document);
    expect(result.quality.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('reports real geometry failures with related IDs', () => {
    const input = graph(['commonly', 'commonly', 'commonly'], [[0, 2]]);
    input.nodes[1]!.x = 40;
    input.nodes[2]!.x = 300;
    input.edges[0]!.layout = {
      version: 1,
      mode: 'manual',
      sourcePort: { side: 'right', offset: 0.5, mode: 'manual' },
      targetPort: { side: 'left', offset: 0.5, mode: 'manual' },
      points: [
        { x: 136, y: 29 },
        { x: 300, y: 29 },
      ],
    };
    const quality = inspectWorkflowLayout(input);
    expect(quality.nodeOverlaps).toBe(1);
    expect(quality.edgeNodeHits).toBe(1);
    expect(
      quality.issues.find((issue) => issue.code === 'FLOW_LAYOUT_EDGE_NODE_HIT')?.nodeIds,
    ).toEqual(['n1']);
  });

  it('rejects fabricated off-node or diagonal routes instead of trusting supplied points', () => {
    const input = graph(['start', 'end'], [[0, 1]]);
    input.nodes[1]!.y = 160;
    input.edges[0]!.layout = {
      version: 1,
      mode: 'auto',
      sourcePort: { side: 'bottom', offset: 0.5, mode: 'auto' },
      targetPort: { side: 'top', offset: 0.5, mode: 'auto' },
      points: [
        { x: 999, y: 999 },
        { x: 1200, y: 1400 },
      ],
    };
    expect(
      inspectWorkflowLayout(input).issues.some(
        (issue) => issue.code === 'FLOW_LAYOUT_INVALID_ROUTE' && issue.severity === 'error',
      ),
    ).toBe(true);
  });

  it.each(['vertical', 'horizontal'] as const)(
    'compacts %s stages and groups without changing membership or stage order',
    async (direction) => {
      const input = graph(
        ['start', 'commonly', 'branch', 'commonly', 'end'],
        [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
        ],
      );
      input.stages = [
        { stageCode: 'first', laneOrder: 1, laneHeight: 1500 },
        { stageCode: 'second', laneOrder: 2, laneHeight: 1500 },
      ];
      input.nodes[1]!.properties!.stageCode = 'first';
      input.nodes[2]!.properties!.stageCode = 'first';
      input.nodes[3]!.properties!.stageCode = 'second';
      input.nodes[4]!.properties!.stageCode = 'second';
      input.nodes[1]!.properties!.groupId = 'group-1';
      input.nodes[2]!.properties!.groupId = 'group-1';
      input.groups = [
        {
          id: 'group-1',
          x: 0,
          y: 0,
          width: 400,
          height: 400,
          entryNodeId: 'n1',
          exits: [{ id: 'exit', nodeId: 'n2' }],
        },
      ];
      const result = await layoutWorkflow(input, { direction, operation: 'rearrange' });
      expect(business(result.document)).toEqual({
        ...business(input),
        attrs: { ...input.attrs, layoutDirection: direction },
      });
      expect(result.document.stages?.map((stage) => stage.stageCode)).toEqual(['first', 'second']);
      for (const stage of result.document.stages!) {
        expect(Number.isInteger(stage.laneX)).toBe(true);
        expect(Number.isInteger(stage.laneY)).toBe(true);
        for (const node of result.document.nodes.filter(
          (entry) => entry.properties?.stageCode === stage.stageCode,
        )) {
          const size = getWorkflowNodeSize(node);
          expect(node.x).toBeGreaterThanOrEqual(Number(stage.laneX) + 47);
          expect(node.y).toBeGreaterThanOrEqual(Number(stage.laneY) + 47);
          expect(node.x + size.width).toBeLessThanOrEqual(
            Number(stage.laneX) + Number(stage.laneWidth) - 47,
          );
          expect(node.y + size.height).toBeLessThanOrEqual(
            Number(stage.laneY) + Number(stage.laneHeight) - 47,
          );
        }
      }
      const group = result.document.groups![0]!;
      for (const node of result.document.nodes.filter(
        (entry) => entry.properties?.groupId === group.id,
      )) {
        const size = getWorkflowNodeSize(node);
        expect(node.x).toBeGreaterThanOrEqual(group.x + 47);
        expect(node.y).toBeGreaterThanOrEqual(group.y + 63);
        expect(node.x + size.width).toBeLessThanOrEqual(group.x + group.width - 47);
        expect(node.y + size.height).toBeLessThanOrEqual(group.y + group.height - 47);
      }
      expect(result.quality.nodeOverlaps + result.quality.edgeNodeHits).toBe(0);
      assertOrthogonal(result.document);
    },
  );

  it('returns a bounded diagnostic instead of starting an oversized layout', async () => {
    const input = graph(Array<string>(251).fill('commonly'), []);
    const result = await layoutWorkflow(input);
    expect(result.quality.issues.some((issue) => issue.code === 'FLOW_LAYOUT_BUDGET')).toBe(true);
    expect(result.document).toEqual(input);
  });

  it('handles a 47-node graph without unbounded pairwise searches', async () => {
    const types = ['start', ...Array<string>(45).fill('commonly'), 'end'];
    const links = Array.from({ length: 46 }, (_, index): [number, number] => [index, index + 1]);
    const start = performance.now();
    const { document, quality } = await layoutWorkflow(graph(types, links));
    expect(performance.now() - start).toBeLessThan(5000);
    expect(quality.nodeOverlaps + quality.edgeNodeHits).toBe(0);
    assertOrthogonal(document);
  });
});
