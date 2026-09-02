import { cloneApplicationMapValue } from './factory';
import { fingerprintApplicationMapValue } from './fingerprint';
import type { ApplicationMapEdge, ApplicationMapGraph, ApplicationMapNode } from './types';

function observedFingerprint(node: ApplicationMapNode): string | undefined {
  return node.observed?.fingerprint;
}

function mergeNode(current: ApplicationMapNode, scanned: ApplicationMapNode): ApplicationMapNode {
  const previousFingerprint = observedFingerprint(current);
  const nextFingerprint = observedFingerprint(scanned);
  return {
    ...cloneApplicationMapValue(current),
    binding: scanned.binding ? cloneApplicationMapValue(scanned.binding) : current.binding,
    observed: scanned.observed ? cloneApplicationMapValue(scanned.observed) : current.observed,
    syncStatus:
      previousFingerprint && nextFingerprint && previousFingerprint !== nextFingerprint
        ? 'drift'
        : current.syncStatus === 'planned' || current.syncStatus === 'missing'
          ? 'in-sync'
          : current.syncStatus,
  };
}

function nodeSourceKey(node: ApplicationMapNode): string | undefined {
  return node.binding?.sourceKey;
}

function edgeIdentity(edge: ApplicationMapEdge): string {
  return edge.sourceKey ?? `${edge.source}:${edge.relation}:${edge.target}`;
}

function edgeObservedFingerprint(edge: ApplicationMapEdge): string {
  return fingerprintApplicationMapValue({
    source: edge.source,
    target: edge.target,
    relation: edge.relation,
    label: edge.label,
    sourceKey: edge.sourceKey,
  });
}

export function mergeObservedApplicationMap(
  current: ApplicationMapGraph,
  scanned: ApplicationMapGraph,
): ApplicationMapGraph {
  const ignored = new Set(current.ignoredSourceKeys);
  const scannedBySource = new Map(
    scanned.nodes
      .map((node) => [nodeSourceKey(node), node] as const)
      .filter((entry): entry is [string, ApplicationMapNode] => Boolean(entry[0])),
  );
  const currentNodeIdBySource = new Map(
    current.nodes
      .map((node) => [nodeSourceKey(node), node.id] as const)
      .filter((entry): entry is [string, string] => Boolean(entry[0])),
  );
  const resolvedScannedNodeIds = new Map(
    scanned.nodes.map((node) => [
      node.id,
      (nodeSourceKey(node) && currentNodeIdBySource.get(nodeSourceKey(node)!)) ?? node.id,
    ]),
  );
  const currentSourceKeys = new Set<string>();
  const nodes = current.nodes.map((node) => {
    const sourceKey = nodeSourceKey(node);
    if (!sourceKey) return cloneApplicationMapValue(node);
    currentSourceKeys.add(sourceKey);
    const next = scannedBySource.get(sourceKey);
    if (!next) {
      return { ...cloneApplicationMapValue(node), syncStatus: 'missing' as const };
    }
    return mergeNode(node, next);
  });

  for (const node of scanned.nodes) {
    const sourceKey = nodeSourceKey(node);
    if (
      (sourceKey && (currentSourceKeys.has(sourceKey) || ignored.has(sourceKey))) ||
      nodes.some((item) => item.id === node.id)
    ) {
      continue;
    }
    nodes.push({ ...cloneApplicationMapValue(node), syncStatus: 'unreviewed' });
  }

  const validNodeIds = new Set(nodes.map((node) => node.id));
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
    const remappedNext = {
      ...next,
      source: resolvedScannedNodeIds.get(next.source) ?? next.source,
      target: resolvedScannedNodeIds.get(next.target) ?? next.target,
    };
    edges.push({
      ...cloneApplicationMapValue(edge),
      source: remappedNext.source,
      target: remappedNext.target,
      label: remappedNext.label,
      syncStatus:
        edgeObservedFingerprint(edge) !== edgeObservedFingerprint(remappedNext)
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
    edges.push({ ...cloneApplicationMapValue(edge), source, target, syncStatus: 'unreviewed' });
  }

  return {
    ...cloneApplicationMapValue(current),
    nodes,
    edges,
    diagnostics: cloneApplicationMapValue(scanned.diagnostics),
    unlinkedResources: cloneApplicationMapValue(scanned.unlinkedResources),
  };
}
