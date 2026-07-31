# SQL Query Base

Use this before generating or reviewing a Gateway `sql-query` node.

## Backend Behavior

- `querySql` is parameter-driven SQL processed by backend `QueryUtils.translateQuery`.
- `queryParams` is the SQL parameter map. Gateway request values must be mapped here first.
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
- `isAppendRequestParams: true` merges all HTTP request params into the SQL parameter map. Default
  to `false` and bind only required params explicitly.
- `extraFilters` is a Gateway node map that replaces `{condition}` with filters built by
  `GeneralJsonObjectDao.buildFilterSql`. It is not the same syntax as the parameter-driven SQL
  permission anchor `{table alias}`.

## Node Rules

- Use physical table names and physical column names in `querySql`.
- Do not alias ordinary physical columns to camelCase. Prefer `select u.user_code, u.user_name`
  instead of `select u.user_code as userCode, u.user_name as userName`.
- Use `AS snake_case` only when SQL needs a stable name for an expression, aggregate, or duplicate
  column; the backend will still expose it as camelCase.
- When mapping SQL results into a later `sql-run.runParams`, reference the camelCase dataset field,
  for example `node_query_stock.stockId` or `node_query_stock.stockNum`.
- Use semantic API request params in `params`, then map them to SQL params in `queryParams`.
- Keep `queryParams` keys simple SQL parameter names, such as `userName`, `status`, `pageNo`, and
  `pageSize`.
- For paged SQL query, current backend reads `pageNo` and `pageSize` from the final SQL parameter
  map. Add `queryParams.pageNo` and `queryParams.pageSize` explicitly.
- Use Gateway template syntax only in `queryParams` values, for example
  `{ "__type__": "template", "value": "${__request_params.userName}" }`.
- When a branch reads a default SQL query result, treat it as an array: use `node_sql.size > 0` for
  existence, `node_sql[0].fieldName` for the first row, and `node_sql.objList` only for paged page
  info results.

## Anti-Patterns

- Do not put Gateway roots in SQL: `where u.user_name = :__request_params.userName`.
- Do not use PageSchema `{{ ... }}` in SQL or `queryParams`.
- Do not use metadata filter keys such as `(like)userName_lk` in SQL `queryParams`.
- Do not generate `AS camelCase` result aliases such as `goods_id AS goodsId`; they are redundant
  and can break the automatic result-name normalization expectations.
- Do not write branch expressions like `node_sql.stockId` for a default SQL query. Use
  `node_sql[0].stockId` with a size guard, or set `firstRowAsObject: true` for one-row queries.
- Do not bind raw user input into `order by` through `inplace`; use fixed ordering unless the
  value is explicitly whitelisted before it reaches SQL.
