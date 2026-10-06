import { describe, expect, it } from 'vitest';
import { applyWorkflowAutoLayout } from './flow-auto-layout';
import { flowDocumentToGraph, flowGraphToDocument } from './flow-document';
import { buildInstanceGraphView } from './instance/instance-runtime';
import { getFlowNodeFallbackSize } from './flow-node-ports';
import type { FlowDocumentSchema } from './types';

function createBranchDocument(routeCount = 2): FlowDocumentSchema {
  const routeNodes = Array.from({ length: routeCount }, (_, index) => ({
    id: `route-${index + 1}`,
    type: 'commonly' as const,
    x: 0,
    y: 0,
    properties: { nodeName: `出口${index + 1}`, nodeType: 'C', label: '交互操作' },
  }));
  return {
    id: 'flow-branch-layout',
    name: '分支布局测试',
    type: 'workflow-flow',
    attrs: { flowName: 'x', layoutDirection: 'vertical' },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 0,
        y: 0,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'branch-1',
        type: 'branch',
        x: 0,
        y: 0,
        properties: { nodeName: '是否通过', nodeType: 'R', optType: 'D', label: '分支' },
      },
      ...routeNodes,
    ],
    edges: [
      { id: 'edge-start-branch', startNodeId: 'start-1', endNodeId: 'branch-1', properties: {} },
      ...routeNodes.map((node, index) => ({
        id: `edge-branch-${index + 1}`,
        startNodeId: 'branch-1',
        endNodeId: node.id,
        properties: {
          transName: `出口${index + 1}`,
          transCondition: index === 0 ? 'else' : `e${index}`,
        },
      })),
    ],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

describe('mixed-size flow layout direction', () => {
  it('keeps canonical direction through design, instance and save without changing legacy attrs', () => {
    const document = createBranchDocument(2);
    document.layout = { version: 1, direction: 'horizontal', engineVersion: 'test' };
    const graph = flowDocumentToGraph(document);
    expect(graph.nodes.every((node) => node.data.layoutDirection === 'horizontal')).toBe(true);
    const instance = buildInstanceGraphView({ flowInstId: 'instance' }, document);
    expect(instance.nodes.every((node) => node.data.layoutDirection === 'horizontal')).toBe(true);
    const saved = flowGraphToDocument({ ...document, ...graph });
    expect(saved.layout).toEqual(document.layout);
    expect(saved.attrs).toEqual({ ...document.attrs, flowName: document.name });
    expect(document.attrs.flowName).toBe('x');
  });
  it.each(['horizontal', 'vertical'] as const)(
    'lays out overlapping nodes forward in %s layout',
    async (direction) => {
      const graph = flowDocumentToGraph(createBranchDocument(2));
      const layout = await applyWorkflowAutoLayout({
        operation: 'rearrange',
        nodes: graph.nodes,
        edges: graph.edges,
        stages: [],
        direction,
      });
      const axis = direction === 'horizontal' ? 'x' : 'y';
      const sizeKey = direction === 'horizontal' ? 'width' : 'height';
      for (const edge of layout.edges) {
        const source = layout.nodes.find((node) => node.id === edge.source)!;
        const target = layout.nodes.find((node) => node.id === edge.target)!;
        expect(target.position[axis]).toBeGreaterThan(
          source.position[axis] + getFlowNodeFallbackSize(source.data.nodeType)[sizeKey],
        );
        expect(source.data.ports?.some((port) => port.id === edge.sourceHandle)).toBe(true);
        expect(target.data.ports?.some((port) => port.id === edge.targetHandle)).toBe(true);
      }
    },
  );
});
