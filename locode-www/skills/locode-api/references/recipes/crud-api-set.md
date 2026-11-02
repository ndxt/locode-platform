# CRUD API Set Recipe

Use when a CRUD set is needed. Reuse existing APIs and omit unrequested roles; this is not a
mandatory four-document set for every API task.

## Common roles

| File role      | HTTP     | Path pattern         | Preferred node                                       | Page consumer                           |
| -------------- | -------- | -------------------- | ---------------------------------------------------- | --------------------------------------- |
| List query API | `GET`    | `/<business>/list`   | `query` with `queryType: "list"`                     | list page `query`                       |
| Detail API     | `GET`    | `/<business>/detail` | `query` with `queryType: "get"`                      | form `loadDetail`, detail `fetchDetail` |
| Save API       | `POST`   | `/<business>/save`   | `update` with `updateType: "merge"`                  | form `handleSubmit`                     |
| Delete API     | `DELETE` | `/<business>/delete` | `update` with `updateType: "delete"` or `softDelete` | list delete methods                     |

## Consistency rules

- Each referenced API document id is an actual target id.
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
- The default detail success payload is the existing record object. Metadata `get` can produce
  null for an absent row, but returning that null directly through `end(data/raw)` is a native 604
  error, not successful null data. Do not declare this default API's successful business result as
  nullable. If the business requires an ordinary empty result, explicitly select the nullable
  `{ item: record-or-null }` recipe and have its caller consume `.item`; keep the flat contract for
  existing flat-response consumers. See [response shapes](response-shapes.md).
- Save APIs should read `__request_body`.
- Save/update APIs should send object fields with raw metadata `propertyName` values; PUT/update is
  not a filter and must not use `_eq` suffixes.
- Delete APIs should read raw primary key fields from `__request_params` for one row. Batch delete
  APIs are opt-in for explicit batch/bulk/multi-select requests and should use primary-key object
  rows such as `[{ userCode }]` unless the contract explicitly says `{ ids }`. Keep the field name
  aligned with metadata, for example `userCode`, not `id` and not `userCode_eq`.
- Project only the declared primary-key fields into `update.data`; do not pass the whole
  `__request_params` map. A three-node `start → update → end` delete normally ends with
  `resultType: "state"` and omits `returnData`. This returns the platform execution status without
  echoing request fields. The update node dataset retains its input (with generated values where
  applicable); it is not an affected-row count or a status object. If the caller needs business
  fields, explicitly construct those fields in `end.returnData`; never return the whole request
  map or assume `node_update` is a clean response. Do not invent `deletedCount` from input length
  or HTTP success. See [response shapes](response-shapes.md) and
  [update output](../usage/gateway-database/update.md).
- Use `sql-query` only for joins, aggregation, or custom projection that metadata `query` cannot express.

## Related references

- Query API: `references/examples/query.api.json`
- Detail API: `references/examples/get.api.json`
- Save API: `references/examples/save.api.json`
- Delete API: `references/examples/delete.api.json`
- Page wiring: `references/recipes/page-callgateway-map.md`
