import { normalizeWorkflowElementLayout } from '@shenbi/schema';
import {
  getWorkflowNodeBounds,
  getWorkflowNodeSize,
  isCompactWorkflowNode,
  inspectWorkflowLayout,
  rectanglesOverlap,
  segmentHitsRect,
  routeSegments,
  unionBounds,
  workflowLayoutDirection,
  type WorkflowLayoutDocument,
  type WorkflowLayoutNode,
  type WorkflowLayoutEdge,
  type WorkflowLayoutRect,
  type WorkflowLayoutDirection,
  type WorkflowLayoutIssue,
  type WorkflowLayoutQuality,
} from './geometry.js';
import type {
  WorkflowLayoutOptions,
  WorkflowLayoutProtection,
  WorkflowLayoutMetrics,
  WorkflowLayoutResult,
  WorkflowLayoutChanges,
} from './contracts.js';

export interface WorkflowResolvedLayoutScope {
  nodeIds: string[];
  groupIds: string[];
  stageIds: string[];
  movableNodeIds: string[];
  protectedNodeIds: string[];
  affectedEdgeIds: string[];
  protection: WorkflowLayoutProtection[];
  issues: WorkflowLayoutIssue[];
}
export interface WorkflowRoutingContext {
  edgeIds: Set<string>;
  protectedNodeIds: Set<string>;
  remainingSearchStates: number;
  resetManual: boolean;
  deadline: number;
}
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const issue = (
  code: string,
  message: string,
  nodeIds: string[] = [],
  edgeIds: string[] = [],
): WorkflowLayoutIssue => ({ code, message, nodeIds, edgeIds, severity: 'warning' });

/** One scope expansion is used by canvas, MCP and the engine. IDs are never persisted here. */
export function resolveWorkflowLayoutScope(
  document: WorkflowLayoutDocument,
  options: WorkflowLayoutOptions = {},
): WorkflowResolvedLayoutScope {
  const operation = options.operation ?? 'optimize',
    all = !options.scope || options.scope.type === 'all';
  const scope = options.scope?.type === 'selection' ? options.scope : undefined;
  const groups = new Set(all ? document.groups?.map((group) => group.id) : (scope?.groupIds ?? []));
  const stages = new Set(
    all
      ? document.stages?.flatMap((stage) => (stage.stageCode ? [stage.stageCode] : []))
      : (scope?.stageIds ?? []),
  );
  const selected = new Set(all ? document.nodes.map((node) => node.id) : (scope?.nodeIds ?? []));
  for (const node of document.nodes)
    if (
      groups.has(String(node.properties?.groupId)) ||
      stages.has(String(node.properties?.stageCode))
    )
      selected.add(node.id);
  const protection: WorkflowLayoutProtection[] = [],
    issues: WorkflowLayoutIssue[] = [];
  const containers = [
    ...(document.groups ?? []).map((group) => ({
      id: group.id,
      kind: 'group' as const,
      layout: group.layout,
      selected: groups.has(group.id),
    })),
    ...(document.stages ?? []).flatMap((stage) =>
      stage.stageCode
        ? [
            {
              id: stage.stageCode,
              kind: 'stage' as const,
              layout: stage.layout,
              selected: stages.has(stage.stageCode),
            },
          ]
        : [],
    ),
  ];
  const lockedGroups = new Set<string>(),
    lockedStages = new Set<string>();
  for (const container of containers) {
    container.layout = normalizeWorkflowElementLayout(container.layout);
    const reason = container.layout?.fixed
      ? 'fixed'
      : !container.selected
        ? 'outside-scope'
        : operation === 'optimize' && container.layout?.mode !== 'auto'
          ? 'manual-position'
          : undefined;
    if (reason) protection.push({ id: container.id, kind: container.kind, reason });
    // An explicit lock protects the contents. Merely selecting a subset does not lock every child.
    if (
      container.layout?.fixed ||
      (container.selected && operation === 'optimize' && container.layout?.mode !== 'auto')
    )
      (container.kind === 'group' ? lockedGroups : lockedStages).add(container.id);
  }
  const movable: string[] = [],
    protectedIds: string[] = [];
  for (const node of document.nodes) {
    const layout = normalizeWorkflowElementLayout(node.layout);
    const reason = layout?.fixed
      ? 'fixed'
      : !selected.has(node.id)
        ? 'outside-scope'
        : lockedGroups.has(String(node.properties?.groupId)) ||
            lockedStages.has(String(node.properties?.stageCode))
          ? 'protected-container'
          : operation === 'route'
            ? 'route-only'
            : operation === 'optimize' && layout?.mode !== 'auto'
              ? layout
                ? 'manual-position'
                : 'legacy-position'
              : undefined;
    if (reason) {
      protectedIds.push(node.id);
      protection.push({ id: node.id, kind: 'node', reason });
    } else movable.push(node.id);
  }
  const known = new Set(document.nodes.map((node) => node.id));
  for (const id of selected)
    if (!known.has(id))
      issues.push(issue('FLOW_LAYOUT_UNKNOWN_SELECTION', `选区节点 ${id} 不存在。`, [id]));
  for (const id of groups)
    if (!document.groups?.some((group) => group.id === id))
      issues.push(issue('FLOW_LAYOUT_UNKNOWN_SELECTION', `选区分组 ${id} 不存在。`));
  for (const id of stages)
    if (!document.stages?.some((stage) => stage.stageCode === id))
      issues.push(issue('FLOW_LAYOUT_UNKNOWN_SELECTION', `选区泳道 ${id} 不存在。`));
  const endpoints = resolveWorkflowEdgeEndpoints(document);
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  const fixedContainerEdges = new Set(
    endpoints
      .filter((edge) => {
        const a = nodeById.get(edge.startNodeId),
          b = nodeById.get(edge.endNodeId);
        return containers.some(
          (container) =>
            container.layout?.fixed &&
            a?.properties?.[container.kind === 'group' ? 'groupId' : 'stageCode'] ===
              container.id &&
            b?.properties?.[container.kind === 'group' ? 'groupId' : 'stageCode'] === container.id,
        );
      })
      .map((edge) => edge.id),
  );
  const affected = endpoints
    .filter(
      (edge) =>
        !fixedContainerEdges.has(edge.id) &&
        (selected.has(edge.startNodeId) || selected.has(edge.endNodeId)),
    )
    .map((edge) => edge.id);
  for (const id of fixedContainerEdges)
    protection.push({ id, kind: 'edge', reason: 'fixed-container-route' });
  for (const edge of document.edges)
    if (
      !fixedContainerEdges.has(edge.id) &&
      (!affected.includes(edge.id) ||
        (edge.layout?.mode === 'manual' && options.manualRoutes !== 'reset'))
    )
      protection.push({
        id: edge.id,
        kind: 'edge',
        reason: affected.includes(edge.id) ? 'manual-route' : 'outside-scope',
      });
  return {
    nodeIds: document.nodes.filter((node) => selected.has(node.id)).map((node) => node.id),
    groupIds: [...groups],
    stageIds: [...stages],
    movableNodeIds: movable,
    protectedNodeIds: protectedIds,
    affectedEdgeIds: affected,
    protection,
    issues,
  };
}
export function resolveWorkflowEdgeEndpoints(
  document: WorkflowLayoutDocument,
): WorkflowLayoutEdge[] {
  const groups = new Map(document.groups?.map((group) => [group.id, group]));
  return document.edges.map((edge) => {
    const source = groups.get(edge.startNodeId),
      target = groups.get(edge.endNodeId);
    const exit =
      source?.exits?.find((item) => item.id === edge.sourceHandle?.replace(/^group-exit-/, '')) ??
      source?.exits?.[0];
    return {
      ...edge,
      startNodeId: source ? (exit?.nodeId ?? edge.startNodeId) : edge.startNodeId,
      endNodeId: target?.entryNodeId ?? edge.endNodeId,
    };
  });
}

/** Balance only disjoint sibling regions before their first shared join; cycles are not mirrored. */
export function balanceWorkflowBranches(
  document: WorkflowLayoutDocument,
  direction: WorkflowLayoutDirection,
): void {
  const byId = new Map(document.nodes.map((node) => [node.id, node]));
  const edges = resolveWorkflowEdgeEndpoints(document);
  const out = (id: string) => edges.filter((edge) => edge.startNodeId === id);
  const axis = direction === 'vertical' ? 'y' : 'x',
    cross = direction === 'vertical' ? 'x' : 'y';
  const size = (node: WorkflowLayoutNode) =>
    direction === 'vertical' ? getWorkflowNodeSize(node).width : getWorkflowNodeSize(node).height;
  const center = (node: WorkflowLayoutNode) => node[cross] + size(node) / 2;
  const reach = (start: string, forbidden: string) => {
    const seen = new Map<string, number>(),
      queue: Array<[string, number]> = [[start, 0]];
    while (queue.length && seen.size <= 250) {
      const [id, depth] = queue.shift()!;
      if (id === forbidden || seen.has(id)) continue;
      seen.set(id, depth);
      for (const edge of out(id)) queue.push([edge.endNodeId, depth + 1]);
    }
    return seen;
  };
  for (const fork of [...document.nodes].sort((a, b) => b[axis] - a[axis])) {
    const outlets = out(fork.id).filter(
      (edge) => (byId.get(edge.endNodeId)?.[axis] ?? -Infinity) > fork[axis],
    );
    if (outlets.length < 2 || outlets.length > 8) continue;
    const reachable = outlets.map((edge) => reach(edge.endNodeId, fork.id));
    const common = [...reachable[0]!.keys()].filter((id) => reachable.every((set) => set.has(id)));
    const join = common.sort(
      (a, b) =>
        Math.max(...reachable.map((set) => set.get(a)!)) -
        Math.max(...reachable.map((set) => set.get(b)!)),
    )[0];
    const arms = outlets.map((edge) => {
      const ids = new Set<string>(),
        queue = [edge.endNodeId];
      while (queue.length && ids.size <= 250) {
        const id = queue.shift()!;
        if (id === join || id === fork.id || ids.has(id)) continue;
        ids.add(id);
        for (const next of out(id)) queue.push(next.endNodeId);
      }
      return [...ids]
        .map((id) => byId.get(id))
        .filter((node): node is WorkflowLayoutNode => Boolean(node));
    });
    if (
      arms.some((arm) => !arm.length) ||
      arms.some((arm, index) =>
        arms.some((other, j) => index !== j && arm.some((node) => other.includes(node))),
      )
    )
      continue;
    const boxes = arms.map((arm) =>
      unionBounds(arm.map((node) => getWorkflowNodeBounds(node, direction))),
    );
    const extent = direction === 'vertical' ? 'width' : 'height';
    const width = boxes.reduce((sum, box) => sum + box[extent], 0) + (arms.length - 1) * 64;
    let cursor = center(fork) - width / 2;
    arms.forEach((arm, index) => {
      const delta = cursor - boxes[index]![cross];
      for (const node of arm) node[cross] += delta;
      cursor += boxes[index]![extent] + 64;
    });
    // Align the single-entry prefix and single-exit suffix with the branch centre.
    const aligned = new Set<string>([fork.id]);
    let next = join ? byId.get(join) : undefined;
    while (next && !aligned.has(next.id)) {
      next[cross] = center(fork) - size(next) / 2;
      aligned.add(next.id);
      const edges = out(next.id);
      next = edges.length === 1 ? byId.get(edges[0]!.endNodeId) : undefined;
    }
    let prefix = fork;
    for (let count = 0; count < document.nodes.length; count++) {
      const incoming = edges.filter((edge) => edge.endNodeId === prefix.id);
      if (incoming.length !== 1) break;
      const prior = byId.get(incoming[0]!.startNodeId);
      if (!prior || aligned.has(prior.id) || out(prior.id).length !== 1) break;
      prior[cross] = center(fork) - size(prior) / 2;
      aligned.add(prior.id);
      prefix = prior;
    }
  }
}

/** Compact the acyclic forward constraints, keeping cross-axis branch order unchanged. */
export function compactWorkflowLayers(
  document: WorkflowLayoutDocument,
  direction: WorkflowLayoutDirection,
): void {
  const axis = direction === 'vertical' ? 'y' : 'x',
    length = direction === 'vertical' ? 'height' : 'width';
  const original = new Map(document.nodes.map((node) => [node.id, { ...node }]));
  const byId = new Map(document.nodes.map((node) => [node.id, node]));
  const edges = resolveWorkflowEdgeEndpoints(document).filter(
    (edge) =>
      (original.get(edge.startNodeId)?.[axis] ?? Infinity) <
      (original.get(edge.endNodeId)?.[axis] ?? -Infinity),
  );
  const start = Math.min(
    ...document.nodes.map((node) => getWorkflowNodeBounds(node, direction)[axis]),
  );
  for (const node of [...document.nodes].sort(
    (a, b) => original.get(a.id)![axis] - original.get(b.id)![axis],
  )) {
    const predecessors = edges
      .filter((edge) => edge.endNodeId === node.id)
      .map((edge) => byId.get(edge.startNodeId))
      .filter((entry): entry is WorkflowLayoutNode => Boolean(entry));
    const bounds = getWorkflowNodeBounds(node, direction);
    const required = Math.max(
      start,
      ...predecessors.map((prior) => {
        const box = getWorkflowNodeBounds(prior, direction);
        return (
          box[axis] +
          box[length] +
          (edges.filter((edge) => edge.startNodeId === prior.id).length > 1
            ? 72
            : node.type === 'branch' && !isCompactWorkflowNode(prior)
              ? 24
              : 48)
        );
      }),
    );
    node[axis] += required - bounds[axis];
  }
}

function localBalance(
  document: WorkflowLayoutDocument,
  direction: WorkflowLayoutDirection,
): number {
  const axis = direction === 'vertical' ? 'y' : 'x',
    cross = direction === 'vertical' ? 'x' : 'y';
  const edges = resolveWorkflowEdgeEndpoints(document),
    byId = new Map(document.nodes.map((node) => [node.id, node]));
  const center = (node: WorkflowLayoutNode) =>
    node[cross] +
    (direction === 'vertical'
      ? getWorkflowNodeSize(node).width
      : getWorkflowNodeSize(node).height) /
      2;
  const values: number[] = [];
  for (const node of document.nodes) {
    const children = edges
      .filter((edge) => edge.startNodeId === node.id)
      .map((edge) => byId.get(edge.endNodeId))
      .filter((child): child is WorkflowLayoutNode => Boolean(child && child[axis] > node[axis]));
    if (children.length < 2) continue;
    const xs = children.map(center).sort((a, b) => a - b),
      span = Math.max(96, xs.at(-1)! - xs[0]!);
    values.push(
      Math.min(
        1,
        xs.reduce(
          (sum, value, i) => sum + Math.abs(value + xs[xs.length - 1 - i]! - 2 * center(node)),
          0,
        ) /
          xs.length /
          span,
      ),
    );
  }
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}
function metrics(
  document: WorkflowLayoutDocument,
  before: WorkflowLayoutDocument,
  quality: WorkflowLayoutQuality,
  direction: WorkflowLayoutDirection,
): WorkflowLayoutMetrics {
  const old = new Map(before.nodes.map((node) => [node.id, node]));
  const displacement = document.nodes.reduce((sum, node) => {
    const previous = old.get(node.id);
    return sum + (previous ? Math.hypot(node.x - previous.x, node.y - previous.y) : 0);
  }, 0);
  return {
    area: quality.bounds.width * quality.bounds.height,
    width: quality.bounds.width,
    height: quality.bounds.height,
    crossings: quality.crossings,
    bends: quality.bends,
    totalLength: quality.totalLength,
    localBalance: localBalance(document, direction),
    displacement,
    score: 0,
  };
}
function changes(
  before: WorkflowLayoutDocument,
  after: WorkflowLayoutDocument,
): WorkflowLayoutChanges {
  return {
    nodeIds: after.nodes
      .filter((node, index) => !same(node, before.nodes[index]))
      .map((node) => node.id),
    edgeIds: after.edges
      .filter((edge, index) => !same(edge, before.edges[index]))
      .map((edge) => edge.id),
    groupIds: (after.groups ?? [])
      .filter((group, index) => !same(group, before.groups?.[index]))
      .map((group) => group.id),
    stageIds: (after.stages ?? [])
      .filter((stage, index) => !same(stage, before.stages?.[index]))
      .flatMap((stage) => (stage.stageCode ? [stage.stageCode] : [])),
  };
}
function protectedContainers(
  input: WorkflowLayoutDocument,
  scope: WorkflowResolvedLayoutScope,
): Array<{ id: string; kind: 'group' | 'stage'; rect: WorkflowLayoutRect }> {
  return scope.protection.flatMap<{
    id: string;
    kind: 'group' | 'stage';
    rect: WorkflowLayoutRect;
  }>((entry) => {
    if (entry.kind === 'group') {
      const group = input.groups?.find((item) => item.id === entry.id);
      return group
        ? [
            {
              id: entry.id,
              kind: 'group' as const,
              rect: {
                x: group.x + 48,
                y: group.y + 64,
                width: group.width - 96,
                height: group.height - 112,
              },
            },
          ]
        : [];
    }
    if (entry.kind === 'stage') {
      const stage = input.stages?.find((item) => item.stageCode === entry.id);
      if (
        !stage ||
        ![stage.laneX, stage.laneY, stage.laneWidth, stage.laneHeight].every((value) =>
          Number.isFinite(Number(value)),
        )
      )
        return [];
      return [
        {
          id: entry.id,
          kind: 'stage' as const,
          rect: {
            x: Number(stage.laneX) + 48,
            y: Number(stage.laneY) + 48,
            width: Number(stage.laneWidth) - 96,
            height: Number(stage.laneHeight) - 96,
          },
        },
      ];
    }
    return [];
  });
}
function inside(a: WorkflowLayoutRect, b: WorkflowLayoutRect): boolean {
  return (
    a.x >= b.x - 1 &&
    a.y >= b.y - 1 &&
    a.x + a.width <= b.x + b.width + 1 &&
    a.y + a.height <= b.y + b.height + 1
  );
}
function forwardEdges(document: WorkflowLayoutDocument): WorkflowLayoutEdge[] {
  const edges = resolveWorkflowEdgeEndpoints(document),
    active = new Set<string>(),
    visited = new Set<string>(),
    feedback = new Set<string>();
  const walk = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    active.add(id);
    for (const edge of edges.filter((edge) => edge.startNodeId === id)) {
      if (active.has(edge.endNodeId)) feedback.add(edge.id);
      else walk(edge.endNodeId);
    }
    active.delete(id);
  };
  const roots = document.nodes.filter(
    (node) => node.type === 'start' || !edges.some((edge) => edge.endNodeId === node.id),
  );
  for (const node of [...roots, ...document.nodes]) walk(node.id);
  return edges.filter((edge) => !feedback.has(edge.id));
}
function placeMovable(
  input: WorkflowLayoutDocument,
  generated: WorkflowLayoutDocument,
  scope: WorkflowResolvedLayoutScope,
  direction: WorkflowLayoutDirection,
): WorkflowLayoutNode[] | undefined {
  const movable = new Set(scope.movableNodeIds),
    nodes = generated.nodes.map((node) => ({ ...node }));
  if (
    movable.size === input.nodes.length &&
    !scope.protection.some((entry) => entry.kind === 'group' || entry.kind === 'stage')
  ) {
    const oldBounds = unionBounds(
        input.nodes.map((node) => getWorkflowNodeBounds(node, direction)),
      ),
      nextBounds = unionBounds(nodes.map((node) => getWorkflowNodeBounds(node, direction)));
    const delta =
      direction === 'vertical'
        ? {
            x: oldBounds.x + oldBounds.width / 2 - nextBounds.x - nextBounds.width / 2,
            y: oldBounds.y - nextBounds.y,
          }
        : {
            x: oldBounds.x - nextBounds.x,
            y: oldBounds.y + oldBounds.height / 2 - nextBounds.y - nextBounds.height / 2,
          };
    for (const node of nodes) {
      node.x += delta.x;
      node.y += delta.y;
    }
    return nodes;
  }
  const old = new Map(input.nodes.map((node) => [node.id, node]));
  const obstacles = input.nodes
    .filter((node) => !movable.has(node.id))
    .map((node) => getWorkflowNodeBounds(node, direction));
  const outsideEdges = input.edges.filter((edge) => !scope.affectedEdgeIds.includes(edge.id));
  const containers = protectedContainers(input, scope);
  const edges = resolveWorkflowEdgeEndpoints(input);
  const boundaries = forwardEdges(input).filter(
    (edge) => movable.has(edge.startNodeId) !== movable.has(edge.endNodeId),
  );
  const axis = direction === 'vertical' ? 'y' : 'x',
    length = direction === 'vertical' ? 'height' : 'width';
  const components: WorkflowLayoutNode[][] = [];
  const pending = new Map(nodes.map((node) => [node.id, node]));
  while (pending.size) {
    const root = pending.values().next().value!;
    const queue = [root.id],
      component: WorkflowLayoutNode[] = [];
    while (queue.length) {
      const id = queue.shift()!,
        node = pending.get(id);
      if (!node) continue;
      pending.delete(id);
      component.push(node);
      for (const edge of edges)
        if (edge.startNodeId === id) queue.push(edge.endNodeId);
        else if (edge.endNodeId === id) queue.push(edge.startNodeId);
    }
    components.push(component);
  }
  for (const component of components) {
    const bounds = unionBounds(component.map((node) => getWorkflowNodeBounds(node, direction)));
    const oldBounds = unionBounds(
      component.map((node) => getWorkflowNodeBounds(old.get(node.id)!, direction)),
    );
    const origin = {
      x: oldBounds.x + (oldBounds.width - bounds.width) / 2 - bounds.x,
      y: oldBounds.y + (oldBounds.height - bounds.height) / 2 - bounds.y,
    };
    const offsets = [origin];
    for (const obstacle of obstacles)
      offsets.push(
        { x: obstacle.x - bounds.width - 24 - bounds.x, y: origin.y },
        { x: obstacle.x + obstacle.width + 24 - bounds.x, y: origin.y },
        { x: origin.x, y: obstacle.y - bounds.height - 24 - bounds.y },
        { x: origin.x, y: obstacle.y + obstacle.height + 24 - bounds.y },
      );
    offsets.sort(
      (a, b) =>
        Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y),
    );
    const offset = offsets.slice(0, 48).find((offset) =>
      component.every((node) => {
        const candidate = { ...node, x: node.x + offset.x, y: node.y + offset.y },
          rect = getWorkflowNodeBounds(candidate, direction);
        if (obstacles.some((obstacle) => rectanglesOverlap(rect, obstacle, 16))) return false;
        if (
          containers.some(
            (container) =>
              node.properties?.[container.kind === 'group' ? 'groupId' : 'stageCode'] ===
                container.id && !inside(rect, container.rect),
          )
        )
          return false;
        if (
          boundaries.some((edge) => {
            if (edge.startNodeId === node.id) {
              const target = getWorkflowNodeBounds(old.get(edge.endNodeId)!, direction);
              return rect[axis] + rect[length] + 24 > target[axis];
            }
            if (edge.endNodeId === node.id) {
              const source = getWorkflowNodeBounds(old.get(edge.startNodeId)!, direction);
              return source[axis] + source[length] + 24 > rect[axis];
            }
            return false;
          })
        )
          return false;
        return !outsideEdges.some((edge) =>
          routeSegments(edge.layout?.points ?? []).some(([a, b]) =>
            segmentHitsRect(a, b, rect, 12),
          ),
        );
      }),
    );
    if (!offset) return undefined;
    for (const node of component) {
      node.x += offset.x;
      node.y += offset.y;
      obstacles.push(getWorkflowNodeBounds(node, direction));
    }
  }
  return nodes;
}
function updateContainerBounds(
  document: WorkflowLayoutDocument,
  scope: WorkflowResolvedLayoutScope,
  direction: WorkflowLayoutDirection,
): void {
  const protectedIds = new Set(
    scope.protection
      .filter((entry) => entry.kind === 'group' || entry.kind === 'stage')
      .map((entry) => `${entry.kind}:${entry.id}`),
  );
  for (const group of document.groups ?? []) {
    if (!scope.groupIds.includes(group.id) || protectedIds.has(`group:${group.id}`)) continue;
    const members = document.nodes.filter((node) => node.properties?.groupId === group.id);
    if (!members.length) continue;
    const box = unionBounds(members.map((node) => getWorkflowNodeBounds(node, direction)));
    Object.assign(group, {
      x: Math.floor(box.x - 48),
      y: Math.floor(box.y - 64),
      width: Math.ceil(box.width + 96),
      height: Math.ceil(box.height + 112),
      layout: {
        version: 1,
        mode: 'auto',
        ...(group.layout?.fixed !== undefined ? { fixed: group.layout.fixed } : {}),
      },
    });
  }
  for (const stage of document.stages ?? []) {
    if (
      !stage.stageCode ||
      !scope.stageIds.includes(stage.stageCode) ||
      protectedIds.has(`stage:${stage.stageCode}`)
    )
      continue;
    const members = document.nodes.filter((node) => node.properties?.stageCode === stage.stageCode);
    if (!members.length) continue;
    const box = unionBounds(members.map((node) => getWorkflowNodeBounds(node, direction)));
    Object.assign(stage, {
      laneX: Math.floor(box.x - 48),
      laneY: Math.floor(box.y - 48),
      laneWidth: Math.ceil(box.width + 96),
      laneHeight: Math.ceil(box.height + 96),
      layout: {
        version: 1,
        mode: 'auto',
        ...(stage.layout?.fixed !== undefined ? { fixed: stage.layout.fixed } : {}),
      },
    });
  }
}

function arrangeFreeStages(
  input: WorkflowLayoutDocument,
  generated: WorkflowLayoutDocument,
  scope: WorkflowResolvedLayoutScope,
  direction: WorkflowLayoutDirection,
): void {
  const movable = new Set(scope.movableNodeIds),
    byId = new Map(generated.nodes.map((node) => [node.id, node]));
  const stages = [...(input.stages ?? [])]
    .filter((stage) => stage.stageCode && scope.stageIds.includes(stage.stageCode))
    .sort(
      (a, b) => Number(a.laneOrder ?? a.stageOrder ?? 0) - Number(b.laneOrder ?? b.stageOrder ?? 0),
    );
  if (
    !stages.length ||
    stages.some((stage) =>
      scope.protection.some((entry) => entry.kind === 'stage' && entry.id === stage.stageCode),
    )
  )
    return;
  const members = stages.map((stage) =>
    input.nodes.filter((node) => node.properties?.stageCode === stage.stageCode),
  );
  if (members.some((group) => group.some((node) => !movable.has(node.id)))) return;
  const axis = direction === 'vertical' ? 'y' : 'x',
    length = direction === 'vertical' ? 'height' : 'width';
  const assigned = new Set(members.flat().map((node) => node.id));
  const leading = generated.nodes.filter((node) => !assigned.has(node.id) && node.type === 'start');
  let cursor = Math.max(
    48,
    ...leading.map((node) => {
      const box = getWorkflowNodeBounds(node, direction);
      return box[axis] + box[length] + 96;
    }),
  );
  for (const entries of members) {
    const nodes = entries.map((node) => byId.get(node.id)!).filter(Boolean);
    if (!nodes.length) continue;
    const box = unionBounds(nodes.map((node) => getWorkflowNodeBounds(node, direction))),
      delta = cursor - box[axis];
    for (const node of nodes) node[axis] += delta;
    cursor += box[length] + 96;
  }
  const trailing = generated.nodes.filter((node) => !assigned.has(node.id) && node.type === 'end');
  if (trailing.length) {
    const box = unionBounds(trailing.map((node) => getWorkflowNodeBounds(node, direction)));
    for (const node of trailing) node[axis] += cursor - box[axis];
  }
}

function containerFailures(
  document: WorkflowLayoutDocument,
  direction: WorkflowLayoutDirection,
): WorkflowLayoutIssue[] {
  const problems: WorkflowLayoutIssue[] = [];
  const rects = [
    ...(document.groups ?? []).map((group) => ({
      kind: 'group' as const,
      id: group.id,
      rect: { x: group.x, y: group.y, width: group.width, height: group.height },
      inner: {
        x: group.x + 48,
        y: group.y + 64,
        width: group.width - 96,
        height: group.height - 112,
      },
    })),
    ...(document.stages ?? []).flatMap((stage) =>
      stage.stageCode &&
      [stage.laneX, stage.laneY, stage.laneWidth, stage.laneHeight].every(
        (value) => value !== undefined && Number.isFinite(Number(value)),
      )
        ? [
            {
              kind: 'stage' as const,
              id: stage.stageCode,
              rect: {
                x: Number(stage.laneX),
                y: Number(stage.laneY),
                width: Number(stage.laneWidth),
                height: Number(stage.laneHeight),
              },
              inner: {
                x: Number(stage.laneX) + 48,
                y: Number(stage.laneY) + 48,
                width: Number(stage.laneWidth) - 96,
                height: Number(stage.laneHeight) - 96,
              },
            },
          ]
        : [],
    ),
  ];
  for (const container of rects)
    for (const node of document.nodes) {
      const belongs =
        node.properties?.[container.kind === 'group' ? 'groupId' : 'stageCode'] === container.id;
      const box = getWorkflowNodeBounds(node, direction);
      if (belongs && !inside(box, container.inner))
        problems.push(
          issue('FLOW_LAYOUT_CONTAINER_BOUNDS', '节点及名称超出分组或泳道的可用边界。', [node.id]),
        );
      if (!belongs && rectanglesOverlap(box, container.rect))
        problems.push(
          issue('FLOW_LAYOUT_CONTAINER_OVERLAP', '区域外节点进入了其他分组或泳道。', [node.id]),
        );
    }
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++)
      if (rects[i]!.kind === rects[j]!.kind && rectanglesOverlap(rects[i]!.rect, rects[j]!.rect))
        problems.push(issue('FLOW_LAYOUT_CONTAINER_OVERLAP', '分组或泳道边界相互重叠。'));
  return problems;
}

export async function runConstrainedLayout<T extends WorkflowLayoutDocument>(
  input: T,
  options: WorkflowLayoutOptions,
  version: string,
  generate: (
    document: WorkflowLayoutDocument,
    strategy: 'BRANDES_KOEPF' | 'NETWORK_SIMPLEX',
    balanced: boolean,
    compact: boolean,
  ) => Promise<WorkflowLayoutDocument>,
  route: (document: T, context: WorkflowRoutingContext) => T,
): Promise<WorkflowLayoutResult<T>> {
  const direction = options.direction ?? workflowLayoutDirection(input),
    scope = resolveWorkflowLayoutScope(input, options);
  const beforeQuality = inspectWorkflowLayout(input),
    beforeMetrics = metrics(input, input, beforeQuality, direction);
  const emptyChanges: WorkflowLayoutChanges = {
    nodeIds: [],
    edgeIds: [],
    groupIds: [],
    stageIds: [],
  };
  const noChange = (
    status: 'unchanged' | 'blocked',
    extra: WorkflowLayoutIssue[] = [],
  ): WorkflowLayoutResult<T> => ({
    document: copy(input),
    quality: { ...beforeQuality, issues: [...beforeQuality.issues, ...extra] },
    version,
    status,
    changes: emptyChanges,
    protection: scope.protection,
    metrics: { before: beforeMetrics, after: beforeMetrics },
  });
  if (scope.issues.length) return noChange('blocked', scope.issues);
  if (beforeQuality.issues.some((entry) => entry.code === 'FLOW_LAYOUT_INVALID_ELEMENT_METADATA'))
    return noChange('blocked');
  if (!scope.nodeIds.length)
    return noChange('unchanged', [
      issue('FLOW_LAYOUT_EMPTY_SELECTION', '选区中没有可处理的工作流节点。'),
    ]);
  if (input.nodes.length > 250 || input.edges.length > 600)
    return noChange('blocked', [
      issue('FLOW_LAYOUT_BUDGET', '自动布局最多处理250个节点和600条连线。'),
    ]);
  const directionChanged = direction !== workflowLayoutDirection(input);
  if (
    directionChanged &&
    (options.scope?.type === 'selection' || options.operation !== 'rearrange')
  )
    return noChange('blocked', [
      issue('FLOW_LAYOUT_SCOPE_DIRECTION', '只有全图重新排布可以改变布局方向。'),
    ]);
  const candidates: Array<{
    document: T;
    quality: WorkflowLayoutQuality;
    metrics: WorkflowLayoutMetrics;
  }> = [];
  const failures: WorkflowLayoutIssue[] = [];
  const deadline = Date.now() + 8000;
  const context: WorkflowRoutingContext = {
    edgeIds: new Set(scope.affectedEdgeIds),
    protectedNodeIds: new Set(scope.protectedNodeIds),
    remainingSearchStates: 60000,
    resetManual: options.manualRoutes === 'reset',
    deadline,
  };
  const collect = (document: T, reroute: boolean) => {
    if (reroute) document = route(document, context);
    const delta = changes(input, document);
    if (
      delta.nodeIds.length ||
      delta.edgeIds.length ||
      delta.groupIds.length ||
      delta.stageIds.length
    )
      document.layout = { version: 1, direction, engineVersion: version };
    const quality = inspectWorkflowLayout(document);
    const frozen = scope.protectedNodeIds.some(
      (id) =>
        !same(
          input.nodes.find((node) => node.id === id),
          document.nodes.find((node) => node.id === id),
        ),
    );
    const untouchedEdges = input.edges.some(
      (edge, index) => !context.edgeIds.has(edge.id) && !same(edge, document.edges[index]),
    );
    const bad = [
      ...quality.issues.filter(
        (entry) =>
          entry.severity === 'error' ||
          entry.code === 'FLOW_LAYOUT_LABEL_COLLISION' ||
          (entry.code === 'FLOW_LAYOUT_UNROUTED_EDGE' &&
            entry.edgeIds.some((id) => context.edgeIds.has(id))),
      ),
      ...containerFailures(document, direction),
    ];
    if (frozen || untouchedEdges || bad.length) {
      failures.push(...bad.slice(0, 3));
      return;
    }
    candidates.push({ document, quality, metrics: metrics(document, input, quality, direction) });
  };
  // Existing content is itself a candidate; optimize never accepts a worse valid layout.
  if (!directionChanged && options.manualRoutes !== 'reset') collect(copy(input), false);
  const canMove = (options.operation ?? 'optimize') !== 'route' && scope.movableNodeIds.length > 0;
  if (!canMove) collect(copy(input), true);
  else {
    const ids = new Set(scope.movableNodeIds),
      resolved = resolveWorkflowEdgeEndpoints(input);
    const subset: WorkflowLayoutDocument = {
      nodes: input.nodes.filter((node) => ids.has(node.id)).map((node) => copy(node)),
      edges: resolved
        .filter((edge) => ids.has(edge.startNodeId) && ids.has(edge.endNodeId))
        .map((edge) => copy(edge)),
      layout: { version: 1, direction, engineVersion: version },
    };
    for (const [strategy, balanced, compact] of [
      ['BRANDES_KOEPF', false, false],
      ['NETWORK_SIMPLEX', false, false],
      ['NETWORK_SIMPLEX', true, false],
      ['BRANDES_KOEPF', false, true],
      ['NETWORK_SIMPLEX', true, true],
    ] as const) {
      if (Date.now() >= deadline || context.remainingSearchStates <= 0) break;
      const generated = await generate(copy(subset), strategy, balanced, compact);
      arrangeFreeStages(input, generated, scope, direction);
      const placed = placeMovable(input, generated, scope, direction);
      if (!placed) {
        failures.push(
          issue(
            'FLOW_LAYOUT_NO_SPACE',
            '固定区域与现有边界内没有足够空间，未移动固定内容。',
            scope.movableNodeIds,
          ),
        );
        continue;
      }
      const positions = new Map(placed.map((node) => [node.id, node]));
      const document = copy(input);
      document.nodes = document.nodes.map((node) => {
        const next = positions.get(node.id);
        if (!next || (node.x === next.x && node.y === next.y)) return node;
        return {
          ...node,
          x: next.x,
          y: next.y,
          layout: {
            version: 1,
            mode: 'auto',
            ...(node.layout?.fixed !== undefined ? { fixed: node.layout.fixed } : {}),
          },
        };
      });
      // New auto routes use generated anchors, but manually fixed ports remain authoritative.
      const generatedEdges = new Map(generated.edges.map((edge) => [edge.id, edge]));
      document.edges = document.edges.map((edge) => {
        if (
          !context.edgeIds.has(edge.id) ||
          (edge.layout?.mode === 'manual' && !context.resetManual)
        )
          return edge;
        const proposed = generatedEdges.get(edge.id)?.layout;
        if (!proposed) return edge;
        const resolvedEdge = resolved.find((item) => item.id === edge.id)!;
        const legacySource = input.nodes
          .find((node) => node.id === resolvedEdge.startNodeId)
          ?.ports?.find((port) => port.id === edge.sourceHandle && port.kind === 'source');
        const legacyTarget = input.nodes
          .find((node) => node.id === resolvedEdge.endNodeId)
          ?.ports?.find((port) => port.id === edge.targetHandle && port.kind === 'target');
        const sourcePort = edge.layout?.sourcePort ?? legacySource,
          targetPort = edge.layout?.targetPort ?? legacyTarget;
        return {
          ...edge,
          layout: {
            ...proposed,
            points: [],
            ...(!context.resetManual && sourcePort?.mode === 'manual'
              ? {
                  sourcePort: {
                    side: sourcePort.side,
                    offset: sourcePort.offset,
                    mode: sourcePort.mode,
                  },
                }
              : {}),
            ...(!context.resetManual && targetPort?.mode === 'manual'
              ? {
                  targetPort: {
                    side: targetPort.side,
                    offset: targetPort.offset,
                    mode: targetPort.mode,
                  },
                }
              : {}),
          },
        };
      });
      updateContainerBounds(document, scope, direction);
      collect(document, true);
    }
  }
  if (!candidates.length)
    return noChange('blocked', [
      issue(
        'FLOW_LAYOUT_CONSTRAINT_CONFLICT',
        '无法在保护范围和手工线路约束下生成安全布局，原图保持不变。',
        scope.protectedNodeIds,
      ),
      ...failures.slice(0, 8),
    ]);
  const fields = [
    'area',
    direction === 'vertical' ? 'height' : 'width',
    'localBalance',
    'bends',
    'totalLength',
    'displacement',
  ] as const;
  const weights = [0.2, 0.1, 0.25, 0.15, 0.15, 0.15];
  const pool = candidates.map((candidate) => candidate.metrics);
  const normalized = (value: WorkflowLayoutMetrics) =>
    fields.reduce((sum, field, index) => {
      const values = pool.map((entry) => entry[field]),
        min = Math.min(...values),
        max = Math.max(...values);
      return (
        sum +
        (max > min ? Math.max(0, Math.min(1, (value[field] - min) / (max - min))) : 0) *
          weights[index]!
      );
    }, 0);
  for (const value of pool) value.score = normalized(value);
  beforeMetrics.score = normalized(beforeMetrics);
  candidates.sort(
    (a, b) => a.quality.crossings - b.quality.crossings || a.metrics.score - b.metrics.score,
  );
  const best = candidates[0]!,
    delta = changes(input, best.document);
  const changed =
    delta.nodeIds.length + delta.edgeIds.length + delta.groupIds.length + delta.stageIds.length > 0;
  if (context.remainingSearchStates <= 0 || Date.now() >= deadline)
    best.quality.issues.push(
      issue('FLOW_LAYOUT_BUDGET', '计算已到共享预算，返回已验证的最佳候选。'),
    );
  else if (!changed && failures.length && candidates.length === 1)
    best.quality.issues.push(
      issue(
        'FLOW_LAYOUT_CONSTRAINT_CONFLICT',
        '保护范围或手工线路限制了新的安全候选，原图保持不变。',
      ),
    );
  return {
    document: best.document,
    quality: best.quality,
    version,
    status: changed ? 'candidate' : 'unchanged',
    changes: delta,
    protection: scope.protection,
    metrics: { before: beforeMetrics, after: best.metrics },
  };
}
