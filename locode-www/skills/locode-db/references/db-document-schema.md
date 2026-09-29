# Locode DB Document And Context Schema

Use this reference for two cases:

- Live Locode: understand hidden DB AI context files and valid ids.
- Offline fallback: write local `.db.json` metadata documents only when explicitly requested or no live tool/context path exists.

Source contracts are in `packages/editor-plugins/database-er/src/types.ts`, `document.ts`, `adapters.ts`, and `apps/locode-shell/src/locode/database-resource-host.ts`.

## Live Locode Resource Storage

Bound DB resources use module `table-design` as the runtime authority for ER display, layout, diff, physical scan, draft tables, metadata sync, and publish results. AI should not read raw module data directly.

The shell exposes derived hidden DB files for AI:

- Index: `__db_resource__<serviceId>__context`, JSON `type: "database-er-ai-context"`.
- Target table: `__db_resource__<serviceId>__table__<tableKey>`, JSON `type: "database-er-ai-table-context"`.
- VFS file type: `db`.

The index may include `resourceId`, `resourceName`, `scannedAt`, and `tables[]` entries with `tableName`, label/comment fields, `hasMetadata`, `hasPhysical`, `hasDraft`, `classification`, `metadataTableId`, `draftTableId`, `tableContextFileId`, and `tableContextFileName`.

The target table context may include `resourceId`, `tableName`, labels/comments, `classification`, `metadataTableId`, `physicalTableId`, `draftTableId`, `draftPublishStatus`, `columnsSource`, and `columns[]` with physical `name`, runtime `propertyName`, type, primary key, nullability, defaults, and comments.

`columnsSource` plus `columns` is the runtime view for Page/Gateway/API work. The public `db_read_context` tool returns metadata columns once as `columns`, retaining distinct `draftColumns` for editing. For draft-only tables, `columnsSource=draft` and `columns` is the complete editable draft. Internal editor contexts can carry source-specific views, but do not require their duplicate arrays in public tool responses. Use native `verificationLayer` reads for independent structural evidence.

Use the index only to find the target table context. Use the target table context for column facts and `metadataTableId`.

## Valid Id Rules

- Gateway metadata `query` / `update` nodes must use target context `metadataTableId` when `classification: "metadata_backed"`.
- Existing backend metadata ids may be long backend ids. Preserve them.
- Never use ER node ids, `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, `physicalTableId`, Gateway node ids, API ids, or generated short ids as a backend metadata `tableId`.
- Offline document/graph IDs are local allocations until the actual backend identity is established; they never establish metadata readiness.

## Draft Table Columns

Live draft table tools accept complete column lists using table-structure fields:

- `columnName`: physical column name.
- `fieldLabelName`: business label.
- `fieldType`: logical Locode field type such as `string`, `long`, `double`, or date/time types.
- `maxLength`: length where meaningful.
- `scale`: numeric precision/scale where meaningful.
- `primaryKey`: boolean.
- `mandatory`: boolean.
- `defaultValue`: optional string/default literal.
- `columnComment`: business remark.
- `index`: display/order number.

Use `db_save_draft_table_columns` to save these fields to `/res/table`. Use `db_preview_publish_table_sql` and `db_publish_table` to apply them to the real physical table.

## Offline DatabaseERDocument

Only for explicit file output/offline fallback, the runtime document is `DatabaseERDocument`:

- `id`: stable DB document id. Ordinary backend documents use UUID32; preserve existing IDs and keep graph node IDs separate.
- `name`: database metadata document name.
- `databaseType`: optional; use `generic`, `mysql`, `oracle`, `postgresql`, or `sqlserver`.
- `nodes`: table graph nodes.
- `edges`: relation graph edges.
- `groups`: ER sidebar groups.
- `templateVersion`: optional marker such as `locode-db-v1`.
- `viewport`: optional `{ x, y, zoom }`.

Local exported examples may use `.db.json`.

## Offline Table Node

Each table is a React Flow node:

```json
{
  "id": "7a3e9b24a008",
  "type": "table",
  "position": { "x": 80, "y": 80 },
  "data": {
    "tableName": "ATTENDANCE_APPROVAL",
    "groupId": "group-attendance",
    "columns": []
  }
}
```

Required offline fields: `id`, `type: "table"`, `position`, `data.tableName`, and `data.columns`.

## Offline Column Contract

Each offline column follows `ColumnDef`:

- `name`: physical column name.
- `propertyName`: lowerCamelCase runtime field key used by pages and Gateway API payloads.
- `type`: database type such as `VARCHAR(64)`, `DATE`, `TIMESTAMP`, `DECIMAL(18,2)`.
- `fieldLabelName`: optional user-facing label.
- `comment`: optional business description.
- `isPrimaryKey`, `isForeignKey`, `notNull`, `autoIncrement`, `defaultValue`.
- `syncState`: optional `added`, `modified`, `deleted`, or `synced`.

`name` is not the PageSchema/API payload field key. Use `propertyName` for generated page fields and API payload fields.

## Offline Relation Edge And Groups

Use relation edges only for real relationships. Edge endpoints must reference existing table node ids. Allowed `relationType` values are `1:1`, `1:N`, `N:1`, and `N:N`.

Groups are lightweight objects such as `{ "id": "group-attendance", "name": "考勤管理", "order": 10 }`. Keep groups business-oriented.

## Persisted design V2

A `database-er-module-table-design` document uses `version: 2`, `format: "unified"`, `resources[]`, per-table `resourceId`, and `sources.draft` / `sources.metadata` with independent IDs. The table `id` and graph node ID describe the canvas. `docId` selects the file; resourceId does not select a unique file. Existing V1 is migrated without replacing source or extension data, using VFS revision checks and a recoverable migration journal.
