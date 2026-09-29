import { describe, expect, it } from 'vitest';
import { flowDocumentToBackendFormat } from './flow-backend-format';
import { flowDocumentToGraph, flowGraphToDocument } from './flow-document';
import { applyWorkflowAutoLayout } from './flow-auto-layout';
import { FLOW_NODE_HEIGHT, getFlowNodeFallbackSize } from './flow-node-ports';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowEdgeWaypoint,
  FlowNodePort,
} from './types';

const TEST_NODE_HEIGHT = FLOW_NODE_HEIGHT;

function createLinearDocument(): FlowDocumentSchema {
  return {
    id: 'flow-layout',
    name: '布局测试',
    type: 'workflow-flow',
    attrs: {
      flowName: '布局测试',
      layoutDirection: 'vertical',
      stageLayoutDirection: 'vertical',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 0,
        y: 0,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'commonly-1',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '处理', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'end-1',
        type: 'end',
        x: 0,
        y: 0,
        properties: { nodeName: '结束', nodeType: 'F', label: '结束' },
      },
    ],
    edges: [
      {
        id: 'edge-1',
        startNodeId: 'start-1',
        endNodeId: 'commonly-1',
        properties: {},
      },
      {
        id: 'edge-2',
        startNodeId: 'commonly-1',
        endNodeId: 'end-1',
        properties: {},
      },
    ],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

function createBranchDocument(routeCount = 2): FlowDocumentSchema {
  const routeNodes = Array.from({ length: routeCount }, (_, index) => ({
    id: `route-${index + 1}`,
    type: 'commonly' as const,
    x: 0,
    y: 0,
    properties: {
      nodeName: `出口${index + 1}`,
      nodeType: 'C',
      label: '交互操作',
    },
  }));
  return {
    id: 'flow-branch-layout',
    name: '分支布局测试',
    type: 'workflow-flow',
    attrs: {
      flowName: '分支布局测试',
      layoutDirection: 'vertical',
      stageLayoutDirection: 'vertical',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 0,
        y: 0,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'branch-1',
        type: 'branch',
        x: 0,
        y: 0,
        properties: { nodeName: '是否通过', nodeType: 'R', optType: 'D', label: '分支' },
      },
      ...routeNodes,
    ],
    edges: [
      {
        id: 'edge-start-branch',
        startNodeId: 'start-1',
        endNodeId: 'branch-1',
        properties: {},
      },
      ...routeNodes.map((node, index) => ({
        id: `edge-branch-${index + 1}`,
        startNodeId: 'branch-1',
        endNodeId: node.id,
        properties: {
          transName: `出口${index + 1}`,
          transCondition: index === 0 ? 'else' : `expr${index + 1}`,
        },
      })),
    ],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

function createForkJoinDocument(): FlowDocumentSchema {
  return {
    id: 'flow-fork-join-layout',
    name: '分支汇合布局测试',
    type: 'workflow-flow',
    attrs: {
      flowName: '分支汇合布局测试',
      layoutDirection: 'vertical',
      stageLayoutDirection: 'vertical',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 0,
        y: 0,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'branch-1',
        type: 'branch',
        x: 0,
        y: 0,
        properties: { nodeName: '是否通过', nodeType: 'R', optType: 'D', label: '分支' },
      },
      {
        id: 'route-left',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '左侧审批', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'route-right',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '右侧审批', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'end-1',
        type: 'end',
        x: 0,
        y: 0,
        properties: { nodeName: '结束', nodeType: 'F', label: '结束' },
      },
    ],
    edges: [
      {
        id: 'edge-start-branch',
        startNodeId: 'start-1',
        endNodeId: 'branch-1',
        properties: {},
      },
      {
        id: 'edge-left',
        startNodeId: 'branch-1',
        endNodeId: 'route-left',
        properties: { transName: '左侧', transCondition: 'else' },
      },
      {
        id: 'edge-right',
        startNodeId: 'branch-1',
        endNodeId: 'route-right',
        properties: { transName: '右侧', transCondition: 'right' },
      },
      {
        id: 'edge-left-end',
        startNodeId: 'route-left',
        endNodeId: 'end-1',
        properties: {},
      },
      {
        id: 'edge-right-end',
        startNodeId: 'route-right',
        endNodeId: 'end-1',
        properties: {},
      },
    ],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

function createBranchJoinDocument(): FlowDocumentSchema {
  return {
    id: 'flow-branch-join-layout',
    name: '多入汇合布局测试',
    type: 'workflow-flow',
    attrs: {
      flowName: '多入汇合布局测试',
      layoutDirection: 'vertical',
      stageLayoutDirection: 'vertical',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 0,
        y: 0,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'budget-branch',
        type: 'branch',
        x: 0,
        y: 0,
        properties: { nodeName: '是否有预算', nodeType: 'R', optType: 'D', label: '分支' },
      },
      {
        id: 'budget-review',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '预算人审批', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'department-review',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '部门长审批', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'area-branch',
        type: 'branch',
        x: 0,
        y: 0,
        properties: {
          nodeName: '判断西安还是南大先腾本部',
          nodeType: 'R',
          optType: 'D',
          label: '分支',
        },
      },
      {
        id: 'xian-review',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '西安人事', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'nanda-review',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '南大先腾人事', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'end-1',
        type: 'end',
        x: 0,
        y: 0,
        properties: { nodeName: '结束', nodeType: 'F', label: '结束' },
      },
    ],
    edges: [
      {
        id: 'edge-start-budget',
        startNodeId: 'start-1',
        endNodeId: 'budget-branch',
        properties: {},
      },
      {
        id: 'edge-budget-yes',
        startNodeId: 'budget-branch',
        endNodeId: 'budget-review',
        properties: { transName: '有预算', transCondition: 'hasBudget' },
      },
      {
        id: 'edge-budget-no',
        startNodeId: 'budget-branch',
        endNodeId: 'department-review',
        properties: { transName: '没预算', transCondition: 'else' },
      },
      {
        id: 'edge-budget-review-department',
        startNodeId: 'budget-review',
        endNodeId: 'department-review',
        properties: {},
      },
      {
        id: 'edge-department-area',
        startNodeId: 'department-review',
        endNodeId: 'area-branch',
        properties: {},
      },
      {
        id: 'edge-area-xian',
        startNodeId: 'area-branch',
        endNodeId: 'xian-review',
        properties: { transName: '西安', transCondition: 'xian' },
      },
      {
        id: 'edge-area-nanda',
        startNodeId: 'area-branch',
        endNodeId: 'nanda-review',
        properties: { transName: '南大先腾', transCondition: 'nanda' },
      },
      {
        id: 'edge-xian-end',
        startNodeId: 'xian-review',
        endNodeId: 'end-1',
        properties: {},
      },
      {
        id: 'edge-nanda-end',
        startNodeId: 'nanda-review',
        endNodeId: 'end-1',
        properties: {},
      },
    ],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

function getNodeCenterX(node: FlowCanvasNode): number {
  return node.position.x + getFlowNodeFallbackSize(node.data.nodeType).width / 2;
}

function getNodeCenterY(node: FlowCanvasNode): number {
  return node.position.y + getFlowNodeFallbackSize(node.data.nodeType).height / 2;
}

function getTestNodeRect(node: FlowCanvasNode): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const size = getFlowNodeFallbackSize(node.data.nodeType);
  return {
    x: node.position.x,
    y: node.position.y,
    width: size.width,
    height: size.height,
  };
}

function getTestPortAnchor(node: FlowCanvasNode, port: FlowNodePort): FlowEdgeWaypoint {
  const rect = getTestNodeRect(node);
  if (port.side === 'left') {
    return { x: rect.x, y: rect.y + rect.height * port.offset };
  }
  if (port.side === 'right') {
    return { x: rect.x + rect.width, y: rect.y + rect.height * port.offset };
  }
  if (port.side === 'top') {
    return { x: rect.x + rect.width * port.offset, y: rect.y };
  }
  return { x: rect.x + rect.width * port.offset, y: rect.y + rect.height };
}

function getTestEdgePoints(edge: FlowCanvasEdge, nodes: FlowCanvasNode[]): FlowEdgeWaypoint[] {
  const sourceNode = nodes.find((node) => node.id === edge.source);
  const targetNode = nodes.find((node) => node.id === edge.target);
  const sourcePort = sourceNode?.data.ports?.find((port) => port.id === edge.sourceHandle);
  const targetPort = targetNode?.data.ports?.find((port) => port.id === edge.targetHandle);
  if (!sourceNode || !targetNode || !sourcePort || !targetPort) {
    return edge.data?.waypoints ?? [];
  }
  return [
    getTestPortAnchor(sourceNode, sourcePort),
    ...(edge.data?.waypoints ?? []),
    getTestPortAnchor(targetNode, targetPort),
  ];
}

function getTestEdgeSegments(
  edge: FlowCanvasEdge,
  nodes: FlowCanvasNode[],
): Array<{ start: FlowEdgeWaypoint; end: FlowEdgeWaypoint }> {
  const points = getTestEdgePoints(edge, nodes);
  const segments: Array<{ start: FlowEdgeWaypoint; end: FlowEdgeWaypoint }> = [];
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (!start || !end || (start.x === end.x && start.y === end.y)) {
      continue;
    }
    segments.push({ start, end });
  }
  return segments;
}

function getTestEdgeRouteLength(edge: FlowCanvasEdge, nodes: FlowCanvasNode[]): number {
  return getTestEdgeSegments(edge, nodes).reduce(
    (sum, segment) =>
      sum + Math.abs(segment.end.x - segment.start.x) + Math.abs(segment.end.y - segment.start.y),
    0,
  );
}

function getHorizontalSegmentYs(edge: FlowCanvasEdge, nodes: FlowCanvasNode[]): number[] {
  return getTestEdgeSegments(edge, nodes)
    .filter((segment) => Math.abs(segment.start.y - segment.end.y) <= 0.1)
    .map((segment) => segment.start.y);
}

function rangesOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number,
) {
  return (
    Math.max(Math.min(firstStart, firstEnd), Math.min(secondStart, secondEnd)) <
    Math.min(Math.max(firstStart, firstEnd), Math.max(secondStart, secondEnd))
  );
}

function segmentIntersectsNodeRect(
  start: FlowEdgeWaypoint,
  end: FlowEdgeWaypoint,
  node: FlowCanvasNode,
): boolean {
  const rect = getTestNodeRect(node);
  if (Math.abs(start.x - end.x) <= 0.1) {
    return (
      start.x > rect.x &&
      start.x < rect.x + rect.width &&
      rangesOverlap(start.y, end.y, rect.y, rect.y + rect.height)
    );
  }
  if (Math.abs(start.y - end.y) <= 0.1) {
    return (
      start.y > rect.y &&
      start.y < rect.y + rect.height &&
      rangesOverlap(start.x, end.x, rect.x, rect.x + rect.width)
    );
  }
  return false;
}

function edgeIntersectsNonEndpointNode(edge: FlowCanvasEdge, nodes: FlowCanvasNode[]): boolean {
  const points = getTestEdgePoints(edge, nodes);
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (!start || !end) {
      continue;
    }
    for (const node of nodes) {
      if (node.id === edge.source || node.id === edge.target) {
        continue;
      }
      if (segmentIntersectsNodeRect(start, end, node)) {
        return true;
      }
    }
  }
  return false;
}

function segmentsCross(
  firstStart: FlowEdgeWaypoint,
  firstEnd: FlowEdgeWaypoint,
  secondStart: FlowEdgeWaypoint,
  secondEnd: FlowEdgeWaypoint,
): boolean {
  const firstHorizontal = Math.abs(firstStart.y - firstEnd.y) <= 0.1;
  const secondHorizontal = Math.abs(secondStart.y - secondEnd.y) <= 0.1;
  if (firstHorizontal === secondHorizontal) {
    return false;
  }
  const horizontalStart = firstHorizontal ? firstStart : secondStart;
  const horizontalEnd = firstHorizontal ? firstEnd : secondEnd;
  const verticalStart = firstHorizontal ? secondStart : firstStart;
  const verticalEnd = firstHorizontal ? secondEnd : firstEnd;
  const crossingX = verticalStart.x;
  const crossingY = horizontalStart.y;
  return (
    crossingX > Math.min(horizontalStart.x, horizontalEnd.x) + 1 &&
    crossingX < Math.max(horizontalStart.x, horizontalEnd.x) - 1 &&
    crossingY > Math.min(verticalStart.y, verticalEnd.y) + 1 &&
    crossingY < Math.max(verticalStart.y, verticalEnd.y) - 1
  );
}

function edgesCross(
  firstEdge: FlowCanvasEdge,
  secondEdge: FlowCanvasEdge,
  nodes: FlowCanvasNode[],
) {
  const firstPoints = getTestEdgePoints(firstEdge, nodes);
  const secondPoints = getTestEdgePoints(secondEdge, nodes);
  for (let firstIndex = 1; firstIndex < firstPoints.length; firstIndex += 1) {
    const firstStart = firstPoints[firstIndex - 1];
    const firstEnd = firstPoints[firstIndex];
    if (!firstStart || !firstEnd) {
      continue;
    }
    for (let secondIndex = 1; secondIndex < secondPoints.length; secondIndex += 1) {
      const secondStart = secondPoints[secondIndex - 1];
      const secondEnd = secondPoints[secondIndex];
      if (!secondStart || !secondEnd) {
        continue;
      }
      if (segmentsCross(firstStart, firstEnd, secondStart, secondEnd)) {
        return true;
      }
    }
  }
  return false;
}

describe('workflow auto layout', () => {
  it('preserves frontend node ports through document graph conversion', () => {
    const document = createLinearDocument();
    document.nodes[1]!.ports = [
      {
        id: 'source:edge-2',
        kind: 'source',
        side: 'right',
        offset: 0.25,
        mode: 'manual',
      },
    ];

    const graph = flowDocumentToGraph(document);
    const nextDocument = flowGraphToDocument({
      id: document.id,
      name: document.name,
      attrs: document.attrs,
      nodes: graph.nodes,
      edges: graph.edges,
      stages: graph.stages,
    });

    expect(nextDocument.nodes.find((node) => node.id === 'commonly-1')?.ports).toEqual([
      {
        id: 'source:edge-2',
        kind: 'source',
        side: 'right',
        offset: 0.25,
        mode: 'manual',
      },
    ]);
  });

  it('persists frontend ports into the backend payload', () => {
    const document = createLinearDocument();
    document.nodes[0]!.ports = [
      {
        id: 'source:edge-1',
        kind: 'source',
        side: 'bottom',
        offset: 0.5,
        mode: 'auto',
      },
    ];

    const backendPayload = flowDocumentToBackendFormat(document);

    expect(backendPayload.nodeList[0]?.ports).toEqual([
      {
        id: 'source:edge-1',
        kind: 'source',
        side: 'bottom',
        offset: 0.5,
        mode: 'auto',
      },
    ]);
    expect(backendPayload.nodeList[0]?.nodeId).toBe('start-1');
  });

  it('lays out a linear flow top to bottom and assigns vertical ports', async () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const start = layout.nodes.find((node) => node.id === 'start-1');
    const commonly = layout.nodes.find((node) => node.id === 'commonly-1');
    const end = layout.nodes.find((node) => node.id === 'end-1');

    expect(start?.position.y).toBeLessThan(commonly?.position.y ?? 0);
    expect(commonly?.position.y).toBeLessThan(end?.position.y ?? 0);
    expect(start?.data.ports?.find((port) => port.id === 'source:edge-1')).toMatchObject({
      kind: 'source',
      side: 'bottom',
      offset: 0.5,
    });
    expect(commonly?.data.ports?.find((port) => port.id === 'target:edge-1')).toMatchObject({
      kind: 'target',
      side: 'top',
      offset: 0.5,
    });
  });

  it('lays out a linear flow left to right and assigns horizontal ports', async () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'horizontal',
    });
    const start = layout.nodes.find((node) => node.id === 'start-1');
    const commonly = layout.nodes.find((node) => node.id === 'commonly-1');
    const end = layout.nodes.find((node) => node.id === 'end-1');

    expect(start?.position.x).toBeLessThan(commonly?.position.x ?? 0);
    expect(commonly?.position.x).toBeLessThan(end?.position.x ?? 0);
    expect(start?.data.ports?.find((port) => port.id === 'source:edge-1')).toMatchObject({
      kind: 'source',
      side: 'right',
      offset: 0.5,
    });
    expect(commonly?.data.ports?.find((port) => port.id === 'target:edge-1')).toMatchObject({
      kind: 'target',
      side: 'left',
      offset: 0.5,
    });
  });

  it('spreads branch route ports instead of merging them at the center', async () => {
    const graph = flowDocumentToGraph(createBranchDocument(3));
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const branch = layout.nodes.find((node) => node.id === 'branch-1');
    const sourcePorts =
      branch?.data.ports
        ?.filter((port) => port.kind === 'source')
        .sort((left, right) =>
          left.side === right.side
            ? left.offset - right.offset
            : left.side.localeCompare(right.side),
        ) ?? [];

    expect(sourcePorts).toHaveLength(3);
    for (const port of sourcePorts) {
      expect(port.offset).toBeGreaterThanOrEqual(0.16);
      expect(port.offset).toBeLessThanOrEqual(0.84);
    }
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const offsets = sourcePorts
        .filter((port) => port.side === side)
        .map((port) => port.offset)
        .sort((left, right) => left - right);
      for (let index = 1; index < offsets.length; index += 1) {
        expect(offsets[index]! - offsets[index - 1]!).toBeGreaterThan(0.05);
      }
    }
  });

  it('recalculates connected manual ports when auto layout runs', async () => {
    const document = createBranchDocument(2);
    document.nodes.find((node) => node.id === 'branch-1')!.ports = [
      {
        id: 'branch-route-edge-branch-1',
        kind: 'source',
        side: 'right',
        offset: 0.25,
        mode: 'manual',
      },
    ];
    const graph = flowDocumentToGraph(document);
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const branch = layout.nodes.find((node) => node.id === 'branch-1');
    const port = branch?.data.ports?.find((item) => item.id === 'branch-route-edge-branch-1');

    expect(port).toMatchObject({
      id: 'branch-route-edge-branch-1',
      kind: 'source',
      mode: 'auto',
    });
    expect(port?.offset).toBeGreaterThanOrEqual(0.16);
    expect(port?.offset).toBeLessThanOrEqual(0.84);
    expect(port?.side).not.toBe('right');
    expect(port?.offset).not.toBe(0.25);
  });

  it('balances branch targets around the branch in vertical layout', async () => {
    const graph = flowDocumentToGraph(createBranchDocument(2));
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const branch = layout.nodes.find((node) => node.id === 'branch-1');
    const firstRoute = layout.nodes.find((node) => node.id === 'route-1');
    const secondRoute = layout.nodes.find((node) => node.id === 'route-2');

    expect(firstRoute?.position.x ?? 0).toBeLessThan(branch?.position.x ?? 0);
    expect(secondRoute?.position.x ?? 0).toBeGreaterThan(branch?.position.x ?? 0);
  });

  it('routes diagonal branch exits through relative convex waypoints', async () => {
    const graph = flowDocumentToGraph(createBranchDocument(2));
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const leftEdge = layout.edges.find((candidate) => candidate.id === 'edge-branch-1');
    const edge = layout.edges.find((candidate) => candidate.id === 'edge-branch-2');
    const branch = layout.nodes.find((node) => node.id === 'branch-1');
    const leftRoute = layout.nodes.find((node) => node.id === 'route-1');
    const route = layout.nodes.find((node) => node.id === 'route-2');
    const leftSourcePort = branch?.data.ports?.find((port) => port.id === leftEdge?.sourceHandle);
    const leftTargetPort = leftRoute?.data.ports?.find(
      (port) => port.id === leftEdge?.targetHandle,
    );
    const sourcePort = branch?.data.ports?.find((port) => port.id === edge?.sourceHandle);
    const targetPort = route?.data.ports?.find((port) => port.id === edge?.targetHandle);
    const leftPoints = leftEdge ? getTestEdgePoints(leftEdge, layout.nodes) : [];
    const points = edge ? getTestEdgePoints(edge, layout.nodes) : [];
    const leftSourceAnchor = leftPoints[0];
    const leftFirstWaypoint = leftPoints[1];
    const sourceAnchor = points[0];
    const firstWaypoint = points[1];
    const lastWaypoint = points[points.length - 2];
    const targetAnchor = points[points.length - 1];

    expect(leftSourcePort).toMatchObject({ mode: 'auto', side: 'left' });
    expect(leftTargetPort).toMatchObject({ mode: 'auto', side: 'top' });
    expect(sourcePort).toMatchObject({ mode: 'auto', side: 'right' });
    expect(targetPort).toMatchObject({ mode: 'auto', side: 'top' });
    expect(leftSourcePort?.offset).toBe(0.5);
    expect(leftTargetPort?.offset).toBe(0.5);
    expect(sourcePort?.offset).toBe(0.5);
    expect(targetPort?.offset).toBe(0.5);
    expect(
      leftSourceAnchor && leftFirstWaypoint ? leftFirstWaypoint.x < leftSourceAnchor.x : false,
    ).toBe(true);
    expect(sourceAnchor && firstWaypoint ? firstWaypoint.x > sourceAnchor.x : false).toBe(true);
    expect(lastWaypoint && targetAnchor ? lastWaypoint.y < targetAnchor.y : false).toBe(true);
    expect(edge?.data?.waypoints?.length ?? 99).toBeLessThanOrEqual(4);
    expect(edge ? edgeIntersectsNonEndpointNode(edge, layout.nodes) : true).toBe(false);
  });

  it('balances branch targets around the branch in horizontal layout', async () => {
    const graph = flowDocumentToGraph(createBranchDocument(2));
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'horizontal',
    });
    const branch = layout.nodes.find((node) => node.id === 'branch-1');
    const firstRoute = layout.nodes.find((node) => node.id === 'route-1');
    const secondRoute = layout.nodes.find((node) => node.id === 'route-2');

    expect(firstRoute?.position.y ?? 0).toBeLessThan(branch?.position.y ?? 0);
    expect(secondRoute?.position.y ?? 0).toBeGreaterThan(branch?.position.y ?? 0);
    const firstEdge = layout.edges.find((edge) => edge.id === 'edge-branch-1');
    const secondEdge = layout.edges.find((edge) => edge.id === 'edge-branch-2');
    expect(branch?.data.ports?.find((port) => port.id === firstEdge?.sourceHandle)).toMatchObject({
      side: 'top',
    });
    expect(
      firstRoute?.data.ports?.find((port) => port.id === firstEdge?.targetHandle),
    ).toMatchObject({
      side: 'left',
    });
    expect(branch?.data.ports?.find((port) => port.id === secondEdge?.sourceHandle)).toMatchObject({
      side: 'bottom',
    });
    expect(
      secondRoute?.data.ports?.find((port) => port.id === secondEdge?.targetHandle),
    ).toMatchObject({
      side: 'left',
    });
  });

  it('keeps spine nodes centered and routes fork-join edges through separated waypoints', async () => {
    const graph = flowDocumentToGraph(createForkJoinDocument());
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const start = layout.nodes.find((node) => node.id === 'start-1');
    const branch = layout.nodes.find((node) => node.id === 'branch-1');
    const leftRoute = layout.nodes.find((node) => node.id === 'route-left');
    const rightRoute = layout.nodes.find((node) => node.id === 'route-right');
    const end = layout.nodes.find((node) => node.id === 'end-1');
    const incomingEndEdges = layout.edges.filter((edge) => edge.target === 'end-1');

    expect(start && branch ? Math.abs(getNodeCenterX(start) - getNodeCenterX(branch)) : 999).toBe(
      0,
    );
    expect(end && branch ? Math.abs(getNodeCenterX(end) - getNodeCenterX(branch)) : 999).toBe(0);
    expect(leftRoute?.position.x ?? 0).toBeLessThan(branch?.position.x ?? 0);
    expect(rightRoute?.position.x ?? 0).toBeGreaterThan(branch?.position.x ?? 0);
    expect(incomingEndEdges.every((edge) => (edge.data?.waypoints?.length ?? 0) > 0)).toBe(true);
    expect(JSON.stringify(incomingEndEdges[0]?.data?.waypoints)).not.toBe(
      JSON.stringify(incomingEndEdges[1]?.data?.waypoints),
    );
  });

  it('keeps multi-input join nodes on the visual spine and separates branch labels', async () => {
    const graph = flowDocumentToGraph(createBranchJoinDocument());
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const start = layout.nodes.find((node) => node.id === 'start-1');
    const budgetBranch = layout.nodes.find((node) => node.id === 'budget-branch');
    const budgetReview = layout.nodes.find((node) => node.id === 'budget-review');
    const departmentReview = layout.nodes.find((node) => node.id === 'department-review');
    const areaBranch = layout.nodes.find((node) => node.id === 'area-branch');
    const end = layout.nodes.find((node) => node.id === 'end-1');
    const xianReview = layout.nodes.find((node) => node.id === 'xian-review');
    const nandaReview = layout.nodes.find((node) => node.id === 'nanda-review');
    const branchEdges = layout.edges.filter((edge) => edge.source === 'area-branch');
    const incomingDepartmentEdges = layout.edges.filter(
      (edge) => edge.target === 'department-review',
    );
    const incomingEndEdges = layout.edges.filter((edge) => edge.target === 'end-1');

    const spineCenter = budgetBranch ? getNodeCenterX(budgetBranch) : 0;
    for (const node of [start, departmentReview, areaBranch, end]) {
      expect(node ? Math.abs(getNodeCenterX(node) - spineCenter) : 999).toBeLessThanOrEqual(1);
    }
    expect(
      budgetReview && departmentReview
        ? Math.abs(getNodeCenterY(budgetReview) - getNodeCenterY(departmentReview))
        : 999,
    ).toBeLessThanOrEqual(1);
    expect(
      budgetReview && departmentReview
        ? Math.abs(getNodeCenterX(budgetReview) - getNodeCenterX(departmentReview))
        : 0,
    ).toBeGreaterThanOrEqual(216);
    expect(
      budgetReview?.data.ports?.find((port) => port.id === 'source:edge-budget-review-department'),
    ).toMatchObject({ side: 'right' });
    expect(
      departmentReview?.data.ports?.find(
        (port) => port.id === 'target:edge-budget-review-department',
      ),
    ).toMatchObject({ side: 'left' });
    const budgetToDepartmentEdge = layout.edges.find(
      (edge) => edge.id === 'edge-budget-review-department',
    );
    expect(budgetToDepartmentEdge?.data?.waypoints?.length ?? 99).toBeLessThanOrEqual(2);
    expect(
      budgetToDepartmentEdge ? getTestEdgeRouteLength(budgetToDepartmentEdge, layout.nodes) : 9999,
    ).toBeLessThanOrEqual(
      budgetReview && departmentReview
        ? Math.abs(getNodeCenterX(budgetReview) - getNodeCenterX(departmentReview)) + 100
        : 0,
    );
    expect(
      budgetToDepartmentEdge
        ? edgeIntersectsNonEndpointNode(budgetToDepartmentEdge, layout.nodes)
        : true,
    ).toBe(false);
    const spineRows = [start, budgetBranch, departmentReview, areaBranch, xianReview, end]
      .map((node) => (node ? Math.round(getNodeCenterY(node)) : Number.NaN))
      .filter((value) => Number.isFinite(value))
      .sort((left, right) => left - right);
    const rowDeltas = spineRows.slice(1).map((row, index) => row - spineRows[index]!);
    for (const delta of rowDeltas.slice(1)) {
      expect(delta).toBe(rowDeltas[0]);
    }
    for (const edgeId of ['edge-xian-end', 'edge-nanda-end']) {
      const edge = layout.edges.find((candidate) => candidate.id === edgeId);
      const sourceNode = edge?.source === 'xian-review' ? xianReview : nandaReview;
      expect(sourceNode?.data.ports?.find((port) => port.id === edge?.sourceHandle)).toMatchObject({
        side: 'bottom',
        offset: 0.5,
      });
      expect(end?.data.ports?.find((port) => port.id === edge?.targetHandle)).toMatchObject({
        side: 'top',
      });
    }
    expect(
      xianReview && areaBranch ? getNodeCenterX(xianReview) - getNodeCenterX(areaBranch) : 0,
    ).not.toBe(0);
    expect(
      nandaReview && areaBranch ? getNodeCenterX(nandaReview) - getNodeCenterX(areaBranch) : 0,
    ).not.toBe(0);
    expect(branchEdges.every((edge) => edge.data?.labelPoint)).toBe(true);
    expect(JSON.stringify(branchEdges[0]?.data?.labelPoint)).not.toBe(
      JSON.stringify(branchEdges[1]?.data?.labelPoint),
    );
    expect(incomingDepartmentEdges.every((edge) => (edge.data?.waypoints?.length ?? 0) > 0)).toBe(
      true,
    );
    expect(JSON.stringify(incomingDepartmentEdges[0]?.data?.waypoints)).not.toBe(
      JSON.stringify(incomingDepartmentEdges[1]?.data?.waypoints),
    );
    for (const edge of layout.edges) {
      expect(edgeIntersectsNonEndpointNode(edge, layout.nodes)).toBe(false);
    }
    const xianEndEdge = layout.edges.find((edge) => edge.id === 'edge-xian-end');
    const nandaEndEdge = layout.edges.find((edge) => edge.id === 'edge-nanda-end');
    expect(
      xianEndEdge && nandaEndEdge ? edgesCross(xianEndEdge, nandaEndEdge, layout.nodes) : true,
    ).toBe(false);
    const lowestPeopleNodeBottom = Math.max(
      xianReview ? xianReview.position.y + TEST_NODE_HEIGHT : 0,
      nandaReview ? nandaReview.position.y + TEST_NODE_HEIGHT : 0,
    );
    for (const edge of incomingEndEdges) {
      const horizontalSegmentYs = getHorizontalSegmentYs(edge, layout.nodes);
      expect(horizontalSegmentYs.length).toBeGreaterThan(0);
      for (const y of horizontalSegmentYs) {
        expect(y).toBeGreaterThanOrEqual(lowestPeopleNodeBottom + 40);
      }
    }
  });

  it('keeps stage nodes away from lane boundaries after auto layout', async () => {
    const document = createBranchJoinDocument();
    for (const node of document.nodes) {
      if (node.id !== 'start-1' && node.id !== 'end-1') {
        node.properties.stageCode = 'approval';
      }
    }
    document.nodes.find((node) => node.id === 'end-1')!.properties.stageCode = 'approval';
    document.stages = [
      {
        stageCode: 'approval',
        stageName: '审批阶段',
        laneY: 100,
        laneHeight: 900,
        laneOrder: 1,
      },
    ];
    const graph = flowDocumentToGraph(document);
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: graph.stages,
      direction: 'vertical',
    });
    const stage = layout.stages.find((item) => item.stageCode === 'approval');
    expect(stage).toBeTruthy();
    const stageY = Number(stage?.laneY ?? 0);
    const stageHeight = Number(stage?.laneHeight ?? 0);
    const minY = stageY;
    const maxY = stageY + stageHeight;

    const stageNodes = layout.nodes.filter((item) => item.data.properties.stageCode === 'approval');
    for (const node of stageNodes) {
      expect(node.position.y).toBeGreaterThanOrEqual(minY);
      expect(node.position.y + getTestNodeRect(node).height).toBeLessThanOrEqual(maxY);
    }

    const start = layout.nodes.find((node) => node.id === 'start-1');
    const end = layout.nodes.find((node) => node.id === 'end-1');
    const xianReview = layout.nodes.find((node) => node.id === 'xian-review');
    const nandaReview = layout.nodes.find((node) => node.id === 'nanda-review');
    const lowestRouteBottom = Math.max(
      xianReview ? xianReview.position.y + TEST_NODE_HEIGHT : 0,
      nandaReview ? nandaReview.position.y + TEST_NODE_HEIGHT : 0,
    );

    expect(end?.data.properties.stageCode ?? '').toBe('');
    expect(end?.position.y ?? 0).toBeGreaterThanOrEqual(lowestRouteBottom + 40);
    expect(end?.position.y ?? 0).toBeGreaterThanOrEqual(stageY + stageHeight);
    expect(stageHeight).toBeLessThan(900);

    const firstStageTop = Math.min(...stageNodes.map((node) => node.position.y));
    const lastStageBottom = Math.max(
      ...stageNodes.map((node) => node.position.y + getTestNodeRect(node).height),
    );
    const topOuterGap =
      stageY - ((start?.position.y ?? 0) + (start ? getTestNodeRect(start).height : 0));
    const topInnerGap = firstStageTop - stageY;
    const bottomInnerGap = stageY + stageHeight - lastStageBottom;
    const bottomOuterGap = (end?.position.y ?? 0) - (stageY + stageHeight);
    // Integer lane boundaries can split an odd-sized gap into halves differing by one pixel.
    expect(Math.abs(topOuterGap - topInnerGap)).toBeLessThanOrEqual(1);
    expect(Math.abs(bottomInnerGap - bottomOuterGap)).toBeLessThanOrEqual(1);
    expect(Math.min(topInnerGap, bottomInnerGap)).toBeGreaterThanOrEqual(48);
  });

  it('keeps edge waypoints out of document and backend payloads', async () => {
    const document = createForkJoinDocument();
    const graph = flowDocumentToGraph(document);
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const nextDocument = flowGraphToDocument({
      id: document.id,
      name: document.name,
      attrs: document.attrs,
      nodes: layout.nodes,
      edges: layout.edges,
      stages: layout.stages,
    });
    const backendPayload = flowDocumentToBackendFormat(nextDocument);

    expect(JSON.stringify(nextDocument)).not.toContain('waypoints');
    expect(JSON.stringify(nextDocument)).not.toContain('labelPoint');
    expect(JSON.stringify(backendPayload)).not.toContain('waypoints');
    expect(JSON.stringify(backendPayload)).not.toContain('labelPoint');
  });
});
