# Locode API Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report completion only after the command exits, and include every issue from its report.

## Shared machine checks

The only executable definition checks are schema validateDocument, distributed in the locode Skill's
`scripts/document-validation.mjs`. Run `node <locode-skill-dir>/scripts/validate-locode-json.mjs <path>`.
All issues are reported; no result is hidden and no issue prevents saving or publication. Exit 0 means
the inspection completed, not that the report is empty. IO/JSON failures return a nonzero exit.
No separate domain validator, rule switch or cross-file type-inference checker is maintained.

## Manual authoring and runtime review

The following guidance informs authored behavior and actual runtime review. It is not an additional
list of machine-enforced rules. Follow the selected current component/node/action contract.

- API JSON must parse.
- API must be an object.
- API must include `type: "api-gateway"`.
- In a real workspace, the API top-level `id` should match that file's actual `fileId`; report mismatches instead of silently rewriting them.
- API must include string `id` and `name`.
- API document `id` must be a unique actual backend id in the checked output root.
- API must include `nodes` and `edges` arrays.
- Gateway node ids must be expression-safe backend dataset names matching
  `[A-Za-z_][A-Za-z0-9_]*`; use `node_query`, not `node-query`.
- API must include a `start` node and an `end` node.
- `start.config.httpMethod` must be `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`.
- `start.config.path` must start with `/`.
- Every edge `source` and `target` must reference an existing node id.
- Every edge `sourceHandle` must match one output port id from the source node contract, and
  every `targetHandle` must match one input port id from the target node contract. Do not use
  generic handles, and do not infer port names from memory. Re-read the source/target node
  contract (or `references/nodes/index.md`) before writing edges. Common ports:

  | node kind   | inputs   | outputs   |
  | ----------- | -------- | --------- |
  | `start`     | —        | `request` |
  | `end`       | `result` | —         |
  | `sql-query` | `params` | `rows`    |
  | `sql-run`   | `params` | `result`  |
  | `script`    | `input`  | `output`  |

  Example: `sql-query` uses `sourceHandle: "rows"` when connected to `end`, not
  `sourceHandle: "result"`. Example: `script -> sql-run` uses
  `sourceHandle: "output"`, `targetHandle: "params"` — writing `result` here is a
  silent bug that breaks the editor render while the JSON still validates.

- Except for `branch`, a node must not have multiple outgoing edges. Use serial execution such as
  `A -> B -> C`, or add an explicit `branch` node when the flow must split by condition.
- Distinct paths may converge on one input; avoid duplicate identical connections. See the
  [edge rules](api-gateway-schema.md#edge-rules) for execution versus data-source semantics.
- Mutating APIs, including create, update, delete, SQL write, and inventory deduction, should set
  `meta.exitWhenError: true`. Use `false` only when continuing after node errors is intentional.
- `end.config.returnData` variable values must use the upstream node `id` only. A value like
  `node_query.result` is invalid when `node_query` is a node id; use `node_query`.
- Excel download APIs should use `excel-out` followed by `end.config.resultType: "file"` and
  `end.config.returnData` pointing at the `excel-out` node id. If `sql-query.offlineFile=true` is
  used for large exports, that `sql-query` node must also be returned through `resultType: "file"`.
- Word/formatted-document download APIs should use `report` followed by
  `end.config.resultType: "file"` and `end.config.returnData` pointing at the `report` node id.
  `report.templateFile`, `report.data`, and extension-free `report.fileName` are required.
- `script` nodes must include non-empty `config.scriptText` with a `runOpt(bizModel)` function.
  Do not generate legacy `config.code` or `config.variableName`; backend ignores them.
- `query` and `update` metadata nodes must use the target context's actual `metadataTableId`.
  An unsynced offline ER node, draft ID or generated token is not a backend metadata identity.
  Without metadata, retain the dependency as unresolved; do not claim runtime acceptance.
- List query APIs should return `objList` and `pageDesc`; metadata list `pageDesc` must use
  `pageNo`, `pageSize`, and `totalRows`, not `current` or `total`.
- Detail `queryType: "get"` APIs should return the single object directly from the query node and
  must not be forced into the list `objList/pageDesc` response shape.
- Backend template syntax must not use `{{ ... }}`. Use `variable` values, `=expression`, or
  `${expression}` from `references/value-expressions.md`.
- A plain `template` string such as `price * quantity` is literal text, not an expression. Use
  `=price * quantity` for numeric results or `${price * quantity}` only when a string result is
  intended.
- Constant values must be stored directly. Do not write `{ "__type__": "constant" }`.
- Legacy context aliases `request.query` and `request.body` are invalid; use `__request_params`
  and `__request_body`.
- Legacy session alias `__session.*` is invalid; use `__session_user.*` or `__session_login.*`.
- Backend current-user source is `__session_user`, a Java `UserInfo` object. Its display-name
  field is `userName` / getter `getUserName()`. Generated JS `scriptText` that writes
  operator/creator names should support Java bean getters, for example
  `getBeanValue(sessionUser, "userName")`; relying only on `sessionUser.userName` is unsafe.
- `session-data` nodes are not current-session readers. They must have explicit `config.optType`;
  when `config.optType` is `sessionData`, `config.sessionData` must be non-empty.
- Metadata query filters use backend suffixes such as `_lk`, not `_like`; list queries should set
  `isAppendRequestParams: false`, keep sorting and pagination out of `queryParams`, bind sorting in
  node `sort/order` with request-with-default templates unless fixed sorting was explicitly
  requested, and bind pagination in node `pageNo/pageSize`.
- Metadata `queryType: "get"` reads one object by its raw metadata primary key fields. It does
  not determine the HTTP method or parameter source. Explicit `queryParams` may read
  `__request_body`, prior node datasets, or request params; preserve the intended source and
  schedule any producer before the query. Use `isAppendRequestParams: false` when no URL params
  should be merged. Appending adds only `__request_params`, not body or prior node data.
- For a standard detail GET whose URL params already match the metadata primary key, omit
  `queryParams` and set `isAppendRequestParams: true`. Use the actual raw key such as `userCode`;
  use `id` only when it is the metadata key. Explicit key mappings remain valid for renamed or
  derived inputs. Do not use list-filter suffixes such as `id_eq` in a get primary key map.
- Detail/delete primary key field names stay aligned with metadata. Keep the public request name
  when it already matches the actual key; do not invent an `id` alias for a `userCode` key.
- Metadata update node `data` is raw object/primary-key data for create, update, merge, delete, and
  soft delete. Do not use filter suffix keys such as `id_eq` in `update.data`.
- Save/delete APIs should not use `GET`.
- Context roots must match the API type: GET/DELETE use `__request_params`; POST/PUT object
  payloads use `__request_body`; POST/PUT file payloads use `__request_file`; timer uses
  `__request_params`; message trigger uses `__queue_message`; sub route uses `__module_params`.
- SQL query nodes must include non-empty `config.databaseId` and `config.querySql`. `config.sql`
  and `config.databaseCode` are invalid generated fields; use `querySql` and `databaseId`.
- SQL query `querySql` must not contain Gateway context roots such as `__request_params.userName`
  or `__request_body.userName`. SQL text references SQL parameter map names only; request values
  are mapped in `queryParams`.
- SQL query `queryParams` must use raw constants or `template` typed values. A
  `{ "__type__": "variable" }` value is invalid for generated SqlQuery params because the editor
  contract only exposes `constant|template`.
- Simple GET/DELETE SQL lookups whose named SQL params exactly match URL params should set
  `isAppendRequestParams: true` and omit duplicate same-name `queryParams`; explicit `queryParams`
  are for renamed/defaulted/derived values.
- For POST/PUT body parameters, follow the [SQL Query Usage](usage/gateway-database/sql-query.md).
  Reuse an available dataset or assemble one with native
  [data shaping](recipes/data-shaping-define-assignment.md) when needed; an upstream Script is not
  required. Keep the node's declared `queryParams` value kinds. `isAppendRequestParams` only appends
  `__request_params`, not body fields.
- SQL query result columns should not be aliased to camelCase, such as `goods_id AS goodsId`.
  `Gateway.SqlQuery` automatically converts returned `snake_case` column names to camelCase; when
  an alias is needed for expressions or duplicate names, use a stable `snake_case` alias. Computed
  one-row SQL results returned directly to pages may use quoted Oracle camelCase aliases such as
  `AS "nextCertNumber"`.
- Branch expressions and downstream `runParams` values should use the converted camelCase key, such
  as `node_query_stock.stockId`. JS `scriptText` helpers that read SQL node result objects should
  tolerate both converted camelCase and raw SQL/Oracle aliases such as `stockNum`, `stock_num`, and
  `STOCK_NUM`.
- Paged SQL query nodes can bind `pageNo` and `pageSize` at the top level or in `queryParams`.
  See [SQL query base](recipes/sql-query-base.md) for precedence and defaults; no duplicate binding is required.
- Default SQL query output is an array. Branch/detail references must use `node_sql.size`,
  `${node_sql[0].fieldName}`, or `node_sql.objList` for page-info results; direct `node_sql.fieldName`
  is valid only with `firstRowAsObject: true`.
- SQL run `runSql` must not contain Gateway context roots such as `__request_params` or
  `__request_body`. SQL text references SQL parameter map names only; request/body values are mapped
  in `runParams`.
- SQL run `runSql` must be one SQL string containing exactly one executable statement or one stored
  procedure/function call. Split multiple SQL statements into multiple connected `sql-run` nodes.
- Generated SQL run nodes must keep `isAppendRequestParams: false`; it only appends
  `__request_params`, not POST/PUT `__request_body` fields.
- SQL run nodes with named parameters such as `:userCode` must bind matching `runParams.userCode`
  explicitly. Do not use a whole-object `runParams` variable such as `__request_body`.
- SQL run direct request/body field bindings must use `variable`, not `template`, for example
  `{ "__type__": "variable", "value": "__request_body.userCode" }`. A direct template such as
  `=__request_body.userCode` is invalid for generated APIs because it can resolve empty before SQL
  translation, especially for arrays.
- SQL run `IN (:paramName)` with array values must include a matching `(CREEPFORIN)paramName`
  parameter-driver directive so the backend expands the array into multiple SQL placeholders.
- SQL run `isBatch: true` should use an array literal or variable/template array source in
  `runParams`. Literal array rows must be objects that contain every named SQL parameter.
- SQL run `isBatch: true` should use plain named SQL only; do not use parameter-driver fragments or
  `(CREEPFORIN)` in batch mode.
- Branch nodes must write conditions on `config.conditions[]` using `id`, `name`, non-empty
  `expression`, and `order`. Expressions must evaluate to boolean true/false and should use
  backend functions such as `isempty`, `isnotempty`, and `count` when checking null or collection
  state. Branch edges must use `sourceHandle` equal to a condition id or `else`; editor JSON edges
  must not contain `expression`.
- Check nodes must use backend field names: `targetData` is a leftValue reference, and each
  `checkRules[]` item uses `checkField`, `ruleId`, and optional object `params`. `fieldName` and
  `ruleParams` are invalid in generated API JSON.
- Default built-in check rule ids are `between`, `email`, `idCard`, `isInDictionary`, `length`,
  `match`, `max`, `min`, `mobile`, `regexMatch`, and `telephone`. Custom rule ids are valid only
  when confirmed from current application/rule resources; do not invent `ge`, `required`, or
  `notBlank`.
- Check rule `params` keys must match the selected rule formula. Use `min` with `param1` for
  `checkValue >= requestedValue`; do not use `ge` with `value`.
- Check nodes output failed rows but return success. When a check is meant to block a mutating API,
  the generated flow must branch on the check node result and return an error, or otherwise convert
  the failure into an actual error response before any write/deduct node.
- Node `kind`, `config`, and handle ids should follow the selected contract under `references/nodes/`.
- Prefer `query` for single-table list/detail, `update` for single-table create/update/delete, and `sql-query` for cross-table queries.
- Prefer `excel-out` for business Excel exports that need Chinese headers; use
  `sql-query.offlineFile=true` only for large raw SQL exports.
- Prefer `report` for Word/formatted-document downloads. Do not generate front-end Word downloads
  when a Gateway file download API is requested.

## Known Limits

The validator checks structure and common conventions. It does not prove database correctness, real persistence, authorization, or full business completeness.
