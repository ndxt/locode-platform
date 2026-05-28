# Locode DB Checklist

Use this checklist before finalizing DB metadata JSON.

- Metadata was created unless the user explicitly rejected DB metadata.
- A bound database resource was found before metadata lookup/creation, or the user selected one from referenceable resources.
- If no bound or referenceable database resource existed, DB metadata work was skipped instead of inventing `.db.json` or `tableId` values.
- Existing DB metadata was checked in normal DB documents, hidden Locode resource drafts, and module table-design / metadata snapshots before creating anything new.
- Physical-only tables were handled explicitly: the user chose metadata sync before metadata nodes were used, or chose SQL nodes instead.
- Grey ER tables were classified by source: `physical_only` was not treated as metadata, and `metadata_only` was not treated as a physical table.
- No layout/unified/physical id such as `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, or a physical table id was used as a metadata `tableId`.
- Output does not recreate built-in user, organization, role, permission, or approval runtime metadata.
- DB document id is an 8-character lowercase hex id.
- File uses a clear suffix such as `<业务>元数据.db.json`.
- Top-level object has `id`, `name`, `databaseType`, `nodes`, `edges`, and `groups`.
- Every generated table node has an 8-character lowercase hex `id`, `type: "table"`, `position`, `data.tableName`, and `data.columns`; existing backend-synced metadata keeps its real metadata `tableId`.
- Every table has a not-null primary key column.
- Every generated column has `name`, `propertyName`, and `type`.
- Column labels and comments explain business meaning.
- Physical column names are documented as DB/table names; page/API fields use the metadata column's `propertyName`.
- `data.groupId` values match existing `groups`.
- Relation edges reference existing table node ids and use a valid relation type.
- Single-table APIs can use the generated metadata through `query` and `update` nodes.
- Single-table APIs that reuse existing metadata use the real metadata `tableId` from `sources.metadata.id`, `metadata.tables[].id`, or metadata table options.
