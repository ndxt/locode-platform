import { resourceDocument } from './resource-partitions';
import { normalizeDatabaseIdentifier } from './table-identity';
import { toTablePropertyValues } from './table-properties';
import type {
  ColumnDef,
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DatabaseType,
  DraftColumnSnapshot,
  DraftDatabaseSnapshot,
  DraftTableSnapshot,
  MetadataColumnSnapshot,
  MetadataDatabaseSnapshot,
  MetadataRelationSnapshot,
  MetadataTableSnapshot,
  PhysicalColumnSnapshot,
  PhysicalColumnDriftState,
  PhysicalDatabaseSnapshot,
  PhysicalDriftResult,
  PhysicalTableSnapshot,
  SchemaColumnSnapshot,
  SchemaReadStatus,
} from './types';

function cloneReadQuality(snapshot: {
  tableReadStatus?: Record<string, SchemaReadStatus>;
  tableReadStatusByResource?: Record<string, Record<string, SchemaReadStatus>>;
  readStatusByResource?: Record<string, SchemaReadStatus>;
}) {
  return {
    ...(snapshot.tableReadStatus ? { tableReadStatus: { ...snapshot.tableReadStatus } } : {}),
    ...(snapshot.readStatusByResource
      ? { readStatusByResource: { ...snapshot.readStatusByResource } }
      : {}),
    ...(snapshot.tableReadStatusByResource
      ? {
          tableReadStatusByResource: Object.fromEntries(
            Object.entries(snapshot.tableReadStatusByResource).map(([id, status]) => [
              id,
              { ...status },
            ]),
          ),
        }
      : {}),
  };
}

function cloneSchemaColumn<T extends Pick<SchemaColumnSnapshot, 'raw' | 'reference'>>(
  column: T,
): T {
  return {
    ...column,
    ...(column.raw ? { raw: { ...column.raw } } : {}),
    ...(column.reference ? { reference: { ...column.reference } } : {}),
  };
}

export function cloneSchemaTable<
  T extends {
    position: { x: number; y: number };
    columns: SchemaColumnSnapshot[];
    definitionIssues?: DraftTableSnapshot['definitionIssues'];
  },
>(table: T): T {
  return {
    ...table,
    position: { ...table.position },
    columns: table.columns.map(cloneSchemaColumn),
    ...(table.definitionIssues
      ? { definitionIssues: table.definitionIssues.map((issue) => ({ ...issue })) }
      : {}),
  };
}

function clonePhysicalColumnDriftState(column: PhysicalColumnDriftState): PhysicalColumnDriftState {
  return {
    columnName: column.columnName,
    status: column.status,
    ...(column.metadataColumn
      ? { metadataColumn: cloneSchemaColumn<MetadataColumnSnapshot>(column.metadataColumn) }
      : {}),
    ...(column.physicalColumn ? { physicalColumn: cloneSchemaColumn(column.physicalColumn) } : {}),
  };
}

export function cloneDraftDatabaseSnapshot(snapshot: DraftDatabaseSnapshot): DraftDatabaseSnapshot {
  return {
    ...snapshot,
    ...cloneReadQuality(snapshot),
    tables: snapshot.tables.map(cloneSchemaTable),
  };
}

export function cloneMetadataDatabaseSnapshot(
  snapshot: MetadataDatabaseSnapshot,
): MetadataDatabaseSnapshot {
  return {
    ...snapshot,
    ...cloneReadQuality(snapshot),
    tables: snapshot.tables.map(cloneSchemaTable),
    ...(snapshot.relations
      ? { relations: snapshot.relations.map((relation) => cloneMetadataRelation(relation)) }
      : {}),
  };
}

function cloneMetadataRelation(relation: MetadataRelationSnapshot): MetadataRelationSnapshot {
  return {
    ...relation,
    relationDetail: { ...relation.relationDetail },
  };
}

export function clonePhysicalDatabaseSnapshot(
  snapshot: PhysicalDatabaseSnapshot,
): PhysicalDatabaseSnapshot {
  return {
    ...snapshot,
    ...cloneReadQuality(snapshot),
    tables: snapshot.tables.map(cloneSchemaTable),
  };
}

function clonePhysicalDriftResult(drift: PhysicalDriftResult): PhysicalDriftResult {
  return {
    ...drift,
    ...(drift.physicalTableReadStatus
      ? { physicalTableReadStatus: { ...drift.physicalTableReadStatus } }
      : {}),
    ...(drift.metadataTableReadStatus
      ? { metadataTableReadStatus: { ...drift.metadataTableReadStatus } }
      : {}),
    ...(drift.readStatusByResource
      ? {
          readStatusByResource: Object.fromEntries(
            Object.entries(drift.readStatusByResource).map(([id, status]) => [id, { ...status }]),
          ),
        }
      : {}),
    ...(drift.tableReadStatusByResource
      ? {
          tableReadStatusByResource: Object.fromEntries(
            Object.entries(drift.tableReadStatusByResource).map(([id, status]) => [
              id,
              { physical: { ...status.physical }, metadata: { ...status.metadata } },
            ]),
          ),
        }
      : {}),
    tables: drift.tables.map((table) => ({
      ...table,
      ...(table.metadataTable
        ? {
            metadataTable: cloneSchemaTable(table.metadataTable),
          }
        : {}),
      ...(table.physicalTable
        ? {
            physicalTable: cloneSchemaTable(table.physicalTable),
          }
        : {}),
      columns: table.columns.map(clonePhysicalColumnDriftState),
    })),
  };
}

export function cloneDatabaseSchemaBundle(bundle: DatabaseSchemaBundle): DatabaseSchemaBundle {
  return {
    ...bundle,
    ...(bundle.byResource
      ? {
          byResource: Object.fromEntries(
            Object.entries(bundle.byResource).map(([id, part]) => [
              id,
              cloneDatabaseSchemaBundle(part),
            ]),
          ),
        }
      : {}),
    draft: cloneDraftDatabaseSnapshot(bundle.draft),
    metadata: cloneMetadataDatabaseSnapshot(bundle.metadata),
    physical: clonePhysicalDatabaseSnapshot(bundle.physical),
    physicalDrift: clonePhysicalDriftResult(bundle.physicalDrift),
  };
}

export function createEmptyDraftDatabaseSnapshot(input: {
  id: string;
  name: string;
  databaseType?: DatabaseType;
}): DraftDatabaseSnapshot {
  return {
    id: input.id,
    name: input.name,
    ...(input.databaseType ? { databaseType: input.databaseType } : {}),
    tables: [],
  };
}

export function createEmptyMetadataDatabaseSnapshot(input: {
  id: string;
  name: string;
  databaseType?: DatabaseType;
}): MetadataDatabaseSnapshot {
  return {
    id: input.id,
    name: input.name,
    ...(input.databaseType ? { databaseType: input.databaseType } : {}),
    tables: [],
    relations: [],
  };
}

export function createEmptyPhysicalDatabaseSnapshot(input: {
  id: string;
  name: string;
  databaseType?: DatabaseType;
}): PhysicalDatabaseSnapshot {
  return {
    id: input.id,
    name: input.name,
    ...(input.databaseType ? { databaseType: input.databaseType } : {}),
    tables: [],
  };
}

function createEmptyPhysicalDriftResult(): PhysicalDriftResult {
  return {
    source: 'unverified',
    readStatus: 'incomplete',
    physicalReadStatus: 'incomplete',
    metadataReadStatus: 'incomplete',
    tables: [],
    matchedCount: 0,
    metadataMissingCount: 0,
    physicalOnlyCount: 0,
    driftedTableCount: 0,
    driftedColumnCount: 0,
  };
}

export function createDatabaseSchemaBundle(input: {
  scannedAt?: string;
  draft: DraftDatabaseSnapshot;
  metadata: MetadataDatabaseSnapshot;
  physical: PhysicalDatabaseSnapshot;
  physicalDrift?: PhysicalDriftResult;
}): DatabaseSchemaBundle {
  return {
    scannedAt: input.scannedAt ?? new Date().toISOString(),
    draft: cloneDraftDatabaseSnapshot(input.draft),
    metadata: cloneMetadataDatabaseSnapshot(input.metadata),
    physical: clonePhysicalDatabaseSnapshot(input.physical),
    physicalDrift: input.physicalDrift
      ? clonePhysicalDriftResult(input.physicalDrift)
      : createEmptyPhysicalDriftResult(),
  };
}

function toPersistedColumnSnapshot(
  column: DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
): ColumnDef {
  return {
    ...cloneSchemaColumn(column),
    name: normalizeDatabaseIdentifier(column.name),
  };
}

function resolveBaseSnapshotTables(
  bundle: DatabaseSchemaBundle,
): Array<DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot> {
  const tableByName = new Map<
    string,
    DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot
  >();
  const appendMissingTables = (
    tables: Array<DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot>,
  ): void => {
    for (const table of tables) {
      const tableName = normalizeDatabaseIdentifier(table.tableName);
      if (!tableByName.has(tableName)) {
        tableByName.set(tableName, table);
      }
    }
  };

  appendMissingTables(bundle.metadata.tables);
  // The saved draft owns the document structure; other snapshots remain comparison baselines.
  for (const table of bundle.draft.tables) {
    tableByName.set(normalizeDatabaseIdentifier(table.tableName), table);
  }
  appendMissingTables(bundle.physical.tables);

  return Array.from(tableByName.values());
}

export function syncDocumentWithSchemaBundle(
  document: DatabaseERDocument,
  bundle: DatabaseSchemaBundle,
): DatabaseERDocument {
  if (!bundle.byResource && document.resources && document.resources.length > 1) {
    return syncDocumentWithSchemaBundle(document, {
      ...bundle,
      byResource: { [bundle.draft.id]: bundle },
    });
  }
  if (bundle.byResource && document.resources) {
    const resources = document.resources.map((resource) => {
      const source = bundle.byResource![resource.resourceId];
      const databaseType =
        source?.metadata.databaseType ??
        source?.physical.databaseType ??
        source?.draft.databaseType;
      return databaseType ? { ...resource, databaseType } : resource;
    });
    const nodes = resources.flatMap((resource) => {
      const partition = resourceDocument(document, resource);
      const source = bundle.byResource![resource.resourceId];
      return (source ? syncDocumentWithSchemaBundle(partition, source) : partition).nodes.map(
        (node) => ({ ...node, data: { ...node.data, resourceId: resource.resourceId } }),
      );
    });
    return { ...document, resources, nodes };
  }
  const included = new Set(
    document.nodes.map((node) => normalizeDatabaseIdentifier(node.data.tableName)),
  );
  const baseTables = resolveBaseSnapshotTables(bundle).filter(
    (table) => !document.docId || included.has(normalizeDatabaseIdentifier(table.tableName)),
  );
  const nextName = document.docId
    ? document.name
    : bundle.draft.name || bundle.metadata.name || bundle.physical.name || document.name;
  const nextDatabaseType =
    bundle.draft.databaseType ??
    bundle.metadata.databaseType ??
    bundle.physical.databaseType ??
    document.databaseType;
  if (baseTables.length === 0) {
    return {
      ...document,
      name: nextName,
      ...(nextDatabaseType ? { databaseType: nextDatabaseType } : {}),
    };
  }

  const existingNodeByName = new Map(
    document.nodes.map((node) => [normalizeDatabaseIdentifier(node.data.tableName), node]),
  );
  const nextNodes = baseTables.map((table, index) => {
    const tableName = normalizeDatabaseIdentifier(table.tableName);
    const existingNode = existingNodeByName.get(tableName);
    const draft = bundle.draft.tables.find(
      (item) => normalizeDatabaseIdentifier(item.tableName) === tableName,
    );
    const metadata = bundle.metadata.tables.find(
      (item) => normalizeDatabaseIdentifier(item.tableName) === tableName,
    );
    const groupIds =
      existingNode?.data.groupIds ?? ('groupIds' in table ? table.groupIds : undefined);
    return {
      id: existingNode?.id ?? table.id ?? `table-${index + 1}`,
      type: 'table' as const,
      position: existingNode?.position ?? { ...table.position },
      data: {
        ...existingNode?.data,
        ...(table.resourceId ? { resourceId: table.resourceId } : {}),
        ...(draft?.id ? { draftTableId: draft.id } : {}),
        ...(draft?.draftFingerprint ? { draftFingerprint: draft.draftFingerprint } : {}),
        ...(metadata?.id ? { metadataTableId: metadata.id } : {}),
        ...toTablePropertyValues(table),
        tableName,
        ...('tableType' in table && table.tableType ? { tableType: table.tableType } : {}),
        ...('indexes' in table && table.indexes ? { indexes: table.indexes } : {}),
        ...('viewSql' in table && table.viewSql !== undefined ? { viewSql: table.viewSql } : {}),
        columns: table.columns.map((column) => toPersistedColumnSnapshot(column)),
        ...(groupIds ? { groupIds } : {}),
      },
    };
  });
  const refreshedByName = new Map(nextNodes.map((node) => [node.data.tableName, node]));
  // File membership and layout survive a partial shared-schema response.
  const nodes = document.docId
    ? document.nodes.map(
        (node) => refreshedByName.get(normalizeDatabaseIdentifier(node.data.tableName)) ?? node,
      )
    : nextNodes;
  const validNodeIds = new Set(nodes.map((node) => node.id));

  return {
    ...document,
    name: nextName,
    ...(nextDatabaseType ? { databaseType: nextDatabaseType } : {}),
    nodes,
    edges: document.edges.filter(
      (edge) => validNodeIds.has(edge.source) && validNodeIds.has(edge.target),
    ),
  };
}
