import { describe, expect, it } from 'vitest';
import {
  getWorkflowNodeBounds,
  layoutWorkflow,
  resolveWorkflowLayoutScope,
  routeWorkflow,
  type WorkflowLayoutDocument,
} from './index';

function chain(): WorkflowLayoutDocument {
  return {
    attrs: { layoutDirection: 'vertical', retain: 'business' },
    nodes: Array.from({ length: 4 }, (_, index) => ({
      id: `n${index}`,
      type: 'commonly',
      x: 0,
      y: index * 160,
      properties: { nodeName: `节点${index}`, nodeCode: String(index) },
      layout: { version: 1 as const, mode: 'auto' as const },
    })),
    edges: Array.from({ length: 3 }, (_, index) => ({
      id: `e${index}`,
      startNodeId: `n${index}`,
      endNodeId: `n${index + 1}`,
      properties: { transCondition: `value == ${index}` },
    })),
  };
}
async function routed(): Promise<WorkflowLayoutDocument> {
  return (await routeWorkflow(chain())).document;
}
const coordinates = (doc: WorkflowLayoutDocument) =>
  doc.nodes.map(({ id, x, y }) => ({ id, x, y }));

describe('constraint-aware workflow previews', () => {
  it('protects legacy and malformed position provenance without writing inferred metadata', async () => {
    const input = await routed();
    for (const node of input.nodes) delete node.layout;
    const result = await layoutWorkflow(input);
    expect(result.status).toBe('unchanged');
    expect(result.document).toEqual(input);
    expect(result.changes).toEqual({ nodeIds: [], edgeIds: [], groupIds: [], stageIds: [] });
    expect(
      result.protection
        .filter((entry) => entry.kind === 'node')
        .every((entry) => entry.reason === 'legacy-position'),
    ).toBe(true);
    input.nodes[1]!.layout = { mode: 'auto' } as never;
    const malformed = await layoutWorkflow(input);
    expect(malformed.status).toBe('blocked');
    expect(malformed.document).toEqual(input);
    expect(
      malformed.quality.issues.some(
        (issue) => issue.code === 'FLOW_LAYOUT_INVALID_ELEMENT_METADATA',
      ),
    ).toBe(true);
  });

  it('lays out only the movable middle between fixed endpoints, without restoring a full graph result', async () => {
    const input = await routed();
    input.nodes[0]!.layout!.fixed = true;
    input.nodes[3]!.layout!.fixed = true;
    input.nodes[1]!.y = 200;
    input.nodes[2]!.y = 200;
    const result = await layoutWorkflow(input, { operation: 'rearrange' });
    expect(result.status).toBe('candidate');
    expect(result.document.nodes[0]).toEqual(input.nodes[0]);
    expect(result.document.nodes[3]).toEqual(input.nodes[3]);
    expect(result.document.nodes[1]!.y).toBeLessThan(result.document.nodes[2]!.y);
    expect(
      result.quality.nodeOverlaps + result.quality.edgeNodeHits + result.quality.labelCollisions,
    ).toBe(0);
    expect(result.changes.nodeIds).toEqual(['n1', 'n2']);
  });

  it('selection preserves outside nodes, outside edges and boundary anchors', async () => {
    const input = await routed();
    input.nodes[1]!.y = 410;
    const result = await layoutWorkflow(input, {
      operation: 'rearrange',
      scope: { type: 'selection', nodeIds: ['n1'] },
    });
    expect(result.status).toBe('candidate');
    for (const index of [0, 2, 3]) expect(result.document.nodes[index]).toEqual(input.nodes[index]);
    expect(result.document.edges[2]).toEqual(input.edges[2]);
    expect(result.document.edges[0]!.layout!.points[0]).toEqual(input.edges[0]!.layout!.points[0]);
    expect(result.document.edges[1]!.layout!.points.at(-1)).toEqual(
      input.edges[1]!.layout!.points.at(-1),
    );
    expect(result.changes.nodeIds).toEqual(['n1']);
  });

  it.each(['group', 'stage'] as const)(
    'fixed %s expands selection and locks its internal routes even with reset',
    async (kind) => {
      const input = await routed();
      const id = 'region';
      input.nodes[1]!.properties![kind === 'group' ? 'groupId' : 'stageCode'] = id;
      input.nodes[2]!.properties![kind === 'group' ? 'groupId' : 'stageCode'] = id;
      if (kind === 'group')
        input.groups = [
          {
            id,
            x: -64,
            y: 80,
            width: 264,
            height: 380,
            layout: { version: 1, mode: 'auto', fixed: true },
          },
        ];
      else
        input.stages = [
          {
            stageCode: id,
            laneX: -64,
            laneY: 80,
            laneWidth: 264,
            laneHeight: 380,
            layout: { version: 1, mode: 'auto', fixed: true },
          },
        ];
      const scope =
        kind === 'group'
          ? { type: 'selection' as const, groupIds: [id] }
          : { type: 'selection' as const, stageIds: [id] };
      const expanded = resolveWorkflowLayoutScope(input, {
        operation: 'rearrange',
        scope,
        manualRoutes: 'reset',
      });
      expect(expanded.nodeIds).toEqual(['n1', 'n2']);
      expect(expanded.affectedEdgeIds).not.toContain('e1');
      expect(expanded.protection).toContainEqual({
        id: 'e1',
        kind: 'edge',
        reason: 'fixed-container-route',
      });
      const result = await layoutWorkflow(input, {
        operation: 'rearrange',
        scope,
        manualRoutes: 'reset',
      });
      expect(result.document.nodes).toEqual(input.nodes);
      expect(result.document.edges[1]).toEqual(input.edges[1]);
      expect(result.document.groups).toEqual(input.groups);
      expect(result.document.stages).toEqual(input.stages);
    },
  );

  it('keeps a manual edge byte-for-byte when routing unchanged endpoints', async () => {
    const input = await routed();
    input.edges[1]!.layout!.mode = 'manual';
    delete input.edges[1]!.sourceHandle;
    delete input.edges[1]!.targetHandle;
    const result = await routeWorkflow(input);
    expect(result.document.nodes).toEqual(input.nodes);
    expect(result.document.edges[1]).toEqual(input.edges[1]);
  });

  it('never replaces an unsafe hand path by an unrelated automatic path', async () => {
    const input = await routed();
    input.edges[0]!.layout!.mode = 'manual';
    input.nodes[1]!.x = 200;
    const result = await routeWorkflow(input);
    expect(result.status).toBe('blocked');
    expect(result.document).toEqual(input);
    expect(
      result.quality.issues.some((issue) => issue.code === 'FLOW_LAYOUT_CONSTRAINT_CONFLICT'),
    ).toBe(true);
    const reset = await routeWorkflow(input, { manualRoutes: 'reset' });
    expect(reset.status).toBe('candidate');
    expect(reset.document.edges[0]!.layout!.mode).toBe('auto');
    expect(coordinates(reset.document)).toEqual(coordinates(input));
  });

  it('rejects endpoint adaptation that would reverse a hand route through its own node', async () => {
    const input = chain();
    input.nodes = input.nodes.slice(0, 2);
    input.nodes[1]!.y = 300;
    input.edges = input.edges.slice(0, 1);
    input.edges[0]!.layout = {
      version: 1,
      mode: 'manual',
      sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
      targetPort: { side: 'top', offset: 0.5, mode: 'manual' },
      points: [
        { x: 68, y: 58 },
        { x: 68, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 250 },
        { x: 68, y: 250 },
        { x: 68, y: 300 },
      ],
    };
    input.nodes[0]!.y = 80;
    const result = await routeWorkflow(input);
    expect(result.status).toBe('blocked');
    expect(result.document).toEqual(input);
  });

  it('adapts safe hand-route endpoint legs while preserving the interior exactly', async () => {
    const input = chain();
    input.nodes = input.nodes.slice(0, 2);
    input.nodes[1]!.y = 300;
    input.edges = input.edges.slice(0, 1);
    input.edges[0]!.layout = {
      version: 1,
      mode: 'manual',
      sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
      targetPort: { side: 'top', offset: 0.5, mode: 'manual' },
      points: [
        { x: 68, y: 58 },
        { x: 68, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 250 },
        { x: 68, y: 250 },
        { x: 68, y: 300 },
      ],
    };
    input.nodes[0]!.x = 20;
    const result = await routeWorkflow(input);
    expect(result.status).toBe('candidate');
    expect(result.document.edges[0]!.layout!.mode).toBe('manual');
    expect(result.document.edges[0]!.layout!.points.slice(2, -2)).toEqual(
      input.edges[0]!.layout!.points.slice(2, -2),
    );
    expect(result.document.edges[0]!.layout!.points[0]).toEqual({ x: 88, y: 58 });
    expect(result.document.nodes).toEqual(input.nodes);
  });

  it('does not substitute an entire graph for an empty or unknown selection', async () => {
    const input = await routed();
    for (const nodeIds of [[], ['missing']]) {
      const result = await layoutWorkflow(input, {
        operation: 'rearrange',
        scope: { type: 'selection', nodeIds },
      });
      expect(result.status).toBe(nodeIds.length ? 'blocked' : 'unchanged');
      expect(result.document).toEqual(input);
      expect(result.changes.nodeIds).toEqual([]);
    }
  });

  it.each(['optimize', 'route'] as const)(
    'blocks direction changes in %s instead of applying it to frozen coordinates',
    async (operation) => {
      const input = await routed();
      const result = await layoutWorkflow(input, { operation, direction: 'horizontal' });
      expect(result.status).toBe('blocked');
      expect(result.document).toEqual(input);
      expect(
        result.quality.issues.some((issue) => issue.code === 'FLOW_LAYOUT_SCOPE_DIRECTION'),
      ).toBe(true);
    },
  );

  it('refuses a movable selection that cannot fit inside its unchanged group', async () => {
    const input = chain();
    input.nodes = input.nodes.slice(0, 2);
    input.edges = [];
    input.nodes[0]!.y = 70;
    input.nodes[1]!.y = 70;
    for (const node of input.nodes) node.properties!.groupId = 'g';
    input.groups = [{ id: 'g', x: -48, y: 0, width: 232, height: 180 }];
    const result = await layoutWorkflow(input, {
      operation: 'rearrange',
      scope: { type: 'selection', nodeIds: ['n1'] },
    });
    expect(result.status).toBe('blocked');
    expect(result.document).toEqual(input);
    expect(result.protection).toContainEqual({ id: 'g', kind: 'group', reason: 'outside-scope' });
  });

  it('keeps stage order and separate occupied bands including captions', async () => {
    const input = chain();
    input.nodes[0]!.properties!.stageCode = 'a';
    input.nodes[2]!.properties!.stageCode = 'a';
    input.nodes[1]!.properties!.stageCode = 'b';
    input.nodes[3]!.properties!.stageCode = 'b';
    input.stages = [
      { stageCode: 'a', laneOrder: 1, layout: { version: 1, mode: 'auto' } },
      { stageCode: 'b', laneOrder: 2, layout: { version: 1, mode: 'auto' } },
    ];
    const result = await layoutWorkflow(input, { operation: 'rearrange' });
    expect(result.status).toBe('candidate');
    const [a, b] = result.document.stages!;
    expect(Number(a!.laneY) + Number(a!.laneHeight)).toBeLessThanOrEqual(Number(b!.laneY));
    for (const node of result.document.nodes) {
      const stage = node.properties!.stageCode === 'a' ? a! : b!;
      const box = getWorkflowNodeBounds(node);
      expect(box.y).toBeGreaterThanOrEqual(Number(stage.laneY) + 47);
      expect(box.y + box.height).toBeLessThanOrEqual(
        Number(stage.laneY) + Number(stage.laneHeight) - 47,
      );
    }
  });

  it('improves soft branch balance without sacrificing safety or conditions', async () => {
    const input: WorkflowLayoutDocument = {
      nodes: [
        { id: 'fork', type: 'branch', x: 0, y: 0 },
        { id: 'a', type: 'commonly', x: -400, y: 200 },
        { id: 'b', type: 'commonly', x: -200, y: 200 },
        { id: 'join', type: 'end', x: 0, y: 400 },
      ],
      edges: [
        { id: 'fa', startNodeId: 'fork', endNodeId: 'a' },
        { id: 'fb', startNodeId: 'fork', endNodeId: 'b' },
        { id: 'aj', startNodeId: 'a', endNodeId: 'join' },
        { id: 'bj', startNodeId: 'b', endNodeId: 'join' },
      ],
    };
    const result = await layoutWorkflow(input, { operation: 'rearrange' });
    expect(result.status).toBe('candidate');
    expect(result.metrics.after.localBalance).toBeLessThan(result.metrics.before.localBalance);
    expect(
      result.quality.crossings +
        result.quality.nodeOverlaps +
        result.quality.edgeNodeHits +
        result.quality.labelCollisions,
    ).toBe(0);
    expect(result.metrics.after.area).toBeLessThan(result.metrics.before.area);
    expect(
      result.document.edges.map(({ id, startNodeId, endNodeId }) => ({
        id,
        startNodeId,
        endNodeId,
      })),
    ).toEqual(input.edges);
  });

  it('routes a three-exit branch with separate labels even when it has no common sink', async () => {
    const types = ['start', 'branch', 'commonly', 'commonly', 'commonly'];
    const input: WorkflowLayoutDocument = {
      nodes: types.map((type, i) => ({ id: `n${i}`, type, x: 0, y: 0 })),
      edges: [
        { id: 's', startNodeId: 'n0', endNodeId: 'n1' },
        ...[2, 3, 4].map((i, k) => ({
          id: `e${k}`,
          startNodeId: 'n1',
          endNodeId: `n${i}`,
          properties: { transName: `出口${k + 1}` },
        })),
      ],
    };
    const result = await layoutWorkflow(input, { operation: 'rearrange' });
    expect(result.status).toBe('candidate');
    expect(result.document.nodes[1]!.ports!.filter((port) => port.kind === 'source')).toHaveLength(
      3,
    );
    expect(
      result.quality.labelCollisions + result.quality.edgeNodeHits + result.quality.nodeOverlaps,
    ).toBe(0);
  });
});
