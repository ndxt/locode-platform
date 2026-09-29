import { isWorkflowElementLayout } from '@shenbi/schema';
import type {
  WorkflowDocumentLayout,
  WorkflowEdgeLayout,
  WorkflowLayoutDirection,
  WorkflowLayoutPoint,
  WorkflowLayoutPort,
  WorkflowElementLayout,
} from '@shenbi/schema';

export type {
  WorkflowDocumentLayout,
  WorkflowEdgeLayout,
  WorkflowLayoutDirection,
  WorkflowLayoutPoint,
  WorkflowLayoutPort,
  WorkflowElementLayout,
};

export interface WorkflowLayoutNode {
  id: string;
  type: string;
  x: number;
  y: number;
  properties?: Record<string, unknown> | undefined;
  layout?: WorkflowElementLayout | undefined;
  ports?:
    | Array<{
        id: string;
        kind: 'source' | 'target';
        side: WorkflowLayoutPort['side'];
        offset: number;
        mode?: 'auto' | 'manual' | undefined;
      }>
    | undefined;
}
export interface WorkflowLayoutEdge {
  id: string;
  startNodeId: string;
  endNodeId: string;
  properties?: Record<string, unknown> | undefined;
  layout?: WorkflowEdgeLayout | undefined;
  sourceHandle?: string | null | undefined;
  targetHandle?: string | null | undefined;
}
export interface WorkflowLayoutDocument {
  nodes: WorkflowLayoutNode[];
  edges: WorkflowLayoutEdge[];
  attrs?: Record<string, unknown> | undefined;
  layout?: WorkflowDocumentLayout | undefined;
  groups?:
    | Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
        layout?: WorkflowElementLayout | undefined;
        entryNodeId?: string | undefined;
        exits?: Array<{ id: string; nodeId?: string | undefined }> | undefined;
      }>
    | undefined;
  stages?:
    | Array<{
        stageCode?: string | undefined;
        laneX?: number | string | undefined;
        laneY?: number | string | undefined;
        laneWidth?: number | string | undefined;
        laneHeight?: number | string | undefined;
        laneOrder?: number | string | undefined;
        stageOrder?: number | string | undefined;
        layout?: WorkflowElementLayout | undefined;
      }>
    | undefined;
}
export interface WorkflowLayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface WorkflowLayoutIssue {
  code: string;
  severity: 'error' | 'warning';
  nodeIds: string[];
  edgeIds: string[];
  message: string;
}
export interface WorkflowLayoutQuality {
  nodeOverlaps: number;
  edgeNodeHits: number;
  labelCollisions: number;
  crossings: number;
  bends: number;
  totalLength: number;
  bounds: WorkflowLayoutRect;
  issues: WorkflowLayoutIssue[];
}

export const WORKFLOW_NODE_WIDTH = 136;
export const WORKFLOW_NODE_HEIGHT = 58;
export const WORKFLOW_COMPACT_DIAMETER = 32;
export const WORKFLOW_COMPACT_LABEL_WIDTH = 120;
export const WORKFLOW_COMPACT_LABEL_HEIGHT = 32;
const compact = new Set(['start', 'end', 'branch', 'parallel', 'instance', 'converge', 'youli']);
const epsilon = 0.01;

export function isCompactWorkflowNode(node: Pick<WorkflowLayoutNode, 'type'> | string): boolean {
  return compact.has(typeof node === 'string' ? node : node.type);
}
export function getWorkflowNodeSize(node: Pick<WorkflowLayoutNode, 'type' | 'properties'>): {
  width: number;
  height: number;
} {
  if (node.type === 'group')
    return {
      width: positiveNumber(node.properties?.width, 360),
      height: positiveNumber(node.properties?.height, 220),
    };
  return isCompactWorkflowNode(node)
    ? { width: WORKFLOW_COMPACT_DIAMETER, height: WORKFLOW_COMPACT_DIAMETER }
    : { width: WORKFLOW_NODE_WIDTH, height: WORKFLOW_NODE_HEIGHT };
}
function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}
export function getWorkflowNodeLabelBounds(
  node: WorkflowLayoutNode,
  direction: WorkflowLayoutDirection,
): WorkflowLayoutRect | undefined {
  if (!isCompactWorkflowNode(node)) return undefined;
  return direction === 'vertical'
    ? {
        x: node.x + 40,
        y: node.y,
        width: WORKFLOW_COMPACT_LABEL_WIDTH,
        height: WORKFLOW_COMPACT_LABEL_HEIGHT,
      }
    : {
        x: node.x + 16 - WORKFLOW_COMPACT_LABEL_WIDTH / 2,
        y: node.y + 40,
        width: WORKFLOW_COMPACT_LABEL_WIDTH,
        height: WORKFLOW_COMPACT_LABEL_HEIGHT,
      };
}
/** Occupied bounds include external text and a six-pixel badge/handle clearance. */
export function getWorkflowNodeBounds(
  node: WorkflowLayoutNode,
  direction: WorkflowLayoutDirection = 'vertical',
): WorkflowLayoutRect {
  const size = getWorkflowNodeSize(node);
  const body = { x: node.x - 6, y: node.y - 6, width: size.width + 12, height: size.height + 12 };
  const label = getWorkflowNodeLabelBounds(node, direction);
  return label ? unionBounds([body, label]) : body;
}
/** The same side/offset contract works on cards and on the actual circle circumference. */
export function getWorkflowPortAnchor(
  node: WorkflowLayoutNode,
  port: Pick<WorkflowLayoutPort, 'side' | 'offset'>,
): WorkflowLayoutPoint {
  const { width, height } = getWorkflowNodeSize(node);
  const offset = Math.max(0.08, Math.min(0.92, Number.isFinite(port.offset) ? port.offset : 0.5));
  if (isCompactWorkflowNode(node)) {
    const r = width / 2;
    const across = (offset - 0.5) * width;
    const reach = Math.sqrt(Math.max(0, r * r - across * across));
    if (port.side === 'top' || port.side === 'bottom')
      return {
        x: node.x + r + across,
        y: node.y + r + (port.side === 'top' ? -reach : reach),
      };
    return { x: node.x + r + (port.side === 'left' ? -reach : reach), y: node.y + r + across };
  }
  return port.side === 'top' || port.side === 'bottom'
    ? { x: node.x + width * offset, y: node.y + (port.side === 'top' ? 0 : height) }
    : { x: node.x + (port.side === 'left' ? 0 : width), y: node.y + height * offset };
}
export function workflowLayoutDirection(document: WorkflowLayoutDocument): WorkflowLayoutDirection {
  return (
    document.layout?.direction ??
    (document.attrs?.layoutDirection === 'horizontal' ? 'horizontal' : 'vertical')
  );
}
export function workflowEdgeLabel(edge: WorkflowLayoutEdge): string {
  return typeof edge.properties?.transName === 'string' ? edge.properties.transName : '';
}
export function workflowTextWidth(text: string): number {
  return Math.min(
    180,
    Math.max(
      24,
      Array.from(text).reduce((sum, char) => sum + (char.codePointAt(0)! > 0xff ? 12 : 6), 0) + 12,
    ),
  );
}
export function getWorkflowEdgeLabelBounds(
  edge: WorkflowLayoutEdge,
): WorkflowLayoutRect | undefined {
  const label = workflowEdgeLabel(edge);
  const point = edge.layout?.labelPoint;
  if (!label || !point) return undefined;
  const width = workflowTextWidth(label);
  return { x: point.x - width / 2, y: point.y - 11, width, height: 22 };
}
export function unionBounds(rects: WorkflowLayoutRect[]): WorkflowLayoutRect {
  if (!rects.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}
export function rectanglesOverlap(
  a: WorkflowLayoutRect,
  b: WorkflowLayoutRect,
  padding = 0,
): boolean {
  return (
    a.x + a.width > b.x - padding + epsilon &&
    b.x + b.width > a.x - padding + epsilon &&
    a.y + a.height > b.y - padding + epsilon &&
    b.y + b.height > a.y - padding + epsilon
  );
}
export function segmentHitsRect(
  a: WorkflowLayoutPoint,
  b: WorkflowLayoutPoint,
  rect: WorkflowLayoutRect,
  padding = 0,
): boolean {
  const left = rect.x - padding + epsilon,
    right = rect.x + rect.width + padding - epsilon;
  const top = rect.y - padding + epsilon,
    bottom = rect.y + rect.height + padding - epsilon;
  if (Math.abs(a.x - b.x) < epsilon)
    return a.x > left && a.x < right && Math.max(a.y, b.y) > top && Math.min(a.y, b.y) < bottom;
  if (Math.abs(a.y - b.y) < epsilon)
    return a.y > top && a.y < bottom && Math.max(a.x, b.x) > left && Math.min(a.x, b.x) < right;
  // A nonorthogonal imported segment still must not pass through a node.
  let lo = 0,
    hi = 1;
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, left, right],
    [a.y, b.y - a.y, top, bottom],
  ]) {
    if (Math.abs(delta!) < epsilon) {
      if (start! <= min! || start! >= max!) return false;
      continue;
    }
    const t1 = (min! - start!) / delta!,
      t2 = (max! - start!) / delta!;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  return lo < hi;
}
/** Endpoint contact is allowed, but no segment may enter the actual node interior. */
export function segmentHitsWorkflowNode(
  a: WorkflowLayoutPoint,
  b: WorkflowLayoutPoint,
  node: WorkflowLayoutNode,
): boolean {
  const size = getWorkflowNodeSize(node);
  if (!isCompactWorkflowNode(node)) return segmentHitsRect(a, b, { x: node.x, y: node.y, ...size });
  const center = { x: node.x + size.width / 2, y: node.y + size.height / 2 },
    dx = b.x - a.x,
    dy = b.y - a.y;
  const denominator = dx * dx + dy * dy;
  const t = denominator
    ? Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.y - a.y) * dy) / denominator))
    : 0;
  return Math.hypot(a.x + t * dx - center.x, a.y + t * dy - center.y) < size.width / 2 - epsilon;
}
export function routeSegments(
  points: WorkflowLayoutPoint[],
): Array<[WorkflowLayoutPoint, WorkflowLayoutPoint]> {
  return points.slice(1).map((point, index) => [points[index]!, point]);
}
export function segmentsCross(
  a: WorkflowLayoutPoint,
  b: WorkflowLayoutPoint,
  c: WorkflowLayoutPoint,
  d: WorkflowLayoutPoint,
): boolean {
  const av = Math.abs(a.x - b.x) < epsilon,
    cv = Math.abs(c.x - d.x) < epsilon;
  if (av === cv) return false;
  const v1 = av ? a : c,
    v2 = av ? b : d,
    h1 = av ? c : a,
    h2 = av ? d : b;
  return (
    v1.x > Math.min(h1.x, h2.x) + epsilon &&
    v1.x < Math.max(h1.x, h2.x) - epsilon &&
    h1.y > Math.min(v1.y, v2.y) + epsilon &&
    h1.y < Math.max(v1.y, v2.y) - epsilon
  );
}
export function simplifyWorkflowPoints(points: WorkflowLayoutPoint[]): WorkflowLayoutPoint[] {
  const result: WorkflowLayoutPoint[] = [];
  for (const point of points) {
    const last = result.at(-1);
    if (last && Math.abs(last.x - point.x) < epsilon && Math.abs(last.y - point.y) < epsilon)
      continue;
    const before = result.at(-2);
    if (
      before &&
      last &&
      ((Math.abs(before.x - last.x) < epsilon &&
        Math.abs(last.x - point.x) < epsilon &&
        (last.y - before.y) * (point.y - last.y) >= 0) ||
        (Math.abs(before.y - last.y) < epsilon &&
          Math.abs(last.y - point.y) < epsilon &&
          (last.x - before.x) * (point.x - last.x) >= 0))
    )
      result.pop();
    result.push({ x: point.x, y: point.y });
  }
  return result;
}

/** Read-only, browser-safe quality gate; no layout engine or business-expression parsing. */
export function inspectWorkflowLayout(document: WorkflowLayoutDocument): WorkflowLayoutQuality {
  const direction = workflowLayoutDirection(document);
  const issues: WorkflowLayoutIssue[] = [];
  const quality: WorkflowLayoutQuality = {
    nodeOverlaps: 0,
    edgeNodeHits: 0,
    labelCollisions: 0,
    crossings: 0,
    bends: 0,
    totalLength: 0,
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    issues,
  };
  for (const element of [
    ...document.nodes,
    ...(document.groups ?? []),
    ...(document.stages ?? []),
  ]) {
    if (element.layout !== undefined && !isWorkflowElementLayout(element.layout))
      issues.push({
        code: 'FLOW_LAYOUT_INVALID_ELEMENT_METADATA',
        severity: 'error',
        nodeIds: 'id' in element ? [element.id] : element.stageCode ? [element.stageCode] : [],
        edgeIds: [],
        message:
          '节点、分组或泳道的 layout 必须为 version:1、mode:auto/manual 和可选布尔 fixed，不接受其他字段。',
      });
  }
  if (
    document.nodes.length > 250 ||
    document.edges.length > 600 ||
    document.edges.reduce(
      (sum, edge) => sum + (Array.isArray(edge.layout?.points) ? edge.layout.points.length : 0),
      0,
    ) > 20000
  ) {
    quality.bounds = unionBounds(
      document.nodes.map((node) => getWorkflowNodeBounds(node, direction)),
    );
    issues.push({
      code: 'FLOW_LAYOUT_BUDGET',
      severity: 'error',
      nodeIds: [],
      edgeIds: [],
      message: '几何检查超过250个节点、600条连线或20000个路径点的计算预算，未执行成对碰撞检查。',
    });
    return quality;
  }
  const nodes = document.nodes.filter((node) => node.type !== 'group');
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const groups = new Map((document.groups ?? []).map((group) => [group.id, group]));
  const rects = nodes.map((node) => ({ ...getWorkflowNodeSize(node), x: node.x, y: node.y }));
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      if (rectanglesOverlap(rects[i]!, rects[j]!)) {
        quality.nodeOverlaps++;
        issues.push({
          code: 'FLOW_LAYOUT_NODE_OVERLAP',
          severity: 'error',
          nodeIds: [nodes[i]!.id, nodes[j]!.id],
          edgeIds: [],
          message: '节点相互重叠。',
        });
      }
    }
  const labels = [
    ...nodes.flatMap((node) => {
      const rect = getWorkflowNodeLabelBounds(node, direction);
      return rect ? [{ rect, nodeIds: [node.id], edgeIds: [] as string[] }] : [];
    }),
    ...document.edges.flatMap((edge) => {
      const rect = getWorkflowEdgeLabelBounds(edge);
      return rect ? [{ rect, nodeIds: [] as string[], edgeIds: [edge.id] }] : [];
    }),
  ];
  const collision = (nodeIds: string[], edgeIds: string[], message: string) => {
    quality.labelCollisions++;
    issues.push({
      code: 'FLOW_LAYOUT_LABEL_COLLISION',
      severity: 'warning',
      nodeIds,
      edgeIds,
      message,
    });
  };
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i]!;
    for (let j = 0; j < nodes.length; j++)
      if (!label.nodeIds.includes(nodes[j]!.id) && rectanglesOverlap(label.rect, rects[j]!))
        collision([...label.nodeIds, nodes[j]!.id], label.edgeIds, '标签覆盖节点。');
    for (let j = i + 1; j < labels.length; j++)
      if (rectanglesOverlap(label.rect, labels[j]!.rect))
        collision(
          [...label.nodeIds, ...labels[j]!.nodeIds],
          [...label.edgeIds, ...labels[j]!.edgeIds],
          '标签相互重叠。',
        );
  }
  const paths = document.edges.map((edge) => ({
    edge,
    segments: routeSegments(
      Array.isArray(edge.layout?.points)
        ? edge.layout.points.filter(
            (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y),
          )
        : [],
    ),
  }));
  for (const { edge, segments } of paths) {
    if (!segments.length)
      issues.push({
        code: 'FLOW_LAYOUT_UNROUTED_EDGE',
        severity: 'warning',
        nodeIds: [],
        edgeIds: [edge.id],
        message: '连线尚无可检查的折线路径，请先计算布局。',
      });
    else if (edge.layout) {
      const sourceGroup = groups.get(edge.startNodeId),
        targetGroup = groups.get(edge.endNodeId);
      const exit =
        sourceGroup?.exits?.find(
          (item) => item.id === edge.sourceHandle?.replace(/^group-exit-/, ''),
        ) ?? sourceGroup?.exits?.[0];
      const source = nodeById.get(exit?.nodeId ?? edge.startNodeId),
        target = nodeById.get(targetGroup?.entryNodeId ?? edge.endNodeId);
      const validPort = (value: WorkflowLayoutPort | undefined) =>
        value &&
        ['top', 'right', 'bottom', 'left'].includes(value.side) &&
        Number.isFinite(value.offset);
      const first = segments[0]![0],
        last = segments.at(-1)![1];
      const sourceAnchor =
        source && validPort(edge.layout.sourcePort)
          ? getWorkflowPortAnchor(source, edge.layout.sourcePort)
          : undefined;
      const targetAnchor =
        target && validPort(edge.layout.targetPort)
          ? getWorkflowPortAnchor(target, edge.layout.targetPort)
          : undefined;
      if (
        !sourceAnchor ||
        !targetAnchor ||
        Math.hypot(first.x - sourceAnchor.x, first.y - sourceAnchor.y) > 0.1 ||
        Math.hypot(last.x - targetAnchor.x, last.y - targetAnchor.y) > 0.1 ||
        segments.some(([a, b]) => Math.abs(a.x - b.x) > epsilon && Math.abs(a.y - b.y) > epsilon) ||
        segments.length !== edge.layout.points.length - 1
      ) {
        issues.push({
          code: 'FLOW_LAYOUT_INVALID_ROUTE',
          severity: 'error',
          nodeIds: [edge.startNodeId, edge.endNodeId],
          edgeIds: [edge.id],
          message: '折线路径必须连接实际端口且保持正交，不能使用无效坐标绕过几何检查。',
        });
      }
    }
    quality.bends += Math.max(0, segments.length - 1);
    quality.totalLength += segments.reduce(
      (sum, [a, b]) => sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
      0,
    );
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      if (segments.some(([a, b]) => segmentHitsWorkflowNode(a, b, node))) {
        quality.edgeNodeHits++;
        issues.push({
          code: 'FLOW_LAYOUT_EDGE_NODE_HIT',
          severity: 'error',
          nodeIds: [node.id],
          edgeIds: [edge.id],
          message: '连线穿过节点内部。',
        });
      }
    }
    for (const label of labels)
      if (
        !label.edgeIds.includes(edge.id) &&
        segments.some(([a, b]) => segmentHitsRect(a, b, label.rect))
      )
        collision(label.nodeIds, [edge.id, ...label.edgeIds], '连线穿过其他标签。');
  }
  for (let i = 0; i < paths.length; i++)
    for (let j = i + 1; j < paths.length; j++) {
      const a = paths[i]!,
        b = paths[j]!;
      if (a.segments.some(([p, q]) => b.segments.some(([r, s]) => segmentsCross(p, q, r, s)))) {
        quality.crossings++;
        issues.push({
          code: 'FLOW_LAYOUT_EDGE_CROSSING',
          severity: 'warning',
          nodeIds: [],
          edgeIds: [a.edge.id, b.edge.id],
          message: '连线交叉，可调整分支位置或外围通道。',
        });
      }
    }
  quality.bounds = unionBounds([
    ...nodes.map((node) => getWorkflowNodeBounds(node, direction)),
    ...labels.map((label) => label.rect),
    ...paths.flatMap(({ segments }) =>
      segments.flatMap(([a, b]) => [a, b]).map((point) => ({ ...point, width: 0, height: 0 })),
    ),
  ]);
  quality.totalLength = Math.round(quality.totalLength);
  return quality;
}
