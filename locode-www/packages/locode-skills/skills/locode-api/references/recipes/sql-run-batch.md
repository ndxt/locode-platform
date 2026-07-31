# SQL Run Batch

Use this only when one SQL statement must be executed once per row object.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "runSql": "INSERT INTO user_status_log (user_code, status, operator) VALUES (:userCode, :status, :operator)",
  "isBatch": true,
  "isAppendRequestParams": false,
  "runParams": {
    "__type__": "variable",
    "value": "__request_body.rows"
  }
}
```

Expected request body:

```json
{
  "rows": [
    { "userCode": "u001", "status": "F", "operator": "admin" },
    { "userCode": "u002", "status": "T", "operator": "admin" }
  ]
}
```

## Rules

- `isBatch: true` means one SQL statement is executed row by row, not multiple SQL statements and
  not `WHERE id IN (...)`.
- `runParams` must resolve to an array. Each array item must be an object containing every
  `:paramName` used by `runSql`.
- Use a literal array for static examples, or a `variable` value that resolves to an array of
  objects, such as `__request_body.rows`. Use `template` only for computed array expressions.
- Keep `runSql` plain named SQL. Do not use parameter-driver fragments, optional SQL blocks, or
  `(CREEPFORIN)` in batch mode.
- Keep `isAppendRequestParams: false`; backend ignores append behavior in batch mode.
- For a payload like `{ "userCode": ["u001", "u002"], "status": "F" }`, do not use batch mode.
  Use non-batch `runParams.userCode` as an array and expand it with `(CREEPFORIN)userCode`.
