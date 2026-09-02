import { describe, expect, it } from 'vitest';
import { createEmptyApplicationMapGraph, type ApplicationMapNode } from '@shenbi/application-map';
import { createApplicationMapRuntime } from './runtime';
import { prepareApplicationMapSpatialIndexes } from './spatial-index-prepare';

function node(id: string, x: number): ApplicationMapNode {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: id,
    position: { x, y: 0 },
    descriptionMarkdown: '',
    features: [],
    syncStatus: 'planned',
  };
}

describe('prepareApplicationMapSpatialIndexes', () => {
  it('离线预构建全量界面节点和关系索引', async () => {
    const graph = createEmptyApplicationMapGraph('prepare-full-index');
    graph.nodes = [node('page', 0), node('detail', 500)];
    graph.edges = [
      {
        id: 'opens',
        source: 'page',
        target: 'detail',
        relation: 'opens',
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
    expect(prepared.nodeIndex.get('detail')).toBeDefined();
    expect(prepared.edgeIndex.getNode('detail')).toBeDefined();
    expect(prepared.edgeIndex.get('opens')).toBeDefined();
  });
});
