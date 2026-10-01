import { describe, expect, it } from 'vitest';
import {
  buildRelationPublishRows,
  isCrossDatabaseRelation,
  updateDocumentRelation,
} from './relation-properties';
import { buildInteractiveRelationEdges } from './view-model';
import type { DatabaseERDocument, TableNode } from './types';

const table = (id: string, resourceId: string): TableNode => ({
  id,
  type: 'table',
  position: { x: 0, y: 0 },
  data: { resourceId, tableName: id, columns: [{ name: 'ID', type: 'BIGINT' }] },
});
const design: DatabaseERDocument = {
  id: 'doc',
  name: '设计',
  resources: [
    { resourceId: 'a', resourceName: '库A' },
    { resourceId: 'b', resourceName: '库B' },
  ],
  groups: [],
  nodes: [table('PARENT', 'a'), table('CHILD', 'a'), table('OTHER', 'b')],
  edges: [
    {
      id: 'same',
      type: 'relation',
      source: 'PARENT',
      target: 'CHILD',
      data: { relationName: '明细', relationDetail: { ID: 'ID' } },
    },
    {
      id: 'cross',
      type: 'relation',
      source: 'PARENT',
      target: 'OTHER',
      data: { relationName: '跨库', relationDetail: { ID: 'ID' } },
    },
  ],
};

describe('relation design and publication boundaries', () => {
  it('edits document relationships without altering the source or metadata', () => {
    const next = updateDocumentRelation(design, 'same', {
      relationName: '订单',
      relationDetail: { ID: 'PARENT_ID' },
    });
    expect(design.edges[0]?.data?.relationName).toBe('明细');
    expect(next.edges[0]?.data?.relationDetail).toEqual({ ID: 'PARENT_ID' });
    expect(next.nodes).toBe(design.nodes);
    expect(next.edges[1]).toBe(design.edges[1]);
  });

  it('publishes only same-database edges and resolves IDs within that database', () => {
    const rows = buildRelationPublishRows(design, [
      {
        id: 'meta-parent',
        resourceId: 'a',
        tableName: 'PARENT',
        columns: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'wrong-db-child',
        resourceId: 'b',
        tableName: 'CHILD',
        columns: [],
        position: { x: 0, y: 0 },
      },
    ]);
    expect(rows.map((row) => row.key)).toEqual(['same']);
    expect(rows[0]).toMatchObject({
      parentTableId: 'meta-parent',
      disabledReason: '请先发布关联两端的表',
    });
    expect(rows[0]?.childTableId).toBeUndefined();
    expect(isCrossDatabaseRelation(design.edges[1]!, design.nodes)).toBe(true);
  });

  it('computes dashed cross-database style from endpoints without persisting view flags', () => {
    const interactive = buildInteractiveRelationEdges(design.edges, {
      nodes: design.nodes as never,
      emphasizedEdgeIds: new Set(),
      hasHoverFocus: false,
    });
    expect(interactive.map((edge) => edge.data?.isCrossDatabase)).toEqual([false, true]);
    expect(design.edges[1]?.data).not.toHaveProperty('isCrossDatabase');
  });
});
