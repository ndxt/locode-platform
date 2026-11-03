import { describe, expect, it } from 'vitest';
import { buildDisplayNodes, compareDatabaseSchemas, computePhysicalDrift } from './compare';
import { cloneDatabaseSchemaBundle } from './adapters';
import { buildTableOperationRows } from './table-operations';
import { canSyncMetadata } from './compare-kind';
import type {
  DatabaseERDocument,
  DraftTableSnapshot,
  MetadataTableSnapshot,
  PhysicalTableSnapshot,
  SchemaReadStatus,
  TableStructureStatus,
  DeleteIntentAction,
} from './types';

const table = {
  id: 'table',
  tableName: 'ORDERS',
  tableType: 'T',
  position: { x: 0, y: 0 },
  columns: [{ name: 'ID', type: 'INT' }],
};
const document: DatabaseERDocument = {
  id: 'design',
  name: 'design',
  groups: [],
  edges: [],
  nodes: [{ id: 'node', type: 'table', position: table.position, data: table }],
};
function compare(input: {
  draft?: DraftTableSnapshot;
  metadata?: MetadataTableSnapshot;
  physical?: PhysicalTableSnapshot;
  draftReadStatus?: SchemaReadStatus;
  metadataReadStatus?: SchemaReadStatus;
  physicalReadStatus?: SchemaReadStatus;
  draftTableReadStatus?: SchemaReadStatus;
  metadataTableReadStatus?: SchemaReadStatus;
  physicalTableReadStatus?: SchemaReadStatus;
  deleteIntentActions?: DeleteIntentAction[];
  doc?: DatabaseERDocument;
}) {
  const metadata = {
    id: 'db',
    name: 'db',
    tables: input.metadata ? [input.metadata] : [],
    readStatus: input.metadataReadStatus,
    ...(input.metadataTableReadStatus
      ? { tableReadStatus: { ORDERS: input.metadataTableReadStatus } }
      : {}),
  };
  return compareDatabaseSchemas(input.doc ?? document, metadata, {
    deleteIntentActions: input.deleteIntentActions,
    draftSnapshot: {
      id: 'db',
      name: 'db',
      tables: input.draft ? [input.draft] : [],
      readStatus: input.draftReadStatus,
      ...(input.draftTableReadStatus
        ? { tableReadStatus: { ORDERS: input.draftTableReadStatus } }
        : {}),
    },
    physicalDrift: computePhysicalDrift(metadata, {
      tables: input.physical ? [input.physical] : [],
      readStatus: input.physicalReadStatus,
      ...(input.physicalTableReadStatus
        ? { tableReadStatus: { ORDERS: input.physicalTableReadStatus } }
        : {}),
    }),
  });
}

describe('table structure status', () => {
  it.each<[boolean, boolean, boolean, TableStructureStatus]>([
    [true, true, true, 'synced'],
    [false, false, true, 'draft_new'],
    [true, false, true, 'metadata_missing'],
    [false, true, true, 'db_missing'],
    [true, true, false, 'no_draft'],
    [false, true, false, 'db_missing'],
    [true, false, false, 'physical_only'],
    [false, false, false, 'reference_missing'],
  ])('classifies existence DB=%s Meta=%s Draft=%s', (db, meta, draft, expected) => {
    const result = compare({
      physical: db ? table : undefined,
      metadata: meta ? table : undefined,
      draft: draft ? table : undefined,
    });
    expect(result.tables[0]?.structureStatus).toBe(expected);
    expect(buildDisplayNodes(document, result)[0]?.data.structureStatus).toBe(expected);
    expect(buildTableOperationRows(result, 'publish')[0]?.structureStatus).toBe(expected);
  });

  it('separates draft changes from DB drift without using publication markers', () => {
    const changed = { ...table, columns: [...table.columns, { name: 'NOTE', type: 'TEXT' }] };
    expect(compare({ draft: changed, metadata: table, physical: table }).tables[0]).toMatchObject({
      structureStatus: 'draft_changed',
      draftMetadataStatus: 'different',
    });
    for (const draft of [
      table,
      changed,
      { ...changed, columns: [{ name: 'OTHER', type: 'INT' }] },
    ]) {
      const result = compare({
        draft: { ...draft, publishStatus: 'S' },
        metadata: table,
        physical: changed,
      });
      expect(result.tables[0]?.structureStatus).toBe('db_meta_different');
      expect(buildTableOperationRows(result, 'publish')[0]?.eligible).toBe(false);
    }
    expect(
      compare({ draft: { ...table, publishStatus: 'W' }, metadata: table, physical: table })
        .tables[0]?.structureStatus,
    ).toBe('synced');
  });

  it('does not create canvas members for DB-only reverse-engineering candidates', () => {
    const result = compare({ physical: table, doc: { ...document, nodes: [] } });
    expect(result.tables[0]?.structureStatus).toBe('physical_only');
    expect(buildDisplayNodes({ ...document, nodes: [] }, result)).toEqual([]);
    expect(buildTableOperationRows(result, 'sync')).toEqual([]);
  });

  it('keeps a DB-only design member visible but excludes it from single-table and group sync', () => {
    const result = compare({ physical: table });
    const node = buildDisplayNodes(document, result)[0]!;
    expect(node.data).toMatchObject({
      tableName: 'ORDERS',
      structureStatus: 'physical_only',
      physicalDriftStatus: 'physical_only',
      compareKind: 'physical_only',
    });
    expect(node.data.hasDraftTable).not.toBe(true);
    expect(canSyncMetadata(node.data)).toBe(false);
    expect(buildTableOperationRows(result, 'sync')).toEqual([]);
    expect(buildTableOperationRows(result, 'publish')).toHaveLength(1);
    expect(buildTableOperationRows(result, 'revert')).toHaveLength(1);
  });

  it('retains normal drafted metadata repair and blocks unread physical-only evidence', () => {
    const missing = compare({ draft: table, physical: table });
    const node = buildDisplayNodes(document, missing)[0]!;
    expect(node.data.structureStatus).toBe('metadata_missing');
    expect(canSyncMetadata(node.data)).toBe(true);
    expect(buildTableOperationRows(missing, 'sync')).toHaveLength(1);
    expect(canSyncMetadata({ ...node.data, structureStatus: 'unverified' })).toBe(false);
    expect(canSyncMetadata({ physicalDriftStatus: 'different' })).toBe(false);
  });

  it.each(['N', 'W', 'S', undefined] as const)(
    'allows verified missing-table rebuild with a real draft regardless of publication marker %s',
    (publishStatus) => {
      const draft = { ...table, publishStatus };
      for (const tableState of [undefined, 'W']) {
        const result = compare({ draft, metadata: { ...table, tableState } });
        expect(buildTableOperationRows(result, 'publish')[0]).toMatchObject({
          structureStatus: 'db_missing',
          eligible: true,
          completed: false,
          pendingRebuild: tableState === 'W',
        });
        expect(buildDisplayNodes(document, result)[0]?.data).toMatchObject({
          structureStatus: 'db_missing',
          hasDraftTable: true,
        });
      }
    },
  );

  it('blocks missing-table rebuild without a real draft or with incomplete source evidence', () => {
    const noDraft = compare({ metadata: { ...table, tableState: 'W' } });
    expect(buildTableOperationRows(noDraft, 'publish')[0]).toMatchObject({
      eligible: false,
      completed: false,
      reason: '没有表结构草稿',
    });
    const metadata = { id: 'db', name: 'db', tables: [table] };
    const documentOnly = compareDatabaseSchemas(document, metadata, {
      physicalDrift: computePhysicalDrift(metadata, { tables: [] }),
    });
    expect(buildTableOperationRows(documentOnly, 'publish')[0]?.eligible).toBe(false);
    expect(buildDisplayNodes(document, documentOnly)[0]?.data.hasDraftTable).not.toBe(true);

    for (const incomplete of [
      { draftTableReadStatus: 'incomplete' as const },
      { metadataTableReadStatus: 'incomplete' as const },
      { physicalTableReadStatus: 'incomplete' as const },
      { physicalReadStatus: 'incomplete' as const },
    ]) {
      const result = compare({
        draft: { ...table, publishStatus: 'S' },
        metadata: table,
        ...incomplete,
      });
      expect(buildTableOperationRows(result, 'publish')[0]).toMatchObject({
        structureStatus: 'unverified',
        eligible: false,
        completed: false,
      });
    }
  });

  it('recognizes completed reverts while DB and Meta still differ', () => {
    const result = compare({
      draft: { ...table, publishStatus: 'S' },
      metadata: table,
      physical: { ...table, columns: [...table.columns, { name: 'EXTERNAL', type: 'TEXT' }] },
    });
    expect(buildTableOperationRows(result, 'revert')[0]).toMatchObject({
      structureStatus: 'db_meta_different',
      completed: true,
    });
  });

  it('does not infer absence or alignment from incomplete reads', () => {
    const cases = [
      compare({ draft: table, metadata: table, physicalReadStatus: 'incomplete' }),
      compare({ draft: table, physical: table, metadataReadStatus: 'incomplete' }),
      compare({ metadata: table, physical: table, draftReadStatus: 'incomplete' }),
      compare({ draft: table, metadata: table, physical: { ...table, readStatus: 'incomplete' } }),
      compare({ draft: table, metadata: { ...table, readStatus: 'incomplete' }, physical: table }),
    ];
    for (const result of cases) {
      expect(result.tables[0]?.structureStatus).toBe('unverified');
      expect(buildTableOperationRows(result, 'publish')[0]?.eligible).toBe(false);
    }
  });

  it('does not treat document snapshots or absent physical evidence as verified sources', () => {
    const metadata = { id: 'db', name: 'db', tables: [table] };
    const fromDocument = compareDatabaseSchemas(document, metadata, {
      physicalDrift: computePhysicalDrift(metadata, { tables: [table] }),
    });
    expect(fromDocument.tables[0]).toMatchObject({
      structureStatus: 'unverified',
      hasDraftTable: false,
    });
    const noPhysical = compareDatabaseSchemas(document, metadata, {
      draftSnapshot: { id: 'db', name: 'db', tables: [table] },
    });
    expect(noPhysical.tables[0]?.structureStatus).toBe('unverified');
    expect(buildDisplayNodes(document, undefined)[0]?.data.structureStatus).toBe('unverified');
  });

  it('uses a completed member read without declaring incomplete resource lists complete', () => {
    const result = compare({
      draft: table,
      draftReadStatus: 'incomplete',
      metadataReadStatus: 'incomplete',
      physicalReadStatus: 'incomplete',
      draftTableReadStatus: 'complete',
      metadataTableReadStatus: 'complete',
      physicalTableReadStatus: 'complete',
    });
    expect(result.draftSnapshot.readStatus).toBe('incomplete');
    expect(result.metadataSnapshot.readStatus).toBe('incomplete');
    expect(result.physicalDrift.physicalReadStatus).toBe('incomplete');
    expect(result.tables[0]?.structureStatus).toBe('draft_new');
  });

  it('invalidates a failed member read and recovers only that member after success', () => {
    for (const status of ['incomplete', 'complete'] as const) {
      const result = compare({
        draft: table,
        metadata: table,
        physical: table,
        draftReadStatus: 'incomplete',
        metadataReadStatus: 'incomplete',
        physicalReadStatus: 'incomplete',
        draftTableReadStatus: status,
        metadataTableReadStatus: status,
        physicalTableReadStatus: status,
      });
      expect(result.tables[0]?.structureStatus).toBe(
        status === 'complete' ? 'synced' : 'unverified',
      );
    }
  });

  it('does not verify retained snapshots for an unavailable resource', () => {
    const result = compare({
      draft: table,
      metadata: table,
      physical: table,
      doc: {
        ...document,
        resources: [{ resourceId: 'db', resourceName: 'db', available: false }],
      },
    });
    expect(result.tables[0]?.structureStatus).toBe('unverified');
    expect(buildTableOperationRows(result, 'publish')[0]?.eligible).toBe(false);
  });

  it('isolates cached read-quality maps when cloning bundles', () => {
    const snapshot = {
      id: 'db',
      name: 'db',
      tables: [],
      tableReadStatus: { ORDERS: 'incomplete' as const },
      tableReadStatusByResource: { db: { ORDERS: 'incomplete' as const } },
    };
    const bundle = {
      scannedAt: 'now',
      draft: snapshot,
      metadata: snapshot,
      physical: snapshot,
      physicalDrift: computePhysicalDrift(snapshot, snapshot),
    };
    const cloned = cloneDatabaseSchemaBundle(bundle);
    cloned.draft.tableReadStatus!.ORDERS = 'complete';
    cloned.metadata.tableReadStatusByResource!.db!.ORDERS = 'complete';
    cloned.physicalDrift.physicalTableReadStatus!.ORDERS = 'complete';
    expect(bundle.draft.tableReadStatus.ORDERS).toBe('incomplete');
    expect(bundle.metadata.tableReadStatusByResource.db.ORDERS).toBe('incomplete');
    expect(bundle.physicalDrift.physicalTableReadStatus?.ORDERS).toBe('incomplete');
  });

  it('distinguishes a drafted column removal from a missing physical field', () => {
    const full = { ...table, columns: [...table.columns, { name: 'NOTE', type: 'TEXT' }] };
    const drafted = compare({ draft: table, metadata: full, physical: full });
    expect(drafted.tables[0]?.structureStatus).toBe('draft_changed');
    expect(drafted.tables[0]?.columns.find((column) => column.columnName === 'NOTE')).toMatchObject(
      { compareKind: 'metadata_only', displayStatus: 'deleted_intent' },
    );
    const dbMissingField = compare({ draft: full, metadata: full, physical: table });
    expect(dbMissingField.tables[0]?.structureStatus).toBe('db_meta_different');
  });

  it.each(['table', 'member'] as const)(
    'does not infer column additions or removals from incomplete %s reads',
    (qualitySource) => {
      const full = { ...table, columns: [...table.columns, { name: 'NOTE', type: 'TEXT' }] };
      const partial = {
        ...table,
        ...(qualitySource === 'table' ? { readStatus: 'incomplete' as const } : {}),
      };
      const draftUnread = compare({
        draft: partial,
        metadata: full,
        physical: full,
        ...(qualitySource === 'member' ? { draftTableReadStatus: 'incomplete' as const } : {}),
      });
      expect(draftUnread.tables[0]?.structureStatus).toBe('unverified');
      expect(
        buildDisplayNodes(document, draftUnread)[0]?.data.columns.find(
          (column) => column.name === 'NOTE',
        ),
      ).toMatchObject({ displayStatus: 'out_of_sync', compareKind: 'metadata_only' });

      const metadataUnread = compare({
        draft: full,
        metadata: partial,
        physical: full,
        ...(qualitySource === 'member' ? { metadataTableReadStatus: 'incomplete' as const } : {}),
      });
      expect(metadataUnread.tables[0]?.structureStatus).toBe('unverified');
      expect(
        buildDisplayNodes(document, metadataUnread)[0]?.data.columns.find(
          (column) => column.name === 'NOTE',
        ),
      ).toMatchObject({ displayStatus: 'out_of_sync', compareKind: 'physical_only' });

      const metadataAbsentFromPartialRead = compare({
        draft: full,
        physical: full,
        ...(qualitySource === 'member'
          ? { metadataTableReadStatus: 'incomplete' as const }
          : { metadataReadStatus: 'incomplete' as const }),
      });
      expect(metadataAbsentFromPartialRead.tables[0]?.structureStatus).toBe('unverified');
      expect(
        buildDisplayNodes(document, metadataAbsentFromPartialRead)[0]?.data.columns.find(
          (column) => column.name === 'NOTE',
        ),
      ).toMatchObject({ displayStatus: 'out_of_sync', compareKind: 'physical_only' });

      const explicitRemoval = compare({
        draft: partial,
        metadata: full,
        physical: full,
        draftTableReadStatus: 'incomplete',
        deleteIntentActions: [
          { kind: 'column', tableName: 'ORDERS', columnName: 'NOTE', action: 'delete' },
        ],
      });
      expect(
        explicitRemoval.tables[0]?.columns.find((column) => column.columnName === 'NOTE'),
      ).toMatchObject({ displayStatus: 'deleted_intent', compareKind: 'delete_intent' });
    },
  );
});
