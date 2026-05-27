# CRUD API Set Recipe

Use this when generating or reviewing the API files used by one list/form/detail page set.

## Required documents

| File role      | HTTP   | Path pattern         | Preferred node                                       | Page consumer                           |
| -------------- | ------ | -------------------- | ---------------------------------------------------- | --------------------------------------- |
| List query API | `GET`  | `/<business>/list`   | `query` with `queryType: "list"`                     | list page `query`                       |
| Detail API     | `GET`  | `/<business>/detail` | `query` with `queryType: "get"`                      | form `loadDetail`, detail `fetchDetail` |
| Save API       | `POST` | `/<business>/save`   | `update` with `updateType: "merge"`                  | form `handleSubmit`                     |
| Delete API     | `POST` | `/<business>/delete` | `update` with `updateType: "delete"` or `softDelete` | list delete methods                     |

## Consistency rules

- All four API document ids must be 8-character lowercase hex ids.
- `query.config.tableId` and `update.config.tableId` must reference the same metadata table id for ordinary single-table CRUD.
- Metadata physical column names are converted to lowerCamelCase runtime API field keys. Pages, API `params`, `request.query`, `request.body`, response objects, `queryParams` suffix keys, and `update.data` must use the same camelCase names.
- List APIs should return `{ objList, pageDesc }` so list pages can write `state.tableData` and `state.pagination`.
- Detail APIs should accept `request.query.id`.
- Save APIs should read `request.body`.
- Delete APIs should read `request.body.id` for one row or `request.body.ids` for batch delete.
- Use `sql-query` only for joins, aggregation, or custom projection that metadata `query` cannot express.

## Related references

- Query API: `references/examples/query.api.json`
- Detail API: `references/examples/get.api.json`
- Save API: `references/examples/save.api.json`
- Delete API: `references/examples/delete.api.json`
- Page wiring: `references/recipes/page-callgateway-map.md`
