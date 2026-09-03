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
import { diffApplicationMapCompactGraphs } from './compact-diff';
import {
  createApplicationMapLayoutTopology,
  type ApplicationMapLayoutResult,
  type ApplicationMapLayoutTopology,
} from './layout-protocol';
import type {
  ApplicationMapDiffWorkerRequest,
  ApplicationMapDiffWorkerResponse,
  ApplicationMapCompactGraph,
  ApplicationMapLayoutWorkerRequest,
  ApplicationMapLayoutWorkerResponse,
  ApplicationMapWorkerResponse,
} from './application-map-worker-types';
import type { ApplicationMapRuntime } from './runtime';

let nextWorkerRequestId = 1;

export async function layoutApplicationMapGraphAsync(
  graph: ApplicationMapGraph,
  direction: 'horizontal' | 'vertical' = graph.layoutDirection,
  signal?: AbortSignal,
): Promise<ApplicationMapGraph> {
  const result = await calculateApplicationMapLayoutAsync(graph, direction, signal);
  throwIfAborted(signal);
  const positionById = new Map(result.positions.map((position) => [position.id, position]));
  const nodes = new Array(graph.nodes.length) as ApplicationMapGraph['nodes'];
  for (let index = 0; index < graph.nodes.length; index += 1) {
    const node = graph.nodes[index]!;
    const position = positionById.get(node.id);
    nodes[index] = position ? { ...node, position: { x: position.x, y: position.y } } : node;
    if (graph.nodes.length > 5_000 && index > 0 && index % 2_000 === 0) {
      await yieldToMainThread();
      throwIfAborted(signal);
    }
  }
  return { ...graph, layoutDirection: result.direction, nodes };
}

/**
 * Position-only layout result used by the Application Map runtime. Keeping
 * this separate from the graph-compatible wrapper avoids constructing 30k
 * cloned node records on the main thread before a large layout is committed.
 */
export async function calculateApplicationMapLayoutAsync(
  graph: ApplicationMapGraph,
  direction: 'horizontal' | 'vertical' = graph.layoutDirection,
  signal?: AbortSignal,
): Promise<ApplicationMapLayoutResult> {
  return calculateApplicationMapTopologyAsync(
    createApplicationMapLayoutTopology(graph),
    direction,
    signal,
  );
}

export async function calculateApplicationMapTopologyAsync(
  topology: ApplicationMapLayoutTopology,
  direction: 'horizontal' | 'vertical',
  signal?: AbortSignal,
): Promise<ApplicationMapLayoutResult> {
  const id = nextWorkerRequestId++;
  return runWorkerRequest<
    ApplicationMapLayoutWorkerRequest,
    ApplicationMapLayoutWorkerResponse,
    ApplicationMapLayoutResult
  >(
    createApplicationMapLayoutWorker,
    { id, topology, direction },
    async () => {
      const { calculateApplicationMapTopologyLayout } = await import('./layout');
      return calculateApplicationMapTopologyLayout(topology, direction);
    },
    signal,
  );
}

export async function diffApplicationMapGraphsAsync(
  before: ApplicationMapGraph,
  after: ApplicationMapGraph,
  signal?: AbortSignal,
): Promise<ApplicationMapGraphDiff> {
  const compact = await prepareApplicationMapGraphDiffInputAsync(before, after, { signal });
  return diffApplicationMapCompactGraphsAsync(compact.before, compact.after, signal);
}

/**
 * Computes the initial baseline diff without materializing the normalized runtime as a v1 graph.
 * Only ids and fingerprints cross the Worker boundary.
 */
export async function diffApplicationMapRuntimeAgainstGraphAsync(
  before: ApplicationMapGraph,
  after: ApplicationMapRuntime,
  signal?: AbortSignal,
): Promise<ApplicationMapGraphDiff> {
  const compact = await prepareApplicationMapRuntimeDiffInputAsync(before, after, { signal });
  return diffApplicationMapCompactGraphsAsync(compact.before, compact.after, signal);
}

export interface ApplicationMapCompactDiffInput {
  before: ApplicationMapCompactGraph;
  after: ApplicationMapCompactGraph;
}

/** Testable preparation boundary for the initial baseline calculation. */
export async function prepareApplicationMapRuntimeDiffInputAsync(
  before: ApplicationMapGraph,
  after: ApplicationMapRuntime,
  options: ApplicationMapAsyncWorkOptions = {},
): Promise<ApplicationMapCompactDiffInput> {
  const beforeCompact = await compactGraphAsync(before, options);
  const afterCompact = await compactRuntimeAsync(after, options);
  throwIfApplicationMapWorkAborted(options.signal);
  return { before: beforeCompact, after: afterCompact };
}

async function prepareApplicationMapGraphDiffInputAsync(
  before: ApplicationMapGraph,
  after: ApplicationMapGraph,
  options: ApplicationMapAsyncWorkOptions,
): Promise<ApplicationMapCompactDiffInput> {
  const beforeCompact = await compactGraphAsync(before, options);
  const afterCompact = await compactGraphAsync(after, options);
  throwIfApplicationMapWorkAborted(options.signal);
  return { before: beforeCompact, after: afterCompact };
}

function diffApplicationMapCompactGraphsAsync(
  before: ApplicationMapCompactGraph,
  after: ApplicationMapCompactGraph,
  signal?: AbortSignal,
): Promise<ApplicationMapGraphDiff> {
  const id = nextWorkerRequestId++;
  return runWorkerRequest<
    ApplicationMapDiffWorkerRequest,
    ApplicationMapDiffWorkerResponse,
    ApplicationMapGraphDiff
  >(
    createApplicationMapDiffWorker,
    { id, before, after },
    () => diffApplicationMapCompactGraphs(before, after),
    signal,
  );
}

async function compactGraphAsync(
  graph: ApplicationMapGraph,
  options: ApplicationMapAsyncWorkOptions,
): Promise<ApplicationMapCompactGraph> {
  const nodes = await compactOrderedRecordsAsync(
    graph.nodes,
    options,
    applicationMapNodeWithoutNestedItems,
  );
  const features = await compactFeaturesAsync(graph.nodes, options);
  const menuItems = await compactMenuItemsAsync(graph.nodes, options);
  const edges = await compactOrderedRecordsAsync(graph.edges, options);
  const resources = await compactOrderedRecordsAsync(graph.implementationResources, options);
  return {
    nodeIds: nodes.ids,
    nodeFingerprints: nodes.fingerprints,
    featureIds: features.ids,
    featureFingerprints: features.fingerprints,
    menuItemIds: menuItems.ids,
    menuItemFingerprints: menuItems.fingerprints,
    edgeIds: edges.ids,
    edgeFingerprints: edges.fingerprints,
    resourceIds: resources.ids,
    resourceFingerprints: resources.fingerprints,
  };
}

async function compactRuntimeAsync(
  runtime: ApplicationMapRuntime,
  options: ApplicationMapAsyncWorkOptions,
): Promise<ApplicationMapCompactGraph> {
  const runtimeNodes = runtime.nodeOrder
    .map((id) => runtime.nodesById.get(id))
    .filter((node): node is NonNullable<typeof node> => Boolean(node));
  const nodes = await compactOrderedRecordsAsync(
    runtimeNodes,
    options,
    applicationMapNodeWithoutNestedItems,
  );
  const features = await compactFeaturesAsync(runtimeNodes, options);
  const menuItems = await compactMenuItemsAsync(runtimeNodes, options);
  const edges = await compactRuntimeRecordsAsync(runtime.edgeOrder, runtime.edgesById, options);
  const resources = await compactOrderedRecordsAsync(
    runtime.graphMeta.implementationResources,
    options,
  );
  return {
    nodeIds: nodes.ids,
    nodeFingerprints: nodes.fingerprints,
    featureIds: features.ids,
    featureFingerprints: features.fingerprints,
    menuItemIds: menuItems.ids,
    menuItemFingerprints: menuItems.fingerprints,
    edgeIds: edges.ids,
    edgeFingerprints: edges.fingerprints,
    resourceIds: resources.ids,
    resourceFingerprints: resources.fingerprints,
  };
}

async function compactOrderedRecordsAsync<T extends { id: string }>(
  records: readonly T[],
  options: ApplicationMapAsyncWorkOptions,
  fingerprintValue: (record: T, index: number) => unknown = (record) => record,
): Promise<{ ids: string[]; fingerprints: string[] }> {
  const ids = new Array<string>(records.length);
  const fingerprints = new Array<string>(records.length);
  const chunkSize = applicationMapWorkChunkSize(options);
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    ids[index] = record.id;
    fingerprints[index] = fingerprintApplicationMapValue(fingerprintValue(record, index));
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return { ids, fingerprints };
}

function applicationMapNodeWithoutNestedItems(node: ApplicationMapGraph['nodes'][number]): unknown {
  if (node.kind === 'surface') {
    const rest = { ...node } as unknown as Record<string, unknown>;
    delete rest.features;
    return rest;
  }
  if (node.kind === 'menu') {
    const rest = { ...node } as unknown as Record<string, unknown>;
    delete rest.items;
    return rest;
  }
  return node;
}

async function compactFeaturesAsync(
  nodes: readonly ApplicationMapGraph['nodes'][number][],
  options: ApplicationMapAsyncWorkOptions,
): Promise<{ ids: string[]; fingerprints: string[] }> {
  const ids: string[] = [];
  const fingerprints: string[] = [];
  const chunkSize = applicationMapWorkChunkSize(options);
  let completed = 0;
  for (const node of nodes) {
    if (node.kind !== 'surface') continue;
    for (const [index, feature] of node.features.entries()) {
      ids.push(feature.id);
      fingerprints.push(fingerprintApplicationMapValue({ feature, surfaceId: node.id, index }));
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return { ids, fingerprints };
}

async function compactMenuItemsAsync(
  nodes: readonly ApplicationMapGraph['nodes'][number][],
  options: ApplicationMapAsyncWorkOptions,
): Promise<{ ids: string[]; fingerprints: string[] }> {
  const ids: string[] = [];
  const fingerprints: string[] = [];
  const chunkSize = applicationMapWorkChunkSize(options);
  let completed = 0;
  for (const node of nodes) {
    if (node.kind !== 'menu') continue;
    for (const [index, item] of node.items.entries()) {
      ids.push(item.id);
      fingerprints.push(fingerprintApplicationMapValue({ item, menuId: node.id, index }));
      completed += 1;
      if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
    }
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return { ids, fingerprints };
}

async function compactRuntimeRecordsAsync<T extends { id: string }>(
  order: readonly string[],
  recordsById: ReadonlyMap<string, T>,
  options: ApplicationMapAsyncWorkOptions,
): Promise<{ ids: string[]; fingerprints: string[] }> {
  const ids = new Array<string>(order.length);
  const fingerprints = new Array<string>(order.length);
  const chunkSize = applicationMapWorkChunkSize(options);
  for (let index = 0; index < order.length; index += 1) {
    const id = order[index]!;
    const record = recordsById.get(id);
    if (!record) throw new Error(`Application Map order references missing record: ${id}`);
    ids[index] = id;
    fingerprints[index] = fingerprintApplicationMapValue(record);
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return { ids, fingerprints };
}

async function runWorkerRequest<
  TRequest extends { id: number },
  TResponse extends ApplicationMapWorkerResponse<TResult>,
  TResult,
>(
  createWorker: () => Worker,
  request: TRequest,
  fallback: () => TResult | Promise<TResult>,
  signal?: AbortSignal,
): Promise<TResult> {
  throwIfAborted(signal);
  if (typeof Worker === 'undefined') {
    await Promise.resolve();
    throwIfAborted(signal);
    return fallback();
  }

  let worker: Worker;
  try {
    worker = createWorker();
  } catch {
    throwIfAborted(signal);
    return fallback();
  }

  return new Promise<TResult>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener('abort', handleAbort);
      worker.terminate();
    };
    const settle = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const handleAbort = () => settle(() => reject(createAbortError()));
    signal?.addEventListener('abort', handleAbort, { once: true });
    if (signal?.aborted) {
      handleAbort();
      return;
    }
    worker.onerror = (event) => {
      settle(() => reject(new Error(event.message || 'Application Map worker failed')));
    };
    worker.onmessageerror = () => {
      settle(() => reject(new Error('Application Map worker returned an unreadable response')));
    };
    worker.onmessage = (event: MessageEvent<TResponse>) => {
      const response = event.data;
      if (response.id !== request.id) return;
      if (!response.ok) {
        settle(() => reject(new Error(response.error)));
        return;
      }
      settle(() => resolve(response.result));
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      settle(() => reject(error instanceof Error ? error : new Error(String(error))));
    }
  });
}

// Keep the `new Worker(new URL(...))` expressions static and colocated. Vite
// only recognizes that syntax at build time; passing a URL through the generic
// request helper would leave a TypeScript worker URL in the production bundle.
function createApplicationMapLayoutWorker(): Worker {
  return new Worker(new URL('./application-map-layout.worker.ts', import.meta.url), {
    type: 'module',
    name: 'application-map-layout',
  });
}

function createApplicationMapDiffWorker(): Worker {
  return new Worker(new URL('./application-map-diff.worker.ts', import.meta.url), {
    type: 'module',
    name: 'application-map-diff',
  });
}

async function yieldToMainThread(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) {
    await scheduler.yield();
    return;
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError();
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') return new DOMException('Aborted', 'AbortError');
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}
