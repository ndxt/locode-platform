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

When reviewing or reusing metadata in an existing Locode Shell project, do not assume every DB
metadata table is visible only as a hand-authored `.db.json` file. The current runtime also stores
bound database resources in internal `db` files and module table-design snapshots.

Only inspect these DB metadata structures after a database resource has been resolved. If the
application has no bound database resource, first ask the user to choose from referenceable database
resources. If neither bound nor referenceable resources exist, skip DB metadata work instead of
creating an unbound metadata document.

Recognize these shapes as existing DB metadata sources:

- Normal DB document: top-level `DatabaseERDocument` with `nodes[]`, `edges[]`, and `groups[]`.
- Hidden Locode DB resource draft: file type `db`, often named like `__db_resource__<serviceId>.db.json`, with top-level `locodeResource`.
- Module table-design snapshot: object with `type: "database-er-module-table-design"`, `format: "unified"`, `graph`, and `tables[]`.
- Snapshot bundles passed in context: objects containing `physical.tables`, `metadata.tables`, and `draft.tables`.

For Gateway metadata nodes, the usable table id is the metadata table id:

- Prefer `tables[].sources.metadata.id` in module table-design snapshots.
- Then prefer `metadata.tables[].id` in schema bundles.
- In plain DB documents, use the table node `id` only when that node is the metadata table definition.

If a table exists only in `sources.physical` or `physical.tables`, it is a real database table but not
yet usable as a metadata `query` / `update` table. Ask whether to sync metadata or use SQL before
continuing.

Do not confuse storage/layout ids with metadata ids. In the current Locode shell implementation,
module table-design snapshots merge several sources into one visual table:

- `tables[].id` and `graph.tableIds[]` identify the unified visual/layout table. They may be values
  like `table:USERS`; these are not metadata table ids.
- `tables[].sources.physical` comes from the real database structure. Its table can be queried with
  raw SQL by physical table name, but it does not prove metadata exists.
- `tables[].sources.metadata` comes from published metadata. Only this source provides the metadata
  table id that Gateway `query` / `update` nodes can use.
- Compare states `physical_only` and `metadata_only` both render as grey/out-of-sync, but they mean
  opposite things: `physical_only` has a real table without metadata, while `metadata_only` has
  metadata without a matching real table.

The presence or absence of column `propertyName` is not the metadata existence test. Physical and
draft snapshots may contain visible columns, labels, comments, or even a property-like field, but
Gateway metadata nodes still require `sources.metadata.id`, `metadata.tables[].id`, a metadata table
option `tableId`, or a plain DB table node that is known to be the metadata definition. If none of
those exists, ask the user whether to sync metadata or use SQL.

Match tables case-insensitively by `tableName`, and also consider table labels/comments. For example,
`users`, `USERS`, and `用户表` may refer to the same metadata table. If a table is shown on the ER
canvas with synced metadata fields, treat it as existing metadata and do not generate a duplicate.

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
