import type {
  ApplicationMapEdge,
  ApplicationMapAnyGraph,
  ApplicationMapFeaturePoint,
  ApplicationMapGraph,
  ApplicationMapGraphDiff,
  ApplicationMapImplementationResource,
  ApplicationMapMenuItem,
  ApplicationMapNode,
} from './types';
import { fingerprintApplicationMapValue } from './fingerprint';

function diffRecords<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
): { added: string[]; removed: string[]; changed: string[] } {
  const beforeById = new Map(before.map((item) => [item.id, item]));
  const afterById = new Map(after.map((item) => [item.id, item]));
  const added = [...afterById.keys()].filter((id) => !beforeById.has(id)).sort();
  const removed = [...beforeById.keys()].filter((id) => !afterById.has(id)).sort();
  const changed = [...afterById.entries()]
    .filter(([id, value]) => {
      const previous = beforeById.get(id);
      return (
        previous &&
        fingerprintApplicationMapValue(previous) !== fingerprintApplicationMapValue(value)
      );
    })
    .map(([id]) => id)
    .sort();
  return { added, removed, changed };
}

export function diffApplicationMapGraphs(
  before: ApplicationMapGraph,
  after: ApplicationMapGraph,
): ApplicationMapGraphDiff {
  const nodes = diffRecords(
    before.nodes.map((node) =>
      node.kind === 'surface'
        ? ({ ...node, features: undefined } as unknown as ApplicationMapNode)
        : node.kind === 'menu'
          ? ({ ...node, items: undefined } as unknown as ApplicationMapNode)
          : node,
    ),
    after.nodes.map((node) =>
      node.kind === 'surface'
        ? ({ ...node, features: undefined } as unknown as ApplicationMapNode)
        : node.kind === 'menu'
          ? ({ ...node, items: undefined } as unknown as ApplicationMapNode)
          : node,
    ),
  );
  const features = diffRecords<ApplicationMapFeaturePoint>(
    before.nodes.flatMap((node) => (node.kind === 'surface' ? node.features : [])),
    after.nodes.flatMap((node) => (node.kind === 'surface' ? node.features : [])),
  );
  const menuItems = diffRecords<ApplicationMapMenuItem>(
    before.nodes.flatMap((node) => (node.kind === 'menu' ? node.items : [])),
    after.nodes.flatMap((node) => (node.kind === 'menu' ? node.items : [])),
  );
  const beforeFeatureLocation = new Map<string, string>();
  const afterFeatureLocation = new Map<string, string>();
  for (const node of before.nodes) {
    if (node.kind !== 'surface') continue;
    node.features.forEach((feature, index) =>
      beforeFeatureLocation.set(feature.id, `${node.id}:${index}`),
    );
  }
  for (const node of after.nodes) {
    if (node.kind !== 'surface') continue;
    node.features.forEach((feature, index) =>
      afterFeatureLocation.set(feature.id, `${node.id}:${index}`),
    );
  }
  const changedFeatureIds = new Set(features.changed);
  const beforeMenuItemLocation = new Map<string, string>();
  const afterMenuItemLocation = new Map<string, string>();
  for (const node of before.nodes) {
    if (node.kind !== 'menu') continue;
    node.items.forEach((item, index) =>
      beforeMenuItemLocation.set(item.id, `${node.id}:${item.parentItemId ?? ''}:${index}`),
    );
  }
  for (const node of after.nodes) {
    if (node.kind !== 'menu') continue;
    node.items.forEach((item, index) =>
      afterMenuItemLocation.set(item.id, `${node.id}:${item.parentItemId ?? ''}:${index}`),
    );
  }
  const changedMenuItemIds = new Set(menuItems.changed);
  for (const [itemId, location] of afterMenuItemLocation) {
    const previousLocation = beforeMenuItemLocation.get(itemId);
    if (previousLocation !== undefined && previousLocation !== location) {
      changedMenuItemIds.add(itemId);
    }
  }
  for (const [featureId, location] of afterFeatureLocation) {
    const previousLocation = beforeFeatureLocation.get(featureId);
    if (previousLocation !== undefined && previousLocation !== location) {
      changedFeatureIds.add(featureId);
    }
  }
  const edges = diffRecords<ApplicationMapEdge>(before.edges, after.edges);
  const resources = diffRecords<ApplicationMapImplementationResource>(
    before.implementationResources,
    after.implementationResources,
  );
  return {
    addedNodeIds: nodes.added,
    removedNodeIds: nodes.removed,
    changedNodeIds: nodes.changed,
    addedFeatureIds: features.added,
    removedFeatureIds: features.removed,
    changedFeatureIds: [...changedFeatureIds].sort(),
    addedMenuItemIds: menuItems.added,
    removedMenuItemIds: menuItems.removed,
    changedMenuItemIds: [...changedMenuItemIds].sort(),
    addedEdgeIds: edges.added,
    removedEdgeIds: edges.removed,
    changedEdgeIds: edges.changed,
    addedResourceIds: resources.added,
    removedResourceIds: resources.removed,
    changedResourceIds: resources.changed,
  };
}

export function isApplicationMapDiffEmpty(diff: ApplicationMapGraphDiff): boolean {
  return Object.values(diff).every((ids) => ids.length === 0);
}

export function diffApplicationMapGraphsVersioned(
  before: ApplicationMapAnyGraph,
  after: ApplicationMapAnyGraph,
): ApplicationMapGraphDiff {
  const beforeV2 = 'implementationResources' in before;
  const afterV2 = 'implementationResources' in after;
  if (beforeV2 !== afterV2) throw new Error('Application Map schema versions do not match');
  if (beforeV2 && afterV2) return diffApplicationMapGraphs(before, after);
  const nodes = diffRecords<{ id: string }>(before.nodes, after.nodes);
  const edges = diffRecords<{ id: string }>(before.edges, after.edges);
  return {
    addedNodeIds: nodes.added,
    removedNodeIds: nodes.removed,
    changedNodeIds: nodes.changed,
    addedFeatureIds: [],
    removedFeatureIds: [],
    changedFeatureIds: [],
    addedMenuItemIds: [],
    removedMenuItemIds: [],
    changedMenuItemIds: [],
    addedEdgeIds: edges.added,
    removedEdgeIds: edges.removed,
    changedEdgeIds: edges.changed,
    addedResourceIds: [],
    removedResourceIds: [],
    changedResourceIds: [],
  };
}
