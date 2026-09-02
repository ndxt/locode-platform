import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapEdge,
  type ApplicationMapGraph,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import {
  calculateApplicationMapLayoutAsync,
  layoutApplicationMapGraphAsync,
} from './application-map-compute';
import {
  APPLICATION_MAP_DAGRE_NODE_LIMIT,
  calculateApplicationMapLayout,
  layoutLargeApplicationMapGraph,
} from './layout';

function node(id: string): ApplicationMapNode {
  return {
    id,
    kind: 'page',
    title: id,
    position: { x: -1, y: -1 },
    spec: createEmptyApplicationMapNodeSpec(),
    syncStatus: 'planned',
  };
}

function edge(id: string, source: string, target: string): ApplicationMapEdge {
  return { id, source, target, relation: 'navigates', origin: 'manual' };
}

function graph(nodes: ApplicationMapNode[], edges: ApplicationMapEdge[]): ApplicationMapGraph {
  const value = createEmptyApplicationMapGraph('layout-test');
  value.nodes = nodes;
  value.edges = edges;
  return value;
}

describe('Application Map large graph layout', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('在阈值以上选择 O(n+e) 分层网格布局', () => {
    const nodes = Array.from({ length: APPLICATION_MAP_DAGRE_NODE_LIMIT + 1 }, (_, index) =>
      node(`node-${index}`),
    );
    const edges = nodes
      .slice(1)
      .map((item, index) => edge(`edge-${index}`, nodes[index]!.id, item.id));
    const value = graph(nodes, edges);
    const result = calculateApplicationMapLayout(value, 'horizontal');

    expect(result.positions).toHaveLength(nodes.length);
    expect(result.positions[0]).toMatchObject({ id: 'node-0', x: 48 });
    expect(result.positions.at(-1)!.x).toBeGreaterThan(result.positions[0]!.x);
    expect(value.nodes[0]!.position).toEqual({ x: -1, y: -1 });
  });

  it('循环图布局有界且确定，不执行递归遍历', () => {
    const value = graph(
      [node('a'), node('b'), node('c')],
      [edge('a-b', 'a', 'b'), edge('b-c', 'b', 'c'), edge('c-a', 'c', 'a')],
    );
    const first = layoutLargeApplicationMapGraph(value, 'vertical');
    const second = layoutLargeApplicationMapGraph(value, 'vertical');
    expect(second).toEqual(first);
    expect(first.positions.every((position) => Number.isFinite(position.x + position.y))).toBe(
      true,
    );
  });

  it('异步布局可在执行前取消', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      layoutApplicationMapGraphAsync(graph([node('a')], []), 'horizontal', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('执行中的 Worker 布局取消后立即终止 Worker 且忽略结果', async () => {
    const workers: Array<{ terminated: boolean }> = [];
    class PendingWorker {
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      onmessage: ((event: MessageEvent) => void) | null = null;
      terminated = false;

      constructor() {
        workers.push(this);
      }

      postMessage() {}

      terminate() {
        this.terminated = true;
      }
    }
    vi.stubGlobal('Worker', PendingWorker);
    const controller = new AbortController();
    const pending = layoutApplicationMapGraphAsync(
      graph([node('a'), node('b')], [edge('a-b', 'a', 'b')]),
      'horizontal',
      controller.signal,
    );

    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers.at(-1)?.terminated).toBe(true);
  });

  it('Worker 只接收紧凑拓扑，不复制节点 spec 与边元数据', async () => {
    let request:
      | {
          id: number;
          topology: {
            nodeIds: readonly string[];
            sourceNodeIndexes: Int32Array;
            targetNodeIndexes: Int32Array;
          };
        }
      | undefined;
    class RespondingWorker {
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      onmessage: ((event: MessageEvent) => void) | null = null;

      postMessage(nextRequest: NonNullable<typeof request>) {
        request = nextRequest;
        queueMicrotask(() => {
          this.onmessage?.({
            data: {
              id: nextRequest.id,
              ok: true,
              result: {
                direction: 'horizontal',
                positions: nextRequest.topology.nodeIds.map((id, index) => ({
                  id,
                  x: index * 100,
                  y: 0,
                })),
              },
            },
          } as MessageEvent);
        });
      }

      terminate() {}
    }
    vi.stubGlobal('Worker', RespondingWorker);
    const value = graph(
      [{ ...node('a'), title: '不应进入 Worker', description: 'x'.repeat(1_000) }, node('b')],
      [{ ...edge('a-b', 'a', 'b'), label: '不应进入 Worker' }],
    );

    const result = await calculateApplicationMapLayoutAsync(value, 'horizontal');

    expect(result.positions).toHaveLength(2);
    expect(request).toBeDefined();
    expect(request).not.toHaveProperty('graph');
    expect(request!.topology.nodeIds).toEqual(['a', 'b']);
    expect([...request!.topology.sourceNodeIndexes]).toEqual([0]);
    expect([...request!.topology.targetNodeIndexes]).toEqual([1]);
    expect(JSON.stringify(request)).not.toContain('不应进入 Worker');
  });
});
