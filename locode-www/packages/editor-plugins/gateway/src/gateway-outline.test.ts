import { describe, expect, it } from 'vitest';
import { buildGatewayOutlineProjection } from './gateway-outline';
import type { GatewayDocumentSchema } from './types';

function createDocument(
  overrides: Partial<GatewayDocumentSchema> = {},
): GatewayDocumentSchema {
  return {
    id: 'api-outline',
    name: 'Outline API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    ...overrides,
  };
}

describe('buildGatewayOutlineProjection', () => {
  it('builds a single-chain outline from the start node', () => {
    const projection = buildGatewayOutlineProjection(createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        { id: 'query', kind: 'query', label: '查询项目', position: { x: 200, y: 0 }, config: {} },
        { id: 'end', kind: 'end', label: '返回结果', position: { x: 400, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'start', sourceHandle: 'request', target: 'query', targetHandle: 'input' },
        { id: 'e2', source: 'query', sourceHandle: 'result', target: 'end', targetHandle: 'result' },
      ],
    }));

    expect(projection.tree).toHaveLength(1);
    expect(projection.tree[0]?.nodeId).toBe('start');
    expect(projection.tree[0]?.children[0]?.nodeId).toBe('query');
    expect(projection.tree[0]?.children[0]?.children[0]?.nodeId).toBe('end');
    expect(projection.orphanNodeIds).toEqual([]);
  });

  it('keeps merged nodes only once and emits reference children for later branches', () => {
    const projection = buildGatewayOutlineProjection(createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'branch',
          kind: 'branch',
          label: '条件分支',
          position: { x: 200, y: 0 },
          config: {
            conditions: [
              { id: 'condition-1', name: '命中', expression: 'a', order: 1 },
            ],
            elseBranch: true,
          },
        },
        { id: 'query-a', kind: 'query', label: '查询A', position: { x: 420, y: -80 }, config: {} },
        { id: 'query-b', kind: 'query', label: '查询B', position: { x: 420, y: 80 }, config: {} },
        { id: 'end', kind: 'end', label: '返回结果', position: { x: 680, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'start', sourceHandle: 'request', target: 'branch', targetHandle: 'input' },
        { id: 'e2', source: 'branch', sourceHandle: 'condition-1', target: 'query-a', targetHandle: 'input' },
        { id: 'e3', source: 'branch', sourceHandle: 'else', target: 'query-b', targetHandle: 'input' },
        { id: 'e4', source: 'query-a', sourceHandle: 'result', target: 'end', targetHandle: 'result' },
        { id: 'e5', source: 'query-b', sourceHandle: 'result', target: 'end', targetHandle: 'result' },
      ],
    }));

    const branchNode = projection.tree[0]?.children[0];
    expect(branchNode?.nodeId).toBe('branch');
    expect(branchNode?.children[0]?.nodeId).toBe('query-a');
    expect(branchNode?.children[0]?.children[0]?.nodeId).toBe('end');
    expect(branchNode?.children[1]?.nodeId).toBe('query-b');
    expect(branchNode?.children[1]?.children[0]?.kind).toBe('reference');
    expect(branchNode?.children[1]?.children[0]?.label).toContain('汇合到');
  });

  it('does not recurse forever when a loop edge points back to an ancestor', () => {
    const projection = buildGatewayOutlineProjection(createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        { id: 'loop', kind: 'loop-start', label: '循环', position: { x: 180, y: 0 }, config: {} },
        { id: 'query', kind: 'query', label: '循环查询', position: { x: 360, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'start', sourceHandle: 'request', target: 'loop', targetHandle: 'input' },
        { id: 'e2', source: 'loop', sourceHandle: 'loop', target: 'query', targetHandle: 'input' },
        { id: 'e3', source: 'query', sourceHandle: 'result', target: 'loop', targetHandle: 'input' },
      ],
    }));

    const loopReference = projection.tree[0]?.children[0]?.children[0]?.children[0];
    expect(loopReference?.kind).toBe('reference');
    expect(loopReference?.label).toContain('回到');
  });

  it('groups disconnected nodes under 未连接节点', () => {
    const projection = buildGatewayOutlineProjection(createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        { id: 'end', kind: 'end', label: '返回结果', position: { x: 280, y: 0 }, config: {} },
        { id: 'orphan', kind: 'script', label: '孤儿脚本', position: { x: 40, y: 240 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'start', sourceHandle: 'request', target: 'end', targetHandle: 'result' },
      ],
    }));

    expect(projection.orphanNodeIds).toEqual(['orphan']);
    expect(projection.tree[1]?.label).toBe('未连接节点');
    expect(projection.tree[1]?.children[0]?.nodeId).toBe('orphan');
  });
});
