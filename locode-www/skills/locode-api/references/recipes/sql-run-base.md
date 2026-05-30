# SQL Run Base

Use this before generating or reviewing a Gateway `sql-run` node.

## Backend Behavior

- `runSql` is parameter-driven SQL. Non-batch mode translates it with backend
  `QueryUtils.translateQuery`; batch mode executes the named SQL once per row object.
- `runParams` is the SQL parameter source. SQL text references only parameter names such as
  `:userCode`; request/body context roots must be mapped into `runParams` first.
- Non-batch mode reads `runParams` as one object and executes `runSql` once.
- Batch mode reads `runParams` as an array and executes the same `runSql` once for each array item.
- `isAppendRequestParams: true` only affects non-batch mode by merging request params into the SQL
  parameter map. Default to `false` and bind required params explicitly.

## Node Rules

- Use physical table names and physical column names in `runSql`.
- Keep SQL parameter names simple and semantic, for example `userCode`, `status`, or `ids`.
- Use backend template syntax only in `runParams` values.
- For GET/DELETE APIs, map request params from `__request_params`.
- For POST/PUT object APIs, map body values from `__request_body`.
- Preserve arrays with `=expression`, for example
  `{ "__type__": "template", "value": "=__request_body.userCode" }`; do not use
  `${__request_body.userCode}` for array/list values.
- Use `isBatch: true` only when `runParams` is an array source and each row object should execute
  the SQL once. For SQL such as `where user_code in (:userCode)`, keep `isBatch: false` and pass an
  array as the `userCode` SQL parameter.

## Anti-Patterns

- Do not put Gateway roots in SQL: `where user_code = :__request_params.userCode`.
- Do not rely on `isAppendRequestParams: true` for newly generated APIs when explicit `runParams`
  can describe the API contract.
- Do not use PageSchema `{{ ... }}` in `runSql` or `runParams`.
- Do not use JavaScript fallback syntax such as `__request_body.status || 'T'`; use
  `=if(__request_body.status == null || __request_body.status == '', 'T', __request_body.status)`.
