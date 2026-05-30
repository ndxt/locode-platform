# SQL Run Base

Use this before generating or reviewing a Gateway `sql-run` node.

## Backend Behavior

- `runSql` is parameter-driven SQL. Non-batch mode translates it with backend
  `QueryUtils.translateQuery`; batch mode executes the named SQL once per row object.
- `runParams` is the SQL parameter source. SQL text references only parameter names such as
  `:userCode`; request/body context roots must be mapped into `runParams` first.
- Non-batch mode reads `runParams` as one object and executes `runSql` once.
- Batch mode reads `runParams` as an array and executes the same `runSql` once for each array item.
- `isAppendRequestParams: true` only affects non-batch mode by merging `__request_params` into the
  SQL parameter map. It does not append POST/PUT JSON body fields from `__request_body`. Generated
  `sql-run` nodes must keep it `false` and bind required params explicitly.

## Node Rules

- Use physical table names and physical column names in `runSql`.
- Keep SQL parameter names simple and semantic, for example `userCode`, `status`, or `ids`.
- Use backend template syntax only in `runParams` values.
- The editor setter for `runParams` is a map table like metadata `queryParams`: add one row per SQL
  parameter instead of selecting a single whole-object variable.
- In non-batch mode, write `runParams` as an object whose keys match every `:paramName` in
  `runSql`. Do not pass a whole request object as `runParams`.
- For GET/DELETE APIs, map request params from `__request_params`.
- For POST/PUT object APIs, map body values from `__request_body`.
- Preserve arrays with `=expression`, for example
  `{ "__type__": "template", "value": "=__request_body.userCode" }`; do not use
  `${__request_body.userCode}` for array/list values.
- For array values in an `IN (:paramName)` clause, use the parameter-driver directive
  `(CREEPFORIN)paramName`; plain `IN (:paramName)` does not reliably expand an array into multiple
  SQL placeholders.
- Use `isBatch: true` only when `runParams` is an array source and each row object should execute
  the SQL once. For SQL such as `where user_code in (:userCode)`, keep `isBatch: false`, pass an
  array as the `userCode` SQL parameter, and expand it with `(CREEPFORIN)userCode`.

## Anti-Patterns

- Do not put Gateway roots in SQL: `where user_code = :__request_params.userCode`.
- Do not use `isAppendRequestParams: true` in generated `sql-run` APIs.
- Do not set `runParams` to the whole body object:
  `{ "__type__": "variable", "value": "__request_body" }`. This hides the SQL parameter contract;
  map each field explicitly instead.
- Do not write bare array `IN` SQL: `where user_code in (:userCode)` without a matching
  `(CREEPFORIN)userCode` directive.
- Do not use PageSchema `{{ ... }}` in `runSql` or `runParams`.
- Do not use JavaScript fallback syntax such as `__request_body.status || 'T'`; use
  `=if(__request_body.status == null || __request_body.status == '', 'T', __request_body.status)`.
