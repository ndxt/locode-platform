import { assertLiveTableDesignStructure } from './table-design-structure';
import { ErDisplayError, erMessage } from './i18n';
import type { DatabaseERDocument } from './types';
import { migrateTableDesign, type TableDesignV2 } from './table-design-migration';
import { tableIdentityKey } from './table-identity';
import { readTableBusinessProperties } from './table-properties';

export function workingDesignContent(document: DatabaseERDocument): Record<string, unknown> {
  return document.docId || document.tableDesignSource
    ? serializeDesignDocument(document)
    : (document as unknown as Record<string, unknown>);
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
  const tables = document.nodes.map((node) => {
    const resourceId =
      node.data.resourceId ?? (resources.length === 1 ? resources[0]!.resourceId : undefined);
    if (!resourceId || !resources.some((r) => r.resourceId === resourceId))
      throw new ErDisplayError(
        erMessage('ui.tableHasNoExplicitDatabaseIdentity', { value1: node.data.tableName }),
      );
    const original = originals.get(tableIdentityKey(resourceId, node.data.tableName));
    const sources = { ...original?.sources };
    if (node.data.draftTableId)
      sources.draft = {
        ...(sources.draft as Record<string, unknown> | undefined),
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
        columns: node.data.columns.map((column) => ({ ...column })),
      };
    if (!sources.metadata && node.data.metadataTableId)
      sources.metadata = {
        id: node.data.metadataTableId,
        tableName: node.data.tableName,
        columns: node.data.columns,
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
