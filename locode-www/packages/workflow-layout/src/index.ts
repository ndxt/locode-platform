import type ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkNode, ElkExtendedEdge } from 'elkjs/lib/elk-api';
import {
  getWorkflowNodeBounds,
  getWorkflowNodeSize,
  getWorkflowPortAnchor,
  inspectWorkflowLayout,
  isCompactWorkflowNode,
  routeSegments,
  segmentHitsRect,
  segmentsCross,
  simplifyWorkflowPoints,
  unionBounds,
  rectanglesOverlap,
  workflowEdgeLabel,
  workflowLayoutDirection,
  workflowTextWidth,
  type WorkflowLayoutDocument,
  type WorkflowLayoutNode,
  type WorkflowLayoutEdge,
  type WorkflowLayoutDirection,
  type WorkflowLayoutPort,
  type WorkflowLayoutPoint,
  type WorkflowLayoutQuality,
  type WorkflowLayoutRect,
  type WorkflowEdgeLayout,
} from './geometry.js';

export * from './geometry.js';
export const WORKFLOW_LAYOUT_VERSION = '1.0.0';
export const WORKFLOW_LAYOUT_SPACING = {
  connection: 48,
  resultRoute: 24,
  branch: 96,
  returnChannel: 24,
} as const;
export interface WorkflowLayoutOptions {
  direction?: WorkflowLayoutDirection | undefined;
  mainPathEdgeIds?: string[] | undefined;
}
export interface WorkflowLayoutResult<T extends WorkflowLayoutDocument = WorkflowLayoutDocument> {
  document: T;
  quality: WorkflowLayoutQuality;
  version: string;
}
type ResolvedEdge = WorkflowLayoutEdge & { startNodeId: string; endNodeId: string };
const MAX_NODES = 250;
const MAX_EDGES = 600;
const MAX_SEARCH_STATES = 6000;
const STUB = 16;
let elkConstructor: Promise<typeof ELK> | undefined;

async function createElk(): Promise<InstanceType<typeof ELK>> {
  elkConstructor ??= (async () => {
    // elkjs detects a Worker by `self && !document`, overwrites self.onmessage and
    // omits its bundled in-process Worker export. Our host already owns the real
    // Worker, so temporarily select its in-process adapter during module loading.
    const scope = globalThis as typeof globalThis & { document?: Document };
    const inWorker = typeof document === 'undefined' && typeof self !== 'undefined';
    const previous = Object.getOwnPropertyDescriptor(scope, 'document');
    if (inWorker) Object.defineProperty(scope, 'document', { configurable: true, value: {} });
    try {
      const module = await import('elkjs/lib/elk.bundled.js');
      return module.default;
    } finally {
      if (inWorker) {
        if (previous) Object.defineProperty(scope, 'document', previous);
        else Reflect.deleteProperty(scope, 'document');
      }
    }
  })();
  const Constructor = await elkConstructor;
  const inWorker = typeof document === 'undefined' && typeof self !== 'undefined';
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  if (inWorker) Object.defineProperty(globalThis, 'document', { configurable: true, value: {} });
  try {
    // The bundled adapter itself is required lazily by the constructor.
    return new Constructor();
  } finally {
    if (inWorker) {
      if (previous) Object.defineProperty(globalThis, 'document', previous);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function resolveEdges(document: WorkflowLayoutDocument): ResolvedEdge[] {
  const groups = new Map((document.groups ?? []).map((group) => [group.id, group]));
  return document.edges.map((edge) => {
    const source = groups.get(edge.startNodeId),
      target = groups.get(edge.endNodeId);
    const exitId = edge.sourceHandle?.replace(/^group-exit-/, '');
    const exit = source?.exits?.find((item) => item.id === exitId) ?? source?.exits?.[0];
    return {
      ...edge,
      startNodeId: source ? (exit?.nodeId ?? edge.startNodeId) : edge.startNodeId,
      endNodeId: target?.entryNodeId ?? edge.endNodeId,
    };
  });
}
function graphData(document: WorkflowLayoutDocument, options: WorkflowLayoutOptions = {}) {
  const nodes = document.nodes.filter((node) => node.type !== 'group');
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = resolveEdges(document).filter(
    (edge) => byId.has(edge.startNodeId) && byId.has(edge.endNodeId),
  );
  const outgoing = new Map(
    nodes.map((node) => [node.id, edges.filter((edge) => edge.startNodeId === node.id)]),
  );
  const incoming = new Map(
    nodes.map((node) => [node.id, edges.filter((edge) => edge.endNodeId === node.id)]),
  );
  const feedback = new Set<string>();
  const active = new Set<string>(),
    visited = new Set<string>();
  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    active.add(id);
    for (const edge of outgoing.get(id) ?? []) {
      if (active.has(edge.endNodeId)) feedback.add(edge.id);
      else visit(edge.endNodeId);
    }
    active.delete(id);
  };
  const roots = nodes.filter((node) => node.type === 'start' || !incoming.get(node.id)?.length);
  for (const node of [...roots, ...nodes]) visit(node.id);
  const main = new Set(
    options.mainPathEdgeIds?.filter((id) => edges.some((edge) => edge.id === id)) ?? [],
  );
  if (!main.size) {
    // Shortest structural start→end path. Conditions and branch business meaning are never read.
    const queue = roots.map((node) => ({ id: node.id, path: [] as string[] }));
    const seen = new Set<string>();
    while (queue.length) {
      const entry = queue.shift()!;
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      if (byId.get(entry.id)?.type === 'end') {
        entry.path.forEach((id) => main.add(id));
        break;
      }
      for (const edge of outgoing.get(entry.id) ?? [])
        if (!feedback.has(edge.id))
          queue.push({ id: edge.endNodeId, path: [...entry.path, edge.id] });
    }
  }
  return { nodes, edges, byId, outgoing, incoming, feedback, main };
}
function port(side: WorkflowLayoutPort['side'], offset = 0.5): WorkflowLayoutPort {
  return { side, offset, mode: 'auto' };
}
function defaultPort(direction: WorkflowLayoutDirection, source: boolean): WorkflowLayoutPort {
  return port(direction === 'vertical' ? (source ? 'bottom' : 'top') : source ? 'right' : 'left');
}
function endpointPorts(data: ReturnType<typeof graphData>, direction: WorkflowLayoutDirection) {
  const sources = new Map<string, WorkflowLayoutPort>(),
    targets = new Map<string, WorkflowLayoutPort>();
  for (const node of data.nodes) {
    for (const [source, list, result] of [
      [true, data.outgoing.get(node.id) ?? [], sources],
      [false, data.incoming.get(node.id) ?? [], targets],
    ] as const) {
      const forward = list.filter((edge) => !data.feedback.has(edge.id));
      // Keep the structural main line centered; distribute side branches without reordering records.
      const ordered = [...forward].sort(
        (a, b) => Number(data.main.has(b.id)) - Number(data.main.has(a.id)),
      );
      const offsets = ordered.map((_, index) =>
        ordered.length === 1 ? 0.5 : 0.16 + (index / (ordered.length - 1)) * 0.68,
      );
      const centerIndex = Math.floor(ordered.length / 2);
      const preferredOffsets = ordered.some((item) => data.main.has(item.id))
        ? [offsets[centerIndex]!, ...offsets.filter((_, index) => index !== centerIndex)]
        : offsets;
      ordered.forEach((edge, index) => {
        const offset = Math.round(preferredOffsets[index]! * 1000000) / 1000000;
        const p = defaultPort(direction, source);
        result.set(edge.id, { ...p, offset });
      });
      for (const edge of list.filter((item) => data.feedback.has(item.id)))
        result.set(edge.id, port(direction === 'vertical' ? 'left' : 'top'));
    }
  }
  return { sources, targets };
}
function nodeLocalBox(node: WorkflowLayoutNode, direction: WorkflowLayoutDirection) {
  const local = { ...node, x: 0, y: 0 };
  const rect = getWorkflowNodeBounds(local, direction);
  return { rect, shift: { x: -rect.x, y: -rect.y } };
}
function elkPort(
  node: WorkflowLayoutNode,
  p: WorkflowLayoutPort,
  id: string,
  direction: WorkflowLayoutDirection,
) {
  const { rect, shift } = nodeLocalBox(node, direction);
  const anchor = getWorkflowPortAnchor({ ...node, x: shift.x, y: shift.y }, p);
  return {
    id,
    width: 0,
    height: 0,
    x: p.side === 'left' ? 0 : p.side === 'right' ? rect.width : anchor.x,
    y: p.side === 'top' ? 0 : p.side === 'bottom' ? rect.height : anchor.y,
    layoutOptions: {
      'elk.port.side': p.side
        .toUpperCase()
        .replace('TOP', 'NORTH')
        .replace('BOTTOM', 'SOUTH')
        .replace('LEFT', 'WEST')
        .replace('RIGHT', 'EAST'),
    },
  };
}
function edgePortId(edge: WorkflowLayoutEdge, source: boolean) {
  return `${source ? 'source' : 'target'}:${edge.id}`;
}
function makeElkGraph(
  data: ReturnType<typeof graphData>,
  direction: WorkflowLayoutDirection,
  ports: ReturnType<typeof endpointPorts>,
  strategy: string,
): ElkNode {
  return {
    id: 'workflow',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'vertical' ? 'DOWN' : 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.randomSeed': '1',
      'elk.padding': '[top=48,left=48,bottom=48,right=48]',
      'elk.spacing.nodeNode': '96',
      'elk.layered.spacing.nodeNodeBetweenLayers': '36',
      'elk.layered.spacing.edgeNodeBetweenLayers': '16',
      'elk.spacing.edgeNode': '16',
      'elk.spacing.edgeEdge': '24',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '24',
      'elk.layered.nodePlacement.strategy': strategy,
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.thoroughness': '7',
      'elk.separateConnectedComponents': 'true',
      'elk.spacing.componentComponent': '96',
    },
    children: data.nodes.map((node) => {
      const { rect } = nodeLocalBox(node, direction);
      const followingRoute = data.outgoing
        .get(node.id)
        ?.find(
          (edge) => !data.feedback.has(edge.id) && data.byId.get(edge.endNodeId)?.type === 'branch',
        );
      return {
        id: node.id,
        width: rect.width,
        height: rect.height,
        layoutOptions: {
          'elk.portConstraints': 'FIXED_POS',
          ...(followingRoute && !isCompactWorkflowNode(node)
            ? { 'elk.layered.spacing.nodeNodeBetweenLayers': '12' }
            : {}),
        },
        ports: [
          ...(data.outgoing.get(node.id) ?? [])
            .filter((edge) => !data.feedback.has(edge.id))
            .map((edge) =>
              elkPort(node, ports.sources.get(edge.id)!, edgePortId(edge, true), direction),
            ),
          ...(data.incoming.get(node.id) ?? [])
            .filter((edge) => !data.feedback.has(edge.id))
            .map((edge) =>
              elkPort(node, ports.targets.get(edge.id)!, edgePortId(edge, false), direction),
            ),
        ],
      };
    }),
    edges: data.edges
      .filter((edge) => !data.feedback.has(edge.id))
      .map(
        (edge): ElkExtendedEdge => ({
          id: edge.id,
          sources: [edgePortId(edge, true)],
          targets: [edgePortId(edge, false)],
          layoutOptions: { 'elk.layered.priority.direction': data.main.has(edge.id) ? '100' : '1' },
        }),
      ),
  };
}
function stubPoint(
  point: WorkflowLayoutPoint,
  p: WorkflowLayoutPort,
  distance = STUB,
): WorkflowLayoutPoint {
  return {
    x: point.x + (p.side === 'left' ? -distance : p.side === 'right' ? distance : 0),
    y: point.y + (p.side === 'top' ? -distance : p.side === 'bottom' ? distance : 0),
  };
}

function bridgeElkAnchor(
  anchor: WorkflowLayoutPoint,
  boundary: WorkflowLayoutPoint,
  p: WorkflowLayoutPort,
): WorkflowLayoutPoint {
  // ELK rounds fixed port positions to pixels. Circle anchors keep exact offsets,
  // so join the rounded boundary with an orthogonal elbow rather than a diagonal.
  return p.side === 'top' || p.side === 'bottom'
    ? { x: anchor.x, y: boundary.y }
    : { x: boundary.x, y: anchor.y };
}
function routeClear(points: WorkflowLayoutPoint[], rects: WorkflowLayoutRect[]): boolean {
  return routeSegments(points).every(([a, b]) =>
    rects.every((rect) => !segmentHitsRect(a, b, rect)),
  );
}
function routeCost(points: WorkflowLayoutPoint[], reserved: WorkflowLayoutPoint[][]): number {
  const segments = routeSegments(points);
  return (
    segments.reduce((sum, [a, b]) => sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 0) +
    (points.length - 2) * 24 +
    segments.reduce(
      (sum, [a, b]) =>
        sum +
        reserved.reduce(
          (count, route) =>
            count + routeSegments(route).filter(([c, d]) => segmentsCross(a, b, c, d)).length,
          0,
        ),
      0,
    ) *
      2000
  );
}

/** Finite orthogonal routing: cheap visibility candidates first, then bounded A*. */
function routeBetween(
  source: WorkflowLayoutPoint,
  target: WorkflowLayoutPoint,
  sourcePort: WorkflowLayoutPort,
  targetPort: WorkflowLayoutPort,
  obstacles: WorkflowLayoutRect[],
  reserved: WorkflowLayoutPoint[][],
): WorkflowLayoutPoint[] | undefined {
  const start = stubPoint(source, sourcePort),
    end = stubPoint(target, targetPort);
  const xs = new Set([start.x, end.x, (start.x + end.x) / 2]);
  const ys = new Set([start.y, end.y, (start.y + end.y) / 2]);
  for (const rect of obstacles) {
    xs.add(rect.x - 12);
    xs.add(rect.x + rect.width + 12);
    ys.add(rect.y - 12);
    ys.add(rect.y + rect.height + 12);
  }
  const candidates: WorkflowLayoutPoint[][] = [
    [source, start, { x: start.x, y: end.y }, end, target],
    [source, start, { x: end.x, y: start.y }, end, target],
    ...Array.from(xs, (x) => [source, start, { x, y: start.y }, { x, y: end.y }, end, target]),
    ...Array.from(ys, (y) => [source, start, { x: start.x, y }, { x: end.x, y }, end, target]),
  ];
  let best: WorkflowLayoutPoint[] | undefined,
    bestScore = Infinity;
  for (const candidate of candidates) {
    const points = simplifyWorkflowPoints(candidate);
    if (!routeClear(points, obstacles)) continue;
    const score = routeCost(points, reserved);
    if (score < bestScore) {
      best = points;
      bestScore = score;
    }
  }
  // A clear, noncrossing visibility route is enough; never exhaustively search a Cartesian grid.
  if (best && routeCost(best, reserved) < 2000) return best;
  const x = [...xs].sort((a, b) => a - b),
    y = [...ys].sort((a, b) => a - b);
  const w = x.length;
  if (w * y.length > 80000) return best;
  const startIndex = y.indexOf(start.y) * w + x.indexOf(start.x),
    endIndex = y.indexOf(end.y) * w + x.indexOf(end.x);
  interface Entry {
    id: number;
    axis: number;
    cost: number;
    priority: number;
    previous?: Entry;
  }
  const queue: Entry[] = [];
  const push = (entry: Entry) => {
    queue.push(entry);
    let i = queue.length - 1;
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (queue[parent]!.priority <= entry.priority) break;
      queue[i] = queue[parent]!;
      i = parent;
    }
    queue[i] = entry;
  };
  const pop = () => {
    const first = queue[0]!;
    const last = queue.pop()!;
    if (queue.length) {
      let i = 0;
      while (2 * i + 1 < queue.length) {
        let child = 2 * i + 1;
        if (child + 1 < queue.length && queue[child + 1]!.priority < queue[child]!.priority)
          child++;
        if (queue[child]!.priority >= last.priority) break;
        queue[i] = queue[child]!;
        i = child;
      }
      queue[i] = last;
    }
    return first;
  };
  const pointAt = (id: number) => ({ x: x[id % w]!, y: y[Math.floor(id / w)]! });
  push({ id: startIndex, axis: 0, cost: 0, priority: 0 });
  const costs = new Map<string, number>();
  let expanded = 0;
  while (queue.length && expanded++ < MAX_SEARCH_STATES) {
    const entry = pop();
    const current = pointAt(entry.id);
    if (entry.id === endIndex) {
      const points: WorkflowLayoutPoint[] = [];
      let cursor: Entry | undefined = entry;
      while (cursor) {
        points.push(pointAt(cursor.id));
        cursor = cursor.previous;
      }
      const route = simplifyWorkflowPoints([source, ...points.reverse(), target]);
      if (routeClear(route, obstacles) && routeCost(route, reserved) < bestScore) return route;
      return best;
    }
    const ix = entry.id % w,
      iy = Math.floor(entry.id / w);
    for (const [nx, ny, axis] of [
      [ix - 1, iy, 1],
      [ix + 1, iy, 1],
      [ix, iy - 1, 2],
      [ix, iy + 1, 2],
    ]) {
      if (nx! < 0 || nx! >= w || ny! < 0 || ny! >= y.length) continue;
      const id = ny! * w + nx!,
        next = pointAt(id);
      if (obstacles.some((rect) => segmentHitsRect(current, next, rect))) continue;
      const cross = reserved.reduce(
        (sum, route) =>
          sum + routeSegments(route).filter(([a, b]) => segmentsCross(current, next, a, b)).length,
        0,
      );
      const cost =
        entry.cost +
        Math.abs(current.x - next.x) +
        Math.abs(current.y - next.y) +
        (entry.axis && entry.axis !== axis ? 24 : 0) +
        cross * 2000;
      const key = `${id}:${axis}`;
      if (cost >= (costs.get(key) ?? Infinity)) continue;
      costs.set(key, cost);
      push({
        id,
        axis: axis!,
        cost,
        priority: cost + Math.abs(next.x - end.x) + Math.abs(next.y - end.y),
        previous: entry,
      });
    }
  }
  return best;
}

function findLabelPoint(
  edge: WorkflowLayoutEdge,
  points: WorkflowLayoutPoint[],
  nodes: WorkflowLayoutNode[],
  direction: WorkflowLayoutDirection,
  reservedLabels: WorkflowLayoutRect[],
  otherRoutes: WorkflowLayoutPoint[][],
): WorkflowLayoutPoint | undefined {
  if (!workflowEdgeLabel(edge)) return undefined;
  const width = workflowTextWidth(workflowEdgeLabel(edge));
  const segments = routeSegments(points).sort(
    ([a, b], [c, d]) =>
      Math.abs(c.x - d.x) + Math.abs(c.y - d.y) - (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)),
  );
  const obstacles = [
    ...nodes.map((node) => getWorkflowNodeBounds(node, direction)),
    ...reservedLabels,
  ];
  let fallback: WorkflowLayoutPoint | undefined;
  for (const [a, b] of segments)
    for (const ratio of [0.5, 0.3, 0.7])
      for (const shift of [0, -1, 1]) {
        const vertical = Math.abs(a.x - b.x) < 0.01;
        const center = {
          x: a.x + (b.x - a.x) * ratio + (vertical ? shift * (width / 2 + 10) : 0),
          y: a.y + (b.y - a.y) * ratio + (vertical ? 0 : shift * 21),
        };
        fallback ??= center;
        const rect = { x: center.x - width / 2, y: center.y - 11, width, height: 22 };
        if (
          obstacles.some(
            (r) =>
              r.x < rect.x + rect.width + 4 &&
              r.x + r.width > rect.x - 4 &&
              r.y < rect.y + rect.height + 4 &&
              r.y + r.height > rect.y - 4,
          )
        )
          continue;
        if (
          otherRoutes.some((route) =>
            routeSegments(route).some(([p, q]) => segmentHitsRect(p, q, rect, 3)),
          )
        )
          continue;
        return center;
      }
  return fallback;
}
function writePorts(document: WorkflowLayoutDocument) {
  const resolved = resolveEdges(document);
  for (const node of document.nodes) {
    const ports = (node.ports ?? []).filter(
      (p) =>
        !document.edges.some(
          (edge) =>
            edge.sourceHandle === p.id ||
            edge.targetHandle === p.id ||
            edgePortId(edge, true) === p.id ||
            edgePortId(edge, false) === p.id,
        ),
    );
    for (const edge of resolved)
      if (edge.layout) {
        if (edge.startNodeId === node.id)
          ports.push({ id: edgePortId(edge, true), kind: 'source', ...edge.layout.sourcePort });
        if (edge.endNodeId === node.id)
          ports.push({ id: edgePortId(edge, false), kind: 'target', ...edge.layout.targetPort });
      }
    node.ports = ports;
  }
  document.edges = document.edges.map((edge) =>
    edge.layout
      ? {
          ...edge,
          // Group handles represent group entry/exit semantics and must not be overwritten.
          sourceHandle: document.groups?.some((group) => group.id === edge.startNodeId)
            ? edge.sourceHandle
            : edgePortId(edge, true),
          targetHandle: document.groups?.some((group) => group.id === edge.endNodeId)
            ? edge.targetHandle
            : edgePortId(edge, false),
        }
      : edge,
  );
}

function fitDesignContainers(
  document: WorkflowLayoutDocument,
  direction: WorkflowLayoutDirection,
): void {
  const stages = [...(document.stages ?? [])].sort(
    (a, b) => Number(a.laneOrder ?? a.stageOrder ?? 0) - Number(b.laneOrder ?? b.stageOrder ?? 0),
  );
  const axis = direction === 'vertical' ? 'y' : 'x';
  const length = direction === 'vertical' ? 'height' : 'width';
  const membersByStage = new Map(
    stages
      .filter((stage) => stage.stageCode)
      .map((stage) => [
        stage.stageCode!,
        document.nodes.filter((node) => node.properties?.stageCode === stage.stageCode),
      ]),
  );
  const stagedIds = new Set([...membersByStage.values()].flat().map((node) => node.id));
  const unassigned = document.nodes.filter((node) => !stagedIds.has(node.id));
  const populated = stages.filter((stage) => membersByStage.get(stage.stageCode ?? '')?.length);
  if (populated.length) {
    const leading = unassigned.filter((node) => node.type === 'start');
    let cursor = Math.max(
      48,
      ...leading.map((node) => {
        const box = getWorkflowNodeBounds(node, direction);
        return box[axis] + box[length] + 48;
      }),
    );
    const crossBounds = unionBounds(
      document.nodes.map((node) => getWorkflowNodeBounds(node, direction)),
    );
    for (const stage of stages) {
      const members = membersByStage.get(stage.stageCode ?? '') ?? [];
      const bounds = unionBounds(members.map((node) => getWorkflowNodeBounds(node, direction)));
      const delta = cursor + 48 - bounds[axis];
      for (const node of members) node[axis] += delta;
      const extent = Math.max(128, bounds[length] + 96);
      stage.laneX = Math.round(direction === 'vertical' ? crossBounds.x - 48 : cursor);
      stage.laneY = Math.round(direction === 'vertical' ? cursor : crossBounds.y - 48);
      stage.laneWidth = Math.round(direction === 'vertical' ? crossBounds.width + 96 : extent);
      stage.laneHeight = Math.round(direction === 'vertical' ? extent : crossBounds.height + 96);
      cursor += extent;
    }
    // Unassigned endpoints live outside stage backgrounds, without rewriting their memberships.
    const trailing = unassigned.filter((node) => node.type !== 'start');
    if (trailing.length) {
      const bounds = unionBounds(trailing.map((node) => getWorkflowNodeBounds(node, direction)));
      const delta = cursor + 24 - bounds[axis];
      for (const node of trailing) node[axis] += delta;
    }
  }
  for (const group of document.groups ?? []) {
    const members = document.nodes.filter((node) => node.properties?.groupId === group.id);
    if (!members.length) continue;
    const bounds = unionBounds(members.map((node) => getWorkflowNodeBounds(node, direction)));
    group.x = Math.floor(bounds.x - 48);
    group.y = Math.floor(bounds.y - 64);
    group.width = Math.ceil(bounds.width + 96);
    group.height = Math.ceil(bounds.height + 112);
  }
}
function routeDocument<T extends WorkflowLayoutDocument>(
  document: T,
  direction: WorkflowLayoutDirection,
  feedback: Set<string>,
  keepAutoRoutes: boolean,
): T {
  const byId = new Map(document.nodes.map((node) => [node.id, node]));
  const resolved = resolveEdges(document);
  const layouts = new Map<string, WorkflowEdgeLayout>();
  const reserved: WorkflowLayoutPoint[][] = [];
  const labels: WorkflowLayoutRect[] = [];
  const allBounds = unionBounds(
    document.nodes.map((node) => getWorkflowNodeBounds(node, direction)),
  );
  let returnIndex = 0;
  for (const edge of [...resolved].sort(
    (a, b) => Number(feedback.has(a.id)) - Number(feedback.has(b.id)),
  )) {
    const source = byId.get(edge.startNodeId),
      target = byId.get(edge.endNodeId);
    if (!source || !target) continue;
    const old = edge.layout;
    // Old documents stored user anchors on nodes before edge.layout existed.
    // A display-only reroute must retain them; explicit full layout supplies new auto ports.
    const legacySource = source.ports?.find(
      (entry) => entry.id === edge.sourceHandle && entry.kind === 'source',
    );
    const legacyTarget = target.ports?.find(
      (entry) => entry.id === edge.targetHandle && entry.kind === 'target',
    );
    const sourcePort: WorkflowLayoutPort =
      old?.sourcePort ??
      (legacySource
        ? {
            side: legacySource.side,
            offset: legacySource.offset,
            mode: legacySource.mode ?? 'auto',
          }
        : defaultPort(direction, true));
    const targetPort: WorkflowLayoutPort =
      old?.targetPort ??
      (legacyTarget
        ? {
            side: legacyTarget.side,
            offset: legacyTarget.offset,
            mode: legacyTarget.mode ?? 'auto',
          }
        : defaultPort(direction, false));
    const sourceAnchor = getWorkflowPortAnchor(source, sourcePort),
      targetAnchor = getWorkflowPortAnchor(target, targetPort);
    const obstacles = document.nodes
      .filter((node) => node.id !== source.id && node.id !== target.id && node.type !== 'group')
      .map((node) => getWorkflowNodeBounds(node, direction));
    // Own external labels are still obstacles. Only endpoint bodies are exempt from their stubs.
    for (const node of [source, target])
      if (isCompactWorkflowNode(node)) {
        const bounds = getWorkflowNodeBounds(node, direction);
        if (direction === 'vertical')
          obstacles.push({
            x: node.x + 40,
            y: node.y,
            width: bounds.x + bounds.width - node.x - 40,
            height: 32,
          });
        else obstacles.push({ x: node.x - 44, y: node.y + 40, width: 120, height: 32 });
      }
    let points = old?.points;
    const endpointsMatch =
      points?.length &&
      Math.abs(points[0]!.x - sourceAnchor.x) < 0.1 &&
      Math.abs(points[0]!.y - sourceAnchor.y) < 0.1 &&
      Math.abs(points.at(-1)!.x - targetAnchor.x) < 0.1 &&
      Math.abs(points.at(-1)!.y - targetAnchor.y) < 0.1;
    if (old?.mode === 'manual' && points && !endpointsMatch && points.length >= 3) {
      // Keep the user-controlled interior when nodes move; adjust only the endpoint legs.
      points = points.map((point) => ({ ...point }));
      points[0] = sourceAnchor;
      points[points.length - 1] = targetAnchor;
      const first = points[1]!;
      const last = points[points.length - 2]!;
      if (sourcePort.side === 'top' || sourcePort.side === 'bottom') first.x = sourceAnchor.x;
      else first.y = sourceAnchor.y;
      if (targetPort.side === 'top' || targetPort.side === 'bottom') last.x = targetAnchor.x;
      else last.y = targetAnchor.y;
    } else if (
      !endpointsMatch ||
      (!keepAutoRoutes && old?.mode !== 'manual') ||
      !points ||
      (old?.mode !== 'manual' && !routeClear(points, obstacles))
    ) {
      if (
        feedback.has(edge.id) &&
        old?.mode !== 'manual' &&
        sourcePort.mode !== 'manual' &&
        targetPort.mode !== 'manual'
      ) {
        const side = direction === 'vertical' ? 'left' : 'top';
        Object.assign(sourcePort, port(side));
        Object.assign(targetPort, port(side));
        const a = getWorkflowPortAnchor(source, sourcePort),
          b = getWorkflowPortAnchor(target, targetPort);
        const channel =
          (direction === 'vertical' ? allBounds.x : allBounds.y) -
          32 -
          returnIndex++ * WORKFLOW_LAYOUT_SPACING.returnChannel;
        points =
          direction === 'vertical'
            ? [a, { x: channel, y: a.y }, { x: channel, y: b.y }, b]
            : [a, { x: a.x, y: channel }, { x: b.x, y: channel }, b];
        if (!routeClear(points, obstacles))
          points = routeBetween(a, b, sourcePort, targetPort, obstacles, reserved);
      } else {
        points = routeBetween(
          sourceAnchor,
          targetAnchor,
          sourcePort,
          targetPort,
          obstacles,
          reserved,
        );
      }
    }
    if (!points) continue;
    points = simplifyWorkflowPoints(points);
    layouts.set(edge.id, {
      version: 1,
      mode: old?.mode === 'manual' ? 'manual' : 'auto',
      points,
      sourcePort,
      targetPort,
    });
    reserved.push(points);
  }
  // Place labels only after every route is known, so a later edge cannot cover an earlier label.
  for (const edge of resolved) {
    const layout = layouts.get(edge.id);
    if (!layout) continue;
    const labelPoint =
      edge.layout?.mode === 'manual' && edge.layout.labelPoint
        ? edge.layout.labelPoint
        : findLabelPoint(
            edge,
            layout.points,
            document.nodes,
            direction,
            labels,
            reserved.filter((route) => route !== layout.points),
          );
    if (labelPoint) {
      layout.labelPoint = labelPoint;
      const width = workflowTextWidth(workflowEdgeLabel(edge));
      labels.push({ x: labelPoint.x - width / 2, y: labelPoint.y - 11, width, height: 22 });
    }
  }
  document.edges = document.edges.map((edge) =>
    layouts.has(edge.id) ? { ...edge, layout: layouts.get(edge.id)! } : edge,
  );
  writePorts(document);
  return document;
}

/** Recompute display paths only; existing node coordinates and business fields remain untouched. */
export async function routeWorkflow<T extends WorkflowLayoutDocument>(
  input: T,
  options: WorkflowLayoutOptions = {},
): Promise<WorkflowLayoutResult<T>> {
  const document = clone(input),
    direction = options.direction ?? workflowLayoutDirection(document);
  if (document.nodes.length > MAX_NODES || document.edges.length > MAX_EDGES)
    return budgetResult(document);
  const data = graphData(document, options);
  routeDocument(document, direction, data.feedback, false);
  document.layout = { version: 1, direction, engineVersion: WORKFLOW_LAYOUT_VERSION };
  return { document, quality: inspectWorkflowLayout(document), version: WORKFLOW_LAYOUT_VERSION };
}
function budgetResult<T extends WorkflowLayoutDocument>(document: T): WorkflowLayoutResult<T> {
  const quality = inspectWorkflowLayout(document);
  quality.issues.push({
    code: 'FLOW_LAYOUT_BUDGET',
    severity: 'error',
    nodeIds: [],
    edgeIds: [],
    message: `自动布局最多处理 ${MAX_NODES} 个节点、${MAX_EDGES} 条连线，请拆分子流程。`,
  });
  return { document, quality, version: WORKFLOW_LAYOUT_VERSION };
}
function qualityKey(quality: WorkflowLayoutQuality): number[] {
  return [
    quality.nodeOverlaps,
    quality.edgeNodeHits,
    quality.labelCollisions,
    quality.crossings,
    quality.bends,
    quality.totalLength,
    quality.bounds.width * quality.bounds.height,
  ];
}
function qualityBetter(a: WorkflowLayoutQuality, b: WorkflowLayoutQuality): boolean {
  const ak = qualityKey(a),
    bk = qualityKey(b);
  for (let i = 0; i < ak.length; i++) if (ak[i] !== bk[i]) return ak[i]! < bk[i]!;
  return false;
}
/** Deterministic, bounded ELK layout. The caller owns cancellation by terminating its Worker. */
export async function layoutWorkflow<T extends WorkflowLayoutDocument>(
  input: T,
  options: WorkflowLayoutOptions = {},
): Promise<WorkflowLayoutResult<T>> {
  const direction = options.direction ?? workflowLayoutDirection(input);
  if (input.nodes.length > MAX_NODES || input.edges.length > MAX_EDGES)
    return budgetResult(clone(input));
  const data = graphData(input, options),
    ports = endpointPorts(data, direction);
  let best: WorkflowLayoutResult<T> | undefined;
  // Two bounded placement candidates; the geometry score chooses the stable result.
  for (const strategy of ['BRANDES_KOEPF', 'NETWORK_SIMPLEX']) {
    const elk = await createElk();
    const graph = await elk.layout(makeElkGraph(data, direction, ports, strategy));
    const document = clone(input);
    const children = new Map((graph.children ?? []).map((node) => [node.id, node]));
    document.nodes = document.nodes.map((node) => {
      const child = children.get(node.id);
      if (!child) return node;
      const { shift } = nodeLocalBox(node, direction);
      return { ...node, x: (child.x ?? 0) + shift.x, y: (child.y ?? 0) + shift.y };
    });
    // Only an actual connected start→end path defines the spine. Branch and join types alone do not.
    const mainIds = new Set(
      data.edges
        .filter((edge) => data.main.has(edge.id))
        .flatMap((edge) => [edge.startNodeId, edge.endNodeId]),
    );
    const mainNodes = document.nodes.filter((node) => mainIds.has(node.id));
    const cross = direction === 'vertical' ? 'x' : 'y';
    const mainCenter = Math.max(
      0,
      ...mainNodes.map(
        (node) =>
          node[cross] +
          (direction === 'vertical'
            ? getWorkflowNodeSize(node).width
            : getWorkflowNodeSize(node).height) /
            2,
      ),
    );
    const moved = new Set<string>();
    for (const node of mainNodes) {
      const next =
        mainCenter -
        (direction === 'vertical'
          ? getWorkflowNodeSize(node).width
          : getWorkflowNodeSize(node).height) /
          2;
      if (Math.abs(node[cross] - next) > 0.01) moved.add(node.id);
      node[cross] = next;
    }
    // A side branch must not occupy the main connector corridor merely because its layer is empty.
    for (const node of document.nodes.filter((item) => !mainIds.has(item.id))) {
      const rect = getWorkflowNodeBounds(node, direction);
      const far = direction === 'vertical' ? rect.x + rect.width : rect.y + rect.height;
      if (far <= mainCenter - 24) continue;
      const candidate = { ...node, [cross]: node[cross] - (far - mainCenter + 24) };
      if (
        document.nodes.some(
          (other) =>
            other.id !== node.id &&
            rectanglesOverlap(
              getWorkflowNodeBounds(candidate, direction),
              getWorkflowNodeBounds(other, direction),
              12,
            ),
        )
      )
        continue;
      node[cross] = candidate[cross];
      moved.add(node.id);
    }
    const byId = new Map(document.nodes.map((node) => [node.id, node]));
    const routed = new Map((graph.edges ?? []).map((edge) => [edge.id, edge]));
    const resolved = new Map(data.edges.map((edge) => [edge.id, edge]));
    document.edges = document.edges.map((edge) => {
      const connection = resolved.get(edge.id);
      if (!connection) return edge;
      const source = byId.get(connection.startNodeId)!,
        target = byId.get(connection.endNodeId)!;
      const sourcePort = ports.sources.get(edge.id)!,
        targetPort = ports.targets.get(edge.id)!;
      const section =
        moved.has(source.id) || moved.has(target.id)
          ? undefined
          : routed.get(edge.id)?.sections?.[0];
      const sourceAnchor = getWorkflowPortAnchor(source, sourcePort);
      const targetAnchor = getWorkflowPortAnchor(target, targetPort);
      const points = section
        ? simplifyWorkflowPoints([
            sourceAnchor,
            bridgeElkAnchor(sourceAnchor, section.startPoint, sourcePort),
            section.startPoint,
            ...(section.bendPoints ?? []),
            section.endPoint,
            bridgeElkAnchor(targetAnchor, section.endPoint, targetPort),
            targetAnchor,
          ])
        : [];
      return {
        ...edge,
        layout: {
          version: 1,
          mode: 'auto',
          points,
          sourcePort: { ...sourcePort },
          targetPort: { ...targetPort },
        },
      };
    });
    document.layout = { version: 1, direction, engineVersion: WORKFLOW_LAYOUT_VERSION };
    fitDesignContainers(document, direction);
    routeDocument(document, direction, data.feedback, true);
    const result = {
      document,
      quality: inspectWorkflowLayout(document),
      version: WORKFLOW_LAYOUT_VERSION,
    };
    if (!best || qualityBetter(result.quality, best.quality)) best = result;
  }
  return best!;
}
