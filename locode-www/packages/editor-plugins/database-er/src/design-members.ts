import { ErDisplayError, erMessage } from './i18n';
import { normalizeDatabaseIdentifier } from './table-identity';
import type { DatabaseERDocument, DatabaseResourceSummary, DatabaseSchemaBundle } from './types';
import { ALL_DATABASE_GROUP_ID } from './document';

/** Add memberships only. Each database/table keeps one canvas node and one shared draft. */
export function addDesignMembers(
  document: DatabaseERDocument,
  resource: DatabaseResourceSummary,
  tableNames: string[],
  bundle: DatabaseSchemaBundle,
  groupId: string,
): DatabaseERDocument {
  const part = bundle.byResource?.[resource.serviceId] ?? bundle;
  const names = new Set(tableNames.map(normalizeDatabaseIdentifier));
  const nodes = document.nodes.map((node) => {
    if (
      node.data.resourceId !== resource.serviceId ||
      !names.delete(normalizeDatabaseIdentifier(node.data.tableName))
    )
      return node;
    return {
      ...node,
      data: {
        ...node.data,
        groupIds:
          groupId === ALL_DATABASE_GROUP_ID
            ? (node.data.groupIds ?? [])
            : [...new Set([...(node.data.groupIds ?? []), groupId])],
      },
    };
  });
  for (const name of names) {
    const draft = part.draft.tables.find(
      (table) => normalizeDatabaseIdentifier(table.tableName) === name,
    );
    const metadata = part.metadata.tables.find(
      (table) => normalizeDatabaseIdentifier(table.tableName) === name,
    );
    const table = draft ?? metadata;
    if (!table)
      throw new ErDisplayError(
        erMessage('ui.tableHasNoDesignOrMetadataToReferenceRefreshAndRetry', { value1: name }),
      );
    nodes.push({
      id: crypto.randomUUID(),
      type: 'table',
      position: { x: (nodes.length % 4) * 300, y: Math.floor(nodes.length / 4) * 240 },
      data: {
        resourceId: resource.serviceId,
        tableName: table.tableName,
        columns: table.columns,
        ...(draft ? { draftTableId: draft.id } : {}),
        ...(metadata ? { metadataTableId: metadata.id } : {}),
        groupIds: groupId === ALL_DATABASE_GROUP_ID ? [] : [groupId],
      },
    });
  }
  const resources = document.resources?.some((item) => item.resourceId === resource.serviceId)
    ? document.resources
    : [
        ...(document.resources ?? []),
        { resourceId: resource.serviceId, resourceName: resource.serviceName },
      ];
  return { ...document, resources, nodes };
}
