# Locode API Checklist

For required runtime/semantic acceptance, also use `semantic-acceptance.md`.

Use this checklist before finalizing Gateway API JSON.

- Purpose and canonical `extProps.params/requestBody/responses` match the graph; Swagger alone is
  insufficient. Read/write effect is based on actual effects, not HTTP method.
- Read/edit/save preserves the full extProps and custom members. Debug params never overwrite its
  descriptor array; unresolved schemas are reported without invented fields.

- API has stable actual `id` and user-facing `name`.
- `type` is exactly `api-gateway`.
- Gateway node choices were made from `references/nodes/index.md`.
- Detailed node contracts were read only for the node kinds actually used.
- `references/value-expressions.md` was used for all variable/template values.
- `references/expression-templates.md` was used for nested JSON templates, dynamic keys, loops,
  `variable-template`, `json-string-template`, or `list-as-map`.
- Metadata `query` nodes were checked against `metadata-query-base.md` and the smallest matching
  scenario recipe.
- `nodes` and `edges` are arrays.
- One `start` node exists.
- One `end` node exists.
- `start.config.httpMethod` is valid and uppercase.
- `start.config.path` starts with `/`.
- Every edge references existing source and target node ids.
- Every edge handle matches the selected node contracts: source handles use output port ids,
  target handles use input port ids, and `sql-query` outgoing edges use `sourceHandle: "rows"`.
  Before writing edges, re-read the `Ports` section of the source and target node contracts
  (or the per-kind port list in `references/nodes/index.md`). Do not infer port names from
  memory. The five most-used kinds are:

  | node kind   | inputs   | outputs   |
  | ----------- | -------- | --------- |
  | `start`     | —        | `request` |
  | `end`       | `result` | —         |
  | `sql-query` | `params` | `rows`    |
  | `sql-run`   | `params` | `result`  |
  | `script`    | `input`  | `output`  |

  Note that `script` uses `input`/`output`, NOT `params`/`result` (a common mistake that
  silently breaks the editor render while the JSON still validates).

- Except for `branch`, no node has more than one outgoing edge; normal multi-step logic is
  connected serially.
- Distinct paths may share one target input; no identical connection is repeated. Node data
  sources remain explicit.
- Current session fields use `__session_user` / `__session_login` directly; no legacy
  `__session.*` references remain.
- APIs that write backend-owned operator/creator fields do not trust frontend body values. They
  read the current operator from `__session_user.userName`; JS script nodes use a
  Java-bean-compatible read such as `getUserName()` / `getBeanValue(sessionUser, "userName")`.
- No `session-data` node is used merely to read the current login context; any real `session-data`
  node has an explicit `config.optType` and, for `optType=sessionData`, non-empty
  `config.sessionData`.
- Mutating APIs, including create, update, delete, SQL write, and inventory deduction, set
  `meta.exitWhenError: true` unless the user explicitly requested best-effort continuation.
- Atomic writes also set `meta.transactionErrorPolicy: "rollbackOnError"`; an error response
  alone is not rollback evidence. Any intentionally partial commit has an explicit reason.
- Single-table metadata `query`/`update` APIs have a corresponding `locode-db` metadata table.
- Simple dictionary/user/unit metadata responses retain the code and expose the normalized
  `reference.displayPropertyName` (normally `*Desc`); Swagger marks display fields read-only and
  request/update payloads exclude them. Explicit mapping outputs do not receive an invented Desc.
- Any manual dictionary derivation uses at least `dict(catalogCode, value)`; ordinary catalogs were
  verified for the target API's tenant, and `topUnit` was not accepted as a client tenant switch.
- Hidden `database-er-ai-context` index and the target `database-er-ai-table-context` file were the only bound-resource DB contexts used for metadata state.
- ER raw graph JSON, module `table-design`, old `__db` / `__meta` sidecars, screenshots, workspace search misses, and non-target table files were not used to infer metadata state.
- Tables with `classification: "metadata_backed"` were treated as metadata-backed even when `hasPhysical: true`.
- Only context-confirmed `physical_only` tables use SQL or trigger sync-before-metadata-node flow; metadata-backed tables with `hasPhysical: false` were treated as metadata with a missing physical table warning.
- Metadata `query`/`update` nodes use `config.tableId` from target table context `metadataTableId`; after sync, the index and target table context were refreshed before generating metadata nodes.
- No `query`/`update` node uses API ids, Gateway node ids, generated short DB ids for already-synced tables, `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, `physicalTableId`, or a physical table id as `config.tableId`.
- Single-table list/detail APIs use `query` unless a special requirement says otherwise.
- Metadata list APIs use explicit `queryParams` for filters, default `isAppendRequestParams` to `false`, bind `sort/order` only in the node sorting fields, use request-with-default templates unless fixed sorting was explicitly requested, and bind `pageNo/pageSize` only in the node paging fields.
- Metadata query filter keys use backend suffixes such as `_lk` and `_eq`; no `_like`, `{{ ... }}`, `request.query`, or `request.body` remains.
- Single-table create/update/delete APIs use `update`; create/update defaults to `updateType: "merge"` when possible.
- Metadata `queryType: "get"` nodes use the actual raw primary key fields without filter suffixes.
  Explicit `queryParams` may bind `__request_body`, prior node datasets, or URL params; the source
  and execution order match the API's purpose. Appending only merges `__request_params`.
- Standard detail GET nodes whose URL params match the primary key may omit `queryParams` and set
  `isAppendRequestParams: true`; this recipe is not imposed on intermediate single-object queries.
- Cross-table or join queries use `sql-query`.
- SQL query nodes were checked against `sql-query-base.md` and the smallest matching SQL recipe.
- Excel download APIs were checked against `excel-download.md`; business exports use
  `sql-query -> excel-out -> end(file)` and large raw SQL exports may use
  `sql-query.offlineFile=true`.
- Word/formatted-document download APIs were checked against `word-report-download.md`; they use
  an uploaded `.docx` Freemarker template, `report -> end(file)`, and `end.returnData` references
  the report node id.
- Every SQL query node has non-empty `config.databaseId` and `config.querySql`; no `config.sql` or
  `config.databaseCode` appears.
- SQL text does not contain Gateway context roots such as `__request_params.userName`; request
  values are mapped through `queryParams`.
- SQL query `queryParams` use raw constants or `template` typed values only; no
  `{ "__type__": "variable" }` appears under `queryParams`.
- Simple GET/DELETE SQL lookups that bind URL params directly use `isAppendRequestParams: true`
  without duplicate same-name `queryParams`; explicit `queryParams` are reserved for renamed,
  defaulted, derived, or body-extracted values.
- POST/PUT body fields used by a SQL query are first assembled by native `define-data` / `assignment` and then
  mapped through templates such as `=node_body.applyId`; `sql-query.queryParams` does not reference
  `__request_body` directly, and `isAppendRequestParams` is not used as a body-field shortcut.
- SQL query result aliases do not rename normal physical columns to camelCase; result keys rely on
  `Gateway.SqlQuery` snake_case-to-camelCase conversion, and any required expression/duplicate
  aliases stay `snake_case`. Computed one-row SQL results returned directly to pages may use quoted
  Oracle camelCase aliases such as `AS "nextCertNumber"`.
- Downstream branch expressions and `sql-run.runParams` values use the converted camelCase key.
  JS script helpers that read SQL node result objects tolerate both converted camelCase and raw SQL
  aliases, for example `applyId`, `apply_id`, and `APPLY_ID`, because script nodes may receive Java
  Map objects before conversion is visible.
- SQL query result references match backend shape: default arrays use `node_sql.size` and
  `${node_sql[0].fieldName}`; `firstRowAsObject: true` may use `node_sql.fieldName`; page-info results
  use `node_sql.objList`.
- Paged SQL query nodes use one intended paging source; see [SQL query base](recipes/sql-query-base.md).
- SQL run nodes were checked against `sql-run-base.md` and the smallest matching SQL run recipe.
- Each SQL run node has exactly one SQL statement or one stored procedure/function call. Multiple
  DML statements are split into multiple connected `sql-run` nodes.
- SQL run `runSql` does not contain Gateway context roots; request/body values are mapped through
  explicit `runParams`.
- SQL run nodes set `isAppendRequestParams` to `false`; POST/PUT body fields are never expected to
  arrive through append behavior.
- SQL run `runParams` is not a whole-object variable such as `__request_body`; every `:paramName`
  has an explicit `runParams.paramName` binding.
- SQL run direct request/body field mappings use `variable`, for example
  `__request_body.userCode`, not `template` values like `=__request_body.userCode`.
- SQL run `IN (:paramName)` for an array parameter includes a matching `(CREEPFORIN)paramName`
  directive.
- SQL run `isBatch: true` is used only when `runParams` is an array source for row-by-row execution;
  every row object contains all SQL params and `runSql` does not use parameter-driver fragments.
- Branch nodes use `config.conditions[]` with stable `id`, `name`, non-empty `expression`, and
  `order`; each expression is boolean true/false, uses backend expression functions when needed,
  outgoing edges use `sourceHandle` equal to the condition id or `else`, and editor JSON edges do
  not contain `expression`.
- Prefer clear native composition; supported Script can express unsuitable native cases. Preserve
  existing Script nodes during unrelated edits and verify actual runtime/dataset access.
- Requested Script nodes have non-empty `config.scriptText` containing `runOpt(bizModel)`; they do not use
  legacy `config.code` or `config.variableName`.
- Check nodes use `checkRules[].checkField`, `checkRules[].ruleId`, and `checkRules[].params`; no
  `fieldName` / `ruleParams` aliases remain.
- Check rule ids are confirmed built-ins or real current-application custom rules; no unconfirmed
  `ge`, `required`, or `notBlank` ids remain.
- Check rule params match rule formulas, for example `min` uses `param1`.
- A check node that is intended to block a write has a branch/error-response path before any
  write/deduct node; it is not connected unconditionally to mutation nodes.
- List query API returns `objList` and `pageDesc`; metadata list `pageDesc` uses `pageNo`, `pageSize`, and `totalRows`, not `current` or `total`. Detail `queryType: "get"` returns the single object directly from the query node.
- Standard detail GET accepts the real metadata primary key field and keeps its request name, for
  example `userCode`. Matching URL keys can use append behavior without duplicate `queryParams`;
  renamed, derived, body or prior dataset inputs keep their explicit mappings. Use `id` only when
  the actual primary key is `id`.
- Save API reads `__request_body`.
- Delete API reads the real metadata primary key field from `__request_params` for `DELETE`; for
  example `userCode`, not an invented `id` alias and not `userCode_eq`.
- Batch delete is generated only for explicit batch/bulk/multi-select requests, and metadata batch
  delete should use primary-key object rows such as `[{ userCode }]` unless the API contract
  explicitly says `{ ids }`.
- `end.config.returnData` variable values use upstream node ids only, not `node-id.result`.
- API response shapes match `references/recipes/response-shapes.md` when the API is consumed by generated pages.
- File download APIs return `end.config.resultType: "file"` and `end.config.returnData` references
  the file-producing node id, not an output handle path such as `node_excel.file`.
- Report download APIs set `report.templateFile`, bind `report.data` to an object dataset, and keep
  `report.fileName` extension-free because the backend appends `.docx` / `.pdf`.
- Output is JSON only unless the user asked for other artifacts.
