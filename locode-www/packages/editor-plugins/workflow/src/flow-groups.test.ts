import { describe, expect, it } from 'vitest';
import { getWorkflowPortAnchor, routeWorkflow } from '@shenbi/workflow-layout';
import { flowDocumentToGraph, flowGraphToDocument } from './flow-document';
import { deleteFlowSelectedNodes, getConnectedFlowEdgeIds } from './flow-selection';
import { flowDocumentToBackendFormat } from './flow-backend-format';
import {
  buildFlowGroupExitHandleId,
  collectFlowGroupRouteIssues,
  compileFlowGroupsForPersist,
} from './flow-groups';
import type { FlowDocumentSchema } from './types';

function createGroupDocument(
  edges: FlowDocumentSchema['edges'],
  groupPatch: Partial<NonNullable<FlowDocumentSchema['groups']>[number]> = {},
): FlowDocumentSchema {
  return {
    id: 'flow-group',
    name: '分组流程',
    type: 'workflow-flow',
    attrs: { flowName: '分组流程' },
    nodes: [
      {
        id: 'before',
        type: 'commonly',
        x: 80,
        y: 120,
        properties: { nodeName: '前置', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'entry',
        type: 'commonly',
        x: 240,
        y: 120,
        properties: { nodeName: '内部入口', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'exit-a',
        type: 'commonly',
        x: 420,
        y: 80,
        properties: { nodeName: '出口 A', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'exit-b',
        type: 'commonly',
        x: 420,
        y: 180,
        properties: { nodeName: '出口 B', nodeType: 'C', label: '交互操作' },
      },
      {
        id: 'after',
        type: 'commonly',
        x: 620,
        y: 120,
        properties: { nodeName: '后置', nodeType: 'C', label: '交互操作' },
      },
    ],
    edges,
    groups: [
      {
        id: 'group-1',
        name: '分组',
        description: '',
        x: 180,
        y: 40,
        width: 360,
        height: 220,
        entryNodeId: 'entry',
        exits: [
          { id: 'exit-1', name: '出口 1', nodeId: 'exit-a' },
          { id: 'exit-2', name: '出口 2', nodeId: 'exit-b' },
        ],
        ...groupPatch,
      },
    ],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

describe('flow group compile helpers', () => {
  it('rewrites every external entry edge to the configured internal entry node', () => {
    const document = createGroupDocument([
      {
        id: 'edge-entry-a',
        startNodeId: 'before',
        endNodeId: 'group-1',
        targetHandle: 'group-entry',
        properties: { transName: '入口 A' },
      },
      {
        id: 'edge-entry-b',
        startNodeId: 'after',
        endNodeId: 'group-1',
        targetHandle: 'group-entry',
        properties: { transName: '入口 B' },
      },
    ]);

    const compiled = compileFlowGroupsForPersist(document);
    expect(compiled.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'edge-entry-a', startNodeId: 'before', endNodeId: 'entry' }),
        expect.objectContaining({ id: 'edge-entry-b', startNodeId: 'after', endNodeId: 'entry' }),
      ]),
    );
    expect(compiled.edges.map((edge) => edge.targetHandle)).toEqual(['group-entry', 'group-entry']);
  });

  it('rewrites each group exit edge to its mapped internal exit node', () => {
    const document = createGroupDocument([
      {
        id: 'edge-exit-a',
        startNodeId: 'group-1',
        endNodeId: 'after',
        sourceHandle: buildFlowGroupExitHandleId('exit-1'),
        properties: { transName: 'A' },
      },
      {
        id: 'edge-exit-b',
        startNodeId: 'group-1',
        endNodeId: 'before',
        sourceHandle: buildFlowGroupExitHandleId('exit-2'),
        properties: { transName: 'B' },
      },
    ]);

    const compiled = compileFlowGroupsForPersist(document);
    expect(compiled.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'edge-exit-a', startNodeId: 'exit-a', endNodeId: 'after' }),
        expect.objectContaining({ id: 'edge-exit-b', startNodeId: 'exit-b', endNodeId: 'before' }),
      ]),
    );
    expect(flowDocumentToBackendFormat(document).transList).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ transId: 'edge-exit-a', startNodeId: 'exit-a' }),
        expect.objectContaining({ transId: 'edge-exit-b', startNodeId: 'exit-b' }),
      ]),
    );
  });

  it('rewrites group to group edges from left exit node to right entry node', () => {
    const document = {
      ...createGroupDocument([
        {
          id: 'edge-group-group',
          startNodeId: 'group-1',
          endNodeId: 'group-2',
          sourceHandle: buildFlowGroupExitHandleId('exit-1'),
          targetHandle: 'group-entry',
          properties: {},
        },
      ]),
      groups: [
        createGroupDocument([]).groups![0]!,
        {
          id: 'group-2',
          name: '分组 2',
          description: '',
          x: 560,
          y: 40,
          width: 360,
          height: 220,
          entryNodeId: 'after',
          exits: [{ id: 'exit-1', name: '出口 1', nodeId: 'before' }],
        },
      ],
    } satisfies FlowDocumentSchema;

    const compiled = compileFlowGroupsForPersist(document);
    expect(compiled.edges[0]).toMatchObject({
      startNodeId: 'exit-a',
      endNodeId: 'after',
    });
  });

  it('blocks persistence when a connected group has no entry node', () => {
    const document = createGroupDocument(
      [
        {
          id: 'edge-entry',
          startNodeId: 'before',
          endNodeId: 'group-1',
          targetHandle: 'group-entry',
          properties: {},
        },
      ],
      { entryNodeId: '' },
    );

    expect(collectFlowGroupRouteIssues(document)[0]?.message).toContain('内部入口节点');
    expect(() => compileFlowGroupsForPersist(document)).toThrow('内部入口节点');
  });

  it('blocks persistence when a connected group exit has no mapped node', () => {
    const document = createGroupDocument(
      [
        {
          id: 'edge-exit',
          startNodeId: 'group-1',
          endNodeId: 'after',
          sourceHandle: buildFlowGroupExitHandleId('exit-1'),
          properties: {},
        },
      ],
      { exits: [{ id: 'exit-1', name: '出口 1', nodeId: '' }] },
    );

    expect(collectFlowGroupRouteIssues(document)[0]?.message).toContain('内部出口节点');
    expect(() => flowDocumentToBackendFormat(document)).toThrow('内部出口节点');
  });
});

describe('expanded group display anchors', () => {
  it('attaches group entry and the chosen exit to actual node ports while preserving group semantics', async () => {
    const document = createGroupDocument([
      {
        id: 'into-group',
        startNodeId: 'before',
        endNodeId: 'group-1',
        targetHandle: 'group-entry',
        properties: {},
      },
      {
        id: 'out-of-group',
        startNodeId: 'group-1',
        endNodeId: 'after',
        sourceHandle: buildFlowGroupExitHandleId('exit-2'),
        properties: {},
      },
    ]);
    // This case verifies expanded endpoint anchors, so use a valid member
    // region; routing-only must not move an overlapping external node.
    document.nodes.find((node) => node.id === 'before')!.x = 0;
    document.nodes.find((node) => node.id === 'after')!.x = 700;
    for (const node of document.nodes) {
      if (['entry', 'exit-a', 'exit-b'].includes(node.id)) node.properties.groupId = 'group-1';
    }
    Object.assign(document.groups![0]!, { x: 180, y: 0, width: 440, height: 300 });
    const result = await routeWorkflow(document);
    expect(result.status).toBe('candidate');
    const routed = result.document;
    const originalEdges = JSON.stringify(routed.edges);
    const graph = flowDocumentToGraph(routed);
    expect(JSON.stringify(routed.edges)).toBe(originalEdges);
    expect(graph.edges.map((edge) => [edge.source, edge.target])).toEqual([
      ['before', 'entry'],
      ['exit-b', 'after'],
    ]);
    for (const edge of graph.edges) {
      const layout = edge.data!.layout!;
      for (const kind of ['source', 'target'] as const) {
        const node = graph.nodes.find((item) => item.id === edge[kind])!;
        const port = node.data.ports!.find((item) => item.id === edge[`${kind}Handle`])!;
        expect(port).toBeDefined();
        const anchor = getWorkflowPortAnchor(
          {
            id: node.id,
            type: node.data.nodeType,
            x: node.position.x,
            y: node.position.y,
            properties: node.data.properties,
          },
          port,
        );
        expect(layout.points[kind === 'source' ? 0 : layout.points.length - 1]).toEqual(anchor);
      }
    }
    const restored = flowGraphToDocument({
      id: document.id,
      name: document.name,
      attrs: document.attrs,
      nodes: graph.nodes,
      edges: graph.edges,
      layout: routed.layout,
    });
    expect(
      restored.edges.map((edge) => [
        edge.startNodeId,
        edge.endNodeId,
        edge.sourceHandle,
        edge.targetHandle,
      ]),
    ).toEqual([
      ['before', 'group-1', 'source:into-group', 'group-entry'],
      ['group-1', 'after', 'group-exit-exit-2', 'target:out-of-group'],
    ]);
    expect(JSON.stringify(restored)).not.toContain('documentEndpoints');
    expect(flowDocumentToGraph((await routeWorkflow(restored)).document).edges[1]!.source).toBe(
      'exit-b',
    );
    expect(getConnectedFlowEdgeIds(graph.edges, ['group-1'])).toEqual(
      new Set(['into-group', 'out-of-group']),
    );
    const deleted = deleteFlowSelectedNodes({ ...graph, selectedNodeIds: ['group-1'] });
    expect(deleted.edges).toEqual([]);
    expect(deleted.nodes.some((node) => node.id === 'entry')).toBe(true);
  });

  it('preserves both group contracts on a group-to-group connection and leaves invalid exits repairable', () => {
    const document = createGroupDocument([
      {
        id: 'groups',
        startNodeId: 'group-1',
        endNodeId: 'group-2',
        sourceHandle: 'group-exit-exit-2',
        targetHandle: 'group-entry',
        properties: {},
      },
      {
        id: 'invalid',
        startNodeId: 'group-1',
        endNodeId: 'after',
        sourceHandle: 'group-exit-missing',
        properties: {},
      },
    ]);
    document.groups!.push({ ...document.groups![0]!, id: 'group-2', entryNodeId: 'after' });
    const graph = flowDocumentToGraph(document);
    expect(graph.edges[0]).toMatchObject({ source: 'exit-b', target: 'after' });
    expect(graph.edges[1]).toMatchObject({ source: 'group-1', sourceHandle: 'group-exit-missing' });
    const restored = flowGraphToDocument({
      id: document.id,
      name: document.name,
      attrs: document.attrs,
      ...graph,
    });
    expect(restored.edges[0]).toMatchObject({
      startNodeId: 'group-1',
      endNodeId: 'group-2',
      sourceHandle: 'group-exit-exit-2',
      targetHandle: 'group-entry',
    });
  });
});
