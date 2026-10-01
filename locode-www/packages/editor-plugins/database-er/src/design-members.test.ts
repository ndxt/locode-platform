import { describe, expect, it } from 'vitest';
import { addDesignMembers } from './design-members';
import { getVisibleDatabaseGraph } from './document';
import { serializeDesignDocument } from './design-document-save';
import type { DatabaseERDocument, DatabaseSchemaBundle } from './types';

const bundle = {
  draft: { tables: [{ id: 'shared', tableName: 'ORDERS', columns: [] }] },
  metadata: { tables: [{ id: 'formal', tableName: 'ORDERS', columns: [] }] },
} as unknown as DatabaseSchemaBundle;
const resource = { serviceId: 'db-a', serviceName: '数据库A' };
const blank: DatabaseERDocument = { id: 'design', name: '设计', nodes: [], edges: [], groups: [] };

describe('shared design membership', () => {
  it('adds one shared draft to multiple groups without duplicate nodes and survives save/reopen', () => {
    const a = addDesignMembers(blank, resource, ['ORDERS'], bundle, 'g-a');
    const b = addDesignMembers(a, resource, [' orders '], bundle, 'g-b');
    const repeated = addDesignMembers(b, resource, ['ORDERS'], bundle, 'g-a');
    expect(repeated.nodes).toHaveLength(1);
    expect(repeated.nodes[0]?.data).toMatchObject({
      draftTableId: 'shared',
      groupIds: ['g-a', 'g-b'],
    });
    expect(getVisibleDatabaseGraph(repeated, 'g-a').nodes).toHaveLength(1);
    expect(getVisibleDatabaseGraph(repeated, 'g-b').nodes).toHaveLength(1);
    const saved = serializeDesignDocument(repeated);
    expect(saved.tables).toHaveLength(1);
    expect(saved.graph.tables).toEqual([expect.objectContaining({ groupIds: ['g-a', 'g-b'] })]);
    expect(blank.nodes).toHaveLength(0);
  });
  it('keeps same-name tables from different databases separate and leaves another file unchanged', () => {
    const a = addDesignMembers(blank, resource, ['ORDERS'], bundle, 'g-a');
    const b = addDesignMembers(
      a,
      { serviceId: 'db-b', serviceName: '数据库B' },
      ['ORDERS'],
      bundle,
      'g-b',
    );
    expect(b.nodes).toHaveLength(2);
    expect(b.resources).toHaveLength(2);
    expect(a.nodes).toHaveLength(1);
    expect(b.nodes[0]?.id).toBe(a.nodes[0]?.id);
  });
});
