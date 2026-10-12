import { describe, expect, it } from 'vitest';
import { flowDocumentToBackendFormat } from '../flow-backend-format';
import { flowDocumentToGraph } from '../flow-document';
import type { FlowCanvasEdge, FlowDocumentSchema, FlowInstanceGraphResult } from '../types';
import { applyInstanceRuntimeToGraph, buildInstanceGraphView } from './instance-runtime';

function createDocument(): FlowDocumentSchema {
  return {
    id: 'approval-flow',
    name: '审批流程',
    type: 'workflow-flow',
    attrs: { flowName: '审批流程' },
    layout: { version: 1, direction: 'horizontal', engineVersion: 'test' },
    nodes: [
      {
        id: 'branch',
        type: 'branch',
        x: 120,
        y: 120,
        properties: { nodeName: '审批结果', nodeType: 'R', routerType: 'D' },
      },
      {
        id: 'review',
        type: 'commonly',
        x: 420,
        y: 280,
        properties: { nodeName: '窗口初审', nodeType: 'C' },
      },
    ],
    edges: [
      {
        id: 'approved',
        startNodeId: 'branch',
        endNodeId: 'review',
        sourceHandle: 'branch-out',
        targetHandle: 'review-in',
        properties: { transName: '是', transCondition: 'else' },
        layout: {
          version: 1,
          mode: 'manual',
          sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
          targetPort: { side: 'top', offset: 0.3, mode: 'manual' },
          points: [
            { x: 140, y: 160 },
            { x: 140, y: 210 },
            { x: 480, y: 210 },
            { x: 480, y: 280 },
          ],
          labelPoint: { x: 260, y: 210 },
        },
      },
    ],
  };
}

function withoutInstanceState(edge: FlowCanvasEdge) {
  const data = { ...edge.data! };
  delete data.instance;
  return { ...edge, data };
}

function createRuntimeResult(state: '0' | '1'): FlowInstanceGraphResult {
  return {
    flowInstId: 'instance-1',
    flowCode: 'approval-flow',
    viewFlowInst: {
      nodes: [{ id: 'review', inststate: state === '1' ? 'N' : '0' }],
      steps: [{ id: 'approved', inststate: state }],
    },
  };
}

describe('instance graph design layout', () => {
  it('derives each branch occurrence from saved paths, including runtime refresh, without native task IDs', () => {
    const document = createDocument();
    const result: FlowInstanceGraphResult = {
      flowInstId: 'instance-1',
      flow: document,
      nodeRecords: [
        {
          nodeId: 'submit',
          nodeInstId: 'source-1',
          nodeName: '市局上报',
          lastUpdateUserName: '甲',
          nodeOptDesc: '首次上报',
        },
        {
          nodeId: 'submit',
          nodeInstId: 'source-2',
          nodeName: '市局上报',
          lastUpdateUserName: '乙',
          nodeOptDesc: '退回重办',
        },
        {
          nodeId: 'review',
          nodeInstId: 'review-1',
          prevNodeInstId: 'source-1',
          transPath: 'incoming,approved',
          createTime: '2026-10-12 15:42:26',
        },
        {
          nodeId: 'review',
          nodeInstId: 'review-2',
          prevNodeInstId: 'source-2',
          transPath: 'incoming,approved',
          createTime: '2026-10-12 16:08:35',
        },
      ],
    };
    const before = structuredClone(result);
    const graph = buildInstanceGraphView(result, document);
    const records = graph.progressRecordsByNodeId.get('branch')!;
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      nodeId: 'branch',
      nodeState: 'C',
      userName: '甲',
      nodeOptDesc: '首次上报',
      createTime: '2026-10-12 15:42:26',
      branchExecution: {
        transitionName: '是',
        targetNodeName: '窗口初审',
        relatedNodeInstId: 'review-1',
      },
    });
    expect(records[1]).toMatchObject({ userName: '乙', nodeOptDesc: '退回重办' });
    expect(records.every((record) => !record.nodeInstId)).toBe(true);
    expect(graph.nodes.find((node) => node.id === 'branch')!.data.instance!.progressEnabled).toBe(
      true,
    );
    const refreshed = applyInstanceRuntimeToGraph(graph.nodes, graph.edges, result);
    expect(refreshed.progressRecordsByNodeId.get('branch')).toEqual(records);
    expect(result).toEqual(before);
  });

  it('does not invent branch history from aggregate edge state or unknown paths', () => {
    const result = createRuntimeResult('1');
    result.nodeRecords = [
      { nodeId: 'review', nodeInstId: 'review-1', transPath: 'missing-transition' },
    ];
    const graph = buildInstanceGraphView(result, createDocument());
    expect(graph.progressRecordsByNodeId.has('branch')).toBe(false);
  });

  it.each(['document', 'canonical flow', 'published flow'] as const)(
    'retains the designed edge route, label and handles when loading a %s',
    (source) => {
      const document = createDocument();
      const result = createRuntimeResult('1');
      if (source === 'published flow') {
        result.flow = flowDocumentToBackendFormat(document);
      } else if (source === 'canonical flow') {
        result.flow = document;
      }
      const documentBefore = structuredClone(document);
      const resultBefore = structuredClone(result);

      const instance = buildInstanceGraphView(result, document);
      const design = flowDocumentToGraph(instance.document);

      expect(instance.edges.map(withoutInstanceState)).toEqual(design.edges);
      expect(instance.edges[0]).toMatchObject({
        sourceHandle: 'branch-out',
        targetHandle: 'review-in',
        data: {
          layout: document.edges[0]!.layout,
          waypoints: document.edges[0]!.layout!.points,
          labelPoint: { x: 260, y: 210 },
          instance: { state: 'executed', rawState: '1' },
        },
      });
      for (const [index, node] of instance.nodes.entries()) {
        expect(node.position).toEqual(design.nodes[index]!.position);
        expect(node.data.ports).toEqual(design.nodes[index]!.data.ports);
      }
      expect(instance.nodes.find((node) => node.id === 'review')!.data.instance!.state).toBe(
        'waiting',
      );
      expect(document).toEqual(documentBefore);
      expect(result).toEqual(resultBefore);
    },
  );

  it('changes only runtime state when refreshing a graph with saved routing', () => {
    const design = flowDocumentToGraph(createDocument());
    const designBefore = structuredClone(design);
    const initial = applyInstanceRuntimeToGraph(
      design.nodes,
      design.edges,
      createRuntimeResult('0'),
    );
    const initialBefore = structuredClone({ nodes: initial.nodes, edges: initial.edges });
    const refreshed = applyInstanceRuntimeToGraph(
      initial.nodes,
      initial.edges,
      createRuntimeResult('1'),
    );

    expect(initial.edges.map(withoutInstanceState)).toEqual(design.edges);
    expect(refreshed.edges.map(withoutInstanceState)).toEqual(design.edges);
    expect(initial.edges[0]!.data!.instance!.state).toBe('ready');
    expect(refreshed.edges[0]!.data!.instance!.state).toBe('executed');
    expect(refreshed.nodes.find((node) => node.id === 'review')!.data.instance!.state).toBe(
      'waiting',
    );
    expect(design).toEqual(designBefore);
    expect({ nodes: initial.nodes, edges: initial.edges }).toEqual(initialBefore);
  });
});
