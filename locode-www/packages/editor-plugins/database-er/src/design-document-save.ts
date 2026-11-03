import { assertLiveTableDesignStructure } from './table-design-structure';
import { syncDocumentWithSchemaBundle } from './adapters';
import { ErDisplayError, erMessage } from './i18n';
import type {
  ColumnDef,
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DatabaseTableTarget,
  DraftTableSnapshot,
  MetadataTableSnapshot,
  PhysicalTableSnapshot,
  SchemaColumnSnapshot,
} from './types';
import { migrateTableDesign, type TableDesignV2 } from './table-design-migration';
import { normalizeDatabaseIdentifier, tableIdentityKey } from './table-identity';
import { readTableBusinessProperties } from './table-properties';

const columnFields = [
  'name',
  'type',
  'label',
  'comment',
  'isPrimaryKey',
  'isForeignKey',
  'length',
  'scale',
  'fieldType',
  'propertyName',
  'notNull',
  'autoIncrement',
  'defaultValue',
  'autoCreateRule',
  'autoCreateCondition',
  'autoCreateParam',
  'referenceType',
  'referenceData',
] as const satisfies readonly (keyof ColumnDef)[];
const runtimeTableFields = [
  'position',
  'groupIds',
  'definitionIssues',
  'readStatus',
  'readError',
  'publishStatusCheckError',
] as const;

/** Source columns retain canonical fields; runtime and native aliases stay outside the contract. */
export function serializeTableDesignColumn<TColumn extends SchemaColumnSnapshot>(
  column: TColumn,
): TColumn {
  return {
    ...Object.fromEntries(
      columnFields.filter((key) => column[key] !== undefined).map((key) => [key, column[key]]),
    ),
    ...(column.raw ? { raw: { ...column.raw } } : {}),
    ...(column.reference ? { reference: { ...column.reference } } : {}),
  } as TColumn;
}

export function serializeTableDesignSource<
  TTable extends DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot,
>(
  table: TTable,
  previous?: Record<string, unknown>,
): Omit<TTable, (typeof runtimeTableFields)[number]> {
  const source: Record<string, unknown> = {
    ...previous,
    ...table,
    columns: table.columns.map(serializeTableDesignColumn),
  };
  for (const key of runtimeTableFields) delete source[key];
  return source as Omit<TTable, (typeof runtimeTableFields)[number]>;
}

export function workingDesignContent(document: DatabaseERDocument): Record<string, unknown> {
  return document.docId || document.tableDesignSource
    ? serializeDesignDocument(document)
    : (document as unknown as Record<string, unknown>);
}

/** Adopt explicit write receipts without persisting unrelated runtime schema refreshes. */
export function applyWrittenSchemaBundle(
  document: DatabaseERDocument,
  bundle: DatabaseSchemaBundle,
  targets: readonly DatabaseTableTarget[],
): DatabaseERDocument {
  const synced = syncDocumentWithSchemaBundle(document, bundle);
  if (!document.docId && !document.tableDesignSource) return synced;
  const source = serializeDesignDocument(document);
  const targetKeys = new Set(
    targets.map((target) => tableIdentityKey(target.resourceId, target.tableName)),
  );
  const tables = source.tables.map((table) => {
    if (!targetKeys.has(tableIdentityKey(table.resourceId, table.tableName))) return table;
    const part = bundle.byResource
      ? bundle.byResource[table.resourceId]
      : bundle.draft.id === table.resourceId
        ? bundle
        : undefined;
    if (!part) return table;
    const sources = { ...table.sources };
    const tableName = normalizeDatabaseIdentifier(table.tableName);
    for (const layer of ['draft', 'metadata', 'physical'] as const) {
      const receipt = part[layer].tables.find(
        (candidate) => normalizeDatabaseIdentifier(candidate.tableName) === tableName,
      );
      const readStatus =
        part[layer].tableReadStatus?.[tableName] ??
        part[layer].tableReadStatusByResource?.[table.resourceId]?.[tableName] ??
        receipt?.readStatus;
      if (readStatus === 'incomplete') continue;
      if (receipt)
        sources[layer] = serializeTableDesignSource(
          receipt,
          sources[layer] as Record<string, unknown> | undefined,
        );
      else if (readStatus === 'complete') delete sources[layer];
    }
    return { ...table, sources };
  });
  return { ...synced, tableDesignSource: { ...source, tables } };
}

/** Host-visible working content, including inactive-tab saves. Contains no live editor buffers. */
export function serializeDesignDocument(document: DatabaseERDocument): TableDesignV2 {
  const previous = document.tableDesignSource
    ? migrateTableDesign(document.tableDesignSource)
    : undefined;
  const resources = document.resources ?? [];
  const originals = new Map(
    previous?.tables.map((table) => [tableIdentityKey(table.resourceId, table.tableName), table]),
  );
  const originalsById = new Map(previous?.tables.map((table) => [table.id, table]));
  const tables = document.nodes.map((node) => {
    const resourceId =
      node.data.resourceId ?? (resources.length === 1 ? resources[0]!.resourceId : undefined);
    if (!resourceId || !resources.some((r) => r.resourceId === resourceId))
      throw new ErDisplayError(
        erMessage('ui.tableHasNoExplicitDatabaseIdentity', { value1: node.data.tableName }),
      );
    const sameIdentity = originals.get(tableIdentityKey(resourceId, node.data.tableName));
    const original = sameIdentity ?? originalsById.get(node.id);
    const sources = { ...original?.sources };
    if (!sameIdentity) {
      delete sources.draft;
      delete sources.metadata;
      delete sources.physical;
    }
    if (!sameIdentity && node.data.draftTableId)
      sources.draft = {
        ...(original?.sources.draft as Record<string, unknown> | undefined),
        id: node.data.draftTableId,
        ...(node.data.draftFingerprint ? { draftFingerprint: node.data.draftFingerprint } : {}),
        tableName: node.data.tableName,
        ...(node.data.tableType ? { tableType: node.data.tableType } : {}),
        ...(node.data.indexes
          ? {
              indexes: node.data.indexes.map((index) => ({
                ...index,
                indexFields: [...index.indexFields],
              })),
            }
          : {}),
        ...(node.data.viewSql !== undefined ? { viewSql: node.data.viewSql } : {}),
        ...(typeof node.data.tableLabelName === 'string'
          ? { tableLabelName: node.data.tableLabelName }
          : {}),
        ...(typeof node.data.tableComment === 'string'
          ? { tableComment: node.data.tableComment }
          : {}),
        ...readTableBusinessProperties(node.data),
        columns: node.data.columns.map(serializeTableDesignColumn),
      };
    if (!sameIdentity && node.data.metadataTableId)
      sources.metadata = {
        ...(original?.sources.metadata as Record<string, unknown> | undefined),
        id: node.data.metadataTableId,
        tableName: node.data.tableName,
        columns: node.data.columns.map(serializeTableDesignColumn),
      };
    return { ...original, id: node.id, resourceId, tableName: node.data.tableName, sources };
  });
  const previousLayouts = Array.isArray(previous?.graph.tables)
    ? (previous.graph.tables as Array<Record<string, unknown>>)
    : [];
  const result: TableDesignV2 = {
    ...previous,
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources,
    tables,
    graph: {
      ...previous?.graph,
      id: document.id,
      name: document.name,
      databaseType: document.databaseType,
      viewport: document.viewport,
      tableIds: tables.map((t) => t.id),
      groups: document.groups,
      tables: document.nodes.map((node, i) => ({
        ...previousLayouts.find((item) => item.id === node.id),
        id: node.id,
        resourceId: tables[i]!.resourceId,
        tableName: node.data.tableName,
        position: node.position,
        groupIds: node.data.groupIds ?? [],
      })),
      relations: document.edges.map((edge) => ({
        ...(Array.isArray(previous?.graph.relations)
          ? (previous.graph.relations as Array<Record<string, unknown>>).find(
              (item) => item.id === edge.id,
            )
          : {}),
        ...edge,
        ...edge.data,
      })),
    },
  };
  if (resources.length !== 1) {
    delete result.management;
    delete result.managedBy;
  }
  assertLiveTableDesignStructure(result);
  return result;
}
