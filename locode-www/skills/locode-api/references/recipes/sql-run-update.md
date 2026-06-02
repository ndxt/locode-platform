# SQL Run Update

Use this for custom SQL `UPDATE`, `INSERT`, or `DELETE` APIs that cannot use a metadata `update`
node.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "runSql": "UPDATE users SET status = :status WHERE 1=0 [:userCode:(CREEPFORIN)userCode| OR user_code IN (:userCode)]",
  "isBatch": false,
  "isAppendRequestParams": false,
  "runParams": {
    "userCode": {
      "__type__": "variable",
      "value": "__request_body.userCode"
    },
    "status": {
      "__type__": "variable",
      "value": "__request_body.status"
    }
  }
}
```

## Rules

- Prefer metadata `update` for normal single-table create/update/delete. Use `sql-run` only for
  physical-only tables, custom SQL, stored procedures, or SQL shapes metadata cannot express.
- One `sql-run` node is one SQL statement. If an API must update two tables, write two `sql-run`
  nodes and connect them in order.
- Keep public API params semantic, then map them into `runParams` using the same SQL parameter
  names used by `runSql`.
- For body-driven POST/PUT update APIs, map direct fields with `variable` values from
  `__request_body`; for DELETE query-param APIs, map direct fields with `variable` values from
  `__request_params`.
- For enable/disable APIs receiving `{ "userCode": ["xbs", "l4"], "status": "F" }`, write
  `runSql` with both `:status` and `:userCode`, then bind `runParams.status` and
  `runParams.userCode` separately. Do not inline `'F'`/`'T'` in SQL when the request body carries
  `status`.
- Do not set `runParams` to `{ "__type__": "variable", "value": "__request_body" }`; the generated
  API must show every SQL parameter binding explicitly.
- Do not use `template` for direct field bindings such as `=__request_body.userCode`; use
  `{ "__type__": "variable", "value": "__request_body.userCode" }`. Keep `template` for computed
  values and defaults, for example `=if(__request_body.status == null, 'F', __request_body.status)`.
- For `IN (:ids)` or `IN (:userCode)`, keep `isBatch: false` and pass an array value to that SQL
  parameter. Use `(CREEPFORIN)<paramName>` in the parameter-driver fragment so the array expands to
  multiple SQL placeholders.
- For destructive updates, guard empty arrays with `WHERE 1=0 ... OR ...` instead of
  `WHERE 1=1 ... AND ...`; if the list is empty, the API should update zero rows, not every row.
- For inventory or quota deduction, protect the update at the database level, for example
  `WHERE id = :stockId AND stock_num >= :outNum`. A pre-query/check node alone is not concurrency
  safe.
- `sql-run` returns success with the affected row count, and an affected count of `0` is still a
  success response. If `0` rows means business failure, branch on the `sql-run` result or use a
  follow-up error-producing node before returning success.
- Use `isBatch: true` only for row-by-row SQL execution, such as inserting an audit row for every
  item in an upstream array of objects. If the request body has `userCode` as an array and `status`
  as one shared value, it is not batch-mode data; keep `isBatch: false`.
- Return the `sql-run` node result directly from the end node when the page only needs the affected
  row count.
