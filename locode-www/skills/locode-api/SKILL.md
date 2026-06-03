---
name: locode-api
description: Creates, reviews, and validates Locode api-gateway JSON files when Codex needs Gateway API documents, nodes, edges, request params, query/detail/save/delete flows, or page callGateway targets.
---

# Locode API

Use this skill for concrete Locode Gateway API JSON files. Keep API-specific rules here; use `locode` for cross-file organization and `locode-page` for page JSON.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-api-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## ID Generation

After this skill loads, use the declarative tool `skill_locode-api_generate_locode_id` with `count` set to the number of required API document ids. `count > 1` returns `{ ids: [...] }`; a single id returns `{ id }`. Map the ids to task-local keys in order. Do not generate API document ids with Node scripts or model-invented values.

## Workflow

1. Read `references/api-gateway-schema.md` before writing a Gateway API document.
2. Read `references/value-expressions.md` before writing typed values, templates, variables, or context references.
3. Read `references/api-patterns.md` before choosing query, detail, save, or delete behavior.
4. Read `references/recipes/index.md` when the API is being generated for a page or CRUD page set.
5. For metadata `query` nodes, read `references/recipes/metadata-query-base.md`, then read the
   smallest matching scenario recipe: list base plus one list condition recipe, or detail basic /
   cascade.
6. For `sql-query` nodes, read `references/recipes/sql-query-base.md`, then read the smallest
   matching scenario recipe: list/detail plus conditional fragment, compact fragment, or permission
   anchor only when that SQL shape needs it.
7. For `sql-run` nodes, read `references/recipes/sql-run-base.md`, then read the smallest
   matching scenario recipe such as `sql-run-update.md`.
8. For `branch` nodes, read `references/recipes/branch-flow.md` and
   `references/recipes/expression-functions.md`.
9. For `script` nodes, read `references/recipes/script-node.md`.
10. For single-table CRUD, make sure a database resource is already bound or selected through `locode-db`, then read the hidden local DB index file `__db_resource__<serviceId>__context` whose JSON has `type: "database-er-ai-context"` and only the target table detail file referenced by `tableContextFileId` / `tableContextFileName` whose JSON has `type: "database-er-ai-table-context"`. Do not classify from ER raw graph JSON, module `table-design`, old `__db` / `__meta` sidecars, screenshots, workspace file-search misses, or all table detail files in bulk. Use metadata `query`/`update` only when the target table context provides a real `metadataTableId`; for context-confirmed `physical_only` tables, ask whether to sync metadata or use SQL before writing nodes.
11. Read `references/nodes/index.md` before choosing Gateway nodes.
12. After choosing nodes, read only the matching node contract files listed in `references/nodes/index.md`; do not load every Gateway node contract at once.
13. Generate API document ids with the declarative id tool in one batch by passing `count`, then record the resulting key map.
14. Read the smallest relevant file in `references/examples/` for concrete JSON shape.
15. Before finalizing, check `references/checklist.md`.
16. Validate according to the Environment Rule.

## Hard Rules

- Generate JSON API definitions only; do not generate backend controllers, SQL migrations, runtime code, README, or extra documentation unless explicitly requested.
- Write each API file inside the owning business capability folder alongside the pages, metadata, and flow files that use it. Do not write generated APIs under a root `api/` folder unless the user explicitly requested a technical-layer layout. Visible navigation belongs in the single root `菜单.menu.json`.
- Every API document must use `type: "api-gateway"`.
- Every API must include one `start` node and one `end` node.
- Every API should include `meta.taskType`; use `G`/`P`/`U`/`D`/`T`/`M`/`S` to match the runtime API type.
- APIs that create, update, delete, write SQL, deduct inventory, or otherwise mutate state must set
  `meta.exitWhenError: true` unless the user explicitly asks for best-effort/batch-tolerant
  execution. `exitWhenError: false` means later nodes can continue after an error response.
- `start.config.httpMethod` must be uppercase and match the operation.
- `start.config.path` must be a stable route path beginning with `/`.
- Every edge `source` and `target` must reference an existing node id.
- Query APIs should return `{ objList, pageDesc }`; metadata list `pageDesc` uses `pageNo`, `pageSize`, and `totalRows`, not `current` or `total`.
- Detail APIs should accept the real metadata primary key field, such as
  `__request_params.userCode`, and return one object. For metadata `queryType: "get"` detail
  nodes, omit `queryParams` and set `isAppendRequestParams: true` so the backend uses the incoming
  request params as the primary key map.
- Save APIs should read `__request_body` and return the saved object or result.
- Delete APIs should read the real metadata primary key field, such as `__request_params.userCode`,
  when using `DELETE`. Keep the public param name and update/delete data key identical unless the
  user explicitly asks for an alias.
- For single-table list/detail/create/update/delete APIs, prefer metadata nodes: `query` for list/detail and `update` for create/update/delete.
- Gateway node ids are used as backend dataset variable names. Use expression-safe ids matching `[A-Za-z_][A-Za-z0-9_]*`, such as `node_query`, `node_update`, and `node_end`; do not use hyphens like `node-query`.
- For `end.config.returnData` in variable mode, use the upstream node `id` as the value, such as `node_query` or `node_update`. Do not append output handles or fields such as `.result`; the edge `sourceHandle: "result"` already records the output port.
- For `script` nodes, generate `scriptText` with a `runOpt(bizModel)` function. Do not generate
  legacy preview fields `code` or `variableName`; backend reads only `scriptType` and `scriptText`,
  and stores the return value under the script node id.
- Do not generate metadata-backed `query` or `update` nodes when the current application has no bound database resource and the user has not selected a referenceable resource. Ask the user to select a database resource first, or continue with non-DB API/page work.
- Do not conclude "no database metadata was found" from file glob/search results, ER canvas state, or raw DB JSON. For bound DB resources, AI metadata state must come from the `database-er-ai-context` index and target `database-er-ai-table-context` file. If either is absent, say the DB AI context is unavailable and ask the user to open/refresh/sync the DB resource.
- Metadata evidence has priority over physical evidence inside the derived context. If the target table is `classification: "metadata_backed"`, treat it as metadata-backed even when `hasPhysical: true`; do not call it physical-only and do not ask the user to sync metadata before generating metadata nodes.
- If the derived context says `classification: "physical_only"`, ask the user whether to sync metadata first or use SQL. Generate metadata `query`/`update` only after sync succeeds and the regenerated context provides `metadataTableId`; generate SQL nodes only when the user chooses SQL or when metadata nodes cannot express the query.
- Grey ER table rule: do not use grey color alone. Use the derived context classification. `physical_only` can be read by `sql-query` with physical table/column names, but cannot be used by metadata `query`/`update`; `metadata_backed` remains metadata-backed even when `hasPhysical: false`, with a runtime warning about the missing physical table if relevant.
- Do not invent `query.config.tableId` or `update.config.tableId`. For bound DB resources, use the target table context `metadataTableId`. Use a generated DB table node id only for brand-new local metadata with no backend metadata id yet. Never use API ids, Gateway node ids, `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, `physicalTableId`, or a generated short id when backend metadata already has a different id.
- For APIs generated from DB metadata, use the metadata column `propertyName` for request params, request body fields, response object fields, detail primary key params, and `update.config.data` keys. Keep physical column names only in `.db.json` metadata and raw SQL text. Example: `{ "name": "USER_NAME", "propertyName": "userName" }` is referenced as `userName`; a list like filter key is `(like)userName_lk`, not `USER_NAME_lk`.
- Use Gateway backend context roots, not legacy aliases: GET/DELETE read `__request_params`; POST/PUT object payloads read `__request_body`; POST/PUT file payloads read `__request_file`; timer APIs read default params from `__request_params`; message triggers read `__queue_message`; sub routes read `__module_params`.
- Use backend value syntax from `references/value-expressions.md`: `variable` values are direct expressions such as `__request_params.userName`; `template` values use `=expression` or `${expression}`. Do not generate `{{ ... }}`, `request.query`, `request.body`, JavaScript fallback `x || default`, or JavaScript ternary `a ? b : c`.
- Metadata list `queryParams` filter keys use metadata `propertyName` with backend suffixes such as `_lk` and `_eq`; use `(like)userName_lk`, not `userName_like`.
- Suffix keys such as `_eq` are only for metadata list filters. Metadata detail `queryType: "get"`
  should omit `queryParams` and set `isAppendRequestParams: true`; the backend then uses incoming
  request params as the primary key map. Metadata `update.data` uses object/primary-key data. Both
  detail request params and update data must use raw `propertyName` keys such as `userCode`; use
  `id` only when the metadata primary key itself is named `id`. Never use `id_eq` or
  `userCode_eq` there.
- For detail/delete primary keys, do not rename fields to `id` unless the metadata primary key is
  actually named `id`. If the primary key is `userCode`, generate API param `userCode`, read
  `__request_params.userCode`, and set metadata detail `queryType: "get"` nodes to
  `isAppendRequestParams: true` without `queryParams`.
- Metadata list query nodes should keep public API params semantic, map filters explicitly in `queryParams`, set `isAppendRequestParams: false`, bind sorting in the node's independent `sort/order` fields, and bind pagination only in the node's independent `pageNo/pageSize` fields. Unless the user explicitly asks for fixed sorting, generate `sort/order` as template defaults that use `__request_params.sort` / `__request_params.order` when present and fall back to a chosen metadata `propertyName` / `asc|desc` when blank.
- For create and update without special requirements, prefer `update` with `updateType: "merge"` so one save API can handle both operations.
- For cross-table queries or non-trivial joins, prefer the `sql-query` node.
- Every `sql-query` node must include non-empty `config.databaseId` and `config.querySql`. Do not
  generate `config.sql` or `config.databaseCode`; the backend reads the node config key
  `databaseId` even though its error message may say `databaseCode`.
- SQL query nodes must follow `references/recipes/sql-query-base.md`: `querySql` uses
  parameter-driven SQL and only references SQL parameter map names; Gateway context roots such as
  `__request_params.userName` appear in `queryParams` values, not inside SQL text.
- `Gateway.SqlQuery` automatically converts result column names from `snake_case` to camelCase for
  API/page consumption. In `querySql`, do not alias normal physical columns to camelCase, such as
  `goods_id as goodsId`; select the physical `snake_case` column directly, or alias expressions /
  duplicate names to a stable `snake_case` name.
- All downstream references to `sql-query` result fields must use the converted camelCase keys:
  `node_sql.stockNum`, `node_sql[0].stockNum`, `stock.get("stockNum")`, and
  `runParams.stockId = node_query_stock.stockId`; never read `stock_num` / `stock_id` from a SQL
  query result dataset.
- For paged SQL query nodes, put `pageNo` and `pageSize` in `queryParams` because current backend
  reads paging from the final SQL parameter map.
- SQL query result shape depends on config: default is an array; `firstRowAsObject: true` returns
  one object; paging with `isReturnPageInfo: true` returns `{ objList, pageDesc }`. Branches that
  check a default SQL query must use boolean expressions such as `node_sql.size > 0`, not
  `node_sql.stockId`.
- SQL run nodes must follow `references/recipes/sql-run-base.md`: `runSql` uses parameter-driven
  SQL and only references SQL parameter map names; Gateway context roots appear in explicit
  `runParams.<paramName>` values, not inside SQL text. Keep `isAppendRequestParams` `false`; it does
  not append POST/PUT JSON body fields.
- Never set `sql-run.runParams` to a whole-object variable such as `__request_body`; bind every
  `:paramName` separately.
- For direct `sql-run.runParams` request/body field bindings, generate `variable` values such as
  `{ "__type__": "variable", "value": "__request_body.userCode" }`. Use `template` only for
  computed/default expressions such as `=if(...)`; do not generate direct templates like
  `=__request_body.userCode`.
- For `sql-run` `IN (:ids)` style updates, keep `isBatch: false`, pass an array parameter, and use
  `(CREEPFORIN)ids` in the parameter-driver SQL fragment. `isBatch: true` is only for row-by-row
  execution where `runParams` resolves to an array of objects, and each object contains every SQL
  `:paramName`.
- A `sql-run` node represents exactly one SQL statement or one stored procedure/function call.
  Multiple DML statements must be split into multiple `sql-run` nodes connected by edges; never put
  `update ...; insert ...; delete ...` in one `runSql`.
- Branch conditions are authored on `branch.config.conditions[]` with `id`, `name`, `expression`,
  and `order`; each expression must evaluate to boolean `true`/`false`. Outgoing edges use
  `sourceHandle` equal to that condition `id` or `"else"`. Do not write branch `expression`
  directly on editor JSON edges.
- `check` nodes must follow the backend `CheckRuleOperation` field names. `config.targetData` is a
  leftValue reference to the data being checked. Each `config.checkRules[]` row uses `checkField`,
  `ruleId`, and `params`; do not generate `fieldName`, `ruleParams`, or `ruleParameters`.
- `check` rule ids come from backend `F_DATA_CHECK_RULE` records. Default built-ins are `between`,
  `email`, `idCard`, `isInDictionary`, `length`, `match`, `max`, `min`, `mobile`, `regexMatch`, and
  `telephone`. Do not invent unverified ids such as `ge`, `required`, or `notBlank`; use a custom
  rule id only when it exists in the current application/rule resources.
- `checkRules[].params` keys must match the selected rule formula. For "stock must be at least
  requested outbound quantity", use `ruleId: "min"` with `params.param1`, not `ge` with `value`.
- A `check` node stores failed rows under its own node id but returns a success response. To block a
  mutating flow, add a branch/error response path or make a later execution node return/throw an
  error; do not rely on `check` plus `exitWhenError` alone.
- The most common business API nodes should be `query`, `update`, and `sql-query`; use other nodes only when the workflow needs their contract.
- Keep API document ids stable 8-character lowercase hex short UUIDs because pages call them with `callGateway.gatewayFileId`.
- Use the declarative id tool instead of inventing API document ids in model text.
- For new API files, the generated API document id must become the real workspace/backend `fileId`; write it as the JSON top-level `id` before creating the file.
- When editing an existing API file, read it first and preserve its real `fileId` / top-level `id`; do not generate a replacement API id.
- Page `callGateway.gatewayFileId` references must use the target API file's actual id, not a file name, path, or temporary alias.
- Gateway node ids and edge ids are graph-local ids; keep them unique and contract-compatible, but they do not use the 8-character document id rule.
- Use progressive disclosure for Gateway node contracts: read the node index first, then read only the contracts for nodes actually used in the API.
- Node `kind`, `config` props, ports, and max-instance limits must follow the selected node contract.

## Reference Index

- `references/api-gateway-schema.md`: Gateway top-level fields, node basics, and edge basics.
- `references/value-expressions.md`: backend variable, template, literal, expression, and context syntax.
- `references/api-patterns.md`: query/detail/save/delete API patterns.
- `references/recipes/index.md`: lightweight page-to-API wiring and CRUD set recipe index.
- `references/recipes/metadata-query-base.md`: metadata query filter key suffixes, pretreat labels, groups, and sorting.
- `references/recipes/metadata-query-list.md`: metadata list query shared pagination rules.
- `references/recipes/metadata-query-list-basic.md`: metadata list query with no filters or simple exact filters.
- `references/recipes/metadata-query-list-like.md`: metadata list fuzzy query filters.
- `references/recipes/metadata-query-list-range.md`: metadata list date/number range filters.
- `references/recipes/metadata-query-list-group.md`: metadata list grouped `or` filters.
- `references/recipes/metadata-query-list-sort.md`: metadata list sorting with independent `sort/order`.
- `references/recipes/metadata-query-detail.md`: metadata detail query scenario index.
- `references/recipes/metadata-query-detail-basic.md`: metadata detail by id or business key.
- `references/recipes/metadata-query-detail-cascade.md`: metadata detail with cascade children.
- `references/recipes/sql-query-base.md`: SQL query parameter map, parameter-driven SQL, and node field boundaries.
- `references/recipes/sql-query-conditional-fragment.md`: full conditional SQL fragment syntax.
- `references/recipes/sql-query-compact-fragment.md`: compact non-empty parameter SQL fragments.
- `references/recipes/sql-query-permission-anchor.md`: external permission anchor syntax and `extraFilters` boundary.
- `references/recipes/sql-query-list.md`: paged SQL list query minimal config.
- `references/recipes/sql-query-detail.md`: one-row SQL detail query minimal config.
- `references/recipes/sql-run-base.md`: SQL execution parameter map, parameter-driven SQL, and node field boundaries.
- `references/recipes/sql-run-update.md`: custom SQL update/insert/delete execution minimal config.
- `references/recipes/sql-run-batch.md`: row-by-row SQL execution where `runParams` resolves to an array of objects.
- `references/recipes/branch-flow.md`: Gateway branch node conditions and outgoing edge handles.
- `references/recipes/expression-functions.md`: backend expression functions for branch and typed values.
- `references/recipes/script-node.md`: Gateway Script node `scriptText` and `runOpt(bizModel)` rules.
- `references/recipes/page-callgateway-map.md`: maps page methods to query/detail/save/delete API ids.
- `references/recipes/crud-api-set.md`: consistent CRUD API set for list/form/detail pages.
- `references/recipes/response-shapes.md`: expected API response shapes consumed by generated pages.
- `references/nodes/index.md`: lightweight Gateway node index generated from `packages/schema/contracts/gateway`.
- `references/nodes/<category>/<kind>.md`: detailed contract for one selected Gateway node kind.
- `references/checklist.md`: API review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/query.api.json`: list query API.
- `references/examples/get.api.json`: detail API.
- `references/examples/save.api.json`: save API.
- `references/examples/delete.api.json`: delete API.
- `references/examples/script.api.json`: Script node API.
- `references/examples/sql-query-list.api.json`: SQL list query API.
- `references/examples/sql-query-detail.api.json`: SQL detail query API.
- `references/examples/sql-run-update.api.json`: SQL update execution API.
- `references/examples/sql-run-batch.api.json`: batch SQL execution API.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 8-character lowercase hex API document ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-api-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
