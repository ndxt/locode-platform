import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { createApplicationMapRuntime } from './runtime';
import { prepareApplicationMapSpatialIndexes } from './spatial-index-prepare';

function node(id: string, kind: ApplicationMapNode['kind'], x: number): ApplicationMapNode {
  return {
    id,
    kind,
    title: id,
    position: { x, y: 0 },
    spec: createEmptyApplicationMapNodeSpec(),
    syncStatus: 'planned',
  };
}

describe('prepareApplicationMapSpatialIndexes', () => {
  it('API 当前折叠时仍离线预构建全量节点和边索引', async () => {
    const graph = createEmptyApplicationMapGraph('prepare-full-index');
    graph.showApiNodes = false;
    graph.nodes = [node('page', 'page', 0), node('api', 'api', 500)];
    graph.edges = [
      {
        id: 'calls',
        source: 'page',
        target: 'api',
        relation: 'calls',
        origin: 'manual',
      },
    ];

    const prepared = await prepareApplicationMapSpatialIndexes(
      createApplicationMapRuntime(graph),
      512,
      512,
      { chunkSize: 1 },
    );

    expect(prepared.nodeIndex.size).toBe(2);
    expect(prepared.nodeIndex.get('api')).toBeDefined();
    expect(prepared.edgeIndex.getNode('api')).toBeDefined();
    expect(prepared.edgeIndex.get('calls')).toBeDefined();
  });
});
