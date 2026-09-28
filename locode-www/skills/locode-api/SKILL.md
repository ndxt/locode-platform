---
name: locode-api
description: Creates, reviews, validates, and documents Locode api-gateway JSON files, including canonical API descriptions, request/response contracts and mock examples, Swagger metadata enrichment, nodes, edges, query/detail/save/delete flows, business data shaping, derived fields, next code generation, and page callGateway targets.
---

# Locode API

Create or change Gateway `.api.json` documents with this skill. Use `locode-page` for page JSON,
`locode-flow` for approval workflows, and `locode-db` for table metadata. Load only the route needed
below; a single API needs its contract, but not batch audit, advanced inference, download, or all-node documentation.
For conceptual explanations or Skill review without a concrete backend target, load only the
relevant reference; skip application discovery, file reads and generation/write steps.

In Web/virtual `/workspace`, references are resources: use `ReadMcpResource` with
`skill://locode-api/` followed by the exact `references/...` path linked below. Do not use local
filesystem paths or guess node filenames. On a 404, use the matching suggested URI.

## Short workflow

1. For a concrete live API task, call `context_get`; use `file_search` / `file_read` to inspect the target
   draft and related page/API/flow evidence before replacing anything. Keep existing document IDs,
   permission modules, behavior and unrelated `extProps`; generate new API IDs with `id_generate`
   (`count` supports batches). Do not invent IDs or regenerate an existing API to evade a save error.
   Context is a compact index, not the drafts or proof of permission. Request includeDescriptions:true
   for requirements and optionally moduleId; follow nextOffset for complete module/file discovery.
   New common APIs use the live context's API default module; preserve valid existing ownership.
2. For database APIs, resolve the resource and target table through `locode-db` tools
   `db_list_resources` / `db_read_context` and derived `database-er-ai-context` /
   `database-er-ai-table-context`. Use the real `metadataTableId` and public `propertyName` fields;
   physical table/column names belong in SQL. Raw ER graphs, screenshots and file-search misses do
   not establish metadata state. Use metadata `query` / `update` when metadata exists; read
   [api-patterns.md](references/api-patterns.md) only for unresolved metadata classification,
   physical-only SQL-vs-sync choice, or operation-selection details.
3. For graph creation/editing, read [api-gateway-schema.md](references/api-gateway-schema.md), the
   matching route below, and only the contracts for used nodes. Before writing edges, inspect each
   selected contract's `Ports`; handles differ by node and must not be inferred from memory.
   Read [value-expressions.md](references/value-expressions.md) when writing typed values or context
   expressions. Maintain `extProps.params/requestBody/responses`, `meta.optDesc`, and relevant
   `meta.fakeData` examples with the graph, using confirmed requirements and actual behavior.
   These are the shared source for dynamic documentation and MCP discovery; never persist a
   separate Swagger/OpenAPI snapshot. Preserve unrelated metadata and evidence-based execution effect.
4. Validate the complete changed graph and business contract against the actual request, metadata
   and consumer. In live mode use `artifact_validate` → `artifact_diff` → `artifact_stage` → commit
   with the returned current `stageId`. Embedded tools take workspace `paths`; external MCP clients
   take the advertised `artifacts` shape. Follow the current tool schema. Independently read back
   the saved draft by stable ID/path and compare the graph and contract, then update the task plan.
   An uncertain write requires readback before retry. For module/version/receipt failures, load
   `locode` and its `references/live-mcp-progressive-workflow.md` through the current host
   (Web URI: `skill://locode/references/live-mcp-progressive-workflow.md`); do not reuse a stale stage.
5. Commit saves a **backend draft, not a published version**. If API testing is authorized, run a
   representative request with `gateway_run`, `mode: "draft"`; draft execution can write real data
   and requires development permission. Use `published` only for an already published API; draft
   success does not prove runtime access permissions. Pass `body` as the raw JSON value, never a
   JSON-encoded string for an object payload. Check HTTP `status`, `error` and `businessCode`,
   not just the tool badge. A scalar/missing-field failure calls for checking the submitted body
   type and request contract before changing the graph or condemning the whole batch.
   A failed probe alone does not establish that draft mode omits body or session context.

## Choose one route

Common node contracts are [start](references/nodes/gateway-endpoints/start.md),
[end](references/nodes/gateway-endpoints/end.md), [query](references/nodes/gateway-database/query.md),
[update](references/nodes/gateway-database/update.md),
[sql-query](references/nodes/gateway-database/sql-query.md), and
[sql-run](references/nodes/gateway-database/sql-run.md). Read only those used. For another node kind
or an unknown contract path, select its exact category/path in
[nodes/index.md](references/nodes/index.md); never construct `nodes/<nodeType>.md`.

- **Metadata list:** [metadata-query-base.md](references/recipes/metadata-query-base.md),
  [metadata-query-list.md](references/recipes/metadata-query-list.md), and the
  [basic](references/recipes/metadata-query-list-basic.md),
  [like](references/recipes/metadata-query-list-like.md),
  [range](references/recipes/metadata-query-list-range.md),
  [group](references/recipes/metadata-query-list-group.md), or
  [sort](references/recipes/metadata-query-list-sort.md) recipe needed by the request.
- **Metadata detail:** [metadata-query-base.md](references/recipes/metadata-query-base.md) plus
  [basic](references/recipes/metadata-query-detail-basic.md) or
  [cascade](references/recipes/metadata-query-detail-cascade.md).
- **Metadata save/delete:** read the `update` contract. Save normally uses `merge` and object
  `__request_body`; delete uses a raw primary-key map from `__request_params` for DELETE (body only
  for an explicitly body-based API). Use actual metadata primary-key names, without `_eq` suffixes.
  Batch deletion is only for a requested batch operation. For a page's whole CRUD set, also read
  [crud-api-set.md](references/recipes/crud-api-set.md),
  [page-callgateway-map.md](references/recipes/page-callgateway-map.md), and
  [response-shapes.md](references/recipes/response-shapes.md).
- **SQL query/write:** read [sql-query-base.md](references/recipes/sql-query-base.md) plus
  [list](references/recipes/sql-query-list.md) or [detail](references/recipes/sql-query-detail.md);
  for writes, [sql-run-base.md](references/recipes/sql-run-base.md) plus
  [update](references/recipes/sql-run-update.md) or [batch](references/recipes/sql-run-batch.md).
- **Derived/default fields, payload assembly or next-code:** read
  [data-shaping-define-assignment.md](references/recipes/data-shaping-define-assignment.md) before
  considering `script`. Prefer `define-data` / `assignment` for these operations.
- **Dictionary/user/unit/JSON/SQL references:** read
  [metadata-reference-fields.md](references/metadata-reference-fields.md) when those columns affect
  responses, save payloads or Swagger; labels are response-only, and dictionary codes need evidence.
- **Branch, validation gate or script:** read [branch-flow.md](references/recipes/branch-flow.md)
  or [script-node.md](references/recipes/script-node.md), as used. For a `check` node, also read
  `api-patterns.md`'s check behavior: failed rows are data, not an execution-stopping error.
- **Nested templates/dynamic keys/loops:** read
  [expression-templates.md](references/expression-templates.md). For unfamiliar functions, read
  [expression-functions.md](references/recipes/expression-functions.md); use the
  [full catalog](references/expression-function-catalog.md) only for missing coverage or edge behavior.
- **Excel or Word/file download:** read [excel-download.md](references/recipes/excel-download.md)
  or [word-report-download.md](references/recipes/word-report-download.md), then only its selected
  file-producing node contracts. These recipes own file-return and template details.
- **Existing batch audit/repair:** read [batch-contract-audit.md](references/batch-contract-audit.md).
- **Save or run API test cases:** read [api-test-workflow.md](references/api-test-workflow.md).
- **Existing API descriptions/contracts, Swagger metadata enrichment, or complex inference:**
  read [api-contract-workflow.md](references/api-contract-workflow.md).
  Do not execute business writes to infer documentation.

Use [recipes/index.md](references/recipes/index.md) only when the operation above does not identify
the needed recipe. Existing `references/examples/*.api.json` are optional final comparison anchors.

## Invariants and validation

- Generate JSON with `type: "api-gateway"`, one `start`, one `end`, uppercase HTTP method, stable
  route, and valid references. Use expression-safe node IDs such as `node_query`. Chinese business
  outputs use the Chinese business name plus operation suffix unless project/user naming differs.
- Edges use the selected node contracts' actual ports; a normal node has at most one outgoing
  edge, and a `target + targetHandle` accepts at most one edge. Branches use condition IDs / `else`.
  `end.returnData` in variable mode references the upstream node ID, not `<id>.result`.
- GET/DELETE read `__request_params`; POST/PUT JSON reads `__request_body`; file payloads read
  `__request_file`. Current login comes from `__session_user` / `__session_login`; do not add
  `session-data` just to read it. Use backend expressions, not PageSchema `{{...}}` or JS ternaries.
- Mutating APIs set `meta.exitWhenError: true` unless explicit best-effort behavior is intended.
  Atomic writes also follow the schema's transaction policy; an error response alone is not rollback
  evidence. Do not fabricate requiredness, enum codes, constraints or read-only effects.
- Keep the contract separate from defaults: `extProps.params` describes query/path/cookie/header inputs;
  POST/PUT JSON fields belong in `extProps.requestBody.schema`. Top-level `params` are debug/default
  values. `meta.fakeData` is mock/example text, not evidence of real output or a schema source.
  Structural success is not semantic validation or completion; saved graph/metadata,
  runtime outcome and publication remain separately evidenced.
- Local real files: run `node <skill-dir>/scripts/validate-api-json.mjs <output-root>`.
  Web/IndexedDB/virtual `/workspace`: never run local validators. Use available artifact validation;
  for manual review or unresolved diagnostics, read the relevant rules in
  [checklist.md](references/checklist.md) and [validation-rules.md](references/validation-rules.md).
  If the environment is uncertain, use Web mode. Validation does not replace independent readback.

When the application uses an ontology, load `locode-ontology`, search published context with
`ontology_summary`, then retrieve selected contracts with `ontology_full`. Preserve version and
visibility constraints through that skill's `references/context-generation.md`
(Web URI: `skill://locode-ontology/references/context-generation.md`). Otherwise continue without
creating an ontology. Definition discovery does not authorize business execution.
