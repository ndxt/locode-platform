import { describe, expect, it } from 'vitest';
import { flowDocumentToGraph } from './flow-document';
import {
  applyFlowNodePortToEdges,
  buildFlowNodePortRenderState,
  mergeFlowNodePort,
  getFlowNodeFallbackSize,
  resolveSourceHandleOffset,
} from './flow-node-ports';
import type { FlowDocumentSchema, FlowNodePort } from './types';
import { FLOW_NODE_DEFINITIONS } from './types';

describe('flow node geometry', () => {
  it('uses compact geometry for every route definition and card geometry otherwise', () => {
    for (const definition of FLOW_NODE_DEFINITIONS) {
      expect(getFlowNodeFallbackSize(definition.type)).toEqual(
        definition.group === 'route' || definition.type === 'start' || definition.type === 'end'
          ? { width: 32, height: 32 }
          : { width: 136, height: 58 },
      );
    }
  });

  it.each([1, 2, 3, 5, 8])('keeps %i branch outlets distinct, centered and ordered', (count) => {
    const positions = Array.from({ length: count }, (_, index) => {
      const offset = resolveSourceHandleOffset(index, count);
      return offset === '50%' ? 16 : Number.parseFloat(offset);
    });
    expect(new Set(positions).size).toBe(count);
    positions.forEach((position, index) => {
      expect(position).toBeGreaterThanOrEqual(8);
      expect(position).toBeLessThanOrEqual(24);
      expect(position + positions[count - index - 1]!).toBeCloseTo(32);
      if (index > 0) expect(position).toBeGreaterThan(positions[index - 1]!);
    });
  });
});

function createLinearDocument(): FlowDocumentSchema {
  return {
    id: 'flow-port-edit',
    name: '端口测试',
    type: 'workflow-flow',
    attrs: {
      flowName: '端口测试',
      layoutDirection: 'vertical',
      stageLayoutDirection: 'vertical',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 0,
        y: 0,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'commonly-1',
        type: 'commonly',
        x: 0,
        y: 0,
        properties: { nodeName: '处理', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'end-1',
        type: 'end',
        x: 0,
        y: 0,
        properties: { nodeName: '结束', nodeType: 'F', label: '结束' },
      },
    ],
    edges: [
      {
        id: 'edge-1',
        startNodeId: 'start-1',
        endNodeId: 'commonly-1',
        properties: {},
      },
      {
        id: 'edge-2',
        startNodeId: 'commonly-1',
        endNodeId: 'end-1',
        properties: {},
      },
    ],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

describe('flow node port editing', () => {
  it('derives editable ports for a selected node without auto layout first', () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const renderState = buildFlowNodePortRenderState({
      nodes: graph.nodes,
      edges: graph.edges,
      selectedElement: { kind: 'node', id: 'commonly-1' },
      direction: 'vertical',
    });
    const node = renderState.nodes.find((item) => item.id === 'commonly-1');
    const firstEdge = renderState.edges.find((edge) => edge.id === 'edge-1');
    const secondEdge = renderState.edges.find((edge) => edge.id === 'edge-2');

    expect(node?.data.editablePortIds).toEqual(['target:edge-1', 'source:edge-2']);
    expect(node?.data.ports?.find((port) => port.id === 'target:edge-1')).toMatchObject({
      kind: 'target',
      side: 'top',
      mode: 'auto',
    });
    expect(node?.data.ports?.find((port) => port.id === 'source:edge-2')).toMatchObject({
      kind: 'source',
      side: 'bottom',
      mode: 'auto',
    });
    expect(firstEdge?.targetHandle).toBe('target:edge-1');
    expect(secondEdge?.sourceHandle).toBe('source:edge-2');
  });

  it('derives only the selected edge endpoint ports when an edge is selected', () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const renderState = buildFlowNodePortRenderState({
      nodes: graph.nodes,
      edges: graph.edges,
      selectedElement: { kind: 'edge', id: 'edge-1' },
      direction: 'horizontal',
    });
    const source = renderState.nodes.find((item) => item.id === 'start-1');
    const target = renderState.nodes.find((item) => item.id === 'commonly-1');
    const selectedEdge = renderState.edges.find((edge) => edge.id === 'edge-1');
    const untouchedEdge = renderState.edges.find((edge) => edge.id === 'edge-2');

    expect(source?.data.editablePortIds).toEqual(['source:edge-1']);
    expect(target?.data.editablePortIds).toEqual(['target:edge-1']);
    expect(source?.data.ports?.find((port) => port.id === 'source:edge-1')).toMatchObject({
      side: 'right',
    });
    expect(target?.data.ports?.find((port) => port.id === 'target:edge-1')).toMatchObject({
      side: 'left',
    });
    expect(selectedEdge?.sourceHandle).toBe('source:edge-1');
    expect(selectedEdge?.targetHandle).toBe('target:edge-1');
    expect(untouchedEdge?.sourceHandle).toBeUndefined();
  });

  it('does not show editable port controls for multi-selected nodes', () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const renderState = buildFlowNodePortRenderState({
      nodes: graph.nodes,
      edges: graph.edges,
      selectedElement: { kind: 'nodes', ids: ['start-1', 'commonly-1'] },
      direction: 'vertical',
    });

    expect(renderState.nodes.every((node) => !node.data.editablePortIds?.length)).toBe(true);
    expect(renderState.edges.every((edge) => !edge.sourceHandle && !edge.targetHandle)).toBe(true);
  });

  it('persists one manual port and updates the matching edge handle', () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const port: FlowNodePort = {
      id: 'target:edge-1',
      kind: 'target',
      side: 'left',
      offset: 0.3,
      mode: 'manual',
    };
    const nextNodes = mergeFlowNodePort(graph.nodes, 'commonly-1', port);
    const nextEdges = applyFlowNodePortToEdges(graph.edges, 'commonly-1', port);

    expect(nextNodes.find((node) => node.id === 'commonly-1')?.data.ports).toEqual([port]);
    expect(nextEdges.find((edge) => edge.id === 'edge-1')?.targetHandle).toBe('target:edge-1');
    expect(nextEdges.find((edge) => edge.id === 'edge-2')?.sourceHandle).toBeUndefined();
  });
});
