import { describe, expect, it } from 'vitest';
import { flowDocumentToBackendFormat } from './flow-backend-format';
import { flowDocumentToGraph, flowGraphToDocument } from './flow-document';
import { applyWorkflowAutoLayout } from './flow-auto-layout';
import type { FlowDocumentSchema } from './types';

function createLinearDocument(): FlowDocumentSchema {
  return {
    id: 'flow-layout',
    name: '布局测试',
    type: 'workflow-flow',
    attrs: {
      flowName: '布局测试',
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

describe('workflow auto layout', () => {
  it('preserves frontend node ports through document graph conversion', () => {
    const document = createLinearDocument();
    document.nodes[1]!.ports = [
      {
        id: 'source:edge-2',
        kind: 'source',
        side: 'right',
        offset: 0.25,
        mode: 'manual',
      },
    ];

    const graph = flowDocumentToGraph(document);
    const nextDocument = flowGraphToDocument({
      id: document.id,
      name: document.name,
      attrs: document.attrs,
      nodes: graph.nodes,
      edges: graph.edges,
      stages: graph.stages,
    });

    expect(nextDocument.nodes.find((node) => node.id === 'commonly-1')?.ports).toEqual([
      {
        id: 'source:edge-2',
        kind: 'source',
        side: 'right',
        offset: 0.25,
        mode: 'manual',
      },
    ]);
  });

  it('keeps frontend ports out of backend payload', () => {
    const document = createLinearDocument();
    document.nodes[0]!.ports = [
      {
        id: 'source:edge-1',
        kind: 'source',
        side: 'bottom',
        offset: 0.5,
        mode: 'auto',
      },
    ];

    const backendPayload = flowDocumentToBackendFormat(document);

    expect(JSON.stringify(backendPayload)).not.toContain('ports');
    expect(backendPayload.nodeList[0]?.nodeId).toBe('start-1');
  });

  it('lays out a linear flow top to bottom and assigns vertical ports', async () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'vertical',
    });
    const start = layout.nodes.find((node) => node.id === 'start-1');
    const commonly = layout.nodes.find((node) => node.id === 'commonly-1');
    const end = layout.nodes.find((node) => node.id === 'end-1');

    expect(start?.position.y).toBeLessThan(commonly?.position.y ?? 0);
    expect(commonly?.position.y).toBeLessThan(end?.position.y ?? 0);
    expect(start?.data.ports?.find((port) => port.id === 'source:edge-1')).toMatchObject({
      kind: 'source',
      side: 'bottom',
    });
    expect(commonly?.data.ports?.find((port) => port.id === 'target:edge-1')).toMatchObject({
      kind: 'target',
      side: 'top',
    });
  });

  it('lays out a linear flow left to right and assigns horizontal ports', async () => {
    const graph = flowDocumentToGraph(createLinearDocument());
    const layout = await applyWorkflowAutoLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      stages: [],
      direction: 'horizontal',
    });
    const start = layout.nodes.find((node) => node.id === 'start-1');
    const commonly = layout.nodes.find((node) => node.id === 'commonly-1');
    const end = layout.nodes.find((node) => node.id === 'end-1');

    expect(start?.position.x).toBeLessThan(commonly?.position.x ?? 0);
    expect(commonly?.position.x).toBeLessThan(end?.position.x ?? 0);
    expect(start?.data.ports?.find((port) => port.id === 'source:edge-1')).toMatchObject({
      kind: 'source',
      side: 'right',
    });
    expect(commonly?.data.ports?.find((port) => port.id === 'target:edge-1')).toMatchObject({
      kind: 'target',
      side: 'left',
    });
  });
});
