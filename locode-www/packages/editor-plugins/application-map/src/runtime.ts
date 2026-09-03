import {
  stableApplicationMapStringify,
  type ApplicationMapDiagnostic,
  type ApplicationMapEdge,
  type ApplicationMapFeaturePoint,
  type ApplicationMapGraph,
  type ApplicationMapMenuItem,
  type ApplicationMapNode,
  type ApplicationMapPoint,
} from '@shenbi/application-map';

/** Runtime-only graph metadata. The persisted v2 wire graph still owns nodes and edges as arrays. */
export type ApplicationMapGraphMeta = Omit<ApplicationMapGraph, 'nodes' | 'edges'>;

export interface ApplicationMapRuntimeOrder {
  readonly nodeIds: readonly string[];
  readonly edgeIds: readonly string[];
}

/**
 * An indexed, immutable-by-convention representation of an Application Map v2 graph.
 *
 * Runtime-only fields (indexes and versions) are deliberately removed by
 * `applicationMapRuntimeToGraph` and never leak into the persisted wire schema.
 */
export interface ApplicationMapRuntime {
  readonly graphMeta: ApplicationMapGraphMeta;
  readonly nodesById: ReadonlyMap<string, ApplicationMapNode>;
  readonly edgesById: ReadonlyMap<string, ApplicationMapEdge>;
  readonly order: ApplicationMapRuntimeOrder;
  readonly nodeOrder: readonly string[];
  readonly edgeOrder: readonly string[];
  /** Runtime-only O(1) lookup for the persisted node order. */
  readonly nodeOrderIndexById: ReadonlyMap<string, number>;
  /** Runtime-only O(1) lookup for the persisted edge order. */
  readonly edgeOrderIndexById: ReadonlyMap<string, number>;
  readonly incomingEdgeIdsByNodeId: ReadonlyMap<string, readonly string[]>;
  readonly outgoingEdgeIdsByNodeId: ReadonlyMap<string, readonly string[]>;
  /** Number of API implementation resources referenced by the surface's feature evidence. */
  readonly apiCallCountByNodeId: ReadonlyMap<string, number>;
  readonly diagnosticsById: ReadonlyMap<string, ApplicationMapDiagnostic>;
  readonly diagnosticsByNodeId: ReadonlyMap<string, readonly ApplicationMapDiagnostic[]>;
  readonly diagnosticsBySourceKey: ReadonlyMap<string, readonly ApplicationMapDiagnostic[]>;
  readonly unscopedDiagnostics: readonly ApplicationMapDiagnostic[];
  /** Monotonically increases once for every effective local patch batch. */
  readonly mutationVersion: number;
  /** Mutation version represented by the last successful save. */
  readonly savedVersion: number;
  readonly dirty: boolean;
}

export interface CreateApplicationMapRuntimeOptions {
  mutationVersion?: number | undefined;
  savedVersion?: number | undefined;
}

export interface ApplicationMapNodeUpsertPatch {
  readonly kind: 'node';
  readonly action: 'upsert';
  readonly node: ApplicationMapNode;
  /** Final zero-based position in node order. Existing nodes keep their order when omitted. */
  readonly index?: number | undefined;
}

export interface ApplicationMapNodeRemovePatch {
  readonly kind: 'node';
  readonly action: 'remove';
  readonly nodeId: string;
}

export interface ApplicationMapFeatureUpsertPatch {
  readonly kind: 'feature';
  readonly action: 'upsert';
  readonly surfaceId: string;
  readonly feature: ApplicationMapFeaturePoint;
  readonly index?: number | undefined;
}

export interface ApplicationMapFeatureRemovePatch {
  readonly kind: 'feature';
  readonly action: 'remove';
  readonly surfaceId: string;
  readonly featureId: string;
}

export interface ApplicationMapMenuItemUpsertPatch {
  readonly kind: 'menu-item';
  readonly action: 'upsert';
  readonly menuId: string;
  readonly item: ApplicationMapMenuItem;
  readonly index?: number | undefined;
}

export interface ApplicationMapMenuItemRemovePatch {
  readonly kind: 'menu-item';
  readonly action: 'remove';
  readonly menuId: string;
  readonly itemId: string;
}

export interface ApplicationMapEdgeUpsertPatch {
  readonly kind: 'edge';
  readonly action: 'upsert';
  readonly edge: ApplicationMapEdge;
  /** Final zero-based position in edge order. Existing edges keep their order when omitted. */
  readonly index?: number | undefined;
}

export interface ApplicationMapEdgeRemovePatch {
  readonly kind: 'edge';
  readonly action: 'remove';
  readonly edgeId: string;
}

export interface ApplicationMapGraphMetaPatch {
  readonly kind: 'graph-meta';
  readonly changes: Partial<ApplicationMapGraphMeta>;
}

/** Position is its own patch so drag history need not retain a complete node payload. */
export interface ApplicationMapNodePositionPatch {
  readonly kind: 'position';
  readonly nodeId: string;
  readonly position: ApplicationMapPoint;
}

export type ApplicationMapPatch =
  | ApplicationMapNodeUpsertPatch
  | ApplicationMapNodeRemovePatch
  | ApplicationMapFeatureUpsertPatch
  | ApplicationMapFeatureRemovePatch
  | ApplicationMapMenuItemUpsertPatch
  | ApplicationMapMenuItemRemovePatch
  | ApplicationMapEdgeUpsertPatch
  | ApplicationMapEdgeRemovePatch
  | ApplicationMapGraphMetaPatch
  | ApplicationMapNodePositionPatch;

export interface ApplicationMapPatchBatch {
  readonly patches: readonly ApplicationMapPatch[];
  readonly label?: string | undefined;
}

export interface ApplicationMapReversiblePatchBatch {
  readonly forward: ApplicationMapPatchBatch;
  readonly inverse: ApplicationMapPatchBatch;
}

export interface ApplicationMapPatchApplyResult {
  readonly runtime: ApplicationMapRuntime;
  readonly changed: boolean;
  readonly change?: ApplicationMapReversiblePatchBatch | undefined;
}

interface ApplicationMapRuntimeDraft {
  graphMeta: ApplicationMapGraphMeta;
  nodesById: ReadonlyMap<string, ApplicationMapNode>;
  edgesById: ReadonlyMap<string, ApplicationMapEdge>;
  nodeOrder: readonly string[];
  edgeOrder: readonly string[];
  nodeOrderIndexById: ReadonlyMap<string, number>;
  edgeOrderIndexById: ReadonlyMap<string, number>;
  incomingEdgeIdsByNodeId: ReadonlyMap<string, readonly string[]>;
  outgoingEdgeIdsByNodeId: ReadonlyMap<string, readonly string[]>;
  apiCallCountByNodeId: ReadonlyMap<string, number>;
  diagnosticsById: ReadonlyMap<string, ApplicationMapDiagnostic>;
  diagnosticsByNodeId: ReadonlyMap<string, readonly ApplicationMapDiagnostic[]>;
  diagnosticsBySourceKey: ReadonlyMap<string, readonly ApplicationMapDiagnostic[]>;
  unscopedDiagnostics: readonly ApplicationMapDiagnostic[];
  nodesCopied: boolean;
  edgesCopied: boolean;
  nodeOrderCopied: boolean;
  edgeOrderCopied: boolean;
  nodeOrderIndexCopied: boolean;
  edgeOrderIndexCopied: boolean;
  incomingCopied: boolean;
  outgoingCopied: boolean;
  apiCountsCopied: boolean;
}

interface AppliedOperation {
  forward: ApplicationMapPatch[];
  inverse: ApplicationMapPatch[];
}

const GRAPH_META_KEYS = new Set<keyof ApplicationMapGraphMeta>([
  'id',
  'applicationId',
  'name',
  'layoutDirection',
  'viewport',
  'implementationResources',
  'ignoredSourceKeys',
  'diagnostics',
  'unlinkedResources',
]);

function cloneWireValue<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function wireValuesEqual(left: unknown, right: unknown): boolean {
  return stableApplicationMapStringify(left) === stableApplicationMapStringify(right);
}

type OverlayMapEntry<T> =
  | { readonly present: true; readonly value: T; readonly appendOrder?: number }
  | { readonly present: false };

interface PersistentOverlayNode<T> {
  readonly key: string;
  readonly entry: OverlayMapEntry<T>;
  readonly left?: PersistentOverlayNode<T> | undefined;
  readonly right?: PersistentOverlayNode<T> | undefined;
  readonly height: number;
}

function overlayNodeHeight<T>(node: PersistentOverlayNode<T> | undefined): number {
  return node?.height ?? 0;
}

function createOverlayNode<T>(
  key: string,
  entry: OverlayMapEntry<T>,
  left?: PersistentOverlayNode<T>,
  right?: PersistentOverlayNode<T>,
): PersistentOverlayNode<T> {
  return {
    key,
    entry,
    left,
    right,
    height: Math.max(overlayNodeHeight(left), overlayNodeHeight(right)) + 1,
  };
}

function rotateOverlayLeft<T>(node: PersistentOverlayNode<T>): PersistentOverlayNode<T> {
  const pivot = node.right;
  if (!pivot) return node;
  const shifted = createOverlayNode(node.key, node.entry, node.left, pivot.left);
  return createOverlayNode(pivot.key, pivot.entry, shifted, pivot.right);
}

function rotateOverlayRight<T>(node: PersistentOverlayNode<T>): PersistentOverlayNode<T> {
  const pivot = node.left;
  if (!pivot) return node;
  const shifted = createOverlayNode(node.key, node.entry, pivot.right, node.right);
  return createOverlayNode(pivot.key, pivot.entry, pivot.left, shifted);
}

function balanceOverlayNode<T>(node: PersistentOverlayNode<T>): PersistentOverlayNode<T> {
  const balance = overlayNodeHeight(node.left) - overlayNodeHeight(node.right);
  if (balance > 1) {
    const left = node.left!;
    if (overlayNodeHeight(left.left) < overlayNodeHeight(left.right)) {
      return rotateOverlayRight(
        createOverlayNode(node.key, node.entry, rotateOverlayLeft(left), node.right),
      );
    }
    return rotateOverlayRight(node);
  }
  if (balance < -1) {
    const right = node.right!;
    if (overlayNodeHeight(right.right) < overlayNodeHeight(right.left)) {
      return rotateOverlayLeft(
        createOverlayNode(node.key, node.entry, node.left, rotateOverlayRight(right)),
      );
    }
    return rotateOverlayLeft(node);
  }
  return node;
}

function setOverlayEntry<T>(
  node: PersistentOverlayNode<T> | undefined,
  key: string,
  entry: OverlayMapEntry<T>,
): PersistentOverlayNode<T> {
  if (!node) return createOverlayNode(key, entry);
  if (key === node.key) return createOverlayNode(key, entry, node.left, node.right);
  if (key < node.key) {
    return balanceOverlayNode(
      createOverlayNode(node.key, node.entry, setOverlayEntry(node.left, key, entry), node.right),
    );
  }
  return balanceOverlayNode(
    createOverlayNode(node.key, node.entry, node.left, setOverlayEntry(node.right, key, entry)),
  );
}

function getOverlayEntry<T>(
  root: PersistentOverlayNode<T> | undefined,
  key: string,
): OverlayMapEntry<T> | undefined {
  let current = root;
  while (current) {
    if (key === current.key) return current.entry;
    current = key < current.key ? current.left : current.right;
  }
  return undefined;
}

function collectAppendedOverlayEntries<T>(
  node: PersistentOverlayNode<T> | undefined,
  result: Array<readonly [number, string, T]>,
): void {
  if (!node) return;
  collectAppendedOverlayEntries(node.left, result);
  if (node.entry.present && node.entry.appendOrder !== undefined) {
    result.push([node.entry.appendOrder, node.key, node.entry.value]);
  }
  collectAppendedOverlayEntries(node.right, result);
}

/**
 * Persistent AVL overlay used by runtime transactions. Every new draft shares its immutable tree
 * with the previous runtime and path-copies only O(log changedKeys) nodes. Consequently an
 * unbounded sequence of single-node drags never copies the accumulated overlay and never falls back
 * to materializing the wire-size root. Iteration deliberately remains an O(n) serialization/debug
 * boundary.
 */
class RuntimeOverlayMap<V> implements Map<string, V> {
  readonly [Symbol.toStringTag] = 'Map';

  private root: ReadonlyMap<string, V>;
  private overlayRoot: PersistentOverlayNode<V> | undefined;
  private currentSize: number;
  private nextAppendOrder: number;

  constructor(source: ReadonlyMap<string, V>) {
    if (source instanceof RuntimeOverlayMap) {
      this.root = source.root;
      this.overlayRoot = source.overlayRoot;
      this.nextAppendOrder = source.nextAppendOrder;
    } else {
      this.root = source;
      this.overlayRoot = undefined;
      this.nextAppendOrder = 0;
    }
    this.currentSize = source.size;
  }

  get size(): number {
    return this.currentSize;
  }

  clear(): void {
    this.root = new Map();
    this.overlayRoot = undefined;
    this.currentSize = 0;
    this.nextAppendOrder = 0;
  }

  delete(key: string): boolean {
    if (!this.has(key)) return false;
    this.overlayRoot = setOverlayEntry(this.overlayRoot, key, { present: false });
    this.currentSize -= 1;
    return true;
  }

  entries(): MapIterator<[string, V]> {
    return this.materialize().entries();
  }

  forEach(
    callbackfn: (value: V, key: string, map: Map<string, V>) => void,
    thisArg?: unknown,
  ): void {
    for (const [key, value] of this) callbackfn.call(thisArg, value, key, this);
  }

  get(key: string): V | undefined {
    const change = getOverlayEntry(this.overlayRoot, key);
    if (change) return change.present ? change.value : undefined;
    return this.root.get(key);
  }

  has(key: string): boolean {
    const change = getOverlayEntry(this.overlayRoot, key);
    return change ? change.present : this.root.has(key);
  }

  keys(): MapIterator<string> {
    return this.materialize().keys();
  }

  set(key: string, value: V): this {
    const change = getOverlayEntry(this.overlayRoot, key);
    const wasPresent = change ? change.present : this.root.has(key);
    const appendOrder =
      change?.present && change.appendOrder !== undefined
        ? change.appendOrder
        : wasPresent
          ? undefined
          : this.nextAppendOrder++;
    if (!wasPresent) this.currentSize += 1;
    this.overlayRoot = setOverlayEntry(this.overlayRoot, key, {
      present: true,
      value,
      ...(appendOrder === undefined ? {} : { appendOrder }),
    });
    return this;
  }

  values(): MapIterator<V> {
    return this.materialize().values();
  }

  [Symbol.iterator](): MapIterator<[string, V]> {
    return this.entries();
  }

  private materialize(): Map<string, V> {
    const result = new Map<string, V>();
    for (const [key, rootValue] of this.root) {
      const change = getOverlayEntry(this.overlayRoot, key);
      if (!change) result.set(key, rootValue);
      else if (change.present && change.appendOrder === undefined) result.set(key, change.value);
    }
    const appended: Array<readonly [number, string, V]> = [];
    collectAppendedOverlayEntries(this.overlayRoot, appended);
    appended.sort((left, right) => left[0] - right[0]);
    for (const [, key, value] of appended) {
      result.set(key, value);
    }
    return result;
  }
}

function assertVersion(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`);
  }
}

function createBucketMap<T>(keys: readonly string[]): Map<string, T[]> {
  return new Map(keys.map((key) => [key, []]));
}

function appendToBucket<T>(buckets: Map<string, T[]>, key: string, value: T): void {
  const bucket = buckets.get(key);
  if (bucket) bucket.push(value);
  else buckets.set(key, [value]);
}

interface DiagnosticIndexes {
  diagnosticsById: ReadonlyMap<string, ApplicationMapDiagnostic>;
  diagnosticsByNodeId: ReadonlyMap<string, readonly ApplicationMapDiagnostic[]>;
  diagnosticsBySourceKey: ReadonlyMap<string, readonly ApplicationMapDiagnostic[]>;
  unscopedDiagnostics: readonly ApplicationMapDiagnostic[];
}

function buildDiagnosticIndexes(
  diagnostics: readonly ApplicationMapDiagnostic[],
): DiagnosticIndexes {
  const diagnosticsById = new Map<string, ApplicationMapDiagnostic>();
  const diagnosticsByNodeId = new Map<string, ApplicationMapDiagnostic[]>();
  const diagnosticsBySourceKey = new Map<string, ApplicationMapDiagnostic[]>();
  const unscopedDiagnostics: ApplicationMapDiagnostic[] = [];
  for (const diagnostic of diagnostics) {
    diagnosticsById.set(diagnostic.id, diagnostic);
    if (diagnostic.nodeId) appendToBucket(diagnosticsByNodeId, diagnostic.nodeId, diagnostic);
    if (diagnostic.sourceKey) {
      appendToBucket(diagnosticsBySourceKey, diagnostic.sourceKey, diagnostic);
    }
    if (!diagnostic.nodeId && !diagnostic.sourceKey) unscopedDiagnostics.push(diagnostic);
  }
  return {
    diagnosticsById,
    diagnosticsByNodeId,
    diagnosticsBySourceKey,
    unscopedDiagnostics,
  };
}

function normalizeFinalIndex(index: number | undefined, length: number): number {
  if (index === undefined) return length;
  if (!Number.isInteger(index)) throw new RangeError('Patch index must be an integer');
  return Math.max(0, Math.min(index, length));
}

function moveId(
  order: string[],
  orderIndexById: Map<string, number>,
  id: string,
  requestedIndex: number | undefined,
): number {
  const currentIndex = orderIndexById.get(id) ?? -1;
  if (currentIndex >= 0) order.splice(currentIndex, 1);
  const fallbackIndex = currentIndex >= 0 ? Math.min(currentIndex, order.length) : order.length;
  const finalIndex =
    requestedIndex === undefined
      ? fallbackIndex
      : normalizeFinalIndex(requestedIndex, order.length);
  order.splice(finalIndex, 0, id);
  const firstChangedIndex = currentIndex < 0 ? finalIndex : Math.min(currentIndex, finalIndex);
  for (let index = firstChangedIndex; index < order.length; index += 1) {
    orderIndexById.set(order[index]!, index);
  }
  return finalIndex;
}

function createRuntimeFromParts(
  graphMeta: ApplicationMapGraphMeta,
  nodesById: Map<string, ApplicationMapNode>,
  edgesById: Map<string, ApplicationMapEdge>,
  nodeOrder: string[],
  edgeOrder: string[],
  mutationVersion: number,
  savedVersion: number,
): ApplicationMapRuntime {
  const incoming = createBucketMap<string>(nodeOrder);
  const outgoing = createBucketMap<string>(nodeOrder);
  const apiCounts = new Map(
    nodeOrder.map((nodeId) => [nodeId, implementationResourceCount(nodesById.get(nodeId))]),
  );
  const nodeOrderIndexById = new Map(nodeOrder.map((nodeId, index) => [nodeId, index]));
  const edgeOrderIndexById = new Map(edgeOrder.map((edgeId, index) => [edgeId, index]));

  for (const edgeId of edgeOrder) {
    const edge = edgesById.get(edgeId);
    if (!edge) throw new Error(`Application Map edge order references missing edge: ${edgeId}`);
    if (!nodesById.has(edge.source) || !nodesById.has(edge.target)) {
      throw new Error(
        `Application Map edge ${edge.id} references missing endpoint ${edge.source} -> ${edge.target}`,
      );
    }
    appendToBucket(outgoing, edge.source, edge.id);
    appendToBucket(incoming, edge.target, edge.id);
  }

  const diagnosticIndexes = buildDiagnosticIndexes(graphMeta.diagnostics);

  const order: ApplicationMapRuntimeOrder = { nodeIds: nodeOrder, edgeIds: edgeOrder };
  return {
    graphMeta,
    nodesById,
    edgesById,
    order,
    nodeOrder,
    edgeOrder,
    nodeOrderIndexById,
    edgeOrderIndexById,
    incomingEdgeIdsByNodeId: incoming,
    outgoingEdgeIdsByNodeId: outgoing,
    apiCallCountByNodeId: apiCounts,
    ...diagnosticIndexes,
    mutationVersion,
    savedVersion,
    dirty: mutationVersion !== savedVersion,
  };
}

function implementationResourceCount(node: ApplicationMapNode | undefined): number {
  if (node?.kind !== 'surface') return 0;
  const ids = new Set<string>();
  for (const feature of node.features) {
    for (const resourceId of feature.implementationResourceIds ?? []) ids.add(resourceId);
    for (const item of feature.observed?.evidence ?? []) {
      if (item.role === 'api' && item.refId) ids.add(item.refId);
    }
  }
  return ids.size;
}

export function applicationMapGraphToRuntime(
  graph: ApplicationMapGraph,
  options: CreateApplicationMapRuntimeOptions = {},
): ApplicationMapRuntime {
  const cloned = cloneWireValue(graph);
  const { nodes, edges, ...graphMeta } = cloned;
  const nodesById = new Map<string, ApplicationMapNode>();
  const edgesById = new Map<string, ApplicationMapEdge>();
  const nodeOrder: string[] = [];
  const edgeOrder: string[] = [];

  for (const node of nodes) {
    if (nodesById.has(node.id)) {
      throw new Error(`Application Map contains duplicate node id: ${node.id}`);
    }
    nodesById.set(node.id, node);
    nodeOrder.push(node.id);
  }
  for (const edge of edges) {
    if (edgesById.has(edge.id)) {
      throw new Error(`Application Map contains duplicate edge id: ${edge.id}`);
    }
    edgesById.set(edge.id, edge);
    edgeOrder.push(edge.id);
  }

  const mutationVersion = options.mutationVersion ?? 0;
  const savedVersion = options.savedVersion ?? mutationVersion;
  assertVersion(mutationVersion, 'mutationVersion');
  assertVersion(savedVersion, 'savedVersion');
  if (savedVersion > mutationVersion) {
    throw new RangeError('savedVersion cannot be greater than mutationVersion');
  }

  return createRuntimeFromParts(
    graphMeta,
    nodesById,
    edgesById,
    nodeOrder,
    edgeOrder,
    mutationVersion,
    savedVersion,
  );
}

/** Workspace-friendly alias for initial loads and graph replacement. */
export const createApplicationMapRuntime = applicationMapGraphToRuntime;

export function applicationMapRuntimeToGraph(runtime: ApplicationMapRuntime): ApplicationMapGraph {
  const nodes = runtime.nodeOrder.map((nodeId) => {
    const node = runtime.nodesById.get(nodeId);
    if (!node) throw new Error(`Application Map node order references missing node: ${nodeId}`);
    return cloneWireValue(node);
  });
  const edges = runtime.edgeOrder.map((edgeId) => {
    const edge = runtime.edgesById.get(edgeId);
    if (!edge) throw new Error(`Application Map edge order references missing edge: ${edgeId}`);
    return cloneWireValue(edge);
  });
  return { ...cloneWireValue(runtime.graphMeta), nodes, edges };
}

export function isApplicationMapRuntimeDirty(runtime: ApplicationMapRuntime): boolean {
  return runtime.mutationVersion !== runtime.savedVersion;
}

/**
 * Marks the mutation snapshot that a save request persisted. Pass the captured request version when
 * a save resolves asynchronously; later local mutations will then remain dirty.
 */
export function markApplicationMapRuntimeSaved(
  runtime: ApplicationMapRuntime,
  savedVersion = runtime.mutationVersion,
): ApplicationMapRuntime {
  assertVersion(savedVersion, 'savedVersion');
  if (savedVersion > runtime.mutationVersion) {
    throw new RangeError('savedVersion cannot be greater than mutationVersion');
  }
  if (savedVersion === runtime.savedVersion) return runtime;
  return {
    ...runtime,
    savedVersion,
    dirty: runtime.mutationVersion !== savedVersion,
  };
}

export function createNodeUpsertPatch(
  node: ApplicationMapNode,
  index?: number,
): ApplicationMapNodeUpsertPatch {
  return { kind: 'node', action: 'upsert', node, ...(index === undefined ? {} : { index }) };
}

export function createNodeRemovePatch(nodeId: string): ApplicationMapNodeRemovePatch {
  return { kind: 'node', action: 'remove', nodeId };
}

export function createFeatureUpsertPatch(
  surfaceId: string,
  feature: ApplicationMapFeaturePoint,
  index?: number,
): ApplicationMapFeatureUpsertPatch {
  return {
    kind: 'feature',
    action: 'upsert',
    surfaceId,
    feature,
    ...(index === undefined ? {} : { index }),
  };
}

export function createFeatureRemovePatch(
  surfaceId: string,
  featureId: string,
): ApplicationMapFeatureRemovePatch {
  return { kind: 'feature', action: 'remove', surfaceId, featureId };
}

export function createMenuItemUpsertPatch(
  menuId: string,
  item: ApplicationMapMenuItem,
  index?: number,
): ApplicationMapMenuItemUpsertPatch {
  return {
    kind: 'menu-item',
    action: 'upsert',
    menuId,
    item,
    ...(index === undefined ? {} : { index }),
  };
}

export function createMenuItemRemovePatch(
  menuId: string,
  itemId: string,
): ApplicationMapMenuItemRemovePatch {
  return { kind: 'menu-item', action: 'remove', menuId, itemId };
}

export function createEdgeUpsertPatch(
  edge: ApplicationMapEdge,
  index?: number,
): ApplicationMapEdgeUpsertPatch {
  return { kind: 'edge', action: 'upsert', edge, ...(index === undefined ? {} : { index }) };
}

export function createEdgeRemovePatch(edgeId: string): ApplicationMapEdgeRemovePatch {
  return { kind: 'edge', action: 'remove', edgeId };
}

export function createGraphMetaPatch(
  changes: Partial<ApplicationMapGraphMeta>,
): ApplicationMapGraphMetaPatch {
  return { kind: 'graph-meta', changes };
}

export function createNodePositionPatch(
  nodeId: string,
  position: ApplicationMapPoint,
): ApplicationMapNodePositionPatch {
  return { kind: 'position', nodeId, position };
}

export function createApplicationMapPatchBatch(
  patches: readonly ApplicationMapPatch[],
  label?: string,
): ApplicationMapPatchBatch {
  return { patches, ...(label === undefined ? {} : { label }) };
}

function createRuntimeDraft(runtime: ApplicationMapRuntime): ApplicationMapRuntimeDraft {
  return {
    graphMeta: runtime.graphMeta,
    nodesById: runtime.nodesById,
    edgesById: runtime.edgesById,
    nodeOrder: runtime.nodeOrder,
    edgeOrder: runtime.edgeOrder,
    nodeOrderIndexById: runtime.nodeOrderIndexById,
    edgeOrderIndexById: runtime.edgeOrderIndexById,
    incomingEdgeIdsByNodeId: runtime.incomingEdgeIdsByNodeId,
    outgoingEdgeIdsByNodeId: runtime.outgoingEdgeIdsByNodeId,
    apiCallCountByNodeId: runtime.apiCallCountByNodeId,
    diagnosticsById: runtime.diagnosticsById,
    diagnosticsByNodeId: runtime.diagnosticsByNodeId,
    diagnosticsBySourceKey: runtime.diagnosticsBySourceKey,
    unscopedDiagnostics: runtime.unscopedDiagnostics,
    nodesCopied: false,
    edgesCopied: false,
    nodeOrderCopied: false,
    edgeOrderCopied: false,
    nodeOrderIndexCopied: false,
    edgeOrderIndexCopied: false,
    incomingCopied: false,
    outgoingCopied: false,
    apiCountsCopied: false,
  };
}

function ensureNodesById(draft: ApplicationMapRuntimeDraft): Map<string, ApplicationMapNode> {
  if (!draft.nodesCopied) {
    draft.nodesById = new RuntimeOverlayMap(draft.nodesById);
    draft.nodesCopied = true;
  }
  return draft.nodesById as Map<string, ApplicationMapNode>;
}

function ensureEdgesById(draft: ApplicationMapRuntimeDraft): Map<string, ApplicationMapEdge> {
  if (!draft.edgesCopied) {
    draft.edgesById = new RuntimeOverlayMap(draft.edgesById);
    draft.edgesCopied = true;
  }
  return draft.edgesById as Map<string, ApplicationMapEdge>;
}

function ensureNodeOrder(draft: ApplicationMapRuntimeDraft): string[] {
  if (!draft.nodeOrderCopied) {
    draft.nodeOrder = [...draft.nodeOrder];
    draft.nodeOrderCopied = true;
  }
  return draft.nodeOrder as string[];
}

function ensureEdgeOrder(draft: ApplicationMapRuntimeDraft): string[] {
  if (!draft.edgeOrderCopied) {
    draft.edgeOrder = [...draft.edgeOrder];
    draft.edgeOrderCopied = true;
  }
  return draft.edgeOrder as string[];
}

function ensureNodeOrderIndex(draft: ApplicationMapRuntimeDraft): Map<string, number> {
  if (!draft.nodeOrderIndexCopied) {
    draft.nodeOrderIndexById = new RuntimeOverlayMap(draft.nodeOrderIndexById);
    draft.nodeOrderIndexCopied = true;
  }
  return draft.nodeOrderIndexById as Map<string, number>;
}

function ensureEdgeOrderIndex(draft: ApplicationMapRuntimeDraft): Map<string, number> {
  if (!draft.edgeOrderIndexCopied) {
    draft.edgeOrderIndexById = new RuntimeOverlayMap(draft.edgeOrderIndexById);
    draft.edgeOrderIndexCopied = true;
  }
  return draft.edgeOrderIndexById as Map<string, number>;
}

function ensureIncomingIndex(draft: ApplicationMapRuntimeDraft): Map<string, readonly string[]> {
  if (!draft.incomingCopied) {
    draft.incomingEdgeIdsByNodeId = new RuntimeOverlayMap(draft.incomingEdgeIdsByNodeId);
    draft.incomingCopied = true;
  }
  return draft.incomingEdgeIdsByNodeId as Map<string, readonly string[]>;
}

function ensureOutgoingIndex(draft: ApplicationMapRuntimeDraft): Map<string, readonly string[]> {
  if (!draft.outgoingCopied) {
    draft.outgoingEdgeIdsByNodeId = new RuntimeOverlayMap(draft.outgoingEdgeIdsByNodeId);
    draft.outgoingCopied = true;
  }
  return draft.outgoingEdgeIdsByNodeId as Map<string, readonly string[]>;
}

function ensureApiCounts(draft: ApplicationMapRuntimeDraft): Map<string, number> {
  if (!draft.apiCountsCopied) {
    draft.apiCallCountByNodeId = new RuntimeOverlayMap(draft.apiCallCountByNodeId);
    draft.apiCountsCopied = true;
  }
  return draft.apiCallCountByNodeId as Map<string, number>;
}

function adjustApiCount(draft: ApplicationMapRuntimeDraft, nodeId: string, delta: number): void {
  if (delta === 0) return;
  const counts = ensureApiCounts(draft);
  counts.set(nodeId, Math.max(0, (counts.get(nodeId) ?? 0) + delta));
}

function isApiCallEdge(draft: ApplicationMapRuntimeDraft, edge: ApplicationMapEdge): boolean {
  void draft;
  void edge;
  return false;
}

function removeEdgeIdFromBucket(
  draft: ApplicationMapRuntimeDraft,
  direction: 'incoming' | 'outgoing',
  nodeId: string,
  edgeId: string,
): void {
  const source =
    direction === 'incoming' ? draft.incomingEdgeIdsByNodeId : draft.outgoingEdgeIdsByNodeId;
  const current = source.get(nodeId) ?? [];
  const index = current.indexOf(edgeId);
  if (index < 0) return;
  const next = [...current.slice(0, index), ...current.slice(index + 1)];
  const indexMap =
    direction === 'incoming' ? ensureIncomingIndex(draft) : ensureOutgoingIndex(draft);
  indexMap.set(nodeId, next);
}

function appendEdgeRemoval(
  removalsByNodeId: Map<string, Set<string>>,
  nodeId: string,
  edgeId: string,
): void {
  const removals = removalsByNodeId.get(nodeId);
  if (removals) removals.add(edgeId);
  else removalsByNodeId.set(nodeId, new Set([edgeId]));
}

function removeEdgeIdsFromBuckets(
  draft: ApplicationMapRuntimeDraft,
  direction: 'incoming' | 'outgoing',
  removalsByNodeId: ReadonlyMap<string, ReadonlySet<string>>,
): void {
  const source =
    direction === 'incoming' ? draft.incomingEdgeIdsByNodeId : draft.outgoingEdgeIdsByNodeId;
  const indexMap =
    direction === 'incoming' ? ensureIncomingIndex(draft) : ensureOutgoingIndex(draft);
  for (const [nodeId, removals] of removalsByNodeId) {
    const current = source.get(nodeId) ?? [];
    indexMap.set(
      nodeId,
      current.filter((edgeId) => !removals.has(edgeId)),
    );
  }
}

function insertEdgeIdIntoBucket(
  draft: ApplicationMapRuntimeDraft,
  direction: 'incoming' | 'outgoing',
  nodeId: string,
  edgeId: string,
): void {
  const source =
    direction === 'incoming' ? draft.incomingEdgeIdsByNodeId : draft.outgoingEdgeIdsByNodeId;
  const current = source.get(nodeId) ?? [];
  if (current.includes(edgeId)) return;

  const edgeOrderIndex = draft.edgeOrderIndexById.get(edgeId);
  if (edgeOrderIndex === undefined) {
    throw new Error(`Cannot index Application Map edge missing from order: ${edgeId}`);
  }
  let low = 0;
  let high = current.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const candidateIndex =
      draft.edgeOrderIndexById.get(current[middle]!) ?? Number.MAX_SAFE_INTEGER;
    if (candidateIndex < edgeOrderIndex) low = middle + 1;
    else high = middle;
  }
  const next = [...current.slice(0, low), edgeId, ...current.slice(low)];
  const indexMap =
    direction === 'incoming' ? ensureIncomingIndex(draft) : ensureOutgoingIndex(draft);
  indexMap.set(nodeId, next);
}

function removeOrderedId(order: string[], orderIndexById: Map<string, number>, id: string): number {
  const previousIndex = orderIndexById.get(id) ?? -1;
  if (previousIndex < 0) return previousIndex;
  order.splice(previousIndex, 1);
  orderIndexById.delete(id);
  for (let index = previousIndex; index < order.length; index += 1) {
    orderIndexById.set(order[index]!, index);
  }
  return previousIndex;
}

function applyEdgeRemove(draft: ApplicationMapRuntimeDraft, edgeId: string): AppliedOperation {
  const previous = draft.edgesById.get(edgeId);
  if (!previous) return { forward: [], inverse: [] };
  const previousIndex = draft.edgeOrderIndexById.get(edgeId) ?? -1;
  if (isApiCallEdge(draft, previous)) adjustApiCount(draft, previous.source, -1);
  ensureEdgesById(draft).delete(edgeId);
  if (previousIndex >= 0) {
    removeOrderedId(ensureEdgeOrder(draft), ensureEdgeOrderIndex(draft), edgeId);
  }
  removeEdgeIdFromBucket(draft, 'outgoing', previous.source, edgeId);
  removeEdgeIdFromBucket(draft, 'incoming', previous.target, edgeId);
  return {
    forward: [createEdgeRemovePatch(edgeId)],
    inverse: [createEdgeUpsertPatch(cloneWireValue(previous), previousIndex)],
  };
}

function applyPatch(
  draft: ApplicationMapRuntimeDraft,
  patch: ApplicationMapPatch,
): AppliedOperation {
  if (patch.kind === 'node' && patch.action === 'upsert') {
    const next = cloneWireValue(patch.node);
    const previous = draft.nodesById.get(next.id);
    const previousIndex = draft.nodeOrderIndexById.get(next.id) ?? -1;
    const requestedFinalIndex =
      patch.index === undefined
        ? previousIndex >= 0
          ? previousIndex
          : draft.nodeOrder.length
        : normalizeFinalIndex(
            patch.index,
            previousIndex >= 0 ? draft.nodeOrder.length - 1 : draft.nodeOrder.length,
          );
    if (previous && wireValuesEqual(previous, next) && previousIndex === requestedFinalIndex) {
      return { forward: [], inverse: [] };
    }
    if (!previous || !wireValuesEqual(previous, next)) {
      ensureNodesById(draft).set(next.id, next);
    }
    let finalIndex = previousIndex;
    if (!previous || previousIndex !== requestedFinalIndex) {
      finalIndex = moveId(
        ensureNodeOrder(draft),
        ensureNodeOrderIndex(draft),
        next.id,
        patch.index,
      );
    }
    if (!previous) {
      ensureIncomingIndex(draft).set(next.id, []);
      ensureOutgoingIndex(draft).set(next.id, []);
      ensureApiCounts(draft).set(next.id, implementationResourceCount(next));
    } else if (implementationResourceCount(previous) !== implementationResourceCount(next)) {
      ensureApiCounts(draft).set(next.id, implementationResourceCount(next));
    }
    return {
      forward: [createNodeUpsertPatch(cloneWireValue(next), finalIndex)],
      inverse: previous
        ? [createNodeUpsertPatch(cloneWireValue(previous), previousIndex)]
        : [createNodeRemovePatch(next.id)],
    };
  }

  if (patch.kind === 'node' && patch.action === 'remove') {
    const previous = draft.nodesById.get(patch.nodeId);
    if (!previous) return { forward: [], inverse: [] };
    const previousIndex = draft.nodeOrderIndexById.get(patch.nodeId) ?? -1;
    const incidentEdgeIds = new Set([
      ...(draft.incomingEdgeIdsByNodeId.get(patch.nodeId) ?? []),
      ...(draft.outgoingEdgeIdsByNodeId.get(patch.nodeId) ?? []),
    ]);
    const incidentEdges = [...incidentEdgeIds]
      .map((edgeId) => {
        const edge = draft.edgesById.get(edgeId);
        const index = draft.edgeOrderIndexById.get(edgeId);
        if (!edge || index === undefined) return undefined;
        return { edge: cloneWireValue(edge), index };
      })
      .filter((entry): entry is { edge: ApplicationMapEdge; index: number } => Boolean(entry))
      .sort((left, right) => left.index - right.index);
    const outgoingRemovals = new Map<string, Set<string>>();
    const incomingRemovals = new Map<string, Set<string>>();
    const edgesById = incidentEdges.length > 0 ? ensureEdgesById(draft) : undefined;
    for (const { edge } of incidentEdges) {
      if (isApiCallEdge(draft, edge) && edge.source !== patch.nodeId) {
        adjustApiCount(draft, edge.source, -1);
      }
      edgesById!.delete(edge.id);
      if (edge.source !== patch.nodeId) {
        appendEdgeRemoval(outgoingRemovals, edge.source, edge.id);
      }
      if (edge.target !== patch.nodeId) {
        appendEdgeRemoval(incomingRemovals, edge.target, edge.id);
      }
    }
    if (incidentEdges.length > 0) {
      if (outgoingRemovals.size > 0) {
        removeEdgeIdsFromBuckets(draft, 'outgoing', outgoingRemovals);
      }
      if (incomingRemovals.size > 0) {
        removeEdgeIdsFromBuckets(draft, 'incoming', incomingRemovals);
      }
      const nextEdgeOrder = draft.edgeOrder.filter((edgeId) => !incidentEdgeIds.has(edgeId));
      draft.edgeOrder = nextEdgeOrder;
      draft.edgeOrderCopied = true;
      draft.edgeOrderIndexById = new Map(
        nextEdgeOrder.map((edgeId, index) => [edgeId, index] as const),
      );
      draft.edgeOrderIndexCopied = true;
    }
    ensureNodesById(draft).delete(patch.nodeId);
    if (previousIndex >= 0) {
      removeOrderedId(ensureNodeOrder(draft), ensureNodeOrderIndex(draft), patch.nodeId);
    }
    ensureIncomingIndex(draft).delete(patch.nodeId);
    ensureOutgoingIndex(draft).delete(patch.nodeId);
    ensureApiCounts(draft).delete(patch.nodeId);
    return {
      forward: [
        ...incidentEdges.map(({ edge }) => createEdgeRemovePatch(edge.id)),
        createNodeRemovePatch(patch.nodeId),
      ],
      inverse: [
        createNodeUpsertPatch(cloneWireValue(previous), previousIndex),
        ...incidentEdges.map(({ edge, index }) => createEdgeUpsertPatch(edge, index)),
      ],
    };
  }

  if (patch.kind === 'feature' && patch.action === 'upsert') {
    const surface = draft.nodesById.get(patch.surfaceId);
    if (surface?.kind !== 'surface') {
      throw new Error(`Cannot upsert feature on missing surface: ${patch.surfaceId}`);
    }
    const nextFeature = cloneWireValue(patch.feature);
    const previousIndex = surface.features.findIndex((feature) => feature.id === nextFeature.id);
    const previous = previousIndex >= 0 ? surface.features[previousIndex] : undefined;
    const requestedIndex =
      patch.index === undefined
        ? previousIndex >= 0
          ? previousIndex
          : surface.features.length
        : normalizeFinalIndex(
            patch.index,
            previousIndex >= 0 ? surface.features.length - 1 : surface.features.length,
          );
    if (previous && wireValuesEqual(previous, nextFeature) && previousIndex === requestedIndex) {
      return { forward: [], inverse: [] };
    }
    const features = surface.features.slice();
    if (previousIndex >= 0) features.splice(previousIndex, 1);
    const finalIndex = normalizeFinalIndex(requestedIndex, features.length);
    features.splice(finalIndex, 0, nextFeature);
    const nextSurface = { ...surface, features };
    ensureNodesById(draft).set(surface.id, nextSurface);
    if (implementationResourceCount(surface) !== implementationResourceCount(nextSurface)) {
      ensureApiCounts(draft).set(surface.id, implementationResourceCount(nextSurface));
    }
    return {
      forward: [createFeatureUpsertPatch(surface.id, cloneWireValue(nextFeature), finalIndex)],
      inverse: previous
        ? [createFeatureUpsertPatch(surface.id, cloneWireValue(previous), previousIndex)]
        : [createFeatureRemovePatch(surface.id, nextFeature.id)],
    };
  }

  if (patch.kind === 'feature' && patch.action === 'remove') {
    const surface = draft.nodesById.get(patch.surfaceId);
    if (surface?.kind !== 'surface') return { forward: [], inverse: [] };
    const previousIndex = surface.features.findIndex((feature) => feature.id === patch.featureId);
    if (previousIndex < 0) return { forward: [], inverse: [] };
    const previous = surface.features[previousIndex]!;
    const features = surface.features.slice();
    features.splice(previousIndex, 1);
    const nextSurface = { ...surface, features };
    ensureNodesById(draft).set(surface.id, nextSurface);
    if (implementationResourceCount(surface) !== implementationResourceCount(nextSurface)) {
      ensureApiCounts(draft).set(surface.id, implementationResourceCount(nextSurface));
    }
    const incidentEdges = (draft.outgoingEdgeIdsByNodeId.get(surface.id) ?? [])
      .map((edgeId) => ({
        edgeId,
        edge: draft.edgesById.get(edgeId),
        index: draft.edgeOrderIndexById.get(edgeId),
      }))
      .filter(
        (item) => item.edge?.source === surface.id && item.edge.sourceFeatureId === patch.featureId,
      );
    const removedEdges: AppliedOperation[] = [];
    for (const item of incidentEdges) removedEdges.push(applyEdgeRemove(draft, item.edgeId));
    return {
      forward: [
        ...removedEdges.flatMap((operation) => operation.forward),
        createFeatureRemovePatch(surface.id, patch.featureId),
      ],
      inverse: [
        createFeatureUpsertPatch(surface.id, cloneWireValue(previous), previousIndex),
        ...removedEdges.flatMap((operation) => operation.inverse),
      ],
    };
  }

  if (patch.kind === 'menu-item' && patch.action === 'upsert') {
    const menu = draft.nodesById.get(patch.menuId);
    if (menu?.kind !== 'menu') {
      throw new Error(`Cannot upsert menu item on missing menu tree: ${patch.menuId}`);
    }
    const nextItem = cloneWireValue(patch.item);
    if (nextItem.parentItemId === nextItem.id) {
      throw new Error(`Menu item ${nextItem.id} cannot be its own parent`);
    }
    if (nextItem.parentItemId && !menu.items.some((item) => item.id === nextItem.parentItemId)) {
      throw new Error(
        `Menu item ${nextItem.id} references missing parent ${nextItem.parentItemId}`,
      );
    }
    if (nextItem.parentItemId) {
      const parentById = new Map(menu.items.map((item) => [item.id, item.parentItemId]));
      parentById.set(nextItem.id, nextItem.parentItemId);
      const visited = new Set([nextItem.id]);
      let cursor: string | undefined = nextItem.parentItemId;
      while (cursor) {
        if (visited.has(cursor)) throw new Error(`Menu item ${nextItem.id} creates a cycle`);
        visited.add(cursor);
        cursor = parentById.get(cursor);
      }
    }
    const previousIndex = menu.items.findIndex((item) => item.id === nextItem.id);
    const previous = previousIndex >= 0 ? menu.items[previousIndex] : undefined;
    const requestedIndex =
      patch.index === undefined
        ? previousIndex >= 0
          ? previousIndex
          : menu.items.length
        : normalizeFinalIndex(
            patch.index,
            previousIndex >= 0 ? menu.items.length - 1 : menu.items.length,
          );
    if (previous && wireValuesEqual(previous, nextItem) && previousIndex === requestedIndex) {
      return { forward: [], inverse: [] };
    }
    const items = menu.items.slice();
    if (previousIndex >= 0) items.splice(previousIndex, 1);
    const finalIndex = normalizeFinalIndex(requestedIndex, items.length);
    items.splice(finalIndex, 0, nextItem);
    ensureNodesById(draft).set(menu.id, { ...menu, items });
    return {
      forward: [createMenuItemUpsertPatch(menu.id, cloneWireValue(nextItem), finalIndex)],
      inverse: previous
        ? [createMenuItemUpsertPatch(menu.id, cloneWireValue(previous), previousIndex)]
        : [createMenuItemRemovePatch(menu.id, nextItem.id)],
    };
  }

  if (patch.kind === 'menu-item' && patch.action === 'remove') {
    const menu = draft.nodesById.get(patch.menuId);
    if (menu?.kind !== 'menu') return { forward: [], inverse: [] };
    const previousIndex = menu.items.findIndex((item) => item.id === patch.itemId);
    if (previousIndex < 0) return { forward: [], inverse: [] };
    const previous = menu.items[previousIndex]!;
    const reparents = menu.items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.parentItemId === previous.id);
    const items = menu.items
      .filter((item) => item.id !== previous.id)
      .map((item) => {
        if (item.parentItemId !== previous.id) return item;
        const next = { ...item };
        if (previous.parentItemId) next.parentItemId = previous.parentItemId;
        else delete next.parentItemId;
        return next;
      });
    ensureNodesById(draft).set(menu.id, { ...menu, items });
    const incidentEdges = (draft.outgoingEdgeIdsByNodeId.get(menu.id) ?? [])
      .map((edgeId) => ({ edgeId, edge: draft.edgesById.get(edgeId) }))
      .filter((item) => item.edge?.sourceMenuItemId === previous.id);
    const removedEdges = incidentEdges.map((item) => applyEdgeRemove(draft, item.edgeId));
    return {
      forward: [
        ...reparents.map(({ item, index }) =>
          createMenuItemUpsertPatch(
            menu.id,
            (() => {
              const next = cloneWireValue(item);
              if (previous.parentItemId) next.parentItemId = previous.parentItemId;
              else delete next.parentItemId;
              return next;
            })(),
            index > previousIndex ? index - 1 : index,
          ),
        ),
        ...removedEdges.flatMap((operation) => operation.forward),
        createMenuItemRemovePatch(menu.id, previous.id),
      ],
      inverse: [
        createMenuItemUpsertPatch(menu.id, cloneWireValue(previous), previousIndex),
        ...reparents.map(({ item, index }) =>
          createMenuItemUpsertPatch(menu.id, cloneWireValue(item), index),
        ),
        ...removedEdges.flatMap((operation) => operation.inverse),
      ],
    };
  }

  if (patch.kind === 'edge' && patch.action === 'upsert') {
    const next = cloneWireValue(patch.edge);
    if (!draft.nodesById.has(next.source) || !draft.nodesById.has(next.target)) {
      throw new Error(
        `Cannot upsert edge ${next.id}: missing endpoint ${next.source} -> ${next.target}`,
      );
    }
    const previous = draft.edgesById.get(next.id);
    const previousIndex = draft.edgeOrderIndexById.get(next.id) ?? -1;
    const requestedFinalIndex =
      patch.index === undefined
        ? previousIndex >= 0
          ? previousIndex
          : draft.edgeOrder.length
        : normalizeFinalIndex(
            patch.index,
            previousIndex >= 0 ? draft.edgeOrder.length - 1 : draft.edgeOrder.length,
          );
    if (previous && wireValuesEqual(previous, next) && previousIndex === requestedFinalIndex) {
      return { forward: [], inverse: [] };
    }
    const previousWasApiCall = previous ? isApiCallEdge(draft, previous) : false;
    const nextIsApiCall = isApiCallEdge(draft, next);
    if (!previous || !wireValuesEqual(previous, next)) {
      ensureEdgesById(draft).set(next.id, next);
    }
    let finalIndex = previousIndex;
    const orderChanged = !previous || previousIndex !== requestedFinalIndex;
    if (orderChanged) {
      finalIndex = moveId(
        ensureEdgeOrder(draft),
        ensureEdgeOrderIndex(draft),
        next.id,
        patch.index,
      );
    }

    if (previous && (orderChanged || previous.source !== next.source)) {
      removeEdgeIdFromBucket(draft, 'outgoing', previous.source, next.id);
    }
    if (!previous || orderChanged || previous.source !== next.source) {
      insertEdgeIdIntoBucket(draft, 'outgoing', next.source, next.id);
    }
    if (previous && (orderChanged || previous.target !== next.target)) {
      removeEdgeIdFromBucket(draft, 'incoming', previous.target, next.id);
    }
    if (!previous || orderChanged || previous.target !== next.target) {
      insertEdgeIdIntoBucket(draft, 'incoming', next.target, next.id);
    }

    if (previousWasApiCall && (!nextIsApiCall || previous?.source !== next.source)) {
      adjustApiCount(draft, previous!.source, -1);
    }
    if (nextIsApiCall && (!previousWasApiCall || previous?.source !== next.source)) {
      adjustApiCount(draft, next.source, 1);
    }
    return {
      forward: [createEdgeUpsertPatch(cloneWireValue(next), finalIndex)],
      inverse: previous
        ? [createEdgeUpsertPatch(cloneWireValue(previous), previousIndex)]
        : [createEdgeRemovePatch(next.id)],
    };
  }

  if (patch.kind === 'edge' && patch.action === 'remove') {
    return applyEdgeRemove(draft, patch.edgeId);
  }

  if (patch.kind === 'position') {
    const previousNode = draft.nodesById.get(patch.nodeId);
    if (!previousNode) throw new Error(`Cannot position missing node: ${patch.nodeId}`);
    if (wireValuesEqual(previousNode.position, patch.position)) {
      return { forward: [], inverse: [] };
    }
    const nextPosition = cloneWireValue(patch.position);
    ensureNodesById(draft).set(patch.nodeId, { ...previousNode, position: nextPosition });
    return {
      forward: [createNodePositionPatch(patch.nodeId, cloneWireValue(nextPosition))],
      inverse: [createNodePositionPatch(patch.nodeId, cloneWireValue(previousNode.position))],
    };
  }

  const inputChanges = patch.changes as Record<string, unknown>;
  const graphMeta = draft.graphMeta as unknown as Record<string, unknown>;
  const forwardChanges: Record<string, unknown> = {};
  const inverseChanges: Record<string, unknown> = {};
  for (const key of Object.keys(inputChanges)) {
    if (!GRAPH_META_KEYS.has(key as keyof ApplicationMapGraphMeta)) {
      throw new Error(`Unknown Application Map graph metadata key: ${key}`);
    }
    const nextValue = cloneWireValue(inputChanges[key]);
    const previousValue = graphMeta[key];
    if (wireValuesEqual(previousValue, nextValue)) continue;
    forwardChanges[key] = nextValue;
    inverseChanges[key] = cloneWireValue(previousValue);
  }
  if (Object.keys(forwardChanges).length === 0) return { forward: [], inverse: [] };
  draft.graphMeta = {
    ...draft.graphMeta,
    ...forwardChanges,
  } as ApplicationMapGraphMeta;
  if (Object.hasOwn(forwardChanges, 'diagnostics')) {
    const indexes = buildDiagnosticIndexes(draft.graphMeta.diagnostics);
    draft.diagnosticsById = indexes.diagnosticsById;
    draft.diagnosticsByNodeId = indexes.diagnosticsByNodeId;
    draft.diagnosticsBySourceKey = indexes.diagnosticsBySourceKey;
    draft.unscopedDiagnostics = indexes.unscopedDiagnostics;
  }
  return {
    forward: [createGraphMetaPatch(forwardChanges as Partial<ApplicationMapGraphMeta>)],
    inverse: [createGraphMetaPatch(inverseChanges as Partial<ApplicationMapGraphMeta>)],
  };
}

function finishRuntimeDraft(
  previous: ApplicationMapRuntime,
  draft: ApplicationMapRuntimeDraft,
): ApplicationMapRuntime {
  const mutationVersion = previous.mutationVersion + 1;
  const order =
    draft.nodeOrder === previous.nodeOrder && draft.edgeOrder === previous.edgeOrder
      ? previous.order
      : { nodeIds: draft.nodeOrder, edgeIds: draft.edgeOrder };
  return {
    graphMeta: draft.graphMeta,
    nodesById: draft.nodesById,
    edgesById: draft.edgesById,
    order,
    nodeOrder: draft.nodeOrder,
    edgeOrder: draft.edgeOrder,
    nodeOrderIndexById: draft.nodeOrderIndexById,
    edgeOrderIndexById: draft.edgeOrderIndexById,
    incomingEdgeIdsByNodeId: draft.incomingEdgeIdsByNodeId,
    outgoingEdgeIdsByNodeId: draft.outgoingEdgeIdsByNodeId,
    apiCallCountByNodeId: draft.apiCallCountByNodeId,
    diagnosticsById: draft.diagnosticsById,
    diagnosticsByNodeId: draft.diagnosticsByNodeId,
    diagnosticsBySourceKey: draft.diagnosticsBySourceKey,
    unscopedDiagnostics: draft.unscopedDiagnostics,
    mutationVersion,
    savedVersion: previous.savedVersion,
    dirty: mutationVersion !== previous.savedVersion,
  };
}

/**
 * Atomically applies a patch batch and derives normalized forward/inverse patches for history.
 * Node removal expands to incident edge removals so every resulting runtime remains valid.
 */
export function applyApplicationMapPatchBatch(
  runtime: ApplicationMapRuntime,
  batch: ApplicationMapPatchBatch,
): ApplicationMapPatchApplyResult {
  const draft = createRuntimeDraft(runtime);
  const forward: ApplicationMapPatch[] = [];
  const inverseOperations: ApplicationMapPatch[][] = [];

  for (const patch of batch.patches) {
    const applied = applyPatch(draft, patch);
    if (applied.forward.length === 0) continue;
    forward.push(...applied.forward);
    inverseOperations.push(applied.inverse);
  }

  if (forward.length === 0) return { runtime, changed: false };
  if (runtime.mutationVersion === Number.MAX_SAFE_INTEGER) {
    throw new RangeError('mutationVersion cannot be incremented beyond Number.MAX_SAFE_INTEGER');
  }
  const nextRuntime = finishRuntimeDraft(runtime, draft);
  const inverse: ApplicationMapPatch[] = [];
  for (let index = inverseOperations.length - 1; index >= 0; index -= 1) {
    for (const patch of inverseOperations[index]!) inverse.push(patch);
  }
  const forwardBatch = createApplicationMapPatchBatch(forward, batch.label);
  const inverseBatch = createApplicationMapPatchBatch(inverse, batch.label);
  return {
    runtime: nextRuntime,
    changed: true,
    change: { forward: forwardBatch, inverse: inverseBatch },
  };
}
