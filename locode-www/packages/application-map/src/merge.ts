import { cloneApplicationMapValue } from './factory';
import { fingerprintApplicationMapValue } from './fingerprint';
import type {
  ApplicationMapEdge,
  ApplicationMapFeaturePoint,
  ApplicationMapGraph,
  ApplicationMapImplementationResource,
  ApplicationMapMenuItem,
  ApplicationMapMenuNode,
  ApplicationMapNode,
  ApplicationMapSurfaceNode,
} from './types';

function sourceKey(value: { binding?: { sourceKey: string } | undefined }): string | undefined {
  return value.binding?.sourceKey;
}

function nextSyncStatus(
  current: {
    syncStatus: ApplicationMapNode['syncStatus'];
    observed?: { fingerprint: string } | undefined;
  },
  scanned: { observed?: { fingerprint: string } | undefined },
): ApplicationMapNode['syncStatus'] {
  if (
    current.observed?.fingerprint &&
    scanned.observed?.fingerprint &&
    current.observed.fingerprint !== scanned.observed.fingerprint
  ) {
    return 'drift';
  }
  if (current.syncStatus === 'planned' || current.syncStatus === 'missing') return 'in-sync';
  return current.syncStatus;
}

function mergeFeatures(
  current: ApplicationMapSurfaceNode,
  scanned: ApplicationMapSurfaceNode,
  ignored: ReadonlySet<string>,
  scannedFeatureIdRemap: Map<string, string>,
): ApplicationMapFeaturePoint[] {
  const scannedBySource = new Map(
    scanned.features
      .map((feature) => [sourceKey(feature), feature] as const)
      .filter((entry): entry is [string, ApplicationMapFeaturePoint] => Boolean(entry[0])),
  );
  const currentSources = new Set<string>();
  const merged = current.features.map((feature) => {
    const key = sourceKey(feature);
    if (!key) return cloneApplicationMapValue(feature);
    currentSources.add(key);
    const next = scannedBySource.get(key);
    if (!next) return { ...cloneApplicationMapValue(feature), syncStatus: 'missing' as const };
    scannedFeatureIdRemap.set(next.id, feature.id);
    return {
      ...cloneApplicationMapValue(feature),
      binding: cloneApplicationMapValue(next.binding),
      observed: cloneApplicationMapValue(next.observed),
      syncStatus: nextSyncStatus(feature, next),
    };
  });
  for (const feature of scanned.features) {
    const key = sourceKey(feature);
    if (
      (key && (currentSources.has(key) || ignored.has(key))) ||
      merged.some((item) => item.id === feature.id)
    ) {
      continue;
    }
    merged.push({ ...cloneApplicationMapValue(feature), syncStatus: 'unreviewed' });
  }
  return merged;
}

function mergeMenuItems(
  current: ApplicationMapMenuNode,
  scanned: ApplicationMapMenuNode,
  ignored: ReadonlySet<string>,
  scannedMenuItemIdRemap: Map<string, string>,
): ApplicationMapMenuItem[] {
  const scannedBySource = new Map(
    scanned.items
      .map((item) => [sourceKey(item), item] as const)
      .filter((entry): entry is [string, ApplicationMapMenuItem] => Boolean(entry[0])),
  );
  const currentSources = new Set<string>();
  const merged = current.items.map((item) => {
    const key = sourceKey(item);
    if (!key) return cloneApplicationMapValue(item);
    currentSources.add(key);
    const next = scannedBySource.get(key);
    if (!next) return { ...cloneApplicationMapValue(item), syncStatus: 'missing' as const };
    scannedMenuItemIdRemap.set(next.id, item.id);
    return {
      ...cloneApplicationMapValue(item),
      parentItemId: next.parentItemId,
      binding: cloneApplicationMapValue(next.binding),
      observed: cloneApplicationMapValue(next.observed),
      syncStatus: nextSyncStatus(item, next),
    };
  });
  for (const item of scanned.items) {
    const key = sourceKey(item);
    if (
      (key && (currentSources.has(key) || ignored.has(key))) ||
      merged.some((candidate) => candidate.id === item.id)
    ) {
      continue;
    }
    merged.push({ ...cloneApplicationMapValue(item), syncStatus: 'unreviewed' });
    scannedMenuItemIdRemap.set(item.id, item.id);
  }
  return merged.map((item) => ({
    ...item,
    ...(item.parentItemId
      ? { parentItemId: scannedMenuItemIdRemap.get(item.parentItemId) ?? item.parentItemId }
      : {}),
  }));
}

function mergeNode(
  current: ApplicationMapNode,
  scanned: ApplicationMapNode,
  ignored: ReadonlySet<string>,
  scannedFeatureIdRemap: Map<string, string>,
  scannedMenuItemIdRemap: Map<string, string>,
): ApplicationMapNode {
  const base = {
    ...cloneApplicationMapValue(current),
    binding: scanned.binding ? cloneApplicationMapValue(scanned.binding) : current.binding,
    observed: scanned.observed ? cloneApplicationMapValue(scanned.observed) : current.observed,
    syncStatus: nextSyncStatus(current, scanned),
  };
  if (current.kind === 'surface' && scanned.kind === 'surface') {
    return {
      ...base,
      kind: 'surface',
      surfaceKind: scanned.surfaceKind,
      features: mergeFeatures(current, scanned, ignored, scannedFeatureIdRemap),
    };
  }
  if (current.kind === 'menu' && scanned.kind === 'menu') {
    return {
      ...base,
      kind: 'menu',
      items: mergeMenuItems(current, scanned, ignored, scannedMenuItemIdRemap),
    };
  }
  return base;
}

function edgeIdentity(edge: ApplicationMapEdge): string {
  return (
    edge.sourceKey ??
    `${edge.source}:${edge.sourceFeatureId ?? edge.sourceMenuItemId ?? ''}:${edge.relation}:${edge.target}`
  );
}

function edgeFingerprint(edge: ApplicationMapEdge): string {
  return fingerprintApplicationMapValue({
    source: edge.source,
    target: edge.target,
    sourceFeatureId: edge.sourceFeatureId,
    sourceMenuItemId: edge.sourceMenuItemId,
    relation: edge.relation,
    label: edge.label,
    presentation: edge.presentation,
    sourceKey: edge.sourceKey,
  });
}

function mergeImplementationResources(
  current: ApplicationMapGraph,
  scanned: ApplicationMapGraph,
  ignored: ReadonlySet<string>,
): {
  resources: ApplicationMapImplementationResource[];
  scannedResourceIdRemap: Map<string, string>;
} {
  const scannedBySource = new Map(
    scanned.implementationResources.flatMap((resource) =>
      resource.binding ? [[resource.binding.sourceKey, resource] as const] : [],
    ),
  );
  const scannedResourceIdRemap = new Map<string, string>();
  const currentSources = new Set<string>();
  const resources: ApplicationMapImplementationResource[] = current.implementationResources.map(
    (resource) => {
      const key = resource.binding?.sourceKey;
      if (!key) return cloneApplicationMapValue(resource);
      currentSources.add(key);
      const next = scannedBySource.get(key);
      if (!next) return { ...cloneApplicationMapValue(resource), syncStatus: 'missing' as const };
      scannedResourceIdRemap.set(next.id, resource.id);
      const merged = cloneApplicationMapValue(resource);
      merged.binding = cloneApplicationMapValue(next.binding);
      if (next.contract) merged.contract = cloneApplicationMapValue(next.contract);
      else delete merged.contract;
      if (next.observed) merged.observed = cloneApplicationMapValue(next.observed);
      else delete merged.observed;
      merged.syncStatus = nextSyncStatus(resource, next);
      return merged;
    },
  );
  for (const resource of scanned.implementationResources) {
    const key = resource.binding?.sourceKey;
    if (
      (key && (currentSources.has(key) || ignored.has(key))) ||
      resources.some((item) => item.id === resource.id)
    )
      continue;
    resources.push({ ...cloneApplicationMapValue(resource), syncStatus: 'unreviewed' });
    scannedResourceIdRemap.set(resource.id, resource.id);
  }
  return { resources, scannedResourceIdRemap };
}

function remapFeatureResourceReferences(
  feature: ApplicationMapFeaturePoint,
  scannedResourceIdRemap: ReadonlyMap<string, string>,
): ApplicationMapFeaturePoint {
  const next = cloneApplicationMapValue(feature);
  if (next.implementationResourceIds) {
    next.implementationResourceIds = next.implementationResourceIds.map(
      (id) => scannedResourceIdRemap.get(id) ?? id,
    );
  }
  if (next.observed?.evidence) {
    next.observed.evidence = next.observed.evidence.map((item) =>
      item.role === 'api' && item.refId && scannedResourceIdRemap.has(item.refId)
        ? { ...item, refId: scannedResourceIdRemap.get(item.refId)! }
        : item,
    );
  }
  return next;
}

export function mergeObservedApplicationMap(
  current: ApplicationMapGraph,
  scanned: ApplicationMapGraph,
): ApplicationMapGraph {
  const ignored = new Set(current.ignoredSourceKeys);
  const scannedBySource = new Map(
    scanned.nodes
      .map((node) => [sourceKey(node), node] as const)
      .filter((entry): entry is [string, ApplicationMapNode] => Boolean(entry[0])),
  );
  const currentNodeIdBySource = new Map(
    current.nodes
      .map((node) => [sourceKey(node), node.id] as const)
      .filter((entry): entry is [string, string] => Boolean(entry[0])),
  );
  const resolvedScannedNodeIds = new Map(
    scanned.nodes.map((node) => [
      node.id,
      (sourceKey(node) && currentNodeIdBySource.get(sourceKey(node)!)) ?? node.id,
    ]),
  );
  const scannedFeatureIdRemap = new Map<string, string>();
  const scannedMenuItemIdRemap = new Map<string, string>();
  const currentSourceKeys = new Set<string>();
  const nodes = current.nodes.map((node) => {
    const key = sourceKey(node);
    if (!key) return cloneApplicationMapValue(node);
    currentSourceKeys.add(key);
    const next = scannedBySource.get(key);
    if (!next) return { ...cloneApplicationMapValue(node), syncStatus: 'missing' as const };
    return mergeNode(node, next, ignored, scannedFeatureIdRemap, scannedMenuItemIdRemap);
  });

  for (const node of scanned.nodes) {
    const key = sourceKey(node);
    if (
      (key && (currentSourceKeys.has(key) || ignored.has(key))) ||
      nodes.some((item) => item.id === node.id)
    ) {
      continue;
    }
    nodes.push({ ...cloneApplicationMapValue(node), syncStatus: 'unreviewed' });
  }

  const validNodeIds = new Set(nodes.map((node) => node.id));
  const featureOwnerById = new Map<string, string>();
  const menuItemOwnerById = new Map<string, string>();
  for (const node of nodes) {
    if (node.kind === 'surface') {
      for (const feature of node.features) featureOwnerById.set(feature.id, node.id);
    } else if (node.kind === 'menu') {
      for (const item of node.items) menuItemOwnerById.set(item.id, node.id);
    }
  }
  const scannedEdgesByIdentity = new Map(scanned.edges.map((edge) => [edgeIdentity(edge), edge]));
  const retainedEdgeIdentities = new Set<string>();
  const edges: ApplicationMapEdge[] = [];
  for (const edge of current.edges) {
    if (edge.origin !== 'scan') {
      if (validNodeIds.has(edge.source) && validNodeIds.has(edge.target))
        edges.push(cloneApplicationMapValue(edge));
      continue;
    }
    const identity = edgeIdentity(edge);
    retainedEdgeIdentities.add(identity);
    const next = scannedEdgesByIdentity.get(identity);
    if (!next) {
      edges.push({ ...cloneApplicationMapValue(edge), syncStatus: 'missing' });
      continue;
    }
    const remappedNext: ApplicationMapEdge = {
      ...next,
      source: resolvedScannedNodeIds.get(next.source) ?? next.source,
      target: resolvedScannedNodeIds.get(next.target) ?? next.target,
      ...(next.sourceFeatureId
        ? {
            sourceFeatureId:
              scannedFeatureIdRemap.get(next.sourceFeatureId) ?? next.sourceFeatureId,
          }
        : {}),
      ...(next.sourceMenuItemId
        ? {
            sourceMenuItemId:
              scannedMenuItemIdRemap.get(next.sourceMenuItemId) ?? next.sourceMenuItemId,
          }
        : {}),
    };
    edges.push({
      ...cloneApplicationMapValue(edge),
      source: remappedNext.source,
      target: remappedNext.target,
      sourceFeatureId: remappedNext.sourceFeatureId,
      sourceMenuItemId: remappedNext.sourceMenuItemId,
      label: remappedNext.label,
      syncStatus:
        edgeFingerprint(edge) !== edgeFingerprint(remappedNext)
          ? 'drift'
          : edge.syncStatus === 'missing'
            ? 'in-sync'
            : (edge.syncStatus ?? 'in-sync'),
    });
  }
  for (const edge of scanned.edges) {
    const identity = edgeIdentity(edge);
    if (retainedEdgeIdentities.has(identity) || (edge.sourceKey && ignored.has(edge.sourceKey)))
      continue;
    const source = resolvedScannedNodeIds.get(edge.source) ?? edge.source;
    const target = resolvedScannedNodeIds.get(edge.target) ?? edge.target;
    if (!validNodeIds.has(source) || !validNodeIds.has(target)) continue;
    const sourceFeatureId = edge.sourceFeatureId
      ? (scannedFeatureIdRemap.get(edge.sourceFeatureId) ?? edge.sourceFeatureId)
      : undefined;
    const sourceMenuItemId = edge.sourceMenuItemId
      ? (scannedMenuItemIdRemap.get(edge.sourceMenuItemId) ?? edge.sourceMenuItemId)
      : undefined;
    if (sourceFeatureId && featureOwnerById.get(sourceFeatureId) !== source) continue;
    if (sourceMenuItemId && menuItemOwnerById.get(sourceMenuItemId) !== source) continue;
    edges.push({
      ...cloneApplicationMapValue(edge),
      source,
      target,
      ...(sourceFeatureId ? { sourceFeatureId } : {}),
      ...(sourceMenuItemId ? { sourceMenuItemId } : {}),
      syncStatus: 'unreviewed',
    });
  }

  const { resources, scannedResourceIdRemap } = mergeImplementationResources(
    current,
    scanned,
    ignored,
  );
  const remappedNodes = nodes.map((node) =>
    node.kind === 'surface'
      ? {
          ...node,
          features: node.features.map((feature) =>
            remapFeatureResourceReferences(feature, scannedResourceIdRemap),
          ),
        }
      : node,
  );

  return {
    ...cloneApplicationMapValue(current),
    nodes: remappedNodes,
    edges,
    implementationResources: resources,
    diagnostics: cloneApplicationMapValue(scanned.diagnostics),
    unlinkedResources: cloneApplicationMapValue(scanned.unlinkedResources),
  };
}
