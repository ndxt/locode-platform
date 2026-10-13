# Locode DB Document And Context Schema

Use this reference for two cases:

- Live Locode: understand hidden DB AI context files and valid ids.
- Offline fallback: write local `.db.json` metadata documents only when explicitly requested or no live tool/context path exists.

Source contracts are in `packages/editor-plugins/database-er/src/types.ts`, `document.ts`, `adapters.ts`, and `apps/locode-shell/src/locode/database-resource-host.ts`.

## Live Locode Resource Storage

Live structure authority is split by responsibility: `F_TABLE_STRUCT` holds one shared draft per database/table, formal metadata holds runtime structure and business configuration, and JDBC reads physical facts. Each V2 design file owns its members, groups, positions and relation design. AI reads current tool context rather than treating raw graph JSON or hidden snapshots as a save receipt.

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

- `columnName`: uppercase physical column code, such as `PARENT_ID`; letters must be uppercase, with digits and underscores allowed after the initial letter.
- `fieldLabelName`: business label.
- `fieldType`: use exactly one supported logical code: `identity`, `string`, `integer`, `decimal`, `float`, `money`, `double`, `long`, `boolean`, `date`, `datetime`, `timestamp`, `fileId`, `enum`, `text`, `bytes`, `file`, `object`. `NUMBER` is a Java constant whose value is `decimal`; do not send `number`. Stream aliases reuse `bytes`/`text`. `list` is not supported. Keep logical codes distinct from the physical SQL type shown by JDBC.
- `maxLength`: length where meaningful.
- `scale`: digits after the decimal point where meaningful; `maxLength` supplies total precision for `decimal`. `money` uses the fixed-point mapping (24,4). Use `identity` for auto-increment fields; do not add database-specific attributes or a conflicting separate auto-increment flag.
- `primaryKey`: boolean, chosen independently from `fieldType`. `identity` does not imply a primary key; follow the current target database restrictions (SQLite requires the sole primary key, MySQL requires an index).
- `mandatory`: boolean. Set it to `true` for `identity`: native identity columns are non-null, and draft saves normalize this intrinsic constraint.
- `defaultValue`: optional string/default literal.
- `columnComment`: business remark.
- `index`: display/order number.

Use `db_save_draft_table_columns` to save these fields to `/res/table` and `F_TABLE_STRUCT`. The selected live table context exposes `draftFingerprint`; send the fingerprint read before editing as `expectedFingerprint`. The backend rejects stale replacements atomically. Keep the intended changes and reread/review on conflict. Use `db_preview_publish_table_sql` and `db_publish_table` to apply them to the real physical table.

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

- `name`: uppercase physical column code, such as `PARENT_ID`.
- `propertyName`: lowerCamelCase runtime field key used by pages and Gateway API payloads.
- `type`: the same common logical code as live `fieldType`, such as `string`, `date`, `timestamp`, or `decimal`; use `length` and `scale` for relevant sizes. Use `identity` for auto-increment. Do not generate `list` or physical SQL type strings.
- `label`: optional user-facing label (`fieldLabelName` belongs to live draft tool input).
- `comment`: optional business description.
- `isPrimaryKey`, `isForeignKey`, `notNull`, `autoIncrement`, `defaultValue`.

For `identity`, set `notNull: true` and derive `autoIncrement: true` from the type. Keep `isPrimaryKey` independent and do not supply a default value. Changing an existing column into or out of identity is unsupported by the current DDL contract; review an external identity change before adopting the physical definition into the draft.

- `syncState`: optional `added`, `modified`, `deleted`, or `synced`.

`data.tableName` and column `name` follow `[A-Z][A-Z0-9_]*`. `name` is not the PageSchema/API payload field key. Use `propertyName` for generated page fields and API payload fields; do not uppercase it.

## Offline Relation Edge And Groups

Use relation edges only for real relationships. Edge endpoints must reference existing table node ids. Allowed `relationType` values are `1:1`, `1:N`, `N:1`, and `N:N`.

Groups are lightweight objects such as `{ "id": "group-attendance", "name": "考勤管理", "order": 10 }`. Keep groups business-oriented.

## Persisted design V2

A `database-er-module-table-design` document uses `version: 2`, `format: "unified"`, `resources[]`, per-table `resourceId`, and `sources.draft` / `sources.metadata` with independent IDs. The table `id` and graph node ID describe the canvas. `docId` selects the file; resourceId does not select a unique file. Existing V1 is migrated without replacing source or extension data, using VFS revision checks and a recoverable migration journal.
