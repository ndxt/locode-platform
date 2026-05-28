# Locode API Patterns

Use this reference when choosing query, detail, save, or delete behavior.

## Node Choice Rule

For ordinary business CRUD, prefer metadata nodes before script or raw SQL:

- Single-table list query: use `query` with `queryType: "list"`.
- Single-table detail query: use `query` with `queryType: "get"`.
- Single-table create, update, delete: use `update`.
- Create and update without special requirements: use `update` with `updateType: "merge"` to support both new and existing records in one save API.
- Cross-table query, join, aggregation, or custom projection: use `sql-query`.

Before writing node `config`, read the matching node contract:

- `references/nodes/gateway-database/query.md`
- `references/nodes/gateway-database/update.md`
- `references/nodes/gateway-database/sql-query.md`

The `query` node contract defines list/detail selection, pagination, and cascade depth fields. The `update` node contract defines `new`, `update`, `delete`, `merge`, `softDelete`, and `updateWithVersion`. The `sql-query` node contract defines SQL text, parameters, paging, and page info return.

## Metadata First

For ordinary single-table CRUD, create or reuse `locode-db` metadata before writing the API. This requires a bound database resource. If the current application has no bound database resource, ask the user to choose from referenceable resources first. If there are no referenceable resources either, do not generate metadata-backed `query` or `update` nodes in that turn.

If a real physical table exists but no metadata table exists yet, ask the user whether to synchronize metadata or use SQL:

- Sync metadata: call the `locode-db` metadata sync path first, then re-read metadata table options and use the resulting metadata `tableId` in `query` / `update`.
- Use SQL: generate `sql-query` / SQL-oriented nodes and use physical table/column names in SQL. Do not use metadata `query` / `update` for that table.

The `query` and `update` node `tableId` must correspond to a real metadata table id. Generated metadata table ids are 8-character lowercase hex values, but existing backend-synced metadata should keep the authoritative id exposed by metadata table options, `sources.metadata.id`, or `metadata.tables[].id`. Use SQL nodes only for cross-table joins, aggregation, or logic that metadata nodes cannot express.

Grey ER tables require an explicit source check before node generation:

- `physical_only` grey table: a real table exists in the database. It can be used in `sql-query`
  with physical table and column names. It cannot be used in metadata `query` / `update` until
  metadata sync creates a real metadata id.
- `metadata_only` grey table: metadata exists, but the physical table is missing. A metadata id may
  exist, but runtime execution may fail until the database table is created or synchronized.
- Unified/layout ids such as `table:USERS`, `graph.tableIds[]`, `draftTableId`, or physical table ids
  are never valid metadata node `tableId` values.
- Do not decide based on `propertyName`. The source layer and real metadata id decide whether
  metadata nodes are valid.

For a physical-only table, ask the user exactly which path to take: synchronize metadata and then
use metadata nodes, or use SQL query directly. If the user chooses synchronization, call
`locode.database.syncSingleTableMetadata` / `locode.database.syncTables` or
`POST /res/meta/syncTables`, refresh metadata options, and only then use the returned
`metadataTableId`, `sources.metadata.id`, or metadata option `tableId`.

Before saying a table is missing, inspect the available DB context from `locode-db`: normal `.db.json` documents, hidden Locode DB resource drafts, module table-design snapshots (`tables[].sources.metadata`), and schema bundles (`metadata.tables`). Match physical table names case-insensitively and consider labels/comments. A visible `users` / `用户表` metadata table should be reused, not regenerated.

DB metadata column `name` values are physical names. Gateway API request params, request body fields, response object fields, metadata `queryParams` keys, and `update.data` fields use the metadata column `propertyName`. Example: `{ "name": "USER_NAME", "propertyName": "userName" }`; a like filter is `userName_like`, not `USER_NAME_like`.

## Query API

Use for list pages.

- Method: `GET`.
- Path: `/<business>/list`.
- For a single table, use `query` with `queryType: "list"`.
- Bind pagination with the `query` node `pageNo` and `pageSize` config.
- Bind filters with `queryParams`; use `isAppendRequestParams` when the request params can be appended safely.
- Filter keys in `queryParams` use metadata `propertyName` plus query suffixes, such as `loginName_like` and `status_eq`.
- Return:

```json
{
  "objList": [],
  "pageDesc": {
    "current": 1,
    "pageSize": 20,
    "total": 0
  }
}
```

## Detail API

Use for form edit mode and detail pages.

- Method: `GET`.
- Path: `/<business>/detail`.
- For a single table, use `query` with `queryType: "get"`.
- Use `queryParams` to bind `request.query.id` or the equivalent id param.
- Detail lookup keys should also use the runtime field key, usually `id_eq`.
- Use `withChildrenDeep` when the detail needs cascade children.
- Return one object.

## Save API

Use for add/edit form submit.

- Method: `POST`.
- Path: `/<business>/save`.
- For a single table, use `update`.
- If there is no special create/update split, use `updateType: "merge"` and pass `request.body` as `data`.
- Use `withChildrenDeep` when saving cascade children.
- Return saved object or `{ success: true, data: saved }`.

## Delete API

Use for row delete or batch delete.

- Method: `POST`.
- Path: `/<business>/delete`.
- For a single table, use `update`.
- Use `updateType: "delete"` for physical delete or `softDelete` when business rules require logical delete.
- Read `request.body.id` or `request.body.ids`.
- Return delete metadata such as `{ success: true, deletedCount, deletedIds }`.

## Anti-Patterns

- Do not use `GET` for save or delete mutations.
- Do not omit the `end` node.
- Do not leave an edge pointing to a missing node.
- Do not use unstable random ids for API document ids because pages reference them.
- When editing an existing API, preserve the existing real `fileId` / document `id`; when creating a new API, the generated document `id` must be the real file id used by page references.
