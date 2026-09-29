import { getWorkflowPortAnchor } from '@shenbi/workflow-layout';
import type { WorkflowEdgeLayout } from '@shenbi/schema';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowEdgeWaypoint,
  FlowStageLayoutDirection,
} from './types';
import { getDefaultFlowNodePortPosition, getFlowNodePortId } from './flow-node-ports';

export function patchFlowEdgeProperties(
  edge: FlowCanvasEdge,
  patch: Record<string, unknown>,
): FlowCanvasEdge {
  const properties = { ...edge.data?.properties, ...patch };
  return {
    ...edge,
    label: typeof properties.transName === 'string' ? properties.transName : edge.label,
    data: { ...edge.data, properties },
  };
}

export function simplifyFlowEdgePoints(points: FlowEdgeWaypoint[]): FlowEdgeWaypoint[] {
  const result: FlowEdgeWaypoint[] = [];
  for (const point of points) {
    if (result.at(-1)?.x === point.x && result.at(-1)?.y === point.y) continue;
    while (result.length > 1) {
      const a = result[result.length - 2]!;
      const b = result[result.length - 1]!;
      if (!((a.x === b.x && b.x === point.x) || (a.y === b.y && b.y === point.y))) break;
      result.pop();
    }
    result.push({ ...point });
  }
  return result;
}

/** Translate one segment, retaining fixed anchors and orthogonal endpoint leads. */
export function moveFlowEdgeSegment(
  points: FlowEdgeWaypoint[],
  index: number,
  coordinate: number,
): FlowEdgeWaypoint[] {
  if (index < 0 || index >= points.length - 1) return points;
  const a = points[index]!;
  const b = points[index + 1]!;
  const horizontal = a.y === b.y;
  if (!horizontal && a.x !== b.x) return points;
  const snapped = Math.round(coordinate / 8) * 8;
  const result = points.map((point) => ({ ...point }));
  const axis = horizontal ? 'y' : 'x';
  result[index]![axis] = snapped;
  result[index + 1]![axis] = snapped;
  if (index === 0) {
    const lead = horizontal
      ? { x: a.x + Math.sign(b.x - a.x) * 16, y: a.y }
      : { x: a.x, y: a.y + Math.sign(b.y - a.y) * 16 };
    result[0] = horizontal ? { x: lead.x, y: snapped } : { x: snapped, y: lead.y };
    result.unshift({ ...a }, lead);
  }
  if (index === points.length - 2) {
    const lead = horizontal
      ? { x: b.x - Math.sign(b.x - a.x) * 16, y: b.y }
      : { x: b.x, y: b.y - Math.sign(b.y - a.y) * 16 };
    result[result.length - 1] = horizontal ? { x: lead.x, y: snapped } : { x: snapped, y: lead.y };
    result.push(lead, { ...b });
  }
  return simplifyFlowEdgePoints(result);
}

export function getFlowEdgeLayout(
  edge: FlowCanvasEdge,
  nodes: FlowCanvasNode[],
  direction: FlowStageLayoutDirection,
): WorkflowEdgeLayout | undefined {
  const source = nodes.find((node) => node.id === edge.source);
  const target = nodes.find((node) => node.id === edge.target);
  if (!source || !target) return undefined;
  const sourcePort = source.data.ports?.find(
    (port) => port.id === getFlowNodePortId(edge, source, 'source'),
  ) ?? { ...getDefaultFlowNodePortPosition('source', direction), mode: 'auto' as const };
  const targetPort = target.data.ports?.find(
    (port) => port.id === getFlowNodePortId(edge, target, 'target'),
  ) ?? { ...getDefaultFlowNodePortPosition('target', direction), mode: 'auto' as const };
  const anchor = (node: FlowCanvasNode, port: typeof sourcePort) =>
    getWorkflowPortAnchor(
      {
        id: node.id,
        type: node.data.nodeType,
        x: node.position.x,
        y: node.position.y,
        properties: node.data.properties,
      },
      port,
    );
  const start = anchor(source, sourcePort);
  const end = anchor(target, targetPort);
  const old = edge.data?.layout;
  let points =
    old?.points.map((point) => ({ ...point })) ??
    edge.data?.waypoints?.map((point) => ({ ...point }));
  const moved =
    !points?.length ||
    points[0]!.x !== start.x ||
    points[0]!.y !== start.y ||
    points.at(-1)!.x !== end.x ||
    points.at(-1)!.y !== end.y;
  if (!points || points.length < 3) {
    points =
      direction === 'vertical'
        ? [
            start,
            { x: start.x, y: (start.y + end.y) / 2 },
            { x: end.x, y: (start.y + end.y) / 2 },
            end,
          ]
        : [
            start,
            { x: (start.x + end.x) / 2, y: start.y },
            { x: (start.x + end.x) / 2, y: end.y },
            end,
          ];
  } else if (moved) {
    const firstHorizontal = points[0]!.y === points[1]!.y;
    const lastHorizontal = points.at(-1)!.y === points.at(-2)!.y;
    points[0] = start;
    points[1]![firstHorizontal ? 'y' : 'x'] = start[firstHorizontal ? 'y' : 'x'];
    points[points.length - 1] = end;
    points[points.length - 2]![lastHorizontal ? 'y' : 'x'] = end[lastHorizontal ? 'y' : 'x'];
  }
  return {
    version: 1,
    mode: old?.mode ?? 'auto',
    sourcePort: {
      side: sourcePort.side,
      offset: sourcePort.offset,
      mode: sourcePort.mode ?? 'auto',
    },
    targetPort: {
      side: targetPort.side,
      offset: targetPort.offset,
      mode: targetPort.mode ?? 'auto',
    },
    points: simplifyFlowEdgePoints(points),
    ...(!moved && old?.labelPoint ? { labelPoint: old.labelPoint } : {}),
  };
}

export function updateFlowEdgeAnchors(
  edges: FlowCanvasEdge[],
  nodes: FlowCanvasNode[],
  direction: FlowStageLayoutDirection,
): FlowCanvasEdge[] {
  return edges.map((edge) => {
    if (!edge.data?.layout) return edge;
    const layout = getFlowEdgeLayout(edge, nodes, direction);
    return layout
      ? {
          ...edge,
          data: { ...edge.data, layout, waypoints: layout.points, labelPoint: layout.labelPoint },
        }
      : edge;
  });
}
