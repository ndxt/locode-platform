import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
  type ApplicationMapEdge,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import {
  diffApplicationMapRuntimeAgainstGraphAsync,
  prepareApplicationMapRuntimeDiffInputAsync,
} from './application-map-compute';
import type { ApplicationMapDiffWorkerRequest } from './application-map-worker-types';
import { diffApplicationMapCompactGraphs } from './compact-diff';
import { applicationMapGraphToRuntime } from './runtime';

function node(id: string, x = 0): ApplicationMapNode {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: `页面 ${id}`,
    position: { x, y: 0 },
    descriptionMarkdown: '',
    features: [],
    syncStatus: 'planned',
  };
}

function edge(id: string, source: string, target: string, label?: string): ApplicationMapEdge {
  return { id, source, target, relation: 'navigates', origin: 'manual', label };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Application Map compact baseline diff', () => {
  it('协作式构造仅包含 id 与指纹的载荷，不物化 runtime 富图', async () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    baseline.nodes = [node('a'), node('b')];
    baseline.edges = [edge('a-b', 'a', 'b')];
    const runtime = applicationMapGraphToRuntime({
      ...baseline,
      nodes: [node('a', 120), node('c')],
      edges: [edge('a-c', 'a', 'c')],
    });
    let yields = 0;

    const payload = await prepareApplicationMapRuntimeDiffInputAsync(baseline, runtime, {
      chunkSize: 1,
      yieldControl: async () => {
        yields += 1;
      },
    });

    expect(yields).toBe(6);
    expect(Object.keys(payload.before).sort()).toEqual([
      'edgeFingerprints',
      'edgeIds',
      'featureFingerprints',
      'featureIds',
      'menuItemFingerprints',
      'menuItemIds',
      'nodeFingerprints',
      'nodeIds',
      'resourceFingerprints',
      'resourceIds',
    ]);
    expect(payload.before.nodeIds).toEqual(['a', 'b']);
    expect(payload.after.nodeIds).toEqual(['a', 'c']);
    expect(payload.before.nodeFingerprints).toHaveLength(2);
    expect(payload.after.nodeFingerprints).toHaveLength(2);
    expect(JSON.stringify(payload)).not.toContain('"spec"');
    expect(JSON.stringify(payload)).not.toContain('"position"');
  });

  it('Worker 与无 Worker fallback 都只比较紧凑记录并保持 v2 diff 语义', async () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    baseline.nodes = [node('a'), node('b')];
    baseline.edges = [edge('a-b', 'a', 'b', '旧标签')];
    const runtime = applicationMapGraphToRuntime({
      ...baseline,
      nodes: [node('a', 120), node('c')],
      edges: [edge('a-b', 'a', 'c', '新标签')],
    });
    let posted: ApplicationMapDiffWorkerRequest | undefined;

    class CapturingWorker {
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      onmessage: ((event: MessageEvent) => void) | null = null;

      postMessage(message: ApplicationMapDiffWorkerRequest): void {
        posted = message;
        queueMicrotask(() => {
          this.onmessage?.({
            data: {
              id: message.id,
              ok: true,
              result: diffApplicationMapCompactGraphs(message.before, message.after),
            },
          } as MessageEvent);
        });
      }

      terminate(): void {}
    }

    vi.stubGlobal('Worker', CapturingWorker as unknown as typeof Worker);
    const workerResult = await diffApplicationMapRuntimeAgainstGraphAsync(baseline, runtime);
    expect(workerResult).toEqual({
      addedNodeIds: ['c'],
      removedNodeIds: ['b'],
      changedNodeIds: ['a'],
      addedEdgeIds: [],
      removedEdgeIds: [],
      changedEdgeIds: ['a-b'],
      addedFeatureIds: [],
      removedFeatureIds: [],
      changedFeatureIds: [],
      addedMenuItemIds: [],
      removedMenuItemIds: [],
      changedMenuItemIds: [],
      addedResourceIds: [],
      removedResourceIds: [],
      changedResourceIds: [],
    });
    expect(posted).toBeDefined();
    expect(Object.keys(posted!.before).sort()).toEqual([
      'edgeFingerprints',
      'edgeIds',
      'featureFingerprints',
      'featureIds',
      'menuItemFingerprints',
      'menuItemIds',
      'nodeFingerprints',
      'nodeIds',
      'resourceFingerprints',
      'resourceIds',
    ]);
    expect(JSON.stringify(posted)).not.toContain('"nodes"');
    expect(JSON.stringify(posted)).not.toContain('"edges"');
    expect(JSON.stringify(posted)).not.toContain('"spec"');

    vi.stubGlobal('Worker', undefined);
    await expect(diffApplicationMapRuntimeAgainstGraphAsync(baseline, runtime)).resolves.toEqual(
      workerResult,
    );
  });

  it('功能点排序只进入功能点差异，不重复计入界面节点差异', async () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    const surface = node('surface');
    if (surface.kind !== 'surface') throw new Error('expected surface');
    surface.features = [
      createEmptyApplicationMapFeaturePoint('feature-a'),
      createEmptyApplicationMapFeaturePoint('feature-b'),
    ];
    baseline.nodes = [surface];
    const reordered = structuredClone(baseline);
    if (reordered.nodes[0]?.kind === 'surface') reordered.nodes[0].features.reverse();

    await expect(
      diffApplicationMapRuntimeAgainstGraphAsync(baseline, applicationMapGraphToRuntime(reordered)),
    ).resolves.toMatchObject({
      changedNodeIds: [],
      changedFeatureIds: ['feature-a', 'feature-b'],
    });
  });

  it('紧凑载荷准备可在分块边界取消', async () => {
    const baseline = createEmptyApplicationMapGraph('baseline');
    baseline.nodes = Array.from({ length: 100 }, (_, index) => node(`node-${index}`));
    const runtime = applicationMapGraphToRuntime(baseline);
    const controller = new AbortController();
    let yields = 0;

    const pending = prepareApplicationMapRuntimeDiffInputAsync(baseline, runtime, {
      signal: controller.signal,
      chunkSize: 10,
      yieldControl: async () => {
        yields += 1;
        if (yields === 2) controller.abort();
      },
    });

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(yields).toBe(2);
  });
});
