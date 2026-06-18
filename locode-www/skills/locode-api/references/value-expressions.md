# Gateway Value Expressions

Use this reference whenever a Gateway node config accepts typed values such as `constant`,
`template`, or `variable`.

## Value Kinds

- `constant`: literal value, no backend expression evaluation. Store the literal directly, for
  example `"sort": "createTime"` or `"pageSize": 20`; do not write
  `{ "__type__": "constant", "value": ... }`.
- `variable`: `value` is a backend expression and returns the original calculated value. Example:
  `{ "__type__": "variable", "value": "__request_params.userName" }`.
- `template`: `value` is processed by backend `JSONTransformer`.
  - `=expression` returns the original calculated value, for example
    `=if(__request_params.pageNo == null, 1, __request_params.pageNo)`.
  - String defaults should also use `=if(...)`, for example
    `=if(__request_params.sort == null || __request_params.sort == '', 'addTime', __request_params.sort)`.
  - `${expression}` substitutes into a string, for example
    `用户：${__request_params.userName}`.
  - `@text` returns `text` as a literal string.

## Supported Expression Syntax

- Field paths: `__request_params.userName`, `__request_body.id`, `node_query.objList`.
- Session fields: `__session_user.userCode`, `__session_user.userName`,
  `__session_login.topUnit`. These roots are already in the Gateway runtime context.
  Backend source: `DoApiController` stores the current `UserInfo` Java object in
  `__session_user` and `LoginInfo` in `__session_login`; `UserInfo.userName` is the display name
  column/getter (`getUserName()`), while `LoginInfo` does not contain `userName`.
- Arithmetic/string operators: `+`, `-`, `*`, `/`, `%`.
- Comparisons: `>`, `>=`, `<`, `<=`, `==`, `!=`.
- Boolean operators: `&&`, `||`, `!`.
- Grouping: `( ... )`.
- Conditional value: `if(condition, trueValue, falseValue)`.

## Hard Rules

- Do not use `{{ ... }}`. It is not a backend template syntax here.
- Do not use `{ "__type__": "constant" }`; constants are raw literal values.
- Do not use legacy aliases like `request.query` or `request.body`.
- Do not use legacy `__session.*`; use `__session_user.*` or `__session_login.*` directly.
- Do not add a `session-data` node just to read the current user or login. That node changes
  session state; normal reads use the session context roots above.
- In JS `scriptText`, `bizModel.getDataSet("__session_user")` may be a Java `UserInfo` bean rather
  than a plain JSON object. Use a helper that supports `getUserName()` / `getUserCode()` Java bean
  getters; do not rely only on `sessionUser.userName`.
- Do not use JavaScript fallback such as `__request_params.pageNo || 1`; use `if(...)`.
- Do not use JavaScript ternary `condition ? a : b`; use `if(condition, a, b)`.
- For metadata query filters, prefer `template` values unless the field must preserve a non-string
  object exactly.
- For `sql-query.queryParams`, use raw constants or `template` values only. The editor mapTable for
  SqlQuery exposes `constant|template`, so do not generate `variable` there. For POST/PUT body
  fields, extract them in an upstream script node and bind with `template` values such as
  `=node_body.applyId`; do not bind SqlQuery params directly to `__request_body`.
- For `sql-run.runParams`, direct request/body field bindings should use `variable`, not
  `template`, so backend `OptNodeParamUtil` reads the original value. This matters for arrays such
  as `__request_body.userCode`.
