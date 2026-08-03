import { describe, expect, it } from 'vitest';
import {
  buildRelationNodeHighlightState,
  buildRelationNodeHighlightStateForEdges,
  getRelationSignature,
  isColumnRelationHighlighted,
  normalizeRelationColumnKey,
} from './relation-highlight';
import type { RelationEdge } from './types';

describe('relation highlight helpers', () => {
  it('normalizes snake case and camel case column names to the same key', () => {
    expect(normalizeRelationColumnKey('warehouse_id')).toBe('warehouseid');
    expect(normalizeRelationColumnKey('warehouseId')).toBe('warehouseid');
    expect(normalizeRelationColumnKey('warehouse-id')).toBe('warehouseid');
  });

  it('matches relation columns against name, propertyName, and displayName', () => {
    expect(
      isColumnRelationHighlighted(
        {
          name: 'warehouse_id',
          propertyName: 'warehouseId',
          displayName: 'warehouseId',
        },
        ['warehouse_id'],
      ),
    ).toBe(true);
    expect(
      isColumnRelationHighlighted(
        {
          name: 'warehouse_id',
          propertyName: 'warehouseId',
          displayName: 'warehouseId',
        },
        ['warehouseId'],
      ),
    ).toBe(true);
    expect(
      isColumnRelationHighlighted(
        {
          name: 'shelf_id',
          propertyName: 'shelfId',
          displayName: 'shelfId',
        },
        ['warehouse_id'],
      ),
    ).toBe(false);
  });

  it('builds node and column highlight state from relationDetail', () => {
    const edge: RelationEdge = {
      id: 'rel-warehouse-shelf',
      type: 'relation',
      source: 'table-warehouse',
      target: 'table-shelf',
      data: {
        relationDetail: {
          id: 'warehouse_id',
        },
      },
    };

    const result = buildRelationNodeHighlightState(edge);

    expect([...result.highlightedNodeIds]).toEqual(['table-warehouse', 'table-shelf']);
    expect(result.columnHighlightsByNodeId.get('table-warehouse')).toEqual(['id']);
    expect(result.columnHighlightsByNodeId.get('table-shelf')).toEqual(['warehouse_id']);
  });

  it('merges node and field highlights from multiple relation edges', () => {
    const result = buildRelationNodeHighlightStateForEdges([
      {
        source: 'table-warehouse',
        target: 'table-shelf',
        data: { relationDetail: { id: 'warehouse_id' } },
      },
      {
        source: 'table-warehouse',
        target: 'table-inventory',
        data: { relationDetail: { id: 'warehouse_id' } },
      },
    ]);

    expect([...result.highlightedNodeIds]).toEqual([
      'table-warehouse',
      'table-shelf',
      'table-inventory',
    ]);
    expect(result.columnHighlightsByNodeId.get('table-warehouse')).toEqual(['id']);
    expect(result.columnHighlightsByNodeId.get('table-shelf')).toEqual(['warehouse_id']);
    expect(result.columnHighlightsByNodeId.get('table-inventory')).toEqual(['warehouse_id']);
  });

  it('changes relation signature when relation metadata changes', () => {
    const first: RelationEdge = {
      id: 'rel-1',
      type: 'relation',
      source: 'parent',
      target: 'child',
      data: { relationName: 'fk_one', relationDetail: { id: 'parent_id' } },
    };
    const second: RelationEdge = {
      ...first,
      data: { relationName: 'fk_two', relationDetail: { id: 'parent_id' } },
    };

    expect(getRelationSignature([first])).not.toBe(getRelationSignature([second]));
  });
});
