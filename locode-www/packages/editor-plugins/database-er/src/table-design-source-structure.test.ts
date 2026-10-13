import { describe, expect, it } from 'vitest';
import { normalizeDatabaseDocument } from './document';
import { serializeDesignDocument } from './design-document-save';
import { ErDisplayError } from './i18n';

const canonical = () => ({
  type: 'database-er-module-table-design',
  format: 'unified',
  version: 2,
  resources: [{ resourceId: 'db' }],
  tables: [
    {
      id: 'canvas',
      resourceId: 'db',
      tableName: 'PROBE',
      sources: {
        draft: {
          id: 'shared-id',
          draftFingerprint: 'fixture-only',
          tableName: 'PROBE',
          columns: [
            { name: 'ID', type: 'string', length: 32, isPrimaryKey: true, notNull: true },
            { name: 'NAME', type: 'string', length: 100 },
          ],
        },
      },
    },
  ],
  graph: { tables: [{ id: 'canvas', position: { x: 1, y: 2 } }] },
});
describe('live source structure at the real ER projection/save boundary', () => {
  it('projects the two canonical columns and preserves their separate shared identity', () => {
    const content = canonical();
    const before = JSON.stringify(content);
    const document = normalizeDatabaseDocument(content);
    expect(document.nodes[0]!.data.columns.map((column) => [column.name, column.type])).toEqual([
      ['ID', 'string'],
      ['NAME', 'string'],
    ]);
    expect(serializeDesignDocument(document).tables[0]!.sources.draft).toMatchObject(
      content.tables[0]!.sources.draft,
    );
    expect(JSON.stringify(content)).toBe(before);
    // Native existence is intentionally not asserted by this pure editor test.
  });
  it('rejects misplaced/generated native-input columns before a deceptive zero-column projection', () => {
    const content = canonical();
    Object.assign(content.tables[0]!, { columns: [{ columnName: 'ID', fieldType: 'string' }] });
    Object.assign(content.graph.tables[0]!, { data: { columns: [] } });
    expect(() => normalizeDatabaseDocument(content)).toThrow(ErDisplayError);
  });
  it('keeps the explicit offline local nodes/edges document mode separate', () => {
    const offline = { id: 'local', name: 'Proposal', nodes: [], edges: [] };
    expect(normalizeDatabaseDocument(offline).nodes).toEqual([]);
    expect(offline).not.toHaveProperty('tables');
  });
});
