import {
  fingerprintApplicationMapValue,
  type ApplicationMapGraph,
  type ApplicationMapGraphDiff,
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
  addedEdgeCount: number;
  removedEdgeCount: number;
  changedEdgeCount: number;
  totalChangedNodeCount: number;
  totalChangedEdgeCount: number;
  clean: boolean;
  getNodeStatus: (nodeId: string) => ApplicationMapBaselineNodeStatus;
}

/** Tracks baseline differences by touching only records present in a patch batch. */
export class ApplicationMapBaselineDiffIndex {
  private baselineNodesById: ReadonlyMap<string, ApplicationMapGraph['nodes'][number]>;
  private baselineEdgesById: ReadonlyMap<string, ApplicationMapGraph['edges'][number]>;
  private baselineNodeFingerprints = new Map<string, string>();
  private baselineEdgeFingerprints = new Map<string, string>();
  private addedNodeIds: Set<string>;
  private removedNodeIds: Set<string>;
  private changedNodeIds: Set<string>;
  private addedEdgeIds: Set<string>;
  private removedEdgeIds: Set<string>;
  private changedEdgeIds: Set<string>;

  constructor(baseline: ApplicationMapGraph, initialDiff: ApplicationMapGraphDiff) {
    // Indexing reads ids only. Record fingerprints are intentionally deferred until a patch
    // touches that record, otherwise accepting a worker-produced initial diff would stringify
    // the complete graph again on the main thread.
    const baselineNodesById = new Map<string, ApplicationMapGraph['nodes'][number]>();
    const baselineEdgesById = new Map<string, ApplicationMapGraph['edges'][number]>();
    for (const node of baseline.nodes) baselineNodesById.set(node.id, node);
    for (const edge of baseline.edges) baselineEdgesById.set(edge.id, edge);
    this.baselineNodesById = baselineNodesById;
    this.baselineEdgesById = baselineEdgesById;
    this.addedNodeIds = new Set(initialDiff.addedNodeIds);
    this.removedNodeIds = new Set(initialDiff.removedNodeIds);
    this.changedNodeIds = new Set(initialDiff.changedNodeIds);
    this.addedEdgeIds = new Set(initialDiff.addedEdgeIds);
    this.removedEdgeIds = new Set(initialDiff.removedEdgeIds);
    this.changedEdgeIds = new Set(initialDiff.changedEdgeIds);
  }

  static async createAsync(
    baseline: ApplicationMapGraph,
    initialDiff: ApplicationMapGraphDiff,
    options: ApplicationMapAsyncWorkOptions = {},
  ): Promise<ApplicationMapBaselineDiffIndex> {
    throwIfApplicationMapWorkAborted(options.signal);
    const chunkSize = applicationMapWorkChunkSize(options);
    const baselineNodesById = new Map<string, ApplicationMapGraph['nodes'][number]>();
    for (let index = 0; index < baseline.nodes.length; index += 1) {
      const node = baseline.nodes[index]!;
      baselineNodesById.set(node.id, node);
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    const baselineEdgesById = new Map<string, ApplicationMapGraph['edges'][number]>();
    for (let index = 0; index < baseline.edges.length; index += 1) {
      const edge = baseline.edges[index]!;
      baselineEdgesById.set(edge.id, edge);
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    return ApplicationMapBaselineDiffIndex.createFromState({
      baselineNodesById,
      baselineEdgesById,
      baselineNodeFingerprints: new Map(),
      baselineEdgeFingerprints: new Map(),
      addedNodeIds: await copySetAsync(initialDiff.addedNodeIds, options),
      removedNodeIds: await copySetAsync(initialDiff.removedNodeIds, options),
      changedNodeIds: await copySetAsync(initialDiff.changedNodeIds, options),
      addedEdgeIds: await copySetAsync(initialDiff.addedEdgeIds, options),
      removedEdgeIds: await copySetAsync(initialDiff.removedEdgeIds, options),
      changedEdgeIds: await copySetAsync(initialDiff.changedEdgeIds, options),
    });
  }

  apply(runtime: ApplicationMapRuntime, batch: ApplicationMapPatchBatch): void {
    const touchedNodeIds = new Set<string>();
    const touchedEdgeIds = new Set<string>();
    for (const patch of batch.patches) {
      if (patch.kind === 'position') touchedNodeIds.add(patch.nodeId);
      else if (patch.kind === 'node') {
        touchedNodeIds.add(patch.action === 'upsert' ? patch.node.id : patch.nodeId);
      } else if (patch.kind === 'edge') {
        touchedEdgeIds.add(patch.action === 'upsert' ? patch.edge.id : patch.edgeId);
      }
    }
    for (const nodeId of touchedNodeIds) this.refreshNode(runtime, nodeId);
    for (const edgeId of touchedEdgeIds) this.refreshEdge(runtime, edgeId);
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
    const touchedEdgeIds = new Set<string>();
    const chunkSize = applicationMapWorkChunkSize(options);
    for (let index = 0; index < batch.patches.length; index += 1) {
      const patch = batch.patches[index]!;
      if (patch.kind === 'position') touchedNodeIds.add(patch.nodeId);
      else if (patch.kind === 'node') {
        touchedNodeIds.add(patch.action === 'upsert' ? patch.node.id : patch.nodeId);
      } else if (patch.kind === 'edge') {
        touchedEdgeIds.add(patch.action === 'upsert' ? patch.edge.id : patch.edgeId);
      }
      if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    let completed = 0;
    for (const nodeId of touchedNodeIds) {
      this.refreshNode(runtime, nodeId);
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    completed = 0;
    for (const edgeId of touchedEdgeIds) {
      this.refreshEdge(runtime, edgeId);
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
    throwIfApplicationMapWorkAborted(options.signal);
  }

  snapshot(): ApplicationMapBaselineDiffSnapshot {
    const totalChangedNodeCount =
      this.addedNodeIds.size + this.removedNodeIds.size + this.changedNodeIds.size;
    const totalChangedEdgeCount =
      this.addedEdgeIds.size + this.removedEdgeIds.size + this.changedEdgeIds.size;
    return {
      addedNodeCount: this.addedNodeIds.size,
      removedNodeCount: this.removedNodeIds.size,
      changedNodeCount: this.changedNodeIds.size,
      addedEdgeCount: this.addedEdgeIds.size,
      removedEdgeCount: this.removedEdgeIds.size,
      changedEdgeCount: this.changedEdgeIds.size,
      totalChangedNodeCount,
      totalChangedEdgeCount,
      clean: totalChangedNodeCount === 0 && totalChangedEdgeCount === 0,
      getNodeStatus: (nodeId) => this.getNodeStatus(nodeId),
    };
  }

  private getNodeStatus(nodeId: string): ApplicationMapBaselineNodeStatus {
    if (this.addedNodeIds.has(nodeId)) return 'added';
    if (this.removedNodeIds.has(nodeId)) return 'removed';
    if (this.changedNodeIds.has(nodeId)) return 'changed';
    return 'same';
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

  private async createDetachedFork(
    options: ApplicationMapAsyncWorkOptions,
  ): Promise<ApplicationMapBaselineDiffIndex> {
    const fork = ApplicationMapBaselineDiffIndex.createFromState({
      baselineNodesById: this.baselineNodesById,
      baselineEdgesById: this.baselineEdgesById,
      baselineNodeFingerprints: await copyMapAsync(this.baselineNodeFingerprints, options),
      baselineEdgeFingerprints: await copyMapAsync(this.baselineEdgeFingerprints, options),
      addedNodeIds: await copySetAsync(this.addedNodeIds, options),
      removedNodeIds: await copySetAsync(this.removedNodeIds, options),
      changedNodeIds: await copySetAsync(this.changedNodeIds, options),
      addedEdgeIds: await copySetAsync(this.addedEdgeIds, options),
      removedEdgeIds: await copySetAsync(this.removedEdgeIds, options),
      changedEdgeIds: await copySetAsync(this.changedEdgeIds, options),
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
    index.baselineNodeFingerprints = state.baselineNodeFingerprints;
    index.baselineEdgeFingerprints = state.baselineEdgeFingerprints;
    index.addedNodeIds = state.addedNodeIds;
    index.removedNodeIds = state.removedNodeIds;
    index.changedNodeIds = state.changedNodeIds;
    index.addedEdgeIds = state.addedEdgeIds;
    index.removedEdgeIds = state.removedEdgeIds;
    index.changedEdgeIds = state.changedEdgeIds;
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
  baselineNodeFingerprints: Map<string, string>;
  baselineEdgeFingerprints: Map<string, string>;
  addedNodeIds: Set<string>;
  removedNodeIds: Set<string>;
  changedNodeIds: Set<string>;
  addedEdgeIds: Set<string>;
  removedEdgeIds: Set<string>;
  changedEdgeIds: Set<string>;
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
