import { expect, it } from 'vitest';
import { acknowledgeDesignDocument } from './design-document-acknowledgement';
import { normalizeDatabaseDocument } from './document';
import { serializeDesignDocument } from './design-document-save';
import type { TableDesignV2 } from './table-design-migration';

function source(): TableDesignV2 {
  return {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [{ resourceId: 'db', resourceName: 'Database' }],
    tables: [
      {
        id: 'users',
        resourceId: 'db',
        tableName: 'USERS',
        sources: {
          draft: { id: 'draft-users', columns: [{ name: 'ID', type: 'INT' }] },
          metadata: { id: 'meta-users', columns: [{ name: 'ID', type: 'INT' }] },
          physical: { id: 'physical-users', columns: [{ name: 'ID', type: 'INT' }] },
        },
      },
    ],
    graph: { id: 'file', name: 'Design', groups: [], tables: [], relations: [] },
  };
}

it('adopts the exact saved source without replacing live projection, groups or layout', () => {
  const before = source();
  const document = normalizeDatabaseDocument(before);
  document.docId = 'file';
  document.nodes[0]!.position = { x: 12, y: 34 };
  document.nodes[0]!.data.columns = [{ name: 'PROJECTED', type: 'VARCHAR' }];
  document.groups = [{ id: 'new-group', name: 'New group' }];
  const saved = structuredClone(before);
  saved.tables[0]!.sources.draft = {
    defaults: { include: false },
    ...(saved.tables[0]!.sources.draft as object),
    fingerprint: 'actual-raw-receipt',
  };

  const acknowledged = acknowledgeDesignDocument(document, saved, before);

  expect(acknowledged.tableDesignSource).toBe(saved);
  expect(acknowledged.nodes).toBe(document.nodes);
  expect(acknowledged.groups).toBe(document.groups);
  expect(acknowledged.edges).toBe(document.edges);
  expect(document.tableDesignSource).not.toBe(saved);
  expect(serializeDesignDocument(acknowledged).tables[0]!.sources).toEqual(
    saved.tables[0]!.sources,
  );
});

it('keeps later source edits and deletions while adopting saved unchanged layers', () => {
  const before = source();
  const live = structuredClone(before);
  const localDraft = { id: 'draft-users', columns: [{ name: 'LOCAL', type: 'BIGINT' }] };
  live.tables[0]!.sources.draft = localDraft;
  delete live.tables[0]!.sources.metadata;
  const document = normalizeDatabaseDocument(live);
  document.docId = 'file';
  const saved = structuredClone(before);
  saved.tables[0]!.sources.draft = { id: 'draft-users', columns: [], defaults: true };
  saved.tables[0]!.sources.physical = { id: 'physical-users', columns: [], rawDefault: false };
  saved.tables[0]!.extension = { receipt: true };

  const acknowledged = acknowledgeDesignDocument(document, saved, before);
  const tables = acknowledged.tableDesignSource!.tables as TableDesignV2['tables'];

  expect(tables[0]!.sources.draft).toEqual(localDraft);
  expect(tables[0]!.sources).not.toHaveProperty('metadata');
  expect(tables[0]!.sources.physical).toBe(saved.tables[0]!.sources.physical);
  expect(tables[0]!.extension).toBe(saved.tables[0]!.extension);
  expect(saved.tables[0]!.sources).toHaveProperty('metadata');
});

it('retains a later identity change by node id and sources for newly added members', () => {
  const before = source();
  const live = structuredClone(before);
  live.resources.push({ resourceId: 'other', resourceName: 'Other database' });
  live.tables[0]!.resourceId = 'other';
  live.tables[0]!.tableName = 'RENAMED';
  live.tables[0]!.sources.draft = { id: 'moved-draft', columns: [] };
  live.tables.push({
    id: 'new-table',
    resourceId: 'other',
    tableName: 'NEW_TABLE',
    sources: { draft: { id: 'new-draft', columns: [] } },
  });
  const document = normalizeDatabaseDocument(live);
  document.docId = 'file';
  const saved = structuredClone(before);

  const acknowledged = acknowledgeDesignDocument(document, saved, before);
  const persisted = serializeDesignDocument(acknowledged);

  expect(persisted.tables).toHaveLength(2);
  expect(persisted.tables[0]).toMatchObject(live.tables[0]!);
  expect(persisted.tables[1]).toMatchObject(live.tables[1]!);
  expect(persisted.resources).toEqual(live.resources);
  expect(acknowledged.nodes).toBe(document.nodes);
});

it('matches unchanged identities when a receipt changes its row id and handles repeated acknowledgements', () => {
  const before = source();
  const document = normalizeDatabaseDocument(before);
  document.docId = 'file';
  const saved = structuredClone(before);
  saved.tables[0]!.id = 'normalized-row-id';
  saved.tables[0]!.sources.draft = { id: 'draft-users', columns: [], firstReceipt: true };
  const first = acknowledgeDesignDocument(document, saved, before);
  const nextSaved = structuredClone(saved);
  nextSaved.tables[0]!.sources.draft = { id: 'draft-users', columns: [], secondReceipt: true };

  const second = acknowledgeDesignDocument(first, nextSaved, saved);

  expect(second.tableDesignSource).toBe(nextSaved);
  expect(second.nodes).toBe(document.nodes);
});
