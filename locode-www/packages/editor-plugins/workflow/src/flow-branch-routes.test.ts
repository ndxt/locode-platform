import { describe, expect, it } from 'vitest';
import { flowDocumentToBackendFormat } from './flow-backend-format';
import { flowDocumentToGraph } from './flow-document';
import {
  FLOW_BRANCH_ELSE_CONDITION,
  FLOW_BRANCH_ELSE_LABEL,
  buildFlowBranchRouteHandleId,
  buildFlowBranchEdgeDefaults,
  collectFlowBranchRouteIssues,
  normalizeFlowBranchRoutes,
  prepareFlowBranchRoutesForPersist,
} from './flow-branch-routes';
import type { FlowDocumentSchema } from './types';

function createBranchDocument(edges: FlowDocumentSchema['edges']): FlowDocumentSchema {
  return {
    id: 'flow-1',
    name: '测试流程',
    type: 'workflow-flow',
    attrs: { flowName: '测试流程' },
    nodes: [
      {
        id: 'branch-1',
        type: 'branch',
        x: 120,
        y: 120,
        properties: {
          nodeName: '是否通过',
          nodeType: 'R',
          routerType: 'D',
          label: '分支',
        },
      },
      {
        id: 'target-a',
        type: 'commonly',
        x: 120,
        y: 260,
        properties: {
          nodeName: '目标 A',
          nodeType: 'C',
          label: '交互操作',
        },
      },
      {
        id: 'target-b',
        type: 'commonly',
        x: 260,
        y: 260,
        properties: {
          nodeName: '目标 B',
          nodeType: 'C',
          label: '交互操作',
        },
      },
    ],
    edges,
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

describe('flow branch route helpers', () => {
  it('preserves a single explicit condition during read and backend conversion', () => {
    const document = createBranchDocument([
      {
        id: 'edge-1',
        startNodeId: 'branch-1',
        endNodeId: 'target-a',
        properties: { transName: '通过', transCondition: "idea='T'" },
      },
    ]);
    expect(normalizeFlowBranchRoutes(document)).toBe(document);
    expect(flowDocumentToBackendFormat(document).transList[0]).toMatchObject({
      transName: '通过',
      transCondition: "idea='T'",
    });
  });

  it('allows conditional branches without ELSE', () => {
    const document = createBranchDocument([
      {
        id: 'a',
        startNodeId: 'branch-1',
        endNodeId: 'target-a',
        properties: { transCondition: "idea='T'" },
      },
      {
        id: 'b',
        startNodeId: 'branch-1',
        endNodeId: 'target-b',
        properties: { transCondition: "idea='F'" },
      },
    ]);
    expect(collectFlowBranchRouteIssues(document)).toEqual([]);
    expect(prepareFlowBranchRoutesForPersist(document)).toBe(document);
  });

  it('keeps a valid multi-outlet branch with one ELSE and one expression', () => {
    const document = createBranchDocument([
      {
        id: 'edge-else',
        startNodeId: 'branch-1',
        endNodeId: 'target-a',
        properties: { transName: '默认', transCondition: 'else' },
      },
      {
        id: 'edge-pass',
        startNodeId: 'branch-1',
        endNodeId: 'target-b',
        properties: { transName: '通过', transCondition: "idea='T'" },
      },
    ]);

    expect(collectFlowBranchRouteIssues(document)).toEqual([]);
    expect(flowDocumentToBackendFormat(document).transList).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ transName: '默认', transCondition: 'else' }),
        expect.objectContaining({ transName: '通过', transCondition: "idea='T'" }),
      ]),
    );
  });

  it('blocks a multi-outlet branch when a non-ELSE expression is missing', () => {
    const document = createBranchDocument([
      {
        id: 'edge-else',
        startNodeId: 'branch-1',
        endNodeId: 'target-a',
        properties: { transName: '默认', transCondition: 'else' },
      },
      {
        id: 'edge-empty',
        startNodeId: 'branch-1',
        endNodeId: 'target-b',
        properties: { transName: '通过' },
      },
    ]);

    expect(collectFlowBranchRouteIssues(document)[0]?.message).toContain('出口条件不能为空');
    expect(() => prepareFlowBranchRoutesForPersist(document)).toThrow('出口条件不能为空');
  });

  it('blocks a multi-outlet branch when more than one ELSE route exists', () => {
    const document = createBranchDocument([
      {
        id: 'edge-else-a',
        startNodeId: 'branch-1',
        endNodeId: 'target-a',
        properties: { transName: '默认 A', transCondition: 'else' },
      },
      {
        id: 'edge-else-b',
        startNodeId: 'branch-1',
        endNodeId: 'target-b',
        properties: { transName: '默认 B', transCondition: 'ELSE' },
      },
    ]);

    expect(collectFlowBranchRouteIssues(document)).toHaveLength(2);
    expect(() => flowDocumentToBackendFormat(document)).toThrow('只能有一个 ELSE');
  });

  it('creates ELSE defaults only for the first branch outlet', () => {
    expect(buildFlowBranchEdgeDefaults('branch', [])).toEqual({
      transName: FLOW_BRANCH_ELSE_LABEL,
      transCondition: FLOW_BRANCH_ELSE_CONDITION,
    });
    expect(
      buildFlowBranchEdgeDefaults('branch', [
        {
          properties: {
            transName: FLOW_BRANCH_ELSE_LABEL,
            transCondition: FLOW_BRANCH_ELSE_CONDITION,
          },
        },
      ]),
    ).toEqual({});
    expect(buildFlowBranchEdgeDefaults('parallel', [])).toEqual({});
  });

  it('maps every branch outlet to a distinct canvas source handle', () => {
    const document = createBranchDocument([
      {
        id: 'edge-else',
        startNodeId: 'branch-1',
        endNodeId: 'target-a',
        properties: { transName: '默认', transCondition: 'else' },
      },
      {
        id: 'edge-pass',
        startNodeId: 'branch-1',
        endNodeId: 'target-b',
        properties: { transName: '通过', transCondition: "idea='T'" },
      },
    ]);

    const graph = flowDocumentToGraph(document);
    const branchNode = graph.nodes.find((node) => node.id === 'branch-1');
    expect(branchNode?.data.sourceHandleIds).toEqual([
      buildFlowBranchRouteHandleId('edge-else'),
      buildFlowBranchRouteHandleId('edge-pass'),
    ]);
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'edge-else',
          sourceHandle: buildFlowBranchRouteHandleId('edge-else'),
        }),
        expect.objectContaining({
          id: 'edge-pass',
          sourceHandle: buildFlowBranchRouteHandleId('edge-pass'),
        }),
      ]),
    );
  });
});
