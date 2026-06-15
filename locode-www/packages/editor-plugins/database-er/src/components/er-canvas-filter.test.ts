import { describe, expect, it } from 'vitest';
import { filterDatabaseGraphByTableSearch, normalizeTableSearchText } from './er-canvas-filter';
import type { DisplayTableNode, RelationEdge } from '../types';

function createDisplayTableNode(
  id: string,
  tableName: string,
  options?: { tableLabelName?: string; x?: number; y?: number },
): DisplayTableNode {
  return {
    id,
    type: 'table',
    position: { x: options?.x ?? 0, y: options?.y ?? 0 },
    data: {
      tableName,
      ...(options?.tableLabelName ? { tableLabelName: options.tableLabelName } : {}),
      columns: [],
      schemaStatus: 'synced',
      displayStatus: 'synced',
      compareKind: 'synced',
      statusOrigin: 'both',
    },
  };
}

function createRelationEdge(id: string, source: string, target: string): RelationEdge {
  return {
    id,
    type: 'relation',
    source,
    target,
  };
}

describe('database ER canvas table search filter', () => {
  it('filters visible table nodes by table name and restores all nodes for an empty search', () => {
    const graph = {
      nodes: [
        createDisplayTableNode('node-users', 'SYS_USER'),
        createDisplayTableNode('node-roles', 'SYS_ROLE'),
        createDisplayTableNode('node-orders', 'BIZ_ORDER'),
      ],
      edges: [
        createRelationEdge('edge-users-roles', 'node-users', 'node-roles'),
        createRelationEdge('edge-users-orders', 'node-users', 'node-orders'),
      ],
    };

    const filtered = filterDatabaseGraphByTableSearch(graph, normalizeTableSearchText(' user '));
    expect(filtered.nodes.map((node) => node.id)).toEqual(['node-users']);
    expect(filtered.edges).toEqual([]);

    const restored = filterDatabaseGraphByTableSearch(graph, normalizeTableSearchText(''));
    expect(restored).toBe(graph);
    expect(restored.nodes).toHaveLength(3);
    expect(restored.edges).toHaveLength(2);
  });

  it('matches Chinese table labels without matching columns', () => {
    const graph = {
      nodes: [
        createDisplayTableNode('node-apply', 'APPLY_USERINFO', {
          tableLabelName: '申请人信息',
        }),
        createDisplayTableNode('node-cert', 'BLANK_CERT', {
          tableLabelName: '证照空白证',
        }),
      ],
      edges: [],
    };

    const filtered = filterDatabaseGraphByTableSearch(graph, normalizeTableSearchText('申请人'));
    expect(filtered.nodes.map((node) => node.data.tableName)).toEqual(['APPLY_USERINFO']);
  });

  it('keeps relation edges only when both endpoints are visible', () => {
    const graph = {
      nodes: [
        createDisplayTableNode('node-apply', 'APPLY_USERINFO', {
          tableLabelName: '申请主表',
        }),
        createDisplayTableNode('node-detail', 'APPLY_DETAIL', {
          tableLabelName: '申请明细',
        }),
        createDisplayTableNode('node-power', 'B_POWER', {
          tableLabelName: '权限',
        }),
      ],
      edges: [
        createRelationEdge('edge-apply-detail', 'node-apply', 'node-detail'),
        createRelationEdge('edge-apply-power', 'node-apply', 'node-power'),
      ],
    };

    const filtered = filterDatabaseGraphByTableSearch(graph, normalizeTableSearchText('apply'));
    expect(filtered.nodes.map((node) => node.id)).toEqual(['node-apply', 'node-detail']);
    expect(filtered.edges.map((edge) => edge.id)).toEqual(['edge-apply-detail']);
  });

  it('does not mutate the source graph, node count, or node positions', () => {
    const graph = {
      nodes: [
        createDisplayTableNode('node-apply', 'APPLY_USERINFO', { x: 120, y: 240 }),
        createDisplayTableNode('node-power', 'B_POWER', { x: 360, y: 480 }),
      ],
      edges: [createRelationEdge('edge-apply-power', 'node-apply', 'node-power')],
    };
    const originalNodeCount = graph.nodes.length;
    const originalPositions = graph.nodes.map((node) => ({ ...node.position }));

    const filtered = filterDatabaseGraphByTableSearch(graph, normalizeTableSearchText('power'));

    expect(filtered.nodes.map((node) => node.id)).toEqual(['node-power']);
    expect(graph.nodes).toHaveLength(originalNodeCount);
    expect(graph.edges).toHaveLength(1);
    expect(graph.nodes.map((node) => node.position)).toEqual(originalPositions);
  });
});
