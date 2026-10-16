import type { LocodeDatabaseReadContextResult } from './types.js';

/** Model-facing discovery only. Native verification and internal editor reads bypass this view. */
export function projectDatabaseContext(
  read: LocodeDatabaseReadContextResult,
  options: { selected: boolean; offset: number; limit: number },
) {
  const { raw: _resourceRaw, ...resource } = read.resource;
  const tableContext = read.tableContext ? { ...read.tableContext } : undefined;
  if (tableContext) {
    // Catalog rows can omit lazy draft content; their computed fingerprint is not an edit baseline.
    const { draftFingerprint: _catalogFingerprint, ...rawTable } = tableContext.rawTable;
    tableContext.rawTable = rawTable;
    // These views alias columns in readContext; keep distinct metadata/draft values.
    delete tableContext.metadataColumns;
    if (tableContext.columnsSource === 'draft') delete tableContext.draftColumns;
  }
  const selected = options.selected
    ? read.context.tables.filter((table) => table.tableId === tableContext?.tableId)
    : [...read.context.tables].sort((a, b) => a.tableId.localeCompare(b.tableId));
  const page = selected.slice(options.offset, options.offset + options.limit);
  const ids = new Set(page.map((table) => table.metadataTableId ?? table.tableId));
  const relations = read.context.relations?.filter(
    (relation) => ids.has(relation.parentTableId) || ids.has(relation.childTableId),
  );
  const nextOffset = options.offset + page.length;
  return {
    resource,
    scope: options.selected ? 'target' : 'catalog-page',
    catalogTableCount: read.context.tables.length,
    tablePage: {
      offset: options.offset,
      limit: options.limit,
      total: selected.length,
      hasMore: nextOffset < selected.length,
      nextOffset: nextOffset < selected.length ? nextOffset : null,
    },
    context: {
      ...read.context,
      tables: page.map(({ raw: _raw, ...table }) => table),
      ...(relations?.length ? { relations } : { relations: undefined }),
    },
    ...(tableContext ? { tableContext } : {}),
    issues: read.issues,
    discovery:
      'Catalog pages are live, sorted by tableId; follow nextOffset for the complete catalog and restart if it changes. A selector returns only that table and its relations. columnsSource identifies columns; editable draft columns use draftColumns when metadata exists, otherwise columns. For draft saves, expectedFingerprint must use tableContext.draftFingerprint from the complete native draft read. rawTable contains descriptive table properties, not a separate edit baseline. Use verificationLayer for fresh complete structural evidence. This view does not prove publication or business behavior.',
  };
}
