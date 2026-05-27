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

For ordinary single-table CRUD, create or reuse `locode-db` metadata before writing the API. The `query` and `update` node `tableId` must correspond to that metadata table node id, and generated table ids are 8-character lowercase hex values. Use SQL nodes only for cross-table joins, aggregation, or logic that metadata nodes cannot express.

DB metadata column names are physical names. Gateway API request params, request body fields, response object fields, metadata `queryParams` keys, and `update.data` fields use lowerCamelCase runtime names derived from those columns. Example: `USER_NAME` / `user_name` -> `userName`; a like filter is `userName_like`, not `USER_NAME_like`.

## Query API

Use for list pages.

- Method: `GET`.
- Path: `/<business>/list`.
- For a single table, use `query` with `queryType: "list"`.
- Bind pagination with the `query` node `pageNo` and `pageSize` config.
- Bind filters with `queryParams`; use `isAppendRequestParams` when the request params can be appended safely.
- Filter keys in `queryParams` use lowerCamelCase field names plus query suffixes, such as `loginName_like` and `status_eq`.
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
