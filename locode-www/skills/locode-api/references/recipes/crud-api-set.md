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

- All four API document ids must be 12-character lowercase hex ids.
- `query.config.tableId` and `update.config.tableId` must reference the same metadata table id for ordinary single-table CRUD.
- Metadata column `propertyName` is the runtime API field key. Pages, API `params`,
  `__request_params`, `__request_body`, response objects, detail primary key params, and `update.data`
  must use raw `propertyName` values. Only list query filters add suffix keys such as `_eq` or
  `_lk`.
- List APIs should return `{ objList, pageDesc }` so list pages can write `state.tableData` and `state.pagination`; metadata list `pageDesc` fields are `pageNo`, `pageSize`, and `totalRows`.
- Detail APIs should accept the real primary key field as a request param, omit `queryParams`, and
  set `isAppendRequestParams: true` on the metadata `queryType: "get"` node. Do not rename
  `userCode` to `id` unless the metadata primary key is actually named `id`, and do not use
  `id_eq` / `userCode_eq`.
- Save APIs should read `__request_body`.
- Save/update APIs should send object fields with raw metadata `propertyName` values; PUT/update is
  not a filter and must not use `_eq` suffixes.
- Delete APIs should read raw primary key fields from `__request_params` for one row. Batch delete
  APIs are opt-in for explicit batch/bulk/multi-select requests and should use primary-key object
  rows such as `[{ userCode }]` unless the contract explicitly says `{ ids }`. Keep the field name
  aligned with metadata, for example `userCode`, not `id` and not `userCode_eq`.
- Use `sql-query` only for joins, aggregation, or custom projection that metadata `query` cannot express.

## Related references

- Query API: `references/examples/query.api.json`
- Detail API: `references/examples/get.api.json`
- Save API: `references/examples/save.api.json`
- Delete API: `references/examples/delete.api.json`
- Page wiring: `references/recipes/page-callgateway-map.md`
