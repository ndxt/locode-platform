# CRUD API Set Recipe

Use this when generating or reviewing the API files used by one list/form/detail page set.

## Required documents

| File role      | HTTP     | Path pattern         | Preferred node                                       | Page consumer                           |
| -------------- | -------- | -------------------- | ---------------------------------------------------- | --------------------------------------- |
| List query API | `GET`    | `/<business>/list`   | `query` with `queryType: "list"`                     | list page `query`                       |
| Detail API     | `GET`    | `/<business>/detail` | `query` with `queryType: "get"`                      | form `loadDetail`, detail `fetchDetail` |
| Save API       | `POST`   | `/<business>/save`   | `update` with `updateType: "merge"`                  | form `handleSubmit`                     |
| Delete API     | `DELETE` | `/<business>/delete` | `update` with `updateType: "delete"` or `softDelete` | list delete methods                     |

## Consistency rules

- All four API document ids must be 8-character lowercase hex ids.
- `query.config.tableId` and `update.config.tableId` must reference the same metadata table id for ordinary single-table CRUD.
- Metadata column `propertyName` is the runtime API field key. Pages, API `params`, `__request_params`, `__request_body`, response objects, `queryParams` suffix keys, and `update.data` must use the same `propertyName` values.
- List APIs should return `{ objList, pageDesc }` so list pages can write `state.tableData` and `state.pagination`; metadata list `pageDesc` fields are `pageNo`, `pageSize`, and `totalRows`.
- Detail APIs should accept `__request_params.id`.
- Save APIs should read `__request_body`.
- Delete APIs should read `__request_params.id` for one row or `__request_params.ids` for batch delete.
- Use `sql-query` only for joins, aggregation, or custom projection that metadata `query` cannot express.

## Related references

- Query API: `references/examples/query.api.json`
- Detail API: `references/examples/get.api.json`
- Save API: `references/examples/save.api.json`
- Delete API: `references/examples/delete.api.json`
- Page wiring: `references/recipes/page-callgateway-map.md`
