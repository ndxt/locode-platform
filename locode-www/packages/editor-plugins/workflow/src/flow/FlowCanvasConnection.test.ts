import { describe, expect, it } from 'vitest';
import { canConnect } from './FlowCanvas';
import { createFlowCanvasGroupNode, createFlowCanvasNode } from '../flow-document';
import type { FlowCanvasEdge, FlowNodeType } from '../types';
import { validateWorkflow } from '@shenbi/schema';

describe('flow connection limits', () => {
  it.each([
    ['start', 'end', false],
    ['end', 'auto', false],
    ['auto', 'start', false],
    ['auto', 'end', true],
    ['branch', 'end', true],
  ] as const)(
    'uses the report boundary for %s → %s (existing output: %s)',
    (sourceType, targetType, existing) => {
      const nodes = [sourceType, targetType, 'auto'].map((type, index) =>
        createFlowCanvasNode({
          id: String(index),
          type: type as FlowNodeType,
          position: { x: index * 100, y: 0 },
        }),
      );
      const edges = existing
        ? [{ id: 'previous', source: '0', target: '2' } as FlowCanvasEdge]
        : [];
      const candidate = { source: '0', target: '1' };
      const connectionIssues = validateWorkflow({
        type: 'workflow-flow',
        nodes: nodes.map((node) => ({
          id: node.id,
          type: node.data.nodeType,
          properties: node.data.properties,
        })),
        edges: [...edges, { id: 'candidate', ...candidate }].map((edge) => ({
          id: edge.id,
          startNodeId: edge.source,
          endNodeId: edge.target,
          properties: {},
        })),
      }).filter((issue) => ['FLOW_OUTGOING_LIMIT', 'FLOW_START_INCOMING'].includes(issue.code));
      expect(canConnect(candidate, nodes, edges)).toBe(connectionIssues.length === 0);
    },
  );

  it('does not run full-document checks when another part of the graph is incomplete', () => {
    const nodes = ['auto', 'end', 'start'].map((type, index) =>
      createFlowCanvasNode({
        id: String(index),
        type: type as FlowNodeType,
        position: { x: 0, y: 0 },
      }),
    );
    expect(
      canConnect({ source: '0', target: '1' }, nodes, [
        { id: 'unrelated-invalid', source: '1', target: '2' } as FlowCanvasEdge,
      ]),
    ).toBe(true);
  });

  it('counts group outlets against their internal node and checks the group entry', () => {
    const nodes = ['commonly', 'start', 'end', 'end'].map((type, index) =>
      createFlowCanvasNode({
        id: String(index),
        type: type as FlowNodeType,
        position: { x: 0, y: 0 },
      }),
    );
    nodes.push(
      createFlowCanvasGroupNode({
        id: 'group',
        name: 'Group',
        x: 0,
        y: 0,
        width: 300,
        height: 200,
        nodeIds: ['0', '1'],
        entryNodeId: '1',
        exits: [{ id: 'out', name: 'Out', nodeId: '0' }],
      }),
    );
    const connection = { source: 'group', target: '2', sourceHandle: 'group-exit-out' };
    expect(canConnect(connection, nodes, [])).toBe(true);
    expect(
      canConnect(connection, nodes, [{ id: 'e', source: '0', target: '3' } as FlowCanvasEdge]),
    ).toBe(false);
    expect(canConnect({ source: '0', target: 'group' }, nodes, [])).toBe(false);
  });
  it.each(['start', 'commonly', 'auto', 'child', 'synchro'] as FlowNodeType[])(
    '%s only accepts its first outgoing edge',
    (type) => {
      const nodes = [type, 'commonly', 'end'].map((nodeType, index) =>
        createFlowCanvasNode({
          id: String(index),
          type: nodeType as FlowNodeType,
          position: { x: 0, y: 0 },
        }),
      );
      expect(canConnect({ source: '0', target: '1' }, nodes, [])).toBe(true);
      expect(
        canConnect({ source: '0', target: '2' }, nodes, [
          { id: 'a', source: '0', target: '1' } as FlowCanvasEdge,
        ]),
      ).toBe(false);
    },
  );
  it.each(['branch', 'parallel', 'instance', 'converge', 'youli'] as FlowNodeType[])(
    '%s permits a second destination',
    (type) => {
      const nodes = [type, 'commonly', 'end'].map((nodeType, index) =>
        createFlowCanvasNode({
          id: String(index),
          type: nodeType as FlowNodeType,
          position: { x: 0, y: 0 },
        }),
      );
      expect(
        canConnect({ source: '0', target: '2' }, nodes, [
          { id: 'a', source: '0', target: '1' } as FlowCanvasEdge,
        ]),
      ).toBe(true);
    },
  );
});
