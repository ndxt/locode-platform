import { describe, expect, it } from 'vitest';
import { canConnect } from './FlowCanvas';
import { createFlowCanvasGroupNode, createFlowCanvasNode } from '../flow-document';
import { getFlowSaveBlockReason } from '../flow-save-validation';
import type { FlowCanvasEdge, FlowNodeType } from '../types';

describe('flow connection limits', () => {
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
  it('prevents saving legacy multiple exits, without repairing their conditions', () => {
    const document = {
      nodes: [
        { id: 'ordinary', type: 'auto' as const, x: 0, y: 0, properties: {} },
        { id: 'a', type: 'end' as const, x: 0, y: 0, properties: {} },
      ],
      edges: ['one', 'two'].map((id) => ({
        id,
        startNodeId: 'ordinary',
        endNodeId: 'a',
        properties: { transCondition: id },
      })),
    };
    expect(getFlowSaveBlockReason(document)).toContain('最多只能有一条出线');
    expect(document.edges.map((edge) => edge.properties.transCondition)).toEqual(['one', 'two']);
  });
});
