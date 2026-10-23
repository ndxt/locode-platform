# SQL Run Base

Use this before generating or reviewing a Gateway `sql-run` node.

## Backend Behavior

- `runSql` is parameter-driven SQL. Non-batch mode translates it with backend
  `ParamsDrivenSQL.translateQuery`; batch mode executes the named SQL once per row object.
- A `sql-run` node accepts one SQL string and executes one SQL statement or one stored
  procedure/function call. It is not a multi-statement script runner.
- `runParams` is the SQL parameter source. SQL text references only parameter names such as
  `:userCode`; request/body context roots must be mapped into `runParams` first.
- Non-batch mode (`isBatch: false`) reads `runParams` with `getMapParam`, translates `runSql` with
  `ParamsDrivenSQL.translateQuery`, and executes once. This is the mode for parameter-driver fragments,
  optional clauses, and array `IN` expansion with `(CREEPFORIN)paramName`.
- Batch mode (`isBatch: true`) reads `runParams` with `getArrayParam`, requires it to resolve to an
  array, and loops `DatabaseAccess.doExecuteNamedSql(conn, runSql, rowMap)` once for each array
  item. Each item must be an object whose keys match the `:paramName` values in `runSql`.
- `isAppendRequestParams: true` only affects non-batch mode by merging `__request_params` into the
  SQL parameter map. It does not append POST/PUT JSON body fields from `__request_body`. Generated
  `sql-run` nodes must keep it `false` and bind required params explicitly.

## Node Rules

- Use physical table names and physical column names in `runSql`.
- Put only one executable statement in `runSql`. For multiple DML operations, create multiple
  `sql-run` nodes and connect them in execution order.
- Keep SQL parameter names simple and semantic, for example `userCode`, `status`, or `ids`.
- Use backend template syntax only in `runParams` values.
- The editor setter for `runParams` is a map table like metadata `queryParams`: add one row per SQL
  parameter instead of selecting a single whole-object variable.
- In non-batch mode, write `runParams` as an object whose keys match every `:paramName` in
  `runSql`. Do not pass a whole request object as `runParams`.
- For GET/DELETE APIs, map request params from `__request_params`.
- For POST/PUT object APIs, map body values from `__request_body`.
- Preserve direct request values, especially arrays, with `variable`, for example
  `{ "__type__": "variable", "value": "__request_body.userCode" }`. Use `template` only when the
  value needs an expression such as `=if(...)`; do not use `${__request_body.userCode}` for
  array/list values.
- For array values in an `IN (:paramName)` clause, use the parameter-driver directive
  `(CREEPFORIN)paramName`; plain `IN (:paramName)` does not reliably expand an array into multiple
  SQL placeholders.
- Use `isBatch: true` only when `runParams` is an array source and each row object should execute
  the SQL once. For SQL such as `where user_code in (:userCode)`, keep `isBatch: false`, pass an
  array as the `userCode` SQL parameter, and expand it with `(CREEPFORIN)userCode`.
- In batch mode, use plain named SQL parameters only. Do not use parameter-driver fragments such as
  `[:ids:(CREEPFORIN)ids| ...]`; they are for non-batch translation.

## Batch Data Formats

The node output is `{ affectedRows, sql, parameters }`. Use `<nodeId>.affectedRows` for conditional-update decisions. Single execution returns a SQL string and its positional parameter array; batch execution returns corresponding arrays for each execution and a total affected-row count. Errors retain the platform exception handling and rollback behavior.

Use one of these formats only when the request payload is already an array of row objects, or when
an upstream node has transformed the payload into that shape.

```json
{
  "isBatch": true,
  "isAppendRequestParams": false,
  "runSql": "INSERT INTO user_status_log (user_code, status) VALUES (:userCode, :status)",
  "runParams": [
    { "userCode": "u001", "status": "F" },
    { "userCode": "u002", "status": "F" }
  ]
}
```

```json
{
  "isBatch": true,
  "isAppendRequestParams": false,
  "runSql": "UPDATE users SET status = :status WHERE user_code = :userCode",
  "runParams": {
    "__type__": "variable",
    "value": "__request_body.rows"
  }
}
```

The second example expects request body data like:

```json
{
  "rows": [
    { "userCode": "u001", "status": "F" },
    { "userCode": "u002", "status": "T" }
  ]
}
```

Do not set `isBatch: true` for this payload:

```json
{
  "userCode": ["u001", "u002"],
  "status": "F"
}
```

That is one update with an array parameter, so use `isBatch: false` plus `(CREEPFORIN)userCode`.

## Anti-Patterns

- Do not put Gateway roots in SQL: `where user_code = :__request_params.userCode`.
- Do not put multiple SQL statements in one node: `update ...; insert ...; delete ...`.
- Do not use `isAppendRequestParams: true` in generated `sql-run` APIs.
- Do not set `runParams` to the whole body object:
  `{ "__type__": "variable", "value": "__request_body" }`. This hides the SQL parameter contract;
  map each field explicitly instead.
- Do not write bare array `IN` SQL: `where user_code in (:userCode)` without a matching
  `(CREEPFORIN)userCode` directive.
- Do not use `isBatch: true` with a scalar array such as `=__request_body.userCode`; batch rows
  must be objects, not strings.
- Do not map a direct request field through `template`, for example
  `{ "__type__": "template", "value": "=__request_body.userCode" }`. For direct fields use
  `variable` so the backend fetches the original value and arrays stay arrays.
- Do not use PageSchema `{{ ... }}` in `runSql` or `runParams`.
- Do not use JavaScript fallback syntax such as `__request_body.status || 'T'`; use
  `=if(__request_body.status == null || __request_body.status == '', 'T', __request_body.status)`.
