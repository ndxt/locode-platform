import {
  fingerprintApplicationMapValue,
  type ApplicationMapFeaturePoint,
  type ApplicationMapGraph,
  type ApplicationMapGraphDiff,
  type ApplicationMapImplementationResource,
} from '@shenbi/application-map';
import {
  applicationMapWorkChunkSize,
  throwIfApplicationMapWorkAborted,
  yieldApplicationMapWork,
  type ApplicationMapAsyncWorkOptions,
} from './async-work';
import type { ApplicationMapPatchBatch, ApplicationMapRuntime } from './runtime';

export type ApplicationMapBaselineNodeStatus = 'added' | 'changed' | 'same' | 'removed';

export interface ApplicationMapBaselineDiffSnapshot {
  addedNodeCount: number;
  removedNodeCount: number;
  changedNodeCount: number;
  addedFeatureCount: number;
  removedFeatureCount: number;
  changedFeatureCount: number;
  addedEdgeCount: number;
  removedEdgeCount: number;
  changedEdgeCount: number;
  addedResourceCount: number;
  removedResourceCount: number;
  changedResourceCount: number;
  totalChangedNodeCount: number;
  totalChangedFeatureCount: number;
  totalChangedEdgeCount: number;
  totalChangedResourceCount: number;
  totalChangedItemCount: number;
  clean: boolean;
  getNodeStatus: (nodeId: string) => ApplicationMapBaselineNodeStatus;
}

/** Tracks baseline differences by touching only records present in a patch batch. */
export class ApplicationMapBaselineDiffIndex {
  private baselineNodesById: ReadonlyMap<string, ApplicationMapGraph['nodes'][number]>;
  private baselineEdgesById: ReadonlyMap<string, ApplicationMapGraph['edges'][number]>;
  private baselineFeaturesById: ReadonlyMap<string, ApplicationMapFeaturePoint>;
  private baselineFeatureOwnerById: ReadonlyMap<string, string>;
  private baselineFeatureIndexById: ReadonlyMap<string, number>;
  private baselineFeatureIdsBySurfaceId: ReadonlyMap<string, readonly string[]>;
  private currentFeatureOwnerById: Map<string, string>;
  private baselineResourcesById: ReadonlyMap<string, ApplicationMapImplementationResource>;
  private baselineNodeFingerprints = new Map<string, string>();
  private baselineEdgeFingerprints = new Map<string, string>();
  private baselineFeatureFingerprints = new Map<string, string>();
  private baselineResourceFingerprints = new Map<string, string>();
  private addedNodeIds: Set<string>;
  private removedNodeIds: Set<string>;
  private changedNodeIds: Set<string>;
  private addedFeatureIds: Set<string>;
  private removedFeatureIds: Set<string>;
  private changedFeatureIds: Set<string>;
  private addedEdgeIds: Set<string>;
  private removedEdgeIds: Set<string>;
  private changedEdgeIds: Set<string>;
  private addedResourceIds: Set<string>;
  private removedResourceIds: Set<string>;
  private changedResourceIds: Set<string>;

  constructor(
    baseline: ApplicationMapGraph,
    initialDiff: ApplicationMapGraphDiff,
    currentRuntime?: ApplicationMapRuntime,
  ) {
    // Indexing reads ids only. Record fingerprints are intentionally deferred until a patch
    // touches that record, otherwise accepting a worker-produced initial diff would stringify
    // the complete graph again on the main thread.
    const baselineNodesById = new Map<string, ApplicationMapGraph['nodes'][number]>();
    const baselineEdgesById = new Map<string, ApplicationMapGraph['edges'][number]>();
    const baselineFeaturesById = new Map<string, ApplicationMapFeaturePoint>();
    const baselineFeatureOwnerById = new Map<string, string>();
    const baselineFeatureIndexById = new Map<string, number>();
    const baselineFeatureIdsBySurfaceId = new Map<string, readonly string[]>();
    for (const node of baseline.nodes) {
      baselineNodesById.set(node.id, node);
      if (node.kind !== 'surface') continue;
      baselineFeatureIdsBySurfaceId.set(
        node.id,
        node.features.map((feature) => feature.id),
      );
      for (const [index, feature] of node.features.entries()) {
        baselineFeaturesById.set(feature.id, feature);
        baselineFeatureOwnerById.set(feature.id, node.id);
        baselineFeatureIndexById.set(feature.id, index);
      }
    }
    for (const edge of baseline.edges) baselineEdgesById.set(edge.id, edge);
    const currentFeatureOwnerById = new Map<string, string>();
    for (const node of currentRuntime?.nodesById.values() ?? []) {
      if (node.kind !== 'surface') continue;
      for (const feature of node.features) currentFeatureOwnerById.set(feature.id, node.id);
    }
    this.baselineNodesById = baselineNodesById;
    this.baselineEdgesById = baselineEdgesById;
    this.baselineFeaturesById = baselineFeaturesById;
    this.baselineFeatureOwnerById = baselineFeatureOwnerById;
    this.baselineFeatureIndexById = baselineFeatureIndexById;
    this.baselineFeatureIdsBySurfaceId = baselineFeatureIdsBySurfaceId;
    this.currentFeatureOwnerById = currentFeatureOwnerById;
    this.baselineResourcesById = new Map(
      baseline.implementationResources.map((resource) => [resource.id, resource]),
    );
    this.addedNodeIds = new Set(initialDiff.addedNodeIds);
    this.removedNodeIds = new Set(initialDiff.removedNodeIds);
    this.changedNodeIds = new Set(initialDiff.changedNodeIds);
    this.addedFeatureIds = new Set(initialDiff.addedFeatureIds);
    this.removedFeatureIds = new Set(initialDiff.removedFeatureIds);
    this.changedFeatureIds = new Set(initialDiff.changedFeatureIds);
    this.addedEdgeIds = new Set(initialDiff.addedEdgeIds);
    this.removedEdgeIds = new Set(initialDiff.removedEdgeIds);
    this.changedEdgeIds = new Set(initialDiff.changedEdgeIds);
    this.addedResourceIds = new Set(initialDiff.addedResourceIds);
    this.removedResourceIds = new Set(initialDiff.removedResourceIds);
    this.changedResourceIds = new Set(initialDiff.changedResourceIds);
  }

  static async createAsync(
    baseline: ApplicationMapGraph,
    initialDiff: ApplicationMapGraphDiff,
    options: ApplicationMapAsyncWorkOptions & { currentRuntime?: ApplicationMapRuntime } = {},
  ): Promise<ApplicationMapBaselineDiffIndex> {
    throwIfApplicationMapWorkAborted(options.signal);
    const chunkSize = applicationMapWorkChunkSize(options);
    const baselineNodesById = new Map<string, ApplicationMapGraph['nodes'][number]>();
    const baselineFeaturesById = new Map<string, ApplicationMapFeaturePoint>();
    const baselineFeatureOwnerById = new Map<string, string>();
    const baselineFeatureIndexById = new Map<string, number>();
    const baselineFeatureIdsBySurfaceId = new Map<string, readonly string[]>();
    let indexedFeatureCount = 0;
    for (let index = 0; index < baseline.nodes.length; index += 1) {
      const node = baseline.nodes[index]!;
      baselineNodesById.set(node.id, node);
      if (node.kind === 'surface') {
        baselineFeatureIdsBySurfaceId.set(
          node.id,
          node.features.map((feature) => feature.id),
        );
        for (const [featureIndex, feature] of node.features.entries()) {
          baselineFeaturesById.set(feature.id, feature);
          baselineFeatureOwnerById.set(feature.id, node.id);
          baselineFeatureIndexById.set(feature.id, featureIndex);
          indexedFeatureCount += 1;
          if (indexedFeatureCount % chunkSize === 0) await yieldApplicationMapWork(options);
        }
      }
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    const baselineEdgesById = new Map<string, ApplicationMapGraph['edges'][number]>();
    for (let index = 0; index < baseline.edges.length; index += 1) {
      const edge = baseline.edges[index]!;
      baselineEdgesById.set(edge.id, edge);
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    const currentFeatureOwnerById = new Map<string, string>();
    let currentItemCount = 0;
    for (const node of options.currentRuntime?.nodesById.values() ?? []) {
      if (node.kind === 'surface') {
        for (const feature of node.features) {
          currentFeatureOwnerById.set(feature.id, node.id);
          currentItemCount += 1;
          if (currentItemCount % chunkSize === 0) await yieldApplicationMapWork(options);
        }
      }
      currentItemCount += 1;
      if (currentItemCount % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    const baselineResourcesById = new Map<string, ApplicationMapImplementationResource>();
    for (let index = 0; index < baseline.implementationResources.length; index += 1) {
      const resource = baseline.implementationResources[index]!;
      baselineResourcesById.set(resource.id, resource);
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    return ApplicationMapBaselineDiffIndex.createFromState({
      baselineNodesById,
      baselineEdgesById,
      baselineFeaturesById,
      baselineFeatureOwnerById,
      baselineFeatureIndexById,
      baselineFeatureIdsBySurfaceId,
      currentFeatureOwnerById,
      baselineResourcesById,
      baselineNodeFingerprints: new Map(),
      baselineEdgeFingerprints: new Map(),
      baselineFeatureFingerprints: new Map(),
      baselineResourceFingerprints: new Map(),
      addedNodeIds: await copySetAsync(initialDiff.addedNodeIds, options),
      removedNodeIds: await copySetAsync(initialDiff.removedNodeIds, options),
      changedNodeIds: await copySetAsync(initialDiff.changedNodeIds, options),
      addedFeatureIds: await copySetAsync(initialDiff.addedFeatureIds, options),
      removedFeatureIds: await copySetAsync(initialDiff.removedFeatureIds, options),
      changedFeatureIds: await copySetAsync(initialDiff.changedFeatureIds, options),
      addedEdgeIds: await copySetAsync(initialDiff.addedEdgeIds, options),
      removedEdgeIds: await copySetAsync(initialDiff.removedEdgeIds, options),
      changedEdgeIds: await copySetAsync(initialDiff.changedEdgeIds, options),
      addedResourceIds: await copySetAsync(initialDiff.addedResourceIds, options),
      removedResourceIds: await copySetAsync(initialDiff.removedResourceIds, options),
      changedResourceIds: await copySetAsync(initialDiff.changedResourceIds, options),
    });
  }

  apply(runtime: ApplicationMapRuntime, batch: ApplicationMapPatchBatch): void {
    const touchedNodeIds = new Set<string>();
    const touchedFeatureSurfaceIds = new Set<string>();
    const touchedEdgeIds = new Set<string>();
    let resourcesChanged = false;
    for (const patch of batch.patches) {
      if (patch.kind === 'position') touchedNodeIds.add(patch.nodeId);
      else if (patch.kind === 'node') {
        const nodeId = patch.action === 'upsert' ? patch.node.id : patch.nodeId;
        touchedNodeIds.add(nodeId);
        if (
          (patch.action === 'upsert' && patch.node.kind === 'surface') ||
          this.baselineFeatureIdsBySurfaceId.has(nodeId)
        ) {
          touchedFeatureSurfaceIds.add(nodeId);
        }
      } else if (patch.kind === 'feature') {
        touchedFeatureSurfaceIds.add(patch.surfaceId);
      } else if (patch.kind === 'edge') {
        touchedEdgeIds.add(patch.action === 'upsert' ? patch.edge.id : patch.edgeId);
      } else if (patch.kind === 'graph-meta' && patch.changes.implementationResources) {
        resourcesChanged = true;
      }
    }
    for (const nodeId of touchedNodeIds) this.refreshNode(runtime, nodeId);
    for (const surfaceId of touchedFeatureSurfaceIds)
      this.refreshSurfaceFeatures(runtime, surfaceId);
    for (const edgeId of touchedEdgeIds) this.refreshEdge(runtime, edgeId);
    if (resourcesChanged) this.refreshResources(runtime);
  }

  /**
   * Creates and updates a detached tracker in cooperative chunks. The live
   * tracker is never mutated, so cancellation can simply discard the fork and
   * an auto-layout commit can adopt it together with the prepared runtime.
   */
  async forkAndApplyAsync(
    runtime: ApplicationMapRuntime,
    batch: ApplicationMapPatchBatch,
    options: ApplicationMapAsyncWorkOptions = {},
  ): Promise<ApplicationMapBaselineDiffIndex> {
    throwIfApplicationMapWorkAborted(options.signal);
    const fork = await this.createDetachedFork(options);
    await fork.applyAsync(runtime, batch, options);
    return fork;
  }

  /** Cooperative mutation intended for an index that has not been published yet. */
  async applyAsync(
    runtime: ApplicationMapRuntime,
    batch: ApplicationMapPatchBatch,
    options: ApplicationMapAsyncWorkOptions = {},
  ): Promise<void> {
    throwIfApplicationMapWorkAborted(options.signal);
    const touchedNodeIds = new Set<string>();
    const touchedFeatureSurfaceIds = new Set<string>();
    const touchedEdgeIds = new Set<string>();
    let resourcesChanged = false;
    const chunkSize = applicationMapWorkChunkSize(options);
    for (let index = 0; index < batch.patches.length; index += 1) {
      const patch = batch.patches[index]!;
      if (patch.kind === 'position') touchedNodeIds.add(patch.nodeId);
      else if (patch.kind === 'node') {
        const nodeId = patch.action === 'upsert' ? patch.node.id : patch.nodeId;
        touchedNodeIds.add(nodeId);
        if (
          (patch.action === 'upsert' && patch.node.kind === 'surface') ||
          this.baselineFeatureIdsBySurfaceId.has(nodeId)
        ) {
          touchedFeatureSurfaceIds.add(nodeId);
        }
      } else if (patch.kind === 'feature') {
        touchedFeatureSurfaceIds.add(patch.surfaceId);
      } else if (patch.kind === 'edge') {
        touchedEdgeIds.add(patch.action === 'upsert' ? patch.edge.id : patch.edgeId);
      } else if (patch.kind === 'graph-meta' && patch.changes.implementationResources) {
        resourcesChanged = true;
      }
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    let completed = 0;
    for (const nodeId of touchedNodeIds) {
      this.refreshNode(runtime, nodeId);
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    for (const surfaceId of touchedFeatureSurfaceIds) {
      await this.refreshSurfaceFeaturesAsync(runtime, surfaceId, options);
    }
    completed = 0;
    for (const edgeId of touchedEdgeIds) {
      this.refreshEdge(runtime, edgeId);
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    if (resourcesChanged) await this.refreshResourcesAsync(runtime, options);
    throwIfApplicationMapWorkAborted(options.signal);
  }

  snapshot(): ApplicationMapBaselineDiffSnapshot {
    const totalChangedNodeCount =
      this.addedNodeIds.size + this.removedNodeIds.size + this.changedNodeIds.size;
    const totalChangedFeatureCount =
      this.addedFeatureIds.size + this.removedFeatureIds.size + this.changedFeatureIds.size;
    const totalChangedEdgeCount =
      this.addedEdgeIds.size + this.removedEdgeIds.size + this.changedEdgeIds.size;
    const totalChangedResourceCount =
      this.addedResourceIds.size + this.removedResourceIds.size + this.changedResourceIds.size;
    const totalChangedItemCount =
      totalChangedNodeCount +
      totalChangedFeatureCount +
      totalChangedEdgeCount +
      totalChangedResourceCount;
    const featureChangedNodeIds = new Set<string>();
    for (const featureIds of [
      this.addedFeatureIds,
      this.removedFeatureIds,
      this.changedFeatureIds,
    ]) {
      for (const featureId of featureIds) {
        const nodeId =
          this.currentFeatureOwnerById.get(featureId) ??
          this.baselineFeatureOwnerById.get(featureId);
        if (nodeId) featureChangedNodeIds.add(nodeId);
      }
    }
    return {
      addedNodeCount: this.addedNodeIds.size,
      removedNodeCount: this.removedNodeIds.size,
      changedNodeCount: this.changedNodeIds.size,
      addedFeatureCount: this.addedFeatureIds.size,
      removedFeatureCount: this.removedFeatureIds.size,
      changedFeatureCount: this.changedFeatureIds.size,
      addedEdgeCount: this.addedEdgeIds.size,
      removedEdgeCount: this.removedEdgeIds.size,
      changedEdgeCount: this.changedEdgeIds.size,
      addedResourceCount: this.addedResourceIds.size,
      removedResourceCount: this.removedResourceIds.size,
      changedResourceCount: this.changedResourceIds.size,
      totalChangedNodeCount,
      totalChangedFeatureCount,
      totalChangedEdgeCount,
      totalChangedResourceCount,
      totalChangedItemCount,
      clean: totalChangedItemCount === 0,
      getNodeStatus: (nodeId) => this.getNodeStatus(nodeId, featureChangedNodeIds),
    };
  }

  private getNodeStatus(
    nodeId: string,
    featureChangedNodeIds: ReadonlySet<string>,
  ): ApplicationMapBaselineNodeStatus {
    if (this.addedNodeIds.has(nodeId)) return 'added';
    if (this.removedNodeIds.has(nodeId)) return 'removed';
    if (this.changedNodeIds.has(nodeId)) return 'changed';
    if (featureChangedNodeIds.has(nodeId)) return 'changed';
    return 'same';
  }

  private refreshFeature(
    runtime: ApplicationMapRuntime,
    surfaceId: string,
    featureId: string,
  ): void {
    const baseline = this.baselineFeaturesById.get(featureId);
    const surface = runtime.nodesById.get(surfaceId);
    const currentIndex =
      surface?.kind === 'surface'
        ? surface.features.findIndex((feature) => feature.id === featureId)
        : -1;
    const current = surface?.kind === 'surface' ? surface.features[currentIndex] : undefined;
    this.addedFeatureIds.delete(featureId);
    this.removedFeatureIds.delete(featureId);
    this.changedFeatureIds.delete(featureId);
    if (current) this.currentFeatureOwnerById.set(featureId, surfaceId);
    else this.currentFeatureOwnerById.delete(featureId);
    if (!baseline) {
      if (current) this.addedFeatureIds.add(featureId);
      return;
    }
    if (!current) {
      this.removedFeatureIds.add(featureId);
      return;
    }
    if (
      this.baselineFeatureOwnerById.get(featureId) !== surfaceId ||
      this.baselineFeatureIndexById.get(featureId) !== currentIndex ||
      (current !== baseline &&
        fingerprintApplicationMapValue(current) !== this.featureFingerprint(baseline))
    ) {
      this.changedFeatureIds.add(featureId);
    }
  }

  private refreshSurfaceFeatures(runtime: ApplicationMapRuntime, surfaceId: string): void {
    const surface = runtime.nodesById.get(surfaceId);
    const featureIds = new Set(this.baselineFeatureIdsBySurfaceId.get(surfaceId) ?? []);
    if (surface?.kind === 'surface') {
      for (const feature of surface.features) featureIds.add(feature.id);
    }
    for (const featureId of featureIds) this.refreshFeature(runtime, surfaceId, featureId);
  }

  private async refreshSurfaceFeaturesAsync(
    runtime: ApplicationMapRuntime,
    surfaceId: string,
    options: ApplicationMapAsyncWorkOptions,
  ): Promise<void> {
    const surface = runtime.nodesById.get(surfaceId);
    const featureIds = new Set(this.baselineFeatureIdsBySurfaceId.get(surfaceId) ?? []);
    if (surface?.kind === 'surface') {
      for (const feature of surface.features) featureIds.add(feature.id);
    }
    const chunkSize = applicationMapWorkChunkSize(options);
    let completed = 0;
    for (const featureId of featureIds) {
      this.refreshFeature(runtime, surfaceId, featureId);
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
  }

  private refreshNode(runtime: ApplicationMapRuntime, nodeId: string): void {
    const baseline = this.baselineNodesById.get(nodeId);
    const current = runtime.nodesById.get(nodeId);
    this.addedNodeIds.delete(nodeId);
    this.removedNodeIds.delete(nodeId);
    this.changedNodeIds.delete(nodeId);
    if (!baseline) {
      if (current) this.addedNodeIds.add(nodeId);
      return;
    }
    if (!current) {
      this.removedNodeIds.add(nodeId);
      return;
    }
    if (
      current !== baseline &&
      fingerprintApplicationMapValue(current) !== this.nodeFingerprint(baseline)
    ) {
      this.changedNodeIds.add(nodeId);
    }
  }

  private refreshEdge(runtime: ApplicationMapRuntime, edgeId: string): void {
    const baseline = this.baselineEdgesById.get(edgeId);
    const current = runtime.edgesById.get(edgeId);
    this.addedEdgeIds.delete(edgeId);
    this.removedEdgeIds.delete(edgeId);
    this.changedEdgeIds.delete(edgeId);
    if (!baseline) {
      if (current) this.addedEdgeIds.add(edgeId);
      return;
    }
    if (!current) {
      this.removedEdgeIds.add(edgeId);
      return;
    }
    if (
      current !== baseline &&
      fingerprintApplicationMapValue(current) !== this.edgeFingerprint(baseline)
    ) {
      this.changedEdgeIds.add(edgeId);
    }
  }

  private refreshResources(runtime: ApplicationMapRuntime): void {
    const currentById = new Map(
      runtime.graphMeta.implementationResources.map((resource) => [resource.id, resource]),
    );
    for (const resourceId of new Set([
      ...this.baselineResourcesById.keys(),
      ...currentById.keys(),
    ])) {
      this.refreshResource(currentById, resourceId);
    }
  }

  private async refreshResourcesAsync(
    runtime: ApplicationMapRuntime,
    options: ApplicationMapAsyncWorkOptions,
  ): Promise<void> {
    const currentById = new Map(
      runtime.graphMeta.implementationResources.map((resource) => [resource.id, resource]),
    );
    const chunkSize = applicationMapWorkChunkSize(options);
    let completed = 0;
    for (const resourceId of new Set([
      ...this.baselineResourcesById.keys(),
      ...currentById.keys(),
    ])) {
      this.refreshResource(currentById, resourceId);
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
  }

  private refreshResource(
    currentById: ReadonlyMap<string, ApplicationMapImplementationResource>,
    resourceId: string,
  ): void {
    const baseline = this.baselineResourcesById.get(resourceId);
    const current = currentById.get(resourceId);
    this.addedResourceIds.delete(resourceId);
    this.removedResourceIds.delete(resourceId);
    this.changedResourceIds.delete(resourceId);
    if (!baseline) {
      if (current) this.addedResourceIds.add(resourceId);
      return;
    }
    if (!current) {
      this.removedResourceIds.add(resourceId);
      return;
    }
    if (
      current !== baseline &&
      fingerprintApplicationMapValue(current) !== this.resourceFingerprint(baseline)
    ) {
      this.changedResourceIds.add(resourceId);
    }
  }

  private nodeFingerprint(node: ApplicationMapGraph['nodes'][number]): string {
    const cached = this.baselineNodeFingerprints.get(node.id);
    if (cached !== undefined) return cached;
    const fingerprint = fingerprintApplicationMapValue(node);
    this.baselineNodeFingerprints.set(node.id, fingerprint);
    return fingerprint;
  }

  private edgeFingerprint(edge: ApplicationMapGraph['edges'][number]): string {
    const cached = this.baselineEdgeFingerprints.get(edge.id);
    if (cached !== undefined) return cached;
    const fingerprint = fingerprintApplicationMapValue(edge);
    this.baselineEdgeFingerprints.set(edge.id, fingerprint);
    return fingerprint;
  }

  private featureFingerprint(feature: ApplicationMapFeaturePoint): string {
    const cached = this.baselineFeatureFingerprints.get(feature.id);
    if (cached !== undefined) return cached;
    const fingerprint = fingerprintApplicationMapValue(feature);
    this.baselineFeatureFingerprints.set(feature.id, fingerprint);
    return fingerprint;
  }

  private resourceFingerprint(resource: ApplicationMapImplementationResource): string {
    const cached = this.baselineResourceFingerprints.get(resource.id);
    if (cached !== undefined) return cached;
    const fingerprint = fingerprintApplicationMapValue(resource);
    this.baselineResourceFingerprints.set(resource.id, fingerprint);
    return fingerprint;
  }

  private async createDetachedFork(
    options: ApplicationMapAsyncWorkOptions,
  ): Promise<ApplicationMapBaselineDiffIndex> {
    const fork = ApplicationMapBaselineDiffIndex.createFromState({
      baselineNodesById: this.baselineNodesById,
      baselineEdgesById: this.baselineEdgesById,
      baselineFeaturesById: this.baselineFeaturesById,
      baselineFeatureOwnerById: this.baselineFeatureOwnerById,
      baselineFeatureIndexById: this.baselineFeatureIndexById,
      baselineFeatureIdsBySurfaceId: this.baselineFeatureIdsBySurfaceId,
      currentFeatureOwnerById: await copyMapAsync(this.currentFeatureOwnerById, options),
      baselineResourcesById: this.baselineResourcesById,
      baselineNodeFingerprints: await copyMapAsync(this.baselineNodeFingerprints, options),
      baselineEdgeFingerprints: await copyMapAsync(this.baselineEdgeFingerprints, options),
      baselineFeatureFingerprints: await copyMapAsync(this.baselineFeatureFingerprints, options),
      baselineResourceFingerprints: await copyMapAsync(this.baselineResourceFingerprints, options),
      addedNodeIds: await copySetAsync(this.addedNodeIds, options),
      removedNodeIds: await copySetAsync(this.removedNodeIds, options),
      changedNodeIds: await copySetAsync(this.changedNodeIds, options),
      addedFeatureIds: await copySetAsync(this.addedFeatureIds, options),
      removedFeatureIds: await copySetAsync(this.removedFeatureIds, options),
      changedFeatureIds: await copySetAsync(this.changedFeatureIds, options),
      addedEdgeIds: await copySetAsync(this.addedEdgeIds, options),
      removedEdgeIds: await copySetAsync(this.removedEdgeIds, options),
      changedEdgeIds: await copySetAsync(this.changedEdgeIds, options),
      addedResourceIds: await copySetAsync(this.addedResourceIds, options),
      removedResourceIds: await copySetAsync(this.removedResourceIds, options),
      changedResourceIds: await copySetAsync(this.changedResourceIds, options),
    });
    throwIfApplicationMapWorkAborted(options.signal);
    return fork;
  }

  private static createFromState(
    state: ApplicationMapBaselineDiffIndexState,
  ): ApplicationMapBaselineDiffIndex {
    const index = Object.create(
      ApplicationMapBaselineDiffIndex.prototype,
    ) as ApplicationMapBaselineDiffIndex;
    index.baselineNodesById = state.baselineNodesById;
    index.baselineEdgesById = state.baselineEdgesById;
    index.baselineFeaturesById = state.baselineFeaturesById;
    index.baselineFeatureOwnerById = state.baselineFeatureOwnerById;
    index.baselineFeatureIndexById = state.baselineFeatureIndexById;
    index.baselineFeatureIdsBySurfaceId = state.baselineFeatureIdsBySurfaceId;
    index.currentFeatureOwnerById = state.currentFeatureOwnerById;
    index.baselineResourcesById = state.baselineResourcesById;
    index.baselineNodeFingerprints = state.baselineNodeFingerprints;
    index.baselineEdgeFingerprints = state.baselineEdgeFingerprints;
    index.baselineFeatureFingerprints = state.baselineFeatureFingerprints;
    index.baselineResourceFingerprints = state.baselineResourceFingerprints;
    index.addedNodeIds = state.addedNodeIds;
    index.removedNodeIds = state.removedNodeIds;
    index.changedNodeIds = state.changedNodeIds;
    index.addedFeatureIds = state.addedFeatureIds;
    index.removedFeatureIds = state.removedFeatureIds;
    index.changedFeatureIds = state.changedFeatureIds;
    index.addedEdgeIds = state.addedEdgeIds;
    index.removedEdgeIds = state.removedEdgeIds;
    index.changedEdgeIds = state.changedEdgeIds;
    index.addedResourceIds = state.addedResourceIds;
    index.removedResourceIds = state.removedResourceIds;
    index.changedResourceIds = state.changedResourceIds;
    return index;
  }
}

async function copySetAsync<T>(
  source: Iterable<T>,
  options: ApplicationMapAsyncWorkOptions,
): Promise<Set<T>> {
  const result = new Set<T>();
  const chunkSize = applicationMapWorkChunkSize(options);
  let completed = 0;
  for (const value of source) {
    result.add(value);
    completed += 1;
    if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return result;
}

interface ApplicationMapBaselineDiffIndexState {
  baselineNodesById: ReadonlyMap<string, ApplicationMapGraph['nodes'][number]>;
  baselineEdgesById: ReadonlyMap<string, ApplicationMapGraph['edges'][number]>;
  baselineFeaturesById: ReadonlyMap<string, ApplicationMapFeaturePoint>;
  baselineFeatureOwnerById: ReadonlyMap<string, string>;
  baselineFeatureIndexById: ReadonlyMap<string, number>;
  baselineFeatureIdsBySurfaceId: ReadonlyMap<string, readonly string[]>;
  currentFeatureOwnerById: Map<string, string>;
  baselineResourcesById: ReadonlyMap<string, ApplicationMapImplementationResource>;
  baselineNodeFingerprints: Map<string, string>;
  baselineEdgeFingerprints: Map<string, string>;
  baselineFeatureFingerprints: Map<string, string>;
  baselineResourceFingerprints: Map<string, string>;
  addedNodeIds: Set<string>;
  removedNodeIds: Set<string>;
  changedNodeIds: Set<string>;
  addedFeatureIds: Set<string>;
  removedFeatureIds: Set<string>;
  changedFeatureIds: Set<string>;
  addedEdgeIds: Set<string>;
  removedEdgeIds: Set<string>;
  changedEdgeIds: Set<string>;
  addedResourceIds: Set<string>;
  removedResourceIds: Set<string>;
  changedResourceIds: Set<string>;
}

async function copyMapAsync<K, V>(
  source: ReadonlyMap<K, V>,
  options: ApplicationMapAsyncWorkOptions,
): Promise<Map<K, V>> {
  const result = new Map<K, V>();
  const chunkSize = applicationMapWorkChunkSize(options);
  let completed = 0;
  for (const [key, value] of source) {
    result.set(key, value);
    completed += 1;
    if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return result;
}
