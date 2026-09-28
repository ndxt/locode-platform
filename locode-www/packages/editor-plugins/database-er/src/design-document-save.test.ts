import { it, expect } from 'vitest';
import { serializeDesignDocument } from './design-document-save';
import { normalizeDatabaseDocument } from './document';

it('saves inactive multi-database layouts as V2 while preserving independent identities and source data', () => {
  const source = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [
      { resourceId: 'a', resourceName: 'A' },
      { resourceId: 'b', resourceName: 'B' },
    ],
    tables: ['a', 'b'].map((resourceId) => ({
      id: `node-${resourceId}`,
      resourceId,
      tableName: 'USERS',
      extension: 'keep',
      sources: {
        draft: { id: `draft-${resourceId}`, columns: [] },
        metadata: { id: `meta-${resourceId}`, columns: [] },
      },
    })),
    graph: {
      id: 'file',
      name: 'shared',
      tables: [{ id: 'node-a', position: { x: 1, y: 2 }, extra: true }],
      relations: [{ id: 'cross', source: 'node-a', target: 'node-b' }],
      groups: [],
    },
  };
  const doc = normalizeDatabaseDocument(source);
  doc.docId = 'remote-file';
  doc.nodes[0]!.position = { x: 200, y: 300 };
  const saved = serializeDesignDocument(doc);
  expect(saved.version).toBe(2);
  expect(saved.tables[0]).toMatchObject({
    id: 'node-a',
    extension: 'keep',
    sources: { draft: { id: 'draft-a' }, metadata: { id: 'meta-a' } },
  });
  expect((saved.graph.tables as object[])[0]).toMatchObject({
    position: { x: 200, y: 300 },
    extra: true,
  });
  expect((saved.graph.relations as object[])[0]).toMatchObject({
    source: 'node-a',
    target: 'node-b',
  });
  expect(source.graph.tables[0]!.position).toEqual({ x: 1, y: 2 });
});
