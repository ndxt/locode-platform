import { describe, expect, it } from 'vitest';
import type { GatewayEdge, GatewayNode, GatewayNodeKind } from '../types';
import { buildGatewayAutoLayout } from './gateway-auto-layout';

const NODE_WIDTH = 200;
const NODE_HEIGHT = 60;
const GRID_SIZE = 16;

function createNode(
  id: string,
  kind: GatewayNodeKind = 'script',
  config: Record<string, unknown> = {},
): GatewayNode {
  return {
    id,
    type: kind,
    position: { x: 0, y: 0 },
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    data: {
      kind,
      label: id,
      config,
    },
  } as GatewayNode;
}

function createEdge(
  id: string,
  source: string,
  target: string,
  sourceHandle = 'output',
  targetHandle = 'input',
): GatewayEdge {
  return {
    id,
    source,
    sourceHandle,
    target,
    targetHandle,
  };
}

function getPosition(result: ReturnType<typeof buildGatewayAutoLayout>, nodeId: string) {
  const position = result.positions.get(nodeId);
  expect(position).toBeDefined();
  return position!;
}

function boxesOverlap(left: { x: number; y: number }, right: { x: number; y: number }): boolean {
  return !(
    left.x + NODE_WIDTH <= right.x ||
    right.x + NODE_WIDTH <= left.x ||
    left.y + NODE_HEIGHT <= right.y ||
    right.y + NODE_HEIGHT <= left.y
  );
}

describe('gateway-auto-layout', () => {
  it('lays out a simple start-to-end flow from left to right', () => {
    const result = buildGatewayAutoLayout(
      [createNode('start-1', 'start'), createNode('end-1', 'end')],
      [createEdge('edge-default', 'start-1', 'end-1')],
    );

    expect(getPosition(result, 'end-1').x).toBeGreaterThan(getPosition(result, 'start-1').x);
  });

  it('lays out a simple start-to-end flow from top to bottom', () => {
    const result = buildGatewayAutoLayout(
      [createNode('start-1', 'start'), createNode('end-1', 'end')],
      [createEdge('edge-default', 'start-1', 'end-1')],
      { direction: 'vertical' },
    );

    expect(getPosition(result, 'end-1').y).toBeGreaterThan(getPosition(result, 'start-1').y);
  });

  it('separates branch children and keeps the fan-in node to the right', () => {
    const nodes = [
      createNode('start-1', 'start'),
      createNode('branch-1', 'branch'),
      createNode('query-1', 'query'),
      createNode('http-1', 'http'),
      createNode('end-1', 'end'),
    ];
    const result = buildGatewayAutoLayout(nodes, [
      createEdge('edge-start-branch', 'start-1', 'branch-1'),
      createEdge('edge-branch-query', 'branch-1', 'query-1'),
      createEdge('edge-branch-http', 'branch-1', 'http-1'),
      createEdge('edge-query-end', 'query-1', 'end-1'),
      createEdge('edge-http-end', 'http-1', 'end-1'),
    ]);

    const branchPosition = getPosition(result, 'branch-1');
    const queryPosition = getPosition(result, 'query-1');
    const httpPosition = getPosition(result, 'http-1');
    const endPosition = getPosition(result, 'end-1');

    expect(branchPosition.x).toBeGreaterThan(getPosition(result, 'start-1').x);
    expect(queryPosition.x).toBeGreaterThan(branchPosition.x);
    expect(httpPosition.x).toBeGreaterThan(branchPosition.x);
    expect(endPosition.x).toBeGreaterThan(Math.max(queryPosition.x, httpPosition.x));
    expect(boxesOverlap(queryPosition, httpPosition)).toBe(false);
  });

  it('orders branch targets by source handle order even when edges are stored differently', () => {
    const branchNode = createNode('branch-1', 'branch', {
      conditions: [
        { id: 'allow', name: '允许', expression: '${allow}', order: 1 },
        { id: 'deny', name: '拒绝', expression: '${deny}', order: 2 },
      ],
      elseBranch: true,
    });
    const result = buildGatewayAutoLayout(
      [
        createNode('start-1', 'start'),
        branchNode,
        createNode('allow-node', 'query'),
        createNode('deny-node', 'http'),
        createNode('else-node', 'script'),
        createNode('end-1', 'end'),
      ],
      [
        createEdge('edge-start-branch', 'start-1', 'branch-1'),
        createEdge('edge-else', 'branch-1', 'else-node', 'else'),
        createEdge('edge-deny', 'branch-1', 'deny-node', 'deny'),
        createEdge('edge-allow', 'branch-1', 'allow-node', 'allow'),
        createEdge('edge-allow-end', 'allow-node', 'end-1'),
        createEdge('edge-deny-end', 'deny-node', 'end-1'),
        createEdge('edge-else-end', 'else-node', 'end-1'),
      ],
    );

    expect(getPosition(result, 'allow-node').y).toBeLessThan(getPosition(result, 'deny-node').y);
    expect(getPosition(result, 'deny-node').y).toBeLessThan(getPosition(result, 'else-node').y);
  });

  it('orders vertical branch targets by source handle order on the x axis', () => {
    const branchNode = createNode('branch-1', 'branch', {
      conditions: [
        { id: 'allow', name: '允许', expression: '${allow}', order: 1 },
        { id: 'deny', name: '拒绝', expression: '${deny}', order: 2 },
      ],
      elseBranch: true,
    });
    const result = buildGatewayAutoLayout(
      [
        createNode('start-1', 'start'),
        branchNode,
        createNode('allow-node', 'query'),
        createNode('deny-node', 'http'),
        createNode('else-node', 'script'),
        createNode('end-1', 'end'),
      ],
      [
        createEdge('edge-start-branch', 'start-1', 'branch-1'),
        createEdge('edge-else', 'branch-1', 'else-node', 'else'),
        createEdge('edge-deny', 'branch-1', 'deny-node', 'deny'),
        createEdge('edge-allow', 'branch-1', 'allow-node', 'allow'),
        createEdge('edge-allow-end', 'allow-node', 'end-1'),
        createEdge('edge-deny-end', 'deny-node', 'end-1'),
        createEdge('edge-else-end', 'else-node', 'end-1'),
      ],
      { direction: 'vertical' },
    );

    expect(getPosition(result, 'allow-node').x).toBeLessThan(getPosition(result, 'deny-node').x);
    expect(getPosition(result, 'deny-node').x).toBeLessThan(getPosition(result, 'else-node').x);
  });

  it('keeps a horizontal flow on one row while it stays within the 150% viewport threshold', () => {
    const nodes = Array.from({ length: 5 }, (_, index) =>
      createNode(index === 0 ? 'start-1' : `script-${index}`, index === 0 ? 'start' : 'script'),
    );
    const edges = nodes
      .slice(1)
      .map((node, index) => createEdge(`edge-${index}`, nodes[index].id, node.id));
    const result = buildGatewayAutoLayout(nodes, edges, {
      direction: 'horizontal',
      viewportSize: { width: 1200, height: 600 },
    });

    expect(getPosition(result, 'script-1').y).toBe(getPosition(result, 'start-1').y);
    expect(getPosition(result, 'script-2').y).toBe(getPosition(result, 'start-1').y);
    expect(getPosition(result, 'script-3').y).toBe(getPosition(result, 'start-1').y);
    expect(getPosition(result, 'script-4').y).toBe(getPosition(result, 'start-1').y);
  });

  it('wraps a long horizontal flow when it exceeds the 150% viewport threshold', () => {
    const nodes = Array.from({ length: 7 }, (_, index) =>
      createNode(index === 0 ? 'start-1' : `script-${index}`, index === 0 ? 'start' : 'script'),
    );
    const edges = nodes
      .slice(1)
      .map((node, index) => createEdge(`edge-${index}`, nodes[index].id, node.id));
    const result = buildGatewayAutoLayout(nodes, edges, {
      direction: 'horizontal',
      viewportSize: { width: 640, height: 600 },
    });

    expect(getPosition(result, 'script-4').y).toBeGreaterThan(getPosition(result, 'start-1').y);
    expect(getPosition(result, 'script-4').x).toBeLessThan(getPosition(result, 'script-3').x);
  });

  it('wraps a long vertical flow when it exceeds the 150% viewport threshold', () => {
    const nodes = Array.from({ length: 7 }, (_, index) =>
      createNode(index === 0 ? 'start-1' : `script-${index}`, index === 0 ? 'start' : 'script'),
    );
    const edges = nodes
      .slice(1)
      .map((node, index) => createEdge(`edge-${index}`, nodes[index].id, node.id));
    const result = buildGatewayAutoLayout(nodes, edges, {
      direction: 'vertical',
      viewportSize: { width: 800, height: 400 },
    });

    expect(getPosition(result, 'script-5').x).toBeGreaterThan(getPosition(result, 'start-1').x);
    expect(getPosition(result, 'script-5').y).toBeLessThan(getPosition(result, 'script-4').y);
  });

  it('handles cycles without changing the edge data contract', () => {
    const result = buildGatewayAutoLayout(
      [
        createNode('start-1', 'start'),
        createNode('loop-1', 'loop-start'),
        createNode('end-1', 'end'),
      ],
      [
        createEdge('edge-start-loop', 'start-1', 'loop-1'),
        createEdge('edge-loop-start', 'loop-1', 'start-1'),
        createEdge('edge-loop-end', 'loop-1', 'end-1'),
      ],
    );

    expect(result.positions.size).toBe(3);
  });

  it('snaps all output positions to the 16px canvas grid', () => {
    const result = buildGatewayAutoLayout(
      [createNode('start-1', 'start'), createNode('script-1'), createNode('end-1', 'end')],
      [
        createEdge('edge-start-script', 'start-1', 'script-1'),
        createEdge('edge-script-end', 'script-1', 'end-1'),
      ],
    );

    result.positions.forEach((position) => {
      expect(position.x % GRID_SIZE).toBe(0);
      expect(position.y % GRID_SIZE).toBe(0);
    });
  });

  it('ignores self-loop and missing-node edges when building the layout graph', () => {
    const result = buildGatewayAutoLayout(
      [createNode('start-1', 'start'), createNode('end-1', 'end')],
      [
        createEdge('edge-self', 'start-1', 'start-1'),
        createEdge('edge-missing-source', 'missing', 'end-1'),
        createEdge('edge-missing-target', 'start-1', 'missing'),
      ],
    );

    expect(result.positions.size).toBe(2);
  });
});
