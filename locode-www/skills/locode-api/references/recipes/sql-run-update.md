# SQL Run Update

Use this for custom SQL `UPDATE`, `INSERT`, or `DELETE` APIs that cannot use a metadata `update`
node.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "runSql": "UPDATE users SET status = :status WHERE user_code IN (:userCode)",
  "isBatch": false,
  "isAppendRequestParams": false,
  "runParams": {
    "userCode": {
      "__type__": "template",
      "value": "=__request_body.userCode"
    },
    "status": {
      "__type__": "template",
      "value": "=if(__request_body.status == null || __request_body.status == '', 'T', __request_body.status)"
    }
  }
}
```

## Rules

- Prefer metadata `update` for normal single-table create/update/delete. Use `sql-run` only for
  physical-only tables, custom SQL, stored procedures, or SQL shapes metadata cannot express.
- Keep public API params semantic, then map them into `runParams` using the same SQL parameter
  names used by `runSql`.
- For body-driven POST/PUT update APIs, map from `__request_body`; for DELETE query-param APIs,
  map from `__request_params`.
- For `IN (:ids)` or `IN (:userCode)`, keep `isBatch: false` and pass an array value to that SQL
  parameter.
- Use `isBatch: true` only for row-by-row SQL execution, such as inserting an audit row for every
  item in an upstream array.
- Return the `sql-run` node result directly from the end node when the page only needs the affected
  row count.
