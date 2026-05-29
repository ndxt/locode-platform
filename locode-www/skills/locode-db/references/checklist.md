# Locode DB Checklist

Use this checklist before finalizing DB metadata JSON.

- Metadata was created unless the user explicitly rejected DB metadata.
- A bound database resource was found before metadata lookup/creation, or the user selected one from referenceable resources.
- If no bound or referenceable database resource existed, DB metadata work was skipped instead of inventing `.db.json` or `tableId` values.
- Existing bound-resource DB metadata was checked only through hidden `database-er-ai-context` index and the target `database-er-ai-table-context` file.
- ER raw graph JSON, module `table-design`, old `__db` / `__meta` sidecars, missing workspace file search results, and non-target table files were not used to infer metadata state.
- Tables with `classification: "metadata_backed"` were treated as metadata-backed even when `hasPhysical: true`.
- Only tables whose derived context explicitly says `classification: "physical_only"` triggered a sync-vs-SQL question.
- Physical-only tables were handled explicitly: the user chose metadata sync before metadata nodes were used, or chose SQL nodes instead.
- Metadata-backed tables with `hasPhysical: false` were treated as metadata with a missing physical-table warning, not as physical-only.
- Metadata node `tableId` resolution used target table context `metadataTableId`; after sync, the derived index and target table context were refreshed before using metadata nodes.
- No layout/unified/physical id such as `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, `physicalTableId`, a Gateway node id, an API id, or a generated short id for an already-synced table was used as a metadata `tableId`.
- Output does not recreate built-in user, organization, role, permission, or approval runtime metadata.
- DB document id is an 8-character lowercase hex id.
- File uses a clear suffix such as `<业务>元数据.db.json`.
- Top-level object has `id`, `name`, `databaseType`, `nodes`, `edges`, and `groups`.
- Every generated table node has an 8-character lowercase hex `id`, `type: "table"`, `position`, `data.tableName`, and `data.columns`; existing backend-synced metadata keeps its real metadata `tableId`.
- Every table has a not-null primary key column.
- Every generated column has `name`, `propertyName`, and `type`.
- Column labels and comments explain business meaning.
- Physical column names are documented as DB/table names; page/API fields use the metadata column's `propertyName`.
- User-facing metadata column summaries show `propertyName` first; physical `name` appears only as secondary DB mapping detail.
- `data.groupId` values match existing `groups`.
- Relation edges reference existing table node ids and use a valid relation type.
- Single-table APIs can use the generated metadata through `query` and `update` nodes.
- Single-table APIs that reuse existing metadata use the real metadata `tableId` from target `database-er-ai-table-context.metadataTableId`.
