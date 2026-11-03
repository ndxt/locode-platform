import { sameFileContent } from '@shenbi/editor-core';
import { serializeDesignDocument } from './design-document-save';
import { migrateTableDesign, type TableDesignTable } from './table-design-migration';
import { tableIdentityKey } from './table-identity';
import type { DatabaseERDocument } from './types';

const identity = (table: TableDesignTable) => tableIdentityKey(table.resourceId, table.tableName);

function tableLookup(tables: readonly TableDesignTable[]) {
  const byId = new Map(tables.map((table) => [table.id, table]));
  const byIdentity = new Map(tables.map((table) => [identity(table), table]));
  return (table: TableDesignTable) => byId.get(table.id) ?? byIdentity.get(identity(table));
}

/** Adopt a raw saved baseline while retaining later explicit source edits. */
export function acknowledgeDesignDocument(
  document: DatabaseERDocument,
  savedContent: Record<string, unknown>,
  predecessorSource: Record<string, unknown> | undefined = document.tableDesignSource,
): DatabaseERDocument {
  const current = serializeDesignDocument(document);
  const saved = migrateTableDesign(savedContent);
  const savedTables = savedContent.tables as TableDesignTable[];
  const previous = predecessorSource ? migrateTableDesign(predecessorSource).tables : [];
  const findCurrent = tableLookup(current.tables);
  const findPrevious = tableLookup(previous);
  const retained = new Set<TableDesignTable>();
  const tables = savedTables.map((table) => {
    const live = findCurrent(table);
    if (!live) return table;
    retained.add(live);
    const before = findPrevious(live);
    if (!before || identity(before) !== identity(live)) return live;
    const sources = { ...table.sources };
    for (const layer of new Set([...Object.keys(before.sources), ...Object.keys(live.sources)])) {
      if (sameFileContent(live.sources[layer], before.sources[layer])) continue;
      if (Object.hasOwn(live.sources, layer)) sources[layer] = live.sources[layer];
      else delete sources[layer];
    }
    return sameFileContent(sources, table.sources) ? table : { ...table, sources };
  });
  for (const live of current.tables) if (!retained.has(live)) tables.push(live);
  const resourceIds = new Set(saved.resources.map((resource) => resource.resourceId));
  const addedResources = current.resources.filter(
    (resource) => !resourceIds.has(resource.resourceId),
  );
  const source =
    addedResources.length === 0 && sameFileContent(tables, savedTables)
      ? savedContent
      : {
          ...savedContent,
          tables,
          ...(addedResources.length ? { resources: [...saved.resources, ...addedResources] } : {}),
        };
  return { ...document, tableDesignSource: source };
}
