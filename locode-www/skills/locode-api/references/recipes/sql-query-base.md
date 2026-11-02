# SQL Query Base

Use this before generating or reviewing a Gateway `sql-query` node.

## Backend Behavior

- `querySql` is parameter-driven SQL processed by backend `ParamsDrivenSQL.translateQuery`.
- `queryParams` maps SQL parameters. Request-bound paging controls can also use top-level
  `pageNo`/`pageSize` as described below.
- Result column names returned by `Gateway.SqlQuery` are automatically converted from `snake_case`
  to camelCase before API/page consumption.
- Downstream expressions and `runParams` should use the converted keys. A row from
  `SELECT id, stock_num FROM stock` is read by normal expressions as `row.id` / `row.stockNum`.
  JS script helpers that read Java row objects should still tolerate `stockNum`, `stock_num`, and
  `STOCK_NUM`.
- Result shape depends on config: default is a `JSONArray`; `firstRowAsObject: true` stores the
  first row object; `isPaging: true` with `isReturnPageInfo: true` stores `{ objList, pageDesc }`;
  `offlineFile: true` stores file data.
- SQL text references only parameter map names, such as `userName` or `:userName`; do not write
  `__request_params.userName`, `__request_body.userName`, `request.query`, or `request.body` inside
  SQL text.
- `isAppendRequestParams: true` merges HTTP request params into the SQL parameter map. For simple
  GET/DELETE lookups with exact same-name bindings, prefer `true` and omit duplicate `queryParams`.
  Otherwise use `false` and explicitly bind the required SQL params, defaults or renamed values.
- `extraFilters` is a Gateway node map that replaces `{condition}` with filters built by
  `GeneralJsonObjectDao.buildFilterSql`. It is not the same syntax as the parameter-driven SQL
  permission anchor `{table alias}`.

## Node Rules

- Use physical table names and physical column names in `querySql`.
- Do not alias ordinary physical columns to camelCase. Prefer `select u.user_code, u.user_name`
  instead of `select u.user_code as userCode, u.user_name as userName`.
- Use `AS snake_case` only when SQL needs a stable name for an expression, aggregate, or duplicate
  column; the backend will still expose it as camelCase.
- For computed single-row results returned directly to pages, a quoted Oracle camelCase alias such
  as `AS "nextCertNumber"` is allowed to preserve the response shape without a script node.
- When mapping SQL results into a later `sql-run.runParams`, reference the camelCase dataset field,
  for example `node_query_stock.stockId` or `node_query_stock.stockNum`.
- Use semantic API request params in `params`, then map them to SQL params in `queryParams`.
- Keep `queryParams` keys simple SQL parameter names, such as `userName`, `status`, `pageNo`, and
  `pageSize`.
- Conditions and fragment source names read the configured SQL parameter map. Keep those source keys
  in `queryParams`; `isAppendRequestParams` defaults to `false`, so raw request keys are not implicit.
- For raw LIKE input, use a distinct binding alias, for example
  `[userName:(like)userNameLike| and u.user_name like :userNameLike]` with `queryParams.userName`.
  Translation creates `userNameLike`; do not also configure it with a different value. The final
  merge rejects same-name differences. Already normalized patterns bind directly without `(like)`.
- For paging, bind `pageNo` and `pageSize` in either top-level node config or `queryParams`,
  without duplicating them. Non-null top-level values are evaluated and copied into the final
  SQL parameter map, overriding same-name `queryParams` values. Using only `queryParams` while
  omitting top-level paging fields remains valid. Missing values use page 1 and size 20.
- Use Gateway template syntax in configured values rather than SQL text, for example
  `{ "__type__": "template", "value": "${__request_params.userName}" }`.
- `queryParams` accepts raw constants or `template`, not `variable`, according to the editor
  contract. For POST/PUT fields, first assemble them from `__request_body` with native
  `define-data` / `assignment`, then use a template such as
  `{ "__type__": "template", "value": "=node_body.applyId" }`.
  Do not bind `queryParams` directly to `__request_body`; `isAppendRequestParams` only appends
  `__request_params`. Check the raw submitted body type before changing the extraction graph.
- When a same-name URL value should pass through, do not mask it with an empty or constant
  `queryParams` value. For unclear SQL bindings, `__debugSql=true` logs redacted SQL and parameter names
  at info level; inspect only the authorized diagnostic scope.
- When a branch reads a default SQL query result, treat it as an array: use `node_sql.size > 0` for
  existence, `${node_sql[0].fieldName}` for the first row, and `node_sql.objList` only for paged page
  info results.

## Anti-Patterns

- Do not put Gateway roots in SQL: `where u.user_name = :__request_params.userName`.
- Do not use PageSchema `{{ ... }}` in SQL or `queryParams`.
- Do not use metadata filter keys such as `(like)userName_lk` in SQL `queryParams`.
- Do not generate redundant `AS camelCase` aliases for ordinary columns such as `goods_id AS goodsId`;
  the computed single-row Oracle exception above does not apply to ordinary physical columns.
- Do not write branch expressions like `node_sql.stockId` for a default SQL query. Use
  `${node_sql[0].stockId}` with a size guard, or set `firstRowAsObject: true` for one-row queries.
- Do not bind raw user input into `order by` through `inplace`; use fixed ordering unless the
  value is explicitly whitelisted before it reaches SQL.
