import type { ApplicationMapGraphDiff } from '@shenbi/application-map';
import type { ApplicationMapCompactGraph } from './application-map-worker-types';

function diffCompactRecords(
  beforeIds: readonly string[],
  beforeFingerprints: readonly string[],
  afterIds: readonly string[],
  afterFingerprints: readonly string[],
): { added: string[]; removed: string[]; changed: string[] } {
  if (
    beforeIds.length !== beforeFingerprints.length ||
    afterIds.length !== afterFingerprints.length
  ) {
    throw new Error('Application Map compact diff ids and fingerprints must have equal lengths');
  }

  const beforeById = new Map<string, string>();
  const afterById = new Map<string, string>();
  for (let index = 0; index < beforeIds.length; index += 1) {
    beforeById.set(beforeIds[index]!, beforeFingerprints[index]!);
  }
  for (let index = 0; index < afterIds.length; index += 1) {
    afterById.set(afterIds[index]!, afterFingerprints[index]!);
  }

  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const [id, fingerprint] of afterById) {
    const previous = beforeById.get(id);
    if (previous === undefined) added.push(id);
    else if (previous !== fingerprint) changed.push(id);
  }
  for (const id of beforeById.keys()) {
    if (!afterById.has(id)) removed.push(id);
  }
  added.sort();
  removed.sort();
  changed.sort();
  return { added, removed, changed };
}

/** Compares the compact, schema-free payload used by the initial baseline Worker. */
export function diffApplicationMapCompactGraphs(
  before: ApplicationMapCompactGraph,
  after: ApplicationMapCompactGraph,
): ApplicationMapGraphDiff {
  const nodes = diffCompactRecords(
    before.nodeIds,
    before.nodeFingerprints,
    after.nodeIds,
    after.nodeFingerprints,
  );
  const edges = diffCompactRecords(
    before.edgeIds,
    before.edgeFingerprints,
    after.edgeIds,
    after.edgeFingerprints,
  );
  const features = diffCompactRecords(
    before.featureIds,
    before.featureFingerprints,
    after.featureIds,
    after.featureFingerprints,
  );
  const menuItems = diffCompactRecords(
    before.menuItemIds,
    before.menuItemFingerprints,
    after.menuItemIds,
    after.menuItemFingerprints,
  );
  const resources = diffCompactRecords(
    before.resourceIds,
    before.resourceFingerprints,
    after.resourceIds,
    after.resourceFingerprints,
  );
  return {
    addedNodeIds: nodes.added,
    removedNodeIds: nodes.removed,
    changedNodeIds: nodes.changed,
    addedFeatureIds: features.added,
    removedFeatureIds: features.removed,
    changedFeatureIds: features.changed,
    addedMenuItemIds: menuItems.added,
    removedMenuItemIds: menuItems.removed,
    changedMenuItemIds: menuItems.changed,
    addedEdgeIds: edges.added,
    removedEdgeIds: edges.removed,
    changedEdgeIds: edges.changed,
    addedResourceIds: resources.added,
    removedResourceIds: resources.removed,
    changedResourceIds: resources.changed,
  };
}
