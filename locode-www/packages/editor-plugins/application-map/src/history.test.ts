import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapGraph,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import {
  DEFAULT_APPLICATION_MAP_HISTORY_MAX_BYTES,
  DEFAULT_APPLICATION_MAP_HISTORY_MAX_ENTRIES,
  ApplicationMapPatchHistory,
  prepareApplicationMapHistoryEntry,
} from './history';
import {
  applicationMapGraphToRuntime,
  applicationMapRuntimeToGraph,
  applyApplicationMapPatchBatch,
  createApplicationMapPatchBatch,
  createGraphMetaPatch,
  createNodePositionPatch,
  createNodeUpsertPatch,
} from './runtime';

function node(id: string): ApplicationMapNode {
  return {
    id,
    kind: 'page',
    title: id,
    position: { x: 0, y: 0 },
    spec: createEmptyApplicationMapNodeSpec(),
    syncStatus: 'planned',
  };
}

function graph(): ApplicationMapGraph {
  const value = createEmptyApplicationMapGraph('app-1');
  value.nodes = [node('page')];
  return value;
}

describe('Application Map patch history', () => {
  it('stores inverse/forward patches and undoes/redoes without graph snapshots', () => {
    const original = graph();
    const history = new ApplicationMapPatchHistory();
    const initial = applicationMapGraphToRuntime(original);
    const committed = history.commit(
      initial,
      createApplicationMapPatchBatch(
        [
          createNodePositionPatch('page', { x: 120, y: 80 }),
          createGraphMetaPatch({ showApiNodes: true }),
        ],
        'move page',
      ),
    );

    expect(committed.historyRecorded).toBe(true);
    expect(history.snapshot()).toMatchObject({ canUndo: true, canRedo: false, undoCount: 1 });
    expect(committed.change?.inverse.patches).toHaveLength(2);

    const undone = history.undo(committed.runtime)!;
    expect(undone.direction).toBe('undo');
    expect(applicationMapRuntimeToGraph(undone.runtime)).toEqual(original);
    expect(undone.runtime.mutationVersion).toBe(2);
    expect(history.snapshot()).toMatchObject({ canUndo: false, canRedo: true, redoCount: 1 });

    const redone = history.redo(undone.runtime)!;
    expect(redone.direction).toBe('redo');
    expect(applicationMapRuntimeToGraph(redone.runtime)).toEqual(
      applicationMapRuntimeToGraph(committed.runtime),
    );
    expect(redone.runtime.mutationVersion).toBe(3);
    expect(history.snapshot()).toMatchObject({ canUndo: true, canRedo: false });
  });

  it('clears redo when a new mutation is committed after undo', () => {
    const history = new ApplicationMapPatchHistory();
    const initial = applicationMapGraphToRuntime(graph());
    const first = history.commit(
      initial,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 1, y: 1 })]),
    );
    const undone = history.undo(first.runtime)!;
    expect(history.canRedo).toBe(true);

    history.commit(
      undone.runtime,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 2, y: 2 })]),
    );
    expect(history.snapshot()).toMatchObject({ undoCount: 1, redoCount: 0, canRedo: false });
  });

  it('evicts the oldest commands by entry count', () => {
    const history = new ApplicationMapPatchHistory({ maxEntries: 2 });
    let runtime = applicationMapGraphToRuntime(graph());
    for (let index = 1; index <= 3; index += 1) {
      runtime = history.commit(
        runtime,
        createApplicationMapPatchBatch([createNodePositionPatch('page', { x: index, y: index })]),
      ).runtime;
    }

    expect(history.snapshot()).toMatchObject({ undoCount: 2, redoCount: 0 });
    runtime = history.undo(runtime)!.runtime;
    runtime = history.undo(runtime)!.runtime;
    expect(runtime.nodesById.get('page')?.position).toEqual({ x: 1, y: 1 });
    expect(history.undo(runtime)).toBeUndefined();
  });

  it('never retains more than the byte budget and clears unsafe older history for an oversized edit', () => {
    const probe = new ApplicationMapPatchHistory();
    const initial = applicationMapGraphToRuntime(graph());
    probe.commit(
      initial,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 1, y: 1 })]),
    );
    const oneEntryBytes = probe.retainedBytes;
    expect(oneEntryBytes).toBeGreaterThan(0);

    const history = new ApplicationMapPatchHistory({ maxBytes: oneEntryBytes });
    const first = history.commit(
      initial,
      createApplicationMapPatchBatch([createNodePositionPatch('page', { x: 1, y: 1 })]),
    );
    expect(first.historyRecorded).toBe(true);
    const oversized = history.commit(
      first.runtime,
      createApplicationMapPatchBatch([
        createNodeUpsertPatch({ ...node('large'), title: 'x'.repeat(oneEntryBytes * 2) }),
      ]),
    );
    expect(oversized.changed).toBe(true);
    expect(oversized.historyRecorded).toBe(false);
    expect(history.snapshot()).toMatchObject({ undoCount: 0, redoCount: 0, retainedBytes: 0 });
  });

  it('uses the product history defaults', () => {
    const history = new ApplicationMapPatchHistory();
    expect(history.snapshot()).toMatchObject({
      maxEntries: DEFAULT_APPLICATION_MAP_HISTORY_MAX_ENTRIES,
      maxBytes: DEFAULT_APPLICATION_MAP_HISTORY_MAX_BYTES,
    });
    expect(DEFAULT_APPLICATION_MAP_HISTORY_MAX_ENTRIES).toBe(100);
    expect(DEFAULT_APPLICATION_MAP_HISTORY_MAX_BYTES).toBe(32 * 1024 * 1024);
  });

  it('100 次位置编辑的历史按 patch 增长，不保留整图副本', () => {
    const largeGraph = createEmptyApplicationMapGraph('history-patch-growth');
    largeGraph.nodes = Array.from({ length: 1_000 }, (_, index) => node(`page-${index}`));
    const oneWireGraphBytes = new TextEncoder().encode(JSON.stringify(largeGraph)).byteLength;
    const history = new ApplicationMapPatchHistory();
    let runtime = applicationMapGraphToRuntime(largeGraph);

    for (let index = 1; index <= 100; index += 1) {
      runtime = history.commit(
        runtime,
        createApplicationMapPatchBatch([
          createNodePositionPatch('page-0', { x: index * 10, y: index * 5 }),
        ]),
      ).runtime;
    }

    expect(history.snapshot()).toMatchObject({ undoCount: 100, redoCount: 0 });
    expect(history.retainedBytes).toBeLessThan(oneWireGraphBytes);
    expect(runtime.mutationVersion).toBe(100);
  });

  it('分块准备的历史条目保持精确 UTF-8 字节数且只记录一次', async () => {
    const initial = applicationMapGraphToRuntime(graph());
    const change = applyApplicationMapPatchBatch(
      initial,
      createApplicationMapPatchBatch(
        [
          createNodePositionPatch('page', { x: 12, y: 34 }),
          createGraphMetaPatch({ name: '中文地图' }),
        ],
        '自动布局',
      ),
    ).change!;
    let yields = 0;
    const entry = await prepareApplicationMapHistoryEntry(change, {
      chunkSize: 1,
      yieldControl: async () => {
        yields += 1;
      },
    });
    expect(entry.byteSize).toBe(new TextEncoder().encode(JSON.stringify(change)).byteLength);
    expect(yields).toBe(4);

    const history = new ApplicationMapPatchHistory();
    expect(history.recordPrepared(entry)).toBe(true);
    expect(history.snapshot()).toMatchObject({ undoCount: 1, redoCount: 0 });
  });
});
