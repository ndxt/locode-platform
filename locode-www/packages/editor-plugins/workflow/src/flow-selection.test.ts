import { describe, expect, it } from 'vitest';
import { createFlowCanvasGroupNode, createFlowCanvasNode } from './flow-document';
import {
  deleteFlowSelectedNodes,
  getConnectedFlowEdgeIds,
  normalizeFlowSelectedNodeIds,
} from './flow-selection';
import type { FlowCanvasEdge } from './types';

function createNode(id: string, groupId = '') {
  return createFlowCanvasNode({
    id,
    type: 'commonly',
    position: { x: 0, y: 0 },
    properties: { groupId },
  });
}

function createEdge(id: string, source: string, target: string): FlowCanvasEdge {
  return {
    id,
    source,
    target,
    type: 'flowEdge',
    data: { properties: {} },
  };
}

describe('flow selection helpers', () => {
  it('normalizes selected node ids by current node order', () => {
    const nodes = [createNode('node-a'), createNode('node-b'), createNode('node-c')];

    expect(normalizeFlowSelectedNodeIds(nodes, ['node-c', 'missing', 'node-a', 'node-a'])).toEqual([
      'node-a',
      'node-c',
    ]);
  });

  it('collects direct incoming and outgoing edges for selected nodes', () => {
    const connectedEdgeIds = getConnectedFlowEdgeIds(
      [
        createEdge('edge-a', 'node-a', 'node-b'),
        createEdge('edge-b', 'node-c', 'node-a'),
        createEdge('edge-c', 'node-c', 'node-d'),
      ],
      ['node-a', 'node-b'],
    );

    expect([...connectedEdgeIds].sort()).toEqual(['edge-a', 'edge-b']);
  });

  it('deletes selected real nodes and their incident edges', () => {
    const result = deleteFlowSelectedNodes({
      nodes: [createNode('node-a'), createNode('node-b'), createNode('node-c')],
      edges: [
        createEdge('edge-a', 'node-a', 'node-b'),
        createEdge('edge-b', 'node-b', 'node-c'),
        createEdge('edge-c', 'node-c', 'node-a'),
      ],
      selectedNodeIds: ['node-b'],
    });

    expect(result.deletedNodeIds).toEqual(['node-b']);
    expect(result.nodes.map((node) => node.id)).toEqual(['node-a', 'node-c']);
    expect(result.edges.map((edge) => edge.id)).toEqual(['edge-c']);
  });

  it('clears member groupId when deleting only the group container', () => {
    const groupNode = createFlowCanvasGroupNode({
      id: 'group-1',
      name: '分组',
      description: '',
      x: 0,
      y: 0,
      width: 360,
      height: 220,
      entryNodeId: '',
      exits: [],
    });
    const result = deleteFlowSelectedNodes({
      nodes: [groupNode, createNode('node-a', 'group-1')],
      edges: [],
      selectedNodeIds: ['group-1'],
    });

    expect(result.nodes.map((node) => node.id)).toEqual(['node-a']);
    expect(result.nodes[0]?.data.properties.groupId).toBe('');
  });
});
