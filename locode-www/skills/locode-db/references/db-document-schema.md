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
