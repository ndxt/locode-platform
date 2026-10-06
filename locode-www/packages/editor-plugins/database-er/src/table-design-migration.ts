import { ErDisplayError, erMessage } from './i18n';
import { tableIdentityKey, type DatabaseDesignResource } from './table-identity';

type JsonObject = Record<string, unknown>;
export interface TableDesignTable extends JsonObject {
  id: string;
  resourceId: string;
  tableName: string;
  sources: JsonObject;
}
export interface TableDesignV2 extends JsonObject {
  type: 'database-er-module-table-design';
  format: 'unified';
  version: 2;
  resources: DatabaseDesignResource[];
  tables: TableDesignTable[];
  graph: JsonObject;
}

const record = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Explicit, pure V1 migration. Never invents table IDs, layouts or an associated database. */
export function migrateTableDesign(value: unknown): TableDesignV2 {
  if (!record(value) || value.type !== 'database-er-module-table-design') {
    throw new ErDisplayError(erMessage('ui.documentInvalid'));
  }
  // Resource binding used to create empty files before their first ER save.
  // Upgrade only the known empty shape; do not discard unknown non-empty structures.
  if (
    ((value.version === 1 && value.format === undefined) ||
      (value.version === 2 &&
        value.managedBy === 'resource-binding' &&
        value.format === 'unified' &&
        record(value.graph) &&
        value.graph.tables === undefined)) &&
    record(value.graph) &&
    ['tables', 'views', 'relations'].every(
      (key) =>
        !(value as JsonObject)[key] ||
        (Array.isArray((value as JsonObject)[key]) &&
          ((value as JsonObject)[key] as unknown[]).length === 0),
    ) &&
    ['nodes', 'edges'].every(
      (key) =>
        !(value as { graph: JsonObject }).graph[key] ||
        (Array.isArray((value as { graph: JsonObject }).graph[key]) &&
          ((value as { graph: JsonObject }).graph[key] as unknown[]).length === 0),
    )
  ) {
    value = {
      ...value,
      format: 'unified',
      tables: [],
      graph: { ...value.graph, tables: [], tableIds: [], relations: [] },
    };
  }
  if (!record(value)) throw new ErDisplayError(erMessage('ui.documentInvalid'));
  if (value.format !== 'unified' || (value.version !== 1 && value.version !== 2)) {
    throw new ErDisplayError(erMessage('ui.documentVersionUnsupported'));
  }
  if (!record(value.graph) || !Array.isArray(value.tables))
    throw new ErDisplayError(erMessage('ui.documentIncomplete'));
  const resourceId = text(value.resourceId);
  const resources: DatabaseDesignResource[] =
    value.version === 1
      ? resourceId
        ? [{ resourceId, resourceName: text(value.resourceName) || resourceId }]
        : []
      : Array.isArray(value.resources)
        ? value.resources.map((resource) => {
            if (!record(resource) || !text(resource.resourceId)) {
              throw new ErDisplayError(erMessage('ui.documentDatabaseInvalid'));
            }
            return {
              ...resource,
              resourceId: text(resource.resourceId),
              resourceName: text(resource.resourceName) || text(resource.resourceId),
            } as DatabaseDesignResource;
          })
        : [];
  const resourceIds = new Set(resources.map((resource) => resource.resourceId));
  if (resourceIds.size !== resources.length)
    throw new ErDisplayError(erMessage('ui.documentDatabaseDuplicate'));
  const identities = new Set<string>();
  const nodeIds = new Set<string>();
  const tables = value.tables.map((table): TableDesignTable => {
    if (!record(table) || !text(table.id) || !text(table.tableName) || !record(table.sources)) {
      throw new ErDisplayError(erMessage('ui.documentTableIncomplete'));
    }
    const owner = value.version === 1 ? resourceId : text(table.resourceId);
    if (!owner || !resourceIds.has(owner)) {
      throw new ErDisplayError(
        erMessage('ui.tableHasNoDatabaseAssociationSelectADatabaseBeforeSaving', {
          value1: text(table.tableName),
        }),
      );
    }
    const identity = tableIdentityKey(owner, text(table.tableName));
    if (identities.has(identity) || nodeIds.has(text(table.id))) {
      throw new ErDisplayError(
        erMessage('ui.tableHasAConflictingIdentityOrCanvasNodeID', {
          value1: text(table.tableName),
        }),
      );
    }
    identities.add(identity);
    nodeIds.add(text(table.id));
    return {
      ...table,
      id: table.id as string,
      tableName: table.tableName as string,
      resourceId: owner,
      sources: { ...table.sources },
    };
  });
  const tableByNode = new Map(tables.map((table) => [table.id, table]));
  const graph = {
    ...value.graph,
    ...(Array.isArray(value.graph.tables)
      ? {
          tables: value.graph.tables.map((node) => {
            if (!record(node)) throw new ErDisplayError(erMessage('ui.documentLayoutInvalid'));
            const table = tableByNode.get(text(node.id));
            const { groupId, ...layout } = node;
            return {
              ...layout,
              groupIds: Array.isArray(node.groupIds)
                ? node.groupIds
                : text(groupId)
                  ? [text(groupId)]
                  : [],
              ...(table ? { resourceId: table.resourceId } : {}),
            };
          }),
        }
      : {}),
  };
  // Preserve extension fields and source snapshots; V2 consumers only use resources[].
  const migrated: TableDesignV2 = {
    ...value,
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources,
    tables,
    graph,
  };
  if (resources.length !== 1) {
    delete migrated.management;
    delete migrated.managedBy;
  }
  return migrated;
}
