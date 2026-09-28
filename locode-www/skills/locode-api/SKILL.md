---
name: locode-api
description: Creates, reviews, validates, and documents Locode api-gateway JSON files when an AI agent needs Gateway API documents, Swagger generation, nodes, edges, request params, query/detail/save/delete flows, business data shaping with define-data/assignment, derived fields, next code generation, or page callGateway targets.
---

# Locode API

Use this skill for concrete Locode Gateway API JSON. Keep the entry small: read the schema, choose
the smallest operation recipe, read only selected node contracts, then validate.

## Environment Rule

- Web/browser-only/IndexedDB or virtual `/workspace`: never run local validators; inspect available
  files with `references/checklist.md` and `references/validation-rules.md`.
- Local cwd with real files: run
  `node <skill-dir>/scripts/validate-api-json.mjs <output-root>`.
- If unsure, treat the output as Web mode.

## ID Generation

Use `id_generate` with `count` for API document ids. Do not invent API
document ids in model text.

## Progressive Workflow

1. In live backend mode, call `context_get` first, then use
   `file_search` / `file_read` to inspect related existing
   page/api/flow drafts before editing or replacing them.
2. For single-table CRUD or SQL/metadata APIs, use `locode-db` live tools
   `db_list_resources` and `db_read_context` before selecting table ids,
   fields, or metadata nodes.
3. Read `references/api-gateway-schema.md`.
   Its runtime discovery metadata section applies to every create/edit task: update the API
   input/output contract in `extProps` together with the graph, not only Swagger.
4. Read `references/value-expressions.md` before writing typed values, templates, variables, or
   context references.
5. For business data shaping, derived/default fields, payload assembly, or next-code generation,
   read `references/recipes/data-shaping-define-assignment.md` before considering `script`.
6. Read `references/expression-templates.md` only when using nested JSON templates, dynamic keys,
   loop templates, `json-string-template`, `variable-template`, or `list-as-map`.
7. Read `references/api-patterns.md` for operation shape.
8. Read `references/recipes/index.md`, then only the matching operation recipes.
9. For metadata nodes, read `metadata-query-base.md` plus the smallest list/detail recipe.
   If metadata columns have dictionary/user/unit/JSON/SQL references, also read
   `references/metadata-reference-fields.md` before shaping responses or Swagger.
10. For SQL nodes, read the relevant SQL base recipe plus one scenario recipe.
11. Read `references/nodes/index.md`, then only contracts for nodes actually used.
    The index already lists `ports:` for every node kind; use it as the port-id source of truth.
    Copy the complete relative path from that index, including its category directory; never
    construct `references/nodes/<nodeType>.md`. If a resource read returns 404 with suggestions,
    read the matching suggested URI and continue; do not repeat the guessed path.
12. **Before generating any `edges[].sourceHandle` / `targetHandle`, re-read the `Ports` section
    of every node contract that will appear as a source or target.** Do not infer port names from
    memory. Different node kinds use different conventions
    (e.g. `script` is `input`/`output`, while `sql-run` is `params`/`result`); the contract is
    the only place that is correct.
13. For single-table CRUD, resolve DB metadata through `locode-db` and the derived
    `database-er-ai-context` / target `database-er-ai-table-context`; do not infer metadata state
    from raw ER files, screenshots, or file-search misses.
14. Before staging or committing backend drafts, call `artifact_validate` and
    `artifact_diff` on the generated API JSON. Then call `artifact_stage` and use its returned
    `stageId` for commit; never invent or reuse an expired stage id. Preserve valid existing
    business-module ownership; use the live context's API default for new common APIs. Historical
    same-application internal-module repairs are reported by the tool. For module rejection or
    version/receipt failures, load the `locode` skill's `references/live-mcp-progressive-workflow.md`
    rather than inventing a new file ID or repeatedly submitting a confirmed stale stage.
15. Commit saves a backend draft; it does not publish a runtime version. After a confirmed commit
    of an API authorized for testing, call `gateway_run` with `mode: "draft"` and a representative
    request. Draft execution can write real data and requires development permission. Use the
    default `published` mode only for an already published API; draft tests do not prove runtime
    access permissions. Pass `body` as the raw JSON value: an object payload must be an object,
    not a string containing JSON text. The tool serializes once; strings remain strings. If
    required fields appear missing or a node receives a scalar instead of an object, inspect the
    actual submitted body type and request contract before changing the graph. A failed probe
    alone does not prove that draft mode omits body/session context or that an entire API batch
    is invalid. Inspect the returned `status`, `error`, and backend code independently of the tool
    badge. For an uncertain write result, read back by stable identity before any retry.
16. Use complete examples only as final comparison anchors.
17. Validate according to the Environment Rule.

## Batch business-contract audit and repair

For existing API batches, inventory only the requested application's paths/IDs first, using
`file_search` or the embedded workspace's file listing. Do not read every complete document before
making the first edit. Process one API at a time (up to three small related APIs in a batch): read
its current document and only the bound-page/metadata evidence needed for its contract, repair it,
validate/diff/stage/commit the draft, then read it back before moving to the next batch. Finish every
inventoried file; batching is a working method, not a smaller task scope.

Track pending/completed/unresolved paths and concise verified findings in the task list. After
context compaction, resume the first unfinished batch; do not reread completed files or restart the
whole inventory. If exact text is needed for an edit, reread only the current file or relevant line
range, subject to the tool's read-before-edit contract: the embedded `Edit` tool requires a full
`Read` of that file before editing; a range read alone does not satisfy it. Reuse already verified
shared dictionary codes and metadata instead of reloading them for
every API. Avoid holding the entire directory's JSON, repeated Swagger and execution graphs in
context. Preserve IDs, graph behavior, permissions and unrelated `extProps`.

Review `contractAudit` separately from structural `ok`: missing findings do not prove semantic
completeness. In the embedded editor, edit the workspace file first, then pass that batch's `paths`
to artifact tools; do not put full artifact JSON into those tool arguments. External MCP clients
use the advertised `artifacts` schema instead. Follow the actual tool schema for the current host.

Use `swagger_read_api_context` and real database metadata for each affected API. Reconcile actual
request reads/validation nodes and page submit payloads with canonical `extProps.params` or
`requestBody.schema`: meaning, type, requiredness, nesting, enum code vs label, dictionary/query
source, verified bounds/units/conditional rules. Describe actual outputs and verified execution
effect. Never fabricate required fields, enum codes, business constraints or read-only effects to
make the audit pass; report unresolved evidence precisely. Swagger-only edits do not repair MCP.

Use the canonical contract from `api-gateway-schema.md`: `extProps.params` is a descriptor array
for query/path/cookie inputs; POST/PUT JSON body fields belong in `extProps.requestBody.schema`,
including its `properties` and `required` list. Legacy object-form parameter descriptions are
evidence to reconcile with actual request reads, not a reason to copy body fields into query
parameters. Top-level `params` are request defaults/debug values, not field descriptions; do not
add descriptor objects there or rewrite unrelated defaults during a metadata-only task.

Return a per-file before/after summary with evidence and unresolved items. Apply evidence-supported
changes through existing `artifact_validate` -> `artifact_diff` -> `artifact_stage` -> commit workflow.
Read back saved metadata. Publishing remains a separate action within the user's authorized scope.
No business writes are needed to audit or enrich descriptions.
The completion list must reflect the read-back descriptions, not intended edits or facts found only
in the script: explicitly check that verified bounds, aliases and conditional rules were saved.

## Swagger Workflow

When generating or refreshing Swagger for an existing Gateway API:

1. Call `context_get` first to confirm the current application and permissions.
2. Call `swagger_read_api_context` for the target API before saving anything.
3. Review `requestSchema`, `responseSchema`, `nodeSchemas`, `schemaSources`, `unresolvedNodes`, and
   `warnings`. For `query` and `update` nodes, the context must include database metadata resolved
   from the node `tableId`; public fields use metadata `propertyName`, type, description, primary
   key, and required status.
4. Treat a metadata-backed request or response with `properties: {}` as incomplete. Do not call it
   generated merely because the outer schema has `type: "object"`; fix metadata resolution or
   retain a clear warning explaining why fields cannot be inferred.
5. Confirm list responses use `objList` and `pageDesc.pageNo/pageSize/totalRows`, detail responses
   use one metadata object, SQL results preserve parsed aliases, and file endpoints use a binary
   response schema.
6. Call `swagger_save_api_document` only after reviewing the inferred context. The
   tool writes only `OptApiDraft.extProps.swagger`, preserves `extProps.params` and all custom
   fields, and must never write `extProps.openapi`.
   This does not populate the MCP contract. Reconcile `extProps.params`, `requestBody`, `responses`
   and evidence-based `x-agent.execution.effect` separately in the API document; preserve custom
   fields. Swagger success alone does not prove business-assistant readiness.
7. Do not execute save, delete, approval, stock, or other side-effectful APIs to guess response
   fields. Unsupported scripts, dynamic SQL, and remote calls remain explicit warnings.

## Task Router

- CRUD API set for pages: `crud-api-set.md`, `page-callgateway-map.md`, and `response-shapes.md`.
- Metadata list: `metadata-query-base.md`, `metadata-query-list.md`, and one list condition recipe
  such as basic/like/range/group/sort.
- Metadata detail: `metadata-query-base.md` and `metadata-query-detail-basic.md` or cascade.
- Save/delete through metadata: use `update` node contract and CRUD recipe.
- SQL list/detail: `sql-query-base.md` plus list/detail recipe.
- SQL write: `sql-run-base.md` plus update/batch recipe.
- Business data shaping, derived/default fields, request payload assembly, max-number/next-code
  generation, property assignment, merge, append, or delete: `data-shaping-define-assignment.md`,
  `references/recipes/expression-functions.md`, and the `define-data` / `assignment` node contracts.
- Excel/Word/file download: `excel-download.md` or `word-report-download.md` plus the
  `sql-query`, `excel-out`, `report`, and `end` node contracts.
- Branch/script: `branch-flow.md`, `references/recipes/expression-functions.md`, or `script-node.md`.
- Complex/custom expressions: `references/recipes/expression-functions.md` for common Gateway functions
  (`skill://locode-api/references/recipes/expression-functions.md` in Web mode); read
  `references/expression-function-catalog.md` only when a task needs the full function catalog or
  edge behavior.

## Hard Rules

- Generate JSON API definitions only.
- New API files use their generated document id as top-level `id`; existing files preserve their
  real `id`.
- For Chinese business output, API file names should use the user-facing Chinese business
  description plus operation suffix, such as `用户查询.api.json`, `用户详情.api.json`,
  `用户保存.api.json`, and `用户删除.api.json`. Do not default to English slugs such as
  `user-query.api.json` unless the project convention or user request is English.
- Every API document uses `type: "api-gateway"`, one `start`, one `end`, uppercase HTTP method,
  stable route path, and valid node/edge references.
- Every edge must set `sourceHandle` and `targetHandle` **from the selected node contracts' `Ports`**.
  The contract is the only source of truth; do not infer port names from memory. Different node
  kinds use different conventions, so always re-read the contract before writing edges.
  - Read `references/nodes/index.md` for a quick port list per node kind.
  - For a `script` node the ports are `input` and `output` (NOT `params` / `result`).
  - For `sql-query` the output is `rows` (not `result`); for `sql-run` the output is `result`.
  - For `start` the only output is `request`; for `end` the only input is `result`.
  - Example: `sql-query -> end` uses `sourceHandle: "rows"` and `targetHandle: "result"`.
  - Example: `script -> sql-run` uses `sourceHandle: "output"` and `targetHandle: "params"`.
  - Anti-example (the bug behind broken renders): `script -> sql-run` with `sourceHandle: "result"`
    looks plausible because `sql-run` also has a `result` port, but the contract for `script`
    declares `output`, not `result`, so ReactFlow finds no matching source Handle and the edge
    is not drawn.
  - Common port-id table for the most-used nodes (always re-check the contract for any new
    node kind):

    | node kind     | inputs      | outputs                |
    | ------------- | ----------- | ---------------------- |
    | `start`       | —           | `request`              |
    | `end`         | `result`    | —                      |
    | `sql-query`   | `params`    | `rows`                 |
    | `sql-run`     | `params`    | `result`               |
    | `script`      | `input`     | `output`               |
    | `branch`      | `condition` | condition ids + `else` |
    | `define-data` | —           | `output`               |
    | `assignment`  | `input`     | `output`               |
    | `call-module` | `params`    | `result`               |

  Backend never reads `sourceHandle` / `targetHandle`; it walks the DAG by `nodeId`. These port
  ids exist purely to drive the ReactFlow editor's Handle matching, so a wrong id only breaks
  the visual render — but the bug is silent because the JSON still parses and validates
  structurally. Always re-read the contract.

- Mutating APIs set `meta.exitWhenError: true` unless the user explicitly asks for best-effort
  behavior.
- Prefer metadata `query` for list/detail and metadata `update` for create/update/delete when the
  target table has a real `metadataTableId`.
- Never invent metadata `tableId`; use `database-er-ai-table-context.metadataTableId` for existing
  metadata-backed tables.
- Use metadata `propertyName` for public params, body fields, response fields, metadata
  `queryParams`, and `update.data`. Keep physical names only in `.db.json` and raw SQL.
- A simple dictionary/user/unit reference keeps its code property and adds read-only
  `reference.displayPropertyName` (normally `${propertyName}Desc`) to metadata query responses and
  Swagger response schemas. Never include that read-only display property in insert/update request
  schemas or save payloads. Explicit JSON mappings expose their configured output names.
- `dict(catalogCode, value)` has two required arguments and is available in `map.fieldMap`,
  `append.fieldMap`, assignment/template expressions, and other backend expression locations.
  Use ordinary dictionary catalog codes or the special `userCode` / `unitCode` catalogs; validate
  ordinary catalogs through the authenticated dictionary tools first.
- SQL query result aliases should normally stay `snake_case` in SQL, while normal Gateway
  expressions and `runParams` should use converted camelCase. For computed single-row SQL results
  returned directly to pages, quoted Oracle camelCase aliases such as `AS "nextCertNumber"` are
  allowed. JS `scriptText` helpers that read SQL node results must tolerate both camelCase and
  SQL/Oracle forms such as `applyId`, `apply_id`, and `APPLY_ID` because script nodes may receive
  Java Map objects before conversion is visible.
- Backend context roots are fixed: GET/DELETE read `__request_params`; POST/PUT object payloads
  read `__request_body`; POST/PUT file payloads read `__request_file`.
- `sql-query.config.queryParams` uses raw constants or `template` typed values only. Do not use
  `variable` typed values there even if backend `OptNodeParamUtil` can evaluate them; the editor
  mapTable contract exposes `constant|template`. For POST/PUT body values used by `sql-query`,
  first add a `script` node that extracts the needed fields from `__request_body`, then bind SQL
  params with templates such as `{ "__type__": "template", "value": "=node_body.applyId" }`.
  Do not bind `sql-query.queryParams` directly to `__request_body`, and do not rely on
  `isAppendRequestParams` for body fields because it only appends `__request_params`.
- For simple GET/DELETE `sql-query` lookups where SQL named params exactly match URL request
  params, prefer `isAppendRequestParams: true` and omit duplicate same-name `queryParams`. Do not
  add an empty/constant `queryParams.blankCertType` over the incoming request value. When SQL
  bindings are unclear, pass `__debugSql=true` to print merged/translated params in backend
  error-level logs.
- Backend session roots are fixed: `DoApiController` stores the current `UserInfo` Java object in
  `__session_user` and `LoginInfo` in `__session_login`. The current user's display name is
  `UserInfo.userName` / Java getter `getUserName()`. Typed values may use
  `__session_user.userName`; JS `scriptText` must read it with a Java-bean-compatible helper such
  as `getBeanValue(sessionUser, "userName")`, not only `sessionUser.userName`.
  Do not generate legacy `__session.*` references.
- Do not generate a `session-data` node to read the current login context. `session-data` is only
  for login, logout, kickOthers, or modifying session data; normal APIs read session fields through
  `__session_user` / `__session_login`.
- Except for `branch`, a node has at most one outgoing edge. Chain normal multi-step Gateway APIs
  as `A -> B -> C`; do not fan out from a normal node and merge later.
- Do not connect multiple edges to the same `target + targetHandle`. If a node needs combined
  input, merge or build the data in an upstream data-shaping node or `script` node, then connect one
  edge to that input.
- Prefer `define-data` and `assignment` for deterministic business data shaping. Do not add a
  `script` node just to set defaults, copy request fields, merge payload fields, assign
  `nextValue(...)`, append a list item, or delete an object property.
- For next-code generation, query the current max code first, then use `assignment` with
  `nextValue(maxCode)` or `prevValue(maxCode)` when the value can be numeric, date, or string-code
  based; the backend function adapts by input type.
- Use backend value syntax: variable values are direct expressions such as
  `__request_params.userName`; template values use `=expression` or `${expression}`. Do not
  generate `{{ ... }}`, `request.query`, `request.body`, JavaScript fallback, or JavaScript ternary
  in API JSON values.
- Metadata list queries use explicit `queryParams`, `isAppendRequestParams: false`, independent
  pagination fields, and backend suffix keys such as `(like)userName_lk` or `status_eq`.
- Metadata detail `queryType: "get"` omits `queryParams` and sets
  `isAppendRequestParams: true`; the request passes raw primary-key params such as `userCode`, not
  `userCode_eq`.
- Save APIs read `__request_body`; delete APIs read the real primary key from `__request_params`
  for DELETE or from body only when the API method is body-based by design.
- `end.config.returnData` in variable mode uses the upstream node id, such as `node_query` or
  `node_update`; do not append `.result`.
- Download APIs that return generated files use `end.config.resultType: "file"` and
  `end.config.returnData` pointing at the file-producing node id, never a field path such as
  `node_report.file`.
- For business Excel exports, prefer `sql-query -> excel-out -> end(file)` with
  `excel-out.columnFieldMap` mapping Chinese headers to camelCase dataset fields.
- For Word/formatted-document downloads, use `report -> end(file)`. `report.templateFile` must
  reference an uploaded `.docx` Freemarker template by `fileId`, `filePath`, or `variable`;
  `report.data` must be an object dataset or a first-row object; `report.fileName` omits the
  extension because the backend appends `.docx` or `.pdf`.
- Gateway node ids are backend dataset variable names. Use expression-safe ids such as
  `node_query`, not `node-query`.
- SQL query/run SQL text must be parameter-driven; request/body context roots appear in explicit
  parameter maps, not inside SQL text.
- Read node contracts progressively; do not load every Gateway node contract.

## Reference Index

- `references/recipes/index.md`: operation recipe selector.
- `references/nodes/index.md`: Gateway node contract selector.
- `references/value-expressions.md`: typed values, context roots, and basic expression syntax.
- `references/expression-templates.md`: advanced JSONTransformer templates and nested value cases.
- `references/recipes/data-shaping-define-assignment.md`: use `define-data` and `assignment` for
  derived fields, save payload assembly, max-number/next-code generation, merge, append, and delete.
- `references/expression-function-catalog.md`: full backend expression function catalog.
- `references/metadata-reference-fields.md`: metadata code/Desc response contract, Swagger request
  exclusion, and binary `dict(catalogCode, value)` mapping/derived-field patterns.
- `references/examples/*.api.json`: compact golden anchors for final comparison only.
- `references/checklist.md` and `references/validation-rules.md`: final review.

## Validation

Run the validator only when Node can access the real output root:

```bash
node <skill-dir>/scripts/validate-api-json.mjs <output-root>
```

## Optional ontology context

When the application uses an ontology, read `locode-ontology` before generating or changing business artifacts. Search published context with `ontology_summary`, then retrieve the selected object contract with `ontology_full`; preserve the returned version and respect visibility filters. Follow `skill://locode-ontology/references/context-generation.md` for the handoff. If ontology is not used, continue this skill's ordinary workflow without creating one. Definition discovery does not authorize business execution.
