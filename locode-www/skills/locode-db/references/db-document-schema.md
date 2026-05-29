# Locode DB Document Schema

Use this reference when writing `.db` metadata JSON. Source contracts are in `packages/editor-plugins/database-er/src/types.ts`, `document.ts`, `adapters.ts`, and `apps/locode-shell/src/locode/database-resource-host.ts`.

## Top-Level Document

The runtime document is `DatabaseERDocument`:

- `id`: DB document id. In generated Locode output, use an 8-character lowercase hex id.
- `name`: database metadata document name.
- `databaseType`: optional; use `generic`, `mysql`, `oracle`, `postgresql`, or `sqlserver`.
- `nodes`: table graph nodes; generated table node ids use the same 8-character lowercase hex rule.
- `edges`: relation graph edges.
- `groups`: table groups shown in the ER sidebar.
- `templateVersion`: optional marker such as `locode-db-v1`.
- `viewport`: optional `{ x, y, zoom }`.

Locode shell queries and creates these files through file type `db`. Local exported examples may use `.db.json`.

## Existing Locode Resource Storage

Bound DB resources have two different data paths:

- Module `table-design` is the runtime authority for ER display, layout, diff, physical scan, and
  metadata sync results. It is not an AI file-reading source.
- The local DB files exposed to AI for a bound DB resource are hidden derived context files:
  the index `__db_resource__<serviceId>__context` with JSON
  `type: "database-er-ai-context"`, plus one target-table detail file
  `__db_resource__<serviceId>__table__<tableKey>` with JSON
  `type: "database-er-ai-table-context"`. All use VFS file type `db`.

The shell derives the AI index and single-table context files from module `table-design` on open,
metadata sync, physical scan, and layout save. Raw ER graph JSON is kept in module data/runtime
memory only and must not be read by AI as metadata evidence.

The derived index is intentionally compact. It may include:

- `resourceId`, `resourceName`, and `scannedAt`.
- `tables[]` with `tableName`, label/comment fields, `hasMetadata`, `hasPhysical`, `hasDraft`,
  `classification`, `metadataTableId`, `tableContextFileId`, and `tableContextFileName`.

The target single-table context may include:

- Resource identity and table identity: `resourceId`, `resourceName`, `tableKey`, `tableName`,
  label/comment, `classification`, `metadataTableId`, `physicalTableId`, and `draftTableId`.
- `columnsSource`.
- `columns[]` with physical `name`, runtime `propertyName`, type, primary key, nullability, and
  comment/label fields.

Use `database-er-ai-context` only to find the target table and its table context file. Use the
target `database-er-ai-table-context.metadataTableId` as the only valid Gateway metadata
`query` / `update` `tableId`. A table with `classification: "metadata_backed"` is usable by
metadata nodes. A table with `classification: "physical_only"` is a real physical table but has no
usable metadata id; ask whether to trigger the physical-table metadata sync operation or use SQL.
When the sync path is chosen, use `mcp__locode_db__sync_metadata` if available, otherwise use the
ER/host sync operation. Do not treat creating a local `.db.json` file as metadata sync for an
existing physical table.

Do not read every `database-er-ai-table-context` file by default. Read only the target table detail
file unless the user explicitly asks for cross-table analysis.

Do not reinterpret ER raw graph, module `table-design`, old `__db` / `__meta` sidecars, or workspace
file-search misses to classify a table. If the derived context is not available, say the DB AI
context is unavailable and ask the user to open/refresh/sync the DB resource.

Do not confuse display/layout ids with metadata ids. These values are never valid metadata
`tableId` values for Gateway nodes: ER table node ids, `table:USERS`, `graph.tableIds[]`,
`draftTableId`, `physicalTableId`, Gateway node ids, API ids, or a newly generated short id when
`metadataTableId` exists.

The presence or absence of column `propertyName` is not the metadata existence test. The
classification and `metadataTableId` in the derived context decide whether metadata nodes are valid.

## Table Node

Each table is a React Flow node:

```json
{
  "id": "7a3e9b24",
  "type": "table",
  "position": { "x": 80, "y": 80 },
  "data": {
    "tableName": "ATTENDANCE_APPROVAL",
    "groupId": "group-attendance",
    "columns": []
  }
}
```

Required fields:

- `id`: table node id; generated Locode output must use an 8-character lowercase hex id such as `7a3e9b24`.
- `type`: always `table`.
- `position`: object with numeric `x` and `y`.
- `data.tableName`: physical metadata table name.
- `data.columns`: column list.

Optional fields:

- `data.groupId`: must match an existing group id when present.
- `data.syncState`: `added`, `modified`, `deleted`, or `synced`.

## Column Contract

Each column follows `ColumnDef`:

- `name`: physical column name.
- `propertyName`: lowerCamelCase runtime field key used by PageSchema and Gateway API payloads.
- `type`: database type such as `VARCHAR(64)`, `DATE`, `TIMESTAMP`, `DECIMAL(18,2)`.
- `fieldLabelName`: optional user-facing field label.
- `comment`: optional business description.
- `isPrimaryKey`: optional boolean.
- `isForeignKey`: optional boolean.
- `notNull`: optional boolean.
- `autoIncrement`: optional boolean.
- `defaultValue`: optional string.
- `syncState`: optional `added`, `modified`, `deleted`, or `synced`.

Use one not-null primary key unless the user gives an existing composite-key design. Common audit columns are `CREATE_TIME`, `UPDATE_TIME`, `CREATE_USER`, and `UPDATE_USER` when the business entity needs them.

`name` is not the PageSchema/API payload field key. Use `propertyName` for generated page fields and API payload fields. Only older metadata without `propertyName` should use a compatibility fallback.

When showing metadata columns in chat summaries, review notes, or sync result explanations, present
`propertyName` as the primary field name. Physical `name` may be shown separately as DB mapping
detail, but should not be the main metadata column label.

## Relation Edge

Use relation edges only for real table relationships:

```json
{
  "id": "edge-approval-applicant",
  "type": "relation",
  "source": "1f2a3b4c",
  "target": "7a3e9b24",
  "sourceHandle": "source-USER_ID",
  "targetHandle": "target-APPLICANT_ID",
  "data": { "relationType": "1:N" }
}
```

Allowed `data.relationType` values are `1:1`, `1:N`, `N:1`, and `N:N`.

## Groups

Groups are lightweight:

```json
{ "id": "group-attendance", "name": "考勤管理", "order": 10 }
```

Keep groups business-oriented. Do not group by technical layer.
