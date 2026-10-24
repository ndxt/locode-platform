import { describe, expect, it, vi } from 'vitest';
import { compareDatabaseSchemas, computePhysicalDrift } from './compare';
import { aggregateResourceBundles } from './resource-partitions';
import { createDatabaseSchemaBundle } from './adapters';
import { tableIdentityKey } from './table-identity';
import {
  DatabaseProblems,
  buildDatabaseProblemsReport,
  createDatabaseProblemsProvider,
  databaseProblemCount,
} from './database-problems';
import type { DatabaseERDocument, DraftTableSnapshot } from './types';

const validColumns = [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }];
function document(resources = ['a']): DatabaseERDocument {
  return {
    id: 'design',
    docId: 'file',
    name: '设计',
    resources: resources.map((resourceId) => ({
      resourceId,
      resourceName: `数据库 ${resourceId}`,
    })),
    nodes: resources.map((resourceId) => ({
      id: `node-${resourceId}`,
      type: 'table',
      position: { x: 0, y: 0 },
      data: { resourceId, tableName: 'ORDERS', columns: validColumns },
    })),
    groups: [],
    edges: [],
  };
}
function snapshot(table: Partial<DraftTableSnapshot> = {}) {
  return {
    id: 'a',
    name: '数据库 a',
    tables: [
      {
        id: 'draft',
        tableName: 'ORDERS',
        position: { x: 0, y: 0 },
        columns: validColumns,
        ...table,
      },
    ],
  };
}
function comparison(doc = document(), draft = snapshot()) {
  return compareDatabaseSchemas(doc, snapshot(), {
    draftSnapshot: draft,
    physicalDrift: computePhysicalDrift(snapshot(), snapshot()),
  });
}

describe('database problem reports', () => {
  it('groups confirmed structure problems and draft issues by actual member node across resources', () => {
    const doc = document(['a', 'b']);
    const parts = Object.fromEntries(
      ['a', 'b'].map((id) => {
        const draft = snapshot({ columns: [{ name: 'VALUE', type: 'VARCHAR' }] });
        const metadata = snapshot();
        metadata.tables.push({ ...metadata.tables[0]!, id: 'outside', tableName: 'OUTSIDE' });
        return [id, createDatabaseSchemaBundle({ draft, metadata, physical: metadata })];
      }),
    );
    const bundle = aggregateResourceBundles(doc.id, doc.name, parts);
    const compared = compareDatabaseSchemas(doc, bundle.metadata, {
      draftSnapshot: bundle.draft,
      physicalDrift: bundle.physicalDrift,
    });
    compared.byResource!.a!.tables[0]!.structureStatus = 'db_meta_different';
    compared.byResource!.b!.tables[0]!.structureStatus = 'db_missing';
    const report = buildDatabaseProblemsReport({ document: doc, compareResult: compared });

    expect(report.tables.map((table) => [table.key, table.resourceId, table.tableName])).toEqual([
      ['node-a', 'a', 'ORDERS'],
      ['node-b', 'b', 'ORDERS'],
    ]);
    expect(report.tables[0]!.problems.map((problem) => problem.code)).toEqual([
      'db_meta_different',
      'missing_primary_key',
    ]);
    expect(report.tables[1]!.problems.map((problem) => problem.code)).toEqual([
      'db_missing',
      'missing_primary_key',
    ]);
    expect(databaseProblemCount(report)).toBe(4);
  });

  it('validates a complete draft while database verification is unavailable', () => {
    const doc = document();
    const compared = comparison(doc, snapshot({ columns: [{ name: 'VALUE', type: 'VARCHAR' }] }));
    compared.tables[0]!.structureStatus = 'unverified';
    compared.physicalDrift.physicalReadStatus = 'incomplete';
    const report = buildDatabaseProblemsReport({ document: doc, compareResult: compared });
    expect(report.tables[0]!.problems).toEqual([{ code: 'missing_primary_key' }]);
    expect(report.tables[0]!.unsaved).toBe(false);
  });

  it('presents confirmed state, table-level rules and then field-level details in a stable order', () => {
    const doc = document();
    const compared = comparison(
      doc,
      snapshot({
        definitionIssues: [
          { code: 'missing_column_name', columnIndex: 0 },
          { code: 'missing_column_name', columnIndex: 0 },
          { code: 'missing_column_type', columnIndex: 0 },
          { code: 'duplicate_column_name', columnIndex: 2, columnName: 'VALUE' },
          { code: 'missing_primary_key' },
        ],
      }),
    );
    compared.tables[0]!.structureStatus = 'db_missing';
    expect(
      buildDatabaseProblemsReport({
        document: doc,
        compareResult: compared,
      }).tables[0]!.problems.map((problem) => problem.code),
    ).toEqual([
      'db_missing',
      'missing_primary_key',
      'missing_column_name',
      'missing_column_type',
      'duplicate_column_name',
    ]);
  });

  it('preserves confirmed raw definition issues and replaces them with unsaved draft validation', () => {
    const doc = document();
    const draft = snapshot({
      columns: [],
      readStatus: 'incomplete',
      definitionIssues: [{ code: 'missing_column_type', columnIndex: 0, columnName: 'BROKEN' }],
    });
    const compared = comparison(doc, draft);
    expect(
      buildDatabaseProblemsReport({ document: doc, compareResult: compared }).tables[0]!.problems,
    ).toEqual([{ code: 'missing_column_type', columnIndex: 0, columnName: 'BROKEN' }]);
    const edits = new Map([[tableIdentityKey('a', 'ORDERS'), validColumns]]);
    expect(
      buildDatabaseProblemsReport({ document: doc, compareResult: compared, draftEdits: edits })
        .tables,
    ).toEqual([]);
    edits.set(tableIdentityKey('a', 'ORDERS'), []);
    const pending = buildDatabaseProblemsReport({
      document: doc,
      compareResult: compared,
      draftEdits: edits,
    });
    expect(pending.tables[0]!.unsaved).toBe(true);
    expect(pending.tables[0]!.problems.map((problem) => problem.code)).toContain('no_columns');
  });

  it('does not invent definition issues for absent or incompletely read drafts or file snapshots', () => {
    const doc = document();
    const incomplete = comparison(doc, snapshot({ columns: [], readStatus: 'incomplete' }));
    incomplete.tables[0]!.structureStatus = 'unverified';
    expect(
      buildDatabaseProblemsReport({ document: doc, compareResult: incomplete }).tables,
    ).toEqual([]);
    incomplete.draftSnapshot.tables = [];
    expect(
      buildDatabaseProblemsReport({ document: doc, compareResult: incomplete }).tables,
    ).toEqual([]);
    incomplete.draftSnapshot = { ...snapshot({ columns: [] }), source: 'document' };
    expect(
      buildDatabaseProblemsReport({ document: doc, compareResult: incomplete }).tables,
    ).toEqual([]);
    expect(buildDatabaseProblemsReport({ document: doc }).tables).toEqual([]);
  });

  it('does not classify normal design changes as structure errors and exempts views via the shared validator', () => {
    const doc = document();
    const compared = comparison(doc, snapshot({ tableType: 'V', columns: [] }));
    compared.tables[0]!.structureStatus = 'draft_changed';
    expect(buildDatabaseProblemsReport({ document: doc, compareResult: compared }).tables).toEqual(
      [],
    );
    compared.tables[0]!.structureStatus = 'metadata_missing';
    expect(
      buildDatabaseProblemsReport({ document: doc, compareResult: compared }).tables[0]!.problems,
    ).toEqual([{ code: 'metadata_missing' }]);
  });
});

describe('plugin-owned database problem registry', () => {
  const report = () =>
    buildDatabaseProblemsReport({
      document: document(),
      compareResult: comparison(
        document(),
        snapshot({ columns: [{ name: 'VALUE', type: 'INT' }] }),
      ),
    });

  it('updates and resolves the latest node identity without sharing reports across plugin instances', async () => {
    const registry = new DatabaseProblems();
    const other = new DatabaseProblems();
    const notify = vi.fn();
    registry.subscribe(notify);
    const initial = report();
    registry.updateReport('file', initial);
    registry.updateReport('file', report());
    expect(notify).toHaveBeenCalledTimes(1);
    expect(other.getReport('file').tables).toEqual([]);
    const locate = vi.fn().mockResolvedValue('located');
    registry.registerLocator('file', locate);
    const renamed = { ...initial.tables[0]!, tableName: 'RENAMED' };
    registry.updateReport('file', { tables: [renamed] });
    expect(await registry.locate('file', initial.tables[0]!.key)).toBe('located');
    expect(locate).toHaveBeenCalledWith(renamed);
    registry.updateReport('file', { tables: [] });
    expect(await registry.locate('file', initial.tables[0]!.key)).toBe('not-found');
    expect(locate).toHaveBeenCalledTimes(1);
  });

  it('ignores old renderer cleanup and emits diagnostics from the same latest report', async () => {
    const registry = new DatabaseProblems();
    const oldCleanup = registry.registerLocator('file', vi.fn());
    const newLocate = vi.fn().mockResolvedValue('cancelled');
    const cleanup = registry.registerLocator('file', newLocate);
    registry.updateReport('file', report());
    oldCleanup();
    expect(await registry.locate('file', 'node-a')).toBe('cancelled');
    const provider = createDatabaseProblemsProvider(registry);
    const diagnostics = await provider.provide({ file: { id: 'file', name: '设计', type: 'db' } });
    expect(diagnostics).toHaveLength(databaseProblemCount(registry.getReport('file')));
    expect(diagnostics[0]).toMatchObject({
      code: 'database-er.problems.missing_primary_key',
      anchors: { fileId: 'file', nodeId: 'node-a' },
    });
    cleanup();
    expect(registry.getReport('file').tables).toEqual([]);
    expect(await provider.provide({ file: { id: 'file', type: 'db' } })).toEqual([]);
  });
});
