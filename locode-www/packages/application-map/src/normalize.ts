import { cloneApplicationMapValue } from './factory';
import { fingerprintApplicationMapValue } from './fingerprint';
import type {
  ApplicationMapBaselineV2,
  ApplicationMapEdge,
  ApplicationMapGraph,
  ApplicationMapMenuItem,
  ApplicationMapMenuNode,
  ApplicationMapNode,
  ApplicationMapState,
  ApplicationMapSyncStatus,
} from './types';

type LegacyV2MenuNode = Omit<ApplicationMapMenuNode, 'items'> & { items?: undefined };

function isLegacyMenuNode(node: ApplicationMapNode): boolean {
  return node.kind === 'menu' && !Array.isArray((node as { items?: unknown }).items);
}

function menuTreeSourceKey(entry: ApplicationMapNode): string {
  return `menu-tree:${entry.binding?.refId ?? entry.id}`;
}

function menuTreeId(sourceKey: string): string {
  return `map_menu_${fingerprintApplicationMapValue(sourceKey)}`;
}

function aggregateSyncStatus(nodes: readonly LegacyV2MenuNode[]): ApplicationMapSyncStatus {
  const priority: ApplicationMapSyncStatus[] = [
    'missing',
    'drift',
    'unreviewed',
    'planned',
    'in-sync',
  ];
  return priority.find((status) => nodes.some((node) => node.syncStatus === status)) ?? 'in-sync';
}

function migrateLegacyMenuGroup(
  graph: ApplicationMapGraph,
  entry: ApplicationMapNode | undefined,
  legacyNodes: readonly LegacyV2MenuNode[],
): ApplicationMapGraph {
  if (legacyNodes.length === 0) return graph;
  const legacyIds = new Set(legacyNodes.map((node) => node.id));
  const parentItemById = new Map<string, string>();
  for (const edge of graph.edges) {
    if (legacyIds.has(edge.source) && legacyIds.has(edge.target)) {
      parentItemById.set(edge.target, edge.source);
    }
  }
  const nodeIndexById = new Map(graph.nodes.map((node, index) => [node.id, index]));
  const ordered = [...legacyNodes].sort((left, right) => {
    const leftParent = parentItemById.get(left.id);
    const rightParent = parentItemById.get(right.id);
    if (!leftParent && rightParent) return -1;
    if (leftParent && !rightParent) return 1;
    return (nodeIndexById.get(left.id) ?? 0) - (nodeIndexById.get(right.id) ?? 0);
  });
  const sourceKey = entry
    ? menuTreeSourceKey(entry)
    : `menu-tree:orphan:${[...legacyIds].sort().join(':')}`;
  const id = menuTreeId(sourceKey);
  const items: ApplicationMapMenuItem[] = ordered.map((node) => ({
    id: node.id,
    ...(parentItemById.has(node.id) ? { parentItemId: parentItemById.get(node.id)! } : {}),
    title: node.title,
    descriptionMarkdown: node.descriptionMarkdown,
    origin: node.binding ? 'scan' : 'manual',
    ...(node.binding ? { binding: cloneApplicationMapValue(node.binding) } : {}),
    ...(node.observed ? { observed: cloneApplicationMapValue(node.observed) } : {}),
    syncStatus: node.syncStatus,
  }));
  const tree: ApplicationMapMenuNode = {
    id,
    kind: 'menu',
    title: entry ? `${entry.title.replace(/\s*入口$/, '').trim()}菜单` : '未挂接菜单',
    descriptionMarkdown: '',
    position: {
      x: Math.min(...legacyNodes.map((node) => node.position.x)),
      y: Math.min(...legacyNodes.map((node) => node.position.y)),
    },
    ...(entry
      ? {
          binding: {
            type: 'application' as const,
            refId: entry.binding?.refId ?? entry.id,
            sourceKey,
          },
        }
      : {}),
    syncStatus: aggregateSyncStatus(legacyNodes),
    items,
  };
  const firstLegacyIndex = graph.nodes.findIndex((node) => legacyIds.has(node.id));
  const nodes = graph.nodes.filter((node) => !legacyIds.has(node.id));
  nodes.splice(Math.max(0, firstLegacyIndex), 0, tree);

  let attached = false;
  const edges: ApplicationMapEdge[] = [];
  for (const edge of graph.edges) {
    const sourceLegacy = legacyIds.has(edge.source);
    const targetLegacy = legacyIds.has(edge.target);
    if (sourceLegacy && targetLegacy) continue;
    if (entry && edge.source === entry.id && targetLegacy) {
      if (!attached) {
        edges.push({
          ...cloneApplicationMapValue(edge),
          source: entry.id,
          target: id,
          relation: 'contains',
          sourceKey: `menu-tree-edge:${sourceKey}`,
        });
        attached = true;
      }
      continue;
    }
    if (sourceLegacy) {
      edges.push({
        ...cloneApplicationMapValue(edge),
        source: id,
        sourceMenuItemId: edge.source,
      });
      continue;
    }
    if (targetLegacy) {
      edges.push({ ...cloneApplicationMapValue(edge), target: id });
      continue;
    }
    edges.push(edge);
  }
  if (entry && !attached) {
    edges.push({
      id: `menu-tree-edge:${id}`,
      source: entry.id,
      target: id,
      relation: 'contains',
      origin: 'scan',
      sourceKey: `menu-tree-edge:${sourceKey}`,
      syncStatus: 'in-sync',
    });
  }
  const diagnostics = [...graph.diagnostics];
  if (!entry) {
    diagnostics.push({
      id: `diagnostic:${id}:orphan`,
      severity: 'warning',
      code: 'MAP_MENU_TREE_ENTRY_MISSING',
      message: '旧版菜单树没有找到所属应用入口，已保留为未挂接菜单。',
      nodeId: id,
      sourceKey,
    });
  }
  return { ...graph, nodes, edges, diagnostics };
}

function migrateLegacyMenus(graph: ApplicationMapGraph): ApplicationMapGraph {
  let next = graph;
  const legacyMenus = next.nodes
    .filter(isLegacyMenuNode)
    .map((node) => node as unknown as LegacyV2MenuNode);
  if (legacyMenus.length === 0) return next;
  const legacyById = new Map(legacyMenus.map((node) => [node.id, node]));
  const assigned = new Set<string>();
  for (const entry of next.nodes.filter((node) => node.kind === 'entry')) {
    const queue = next.edges
      .filter((edge) => edge.source === entry.id && legacyById.has(edge.target))
      .map((edge) => edge.target);
    const group: LegacyV2MenuNode[] = [];
    for (let index = 0; index < queue.length; index += 1) {
      const id = queue[index]!;
      if (assigned.has(id)) continue;
      const node = legacyById.get(id);
      if (!node) continue;
      assigned.add(id);
      group.push(node);
      for (const edge of next.edges) {
        if (edge.source === id && legacyById.has(edge.target) && !assigned.has(edge.target)) {
          queue.push(edge.target);
        }
      }
    }
    next = migrateLegacyMenuGroup(next, entry, group);
  }
  const remaining = legacyMenus.filter((node) => !assigned.has(node.id));
  while (remaining.length > 0) {
    const seed = remaining.shift()!;
    if (assigned.has(seed.id)) continue;
    const componentIds = new Set([seed.id]);
    const queue = [seed.id];
    for (let index = 0; index < queue.length; index += 1) {
      const id = queue[index]!;
      for (const edge of next.edges) {
        const neighbor =
          edge.source === id && legacyById.has(edge.target)
            ? edge.target
            : edge.target === id && legacyById.has(edge.source)
              ? edge.source
              : undefined;
        if (neighbor && !componentIds.has(neighbor)) {
          componentIds.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    const group = legacyMenus.filter((node) => componentIds.has(node.id));
    group.forEach((node) => assigned.add(node.id));
    next = migrateLegacyMenuGroup(next, undefined, group);
  }
  return next;
}

function restoreCompositeSurfaceKinds(graph: ApplicationMapGraph): ApplicationMapGraph {
  const presentationsByTarget = new Map<string, Set<'page' | 'modal' | 'drawer'>>();
  for (const edge of graph.edges) {
    if (!edge.presentation) continue;
    const values = presentationsByTarget.get(edge.target) ?? new Set();
    values.add(edge.presentation);
    presentationsByTarget.set(edge.target, values);
  }
  const nodes = graph.nodes.map((node) => {
    if (node.kind !== 'surface' || node.surfaceKind !== 'page') return node;
    const presentations = presentationsByTarget.get(node.id);
    if (!presentations || presentations.size !== 1 || presentations.has('page')) return node;
    const presentation = [...presentations][0];
    const isDialogBinding =
      node.binding?.type === 'schema-node' || node.binding?.sourceKey.startsWith('dialog:');
    return isDialogBinding && (presentation === 'modal' || presentation === 'drawer')
      ? { ...node, surfaceKind: presentation }
      : node;
  });
  return { ...graph, nodes };
}

/** Upgrades early v2 wire shapes without changing the persisted revision by itself. */
export function normalizeApplicationMapGraph(graph: ApplicationMapGraph): ApplicationMapGraph {
  return restoreCompositeSurfaceKinds(migrateLegacyMenus(cloneApplicationMapValue(graph)));
}

export function normalizeApplicationMapState(state: ApplicationMapState): ApplicationMapState {
  const draft = normalizeApplicationMapGraph(state.draft);
  const baseline: ApplicationMapBaselineV2 | undefined = state.baseline
    ? { ...state.baseline, graph: normalizeApplicationMapGraph(state.baseline.graph) }
    : undefined;
  return { ...state, draft, ...(baseline ? { baseline } : {}) };
}
