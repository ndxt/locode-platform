# SQL 执行 — Usage

## Result Contract (sql-run-v2)

The node dataset is always an object; no output-mode option is needed.

- `affectedRows`: total rows affected, including zero when a conditional update did not match.
- `sql`: actual JDBC SQL with positional placeholders. In batch mode, an array of SQL strings in execution order.
- `parameters`: the positional parameter array corresponding to `sql`. In batch mode, an array of parameter arrays matching each SQL entry; expanded collection parameters are included.

For a conditional claim, branch on `claimRequest.affectedRows == 1`. SQL execution failure still throws through the existing DDE error/transaction handling, never returns a success object containing `error`. Do not infer cross-resource atomicity from one successful node.

## Hard Rules

- A `sql-run` node represents exactly one SQL statement or one stored procedure/function call.
  Split multiple DML statements into multiple connected `sql-run` nodes.
- `runSql` uses named SQL parameters such as `:userCode`; never put Gateway context roots such as
  `__request_params.userCode` or `__request_body.status` inside SQL text.
- Map request/body data into explicit `runParams.<paramName>` keys. For POST/PUT object APIs use
  `__request_body.<field>`, and for GET/DELETE APIs use `__request_params.<field>`.
- Direct request/body field mappings should use `variable`, for example
  `{ "__type__": "variable", "value": "__request_body.userCode" }`. Use `template` only for
  computed/default values such as `=if(...)`.
- Keep `isAppendRequestParams` `false` in generated APIs. It appends `__request_params`, not
  POST/PUT JSON body fields.
- Do not set `runParams` to a whole-object variable such as `__request_body`; bind each SQL
  parameter separately.
- `isBatch: false`: `runParams` must be an object; backend translates parameter-driven SQL once.
  Use this for optional fragments and array `IN` expansion with `(CREEPFORIN)paramName`.
- `isBatch: true`: `runParams` must resolve to an array of row objects; backend executes the same
  plain named SQL once per row object. Do not use it for `where id in (:ids)`.
- For `where id in (:ids)`, keep `isBatch: false`, pass an array as the `ids` parameter, and use
  `(CREEPFORIN)ids` in the parameter-driver SQL fragment.

## Explicit CLOB binding

- Set trusted node config `runParamTypes: {"formJson":"CLOB","opinion":"CLOB"}` only for actual CLOB columns. This static map is not evaluated as a variable/template and is never supplied by the request.
- Keep `runParams` as normal per-field values. A declared CLOB value must be String or null; unknown types, missing names, Java objects and lists are rejected before executing SQL. Empty String binds SQL NULL, matching Oracle empty-string semantics.
- Every declared name must appear in the final translated SQL. The existing named-parameter compiler determines repeated/expanded positions; every repeated CLOB placeholder receives a new reader with Java character length.
- The SQL, ordinary parameters, result `parameters`, data-scope checks, transaction boundaries, query timeout and output budget are unchanged. Do not construct JDBC/Reader objects in Gateway JavaScript or truncate text to avoid binding limits.
