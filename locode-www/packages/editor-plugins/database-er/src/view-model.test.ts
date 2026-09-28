import { describe, expect, it, vi } from 'vitest';
import { buildInteractiveRelationEdges, buildInteractiveTableNodes } from './view-model';
import type { DisplayTableNode, RelationEdge } from './types';

describe('database ER view model helpers', () => {
  it('creates interactive nodes without mutating the display nodes', () => {
    const displayNodes: DisplayTableNode[] = [
      {
        id: 'table-1',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'CUSTOMER',
          columns: [
            {
              name: 'CUSTOMER_ID',
              type: 'INT',
              schemaStatus: 'synced',
              displayStatus: 'synced',
            },
          ],
          schemaStatus: 'synced',
          displayStatus: 'synced',
          statusOrigin: 'both',
        },
      },
    ];

    const onHoverColumn = vi.fn();
    const interactiveNodes = buildInteractiveTableNodes(displayNodes, {
      hoveredColumn: { nodeId: 'table-1', columnName: 'CUSTOMER_ID' },
      onHoverColumn,
      onEditTable: vi.fn(),
      onDiffTable: vi.fn(),
      onPullTable: vi.fn(),
      onPushTable: vi.fn(),
    });

    expect(displayNodes[0]?.data).not.toHaveProperty('onHoverColumn');
    expect(displayNodes[0]?.data).not.toHaveProperty('highlightedColumnName');
    expect(interactiveNodes[0]?.data.highlightedColumnName).toBe('CUSTOMER_ID');
    interactiveNodes[0]?.data.onHoverColumn?.('CUSTOMER_ID');
    expect(onHoverColumn).toHaveBeenCalledWith('table-1', 'CUSTOMER_ID');
  });

  it('wires table metadata sync callbacks by table name', () => {
    const displayNodes: DisplayTableNode[] = [
      {
        id: 'table-physical',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'AI_LOG',
          columns: [],
          schemaStatus: 'physical_only',
          displayStatus: 'out_of_sync',
          statusOrigin: 'physical',
        },
      },
    ];
    const onSyncMetadata = vi.fn();

    const interactiveNodes = buildInteractiveTableNodes(displayNodes, {
      hoveredColumn: null,
      onHoverColumn: vi.fn(),
      onEditTable: vi.fn(),
      onDiffTable: vi.fn(),
      onPullTable: vi.fn(),
      onPushTable: vi.fn(),
      onSyncMetadata,
      syncingTableName: 'AI_LOG',
    });

    expect(interactiveNodes[0]?.data.isSyncingMetadata).toBe(true);
    interactiveNodes[0]?.data.onSyncMetadata?.();
    expect(onSyncMetadata).toHaveBeenCalledWith('AI_LOG', undefined);
  });

  it('marks the publishing table by table name', () => {
    const displayNodes: DisplayTableNode[] = [
      {
        id: 'table-users',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'USERS',
          columns: [],
          schemaStatus: 'synced',
          displayStatus: 'synced',
          statusOrigin: 'both',
          publishStatus: 'W',
        },
      },
    ];
    const onPushTable = vi.fn();

    const interactiveNodes = buildInteractiveTableNodes(displayNodes, {
      hoveredColumn: null,
      onHoverColumn: vi.fn(),
      onEditTable: vi.fn(),
      onDiffTable: vi.fn(),
      onPullTable: vi.fn(),
      onPushTable,
      publishingTableName: 'USERS',
    });

    expect(interactiveNodes[0]?.data.isPublishing).toBe(true);
    interactiveNodes[0]?.data.onPushTable?.();
    expect(onPushTable).toHaveBeenCalledWith('USERS', undefined);
  });

  it('marks relation-highlighted nodes and columns without mutating display nodes', () => {
    const displayNodes: DisplayTableNode[] = [
      {
        id: 'table-shelf',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'OIL_SHELF',
          columns: [
            {
              name: 'warehouse_id',
              propertyName: 'warehouseId',
              displayName: 'warehouseId',
              type: 'BIGINT',
              schemaStatus: 'synced',
              displayStatus: 'synced',
              compareKind: 'synced',
            },
          ],
          schemaStatus: 'synced',
          displayStatus: 'synced',
          compareKind: 'synced',
          statusOrigin: 'both',
        },
      },
    ];

    const interactiveNodes = buildInteractiveTableNodes(displayNodes, {
      hoveredColumn: null,
      onHoverColumn: vi.fn(),
      onEditTable: vi.fn(),
      onDiffTable: vi.fn(),
      onPullTable: vi.fn(),
      onPushTable: vi.fn(),
      relationHighlightedNodeIds: new Set(['table-shelf']),
      relationHighlightedColumnNamesByNodeId: new Map([['table-shelf', ['warehouse_id']]]),
    });

    expect(displayNodes[0]?.data).not.toHaveProperty('isRelationHighlighted');
    expect(interactiveNodes[0]?.data.isRelationHighlighted).toBe(true);
    expect(interactiveNodes[0]?.data.relationHighlightedColumnNames).toEqual(['warehouse_id']);
  });

  it('adds edge emphasis flags only to interactive edges', () => {
    const edges: RelationEdge[] = [
      {
        id: 'edge-1',
        type: 'relation',
        source: 'table-1',
        target: 'table-2',
      },
    ];

    const interactiveEdges = buildInteractiveRelationEdges(edges, {
      emphasizedEdgeIds: new Set(['edge-1']),
      hasHoverFocus: true,
    });

    expect(edges[0]?.data).toBeUndefined();
    expect(interactiveEdges[0]?.data).toEqual({
      isEmphasized: true,
      isDimmed: false,
    });
  });
});
