# Gateway authoring and draft verification

Read for concrete graph creation or editing. For metadata-only enrichment, use
[api-contract-workflow.md](api-contract-workflow.md) instead. Inspect existing targets before edits.

## Live workflow

1. For a concrete live API task, call `context_get`; use `file_search` / `file_read` to inspect the target
   draft and related page/API/flow evidence before replacing anything. Keep existing document IDs,
   permission modules, behavior and unrelated `extProps`; allocate new API IDs using
   `skill://locode/references/artifact-identity.md`. Do not regenerate an API to evade a save error.
   Context is a compact index, not the drafts or proof of permission. Request includeDescriptions:true
   for requirements and optionally moduleId; follow nextOffset for complete module/file discovery.
   New common APIs use the live context's API default module, resolved from the current application's
   single native moduleType `C` record. Use its stored moduleId (at most 32 characters), not an ID
   derived from applicationId or a module name. Missing or multiple common records block the default;
   do not allocate a substitute. Preserve valid existing ownership, including an existing common ID
   that differs from the new-application generation rule.
2. For database APIs, resolve the resource and target table through `locode-db` tools
   `db_list_resources` / `db_read_context` and derived `database-er-ai-context` /
   `database-er-ai-table-context`. Use the real `metadataTableId` and public `propertyName` fields;
   physical table/column names belong in SQL. Raw ER graphs, screenshots and file-search misses do
   not establish metadata state. Use metadata `query` / `update` when metadata exists; read
   [api-patterns.md](api-patterns.md) only for unresolved metadata classification,
   physical-only SQL-vs-sync choice, or operation-selection details.
3. Read [api-gateway-schema.md](api-gateway-schema.md) and its canonical metadata reference,
   the matching recipe below, and only used node contracts. Follow their Ports, context roots,
   execution/transaction policy and expression-safe IDs; do not infer handles from memory.
   Select the smallest sufficient native graph. Reuse checks and state/transaction protection
   actually enforced by the selected operators; add only confirmed business-specific rules or
   required component parameters. Do not generate additional generic security, idempotency-key/table
   or input format/legality-validation nodes by default. Business quality/scan-completeness rules
   and stable synchronization keys are part of the requested behavior, not extra request guards.
   For typed values or context expressions, read [value-expressions.md](value-expressions.md).
   Update affected contract fields with the graph using actual behavior and confirmed requirements.
4. Validate the complete changed graph and business contract against the actual request, metadata
   and consumer. In live mode use `artifact_validate` → `artifact_diff`. Ordinary embedded Write/Edit
   already queues VFS draft synchronization: require `nativeSaved:true` for the exact local revision,
   an observed-baseline diff with no remaining changes, and fresh authoritative `file_read` matching
   identity, ownership and complete content; do not stage/commit that same saved body again.
   External MCP or a genuinely unsaved proposal adopted through the artifact transaction continues
   with `artifact_stage` → commit using its returned current `stageId`. Embedded tools take workspace
   `paths`; external MCP clients take the advertised `artifacts` shape. Follow the current tool schema. Independently read back
   the saved draft by stable ID/path and compare the graph and contract. Update ordinary plan
   progress at the agreed points when reporting was assigned.
   One later workspace Read of the same path refreshes synchronization facts without waiting or
   replaying. For known independent targets, follow the shared
   [read/check grouping rules](../../locode/references/live-mcp-progressive-workflow.md#3-save-apis-one-file-at-a-time);
   do not apply them to competing native file-problems navigation. Pending, failed or unknown saving stays unconfirmed. Only clean,
   versioned JSON can be staged. Keep original outbox operation IDs; they are not artifact stageIds.
   Unknown results require the existing native synchronization recovery, then independent file_read.
   An uncertain write requires readback before retry. For module/version/receipt failures, load
   `locode` and its `references/live-mcp-progressive-workflow.md` through the current host
   (Web URI: `skill://locode/references/live-mcp-progressive-workflow.md`); do not reuse a stale stage.
5. Commit saves a **backend draft, not a published version**. When testing is authorized, follow
   [semantic-acceptance.md](semantic-acceptance.md) for direct probes, actual response
   semantics and readback after uncertain execution. Otherwise retain runtime acceptance as pending.

## Choose one route

Common node contracts are [start](nodes/gateway-endpoints/start.md),
[end](nodes/gateway-endpoints/end.md), [query](nodes/gateway-database/query.md),
[update](nodes/gateway-database/update.md),
[sql-query](nodes/gateway-database/sql-query.md), and
[sql-run](nodes/gateway-database/sql-run.md). Read only those used. For another node kind
or an unknown contract path, select its exact category/path in
[nodes/index.md](nodes/index.md); never construct `nodes/<nodeType>.md`.

- **Workflow-backed business APIs, todo synchronization or operation logs:** read
  [workflow-business-integration.md](recipes/workflow-business-integration.md), then use
  `locode-flow` for the actual workflow and assignment contract.
- **Metadata scanning/governance:** read [metadata-governance.md](recipes/metadata-governance.md).
- **SQL lineage/impact analysis:** read [sql-lineage.md](recipes/sql-lineage.md).
- **Data quality jobs:** read [quality-job.md](recipes/quality-job.md).
- **Full, watermark-incremental or reviewed DDL integration:** read
  [data-integration.md](recipes/data-integration.md). These are compositions of registered nodes,
  not new `dataSync`, `metadataSync` or `qualityJob` operators.
- **Metadata list:** [metadata-query-base.md](recipes/metadata-query-base.md),
  [metadata-query-list.md](recipes/metadata-query-list.md), and the
  [basic](recipes/metadata-query-list-basic.md),
  [like](recipes/metadata-query-list-like.md),
  [range](recipes/metadata-query-list-range.md),
  [group](recipes/metadata-query-list-group.md), or
  [sort](recipes/metadata-query-list-sort.md) recipe needed by the request.
- **Metadata detail:** [metadata-query-base.md](recipes/metadata-query-base.md) plus
  [basic](recipes/metadata-query-detail-basic.md) or
  [cascade](recipes/metadata-query-detail-cascade.md).
- **Metadata save/delete:** read the `update` contract. Save normally uses `merge` and object
  `__request_body`; delete uses a raw primary-key map from `__request_params` for DELETE (body only
  for an explicitly body-based API). Use actual metadata primary-key names, without `_eq` suffixes.
  Batch deletion is only for a requested batch operation. For a page's whole CRUD set, also read
  [crud-api-set.md](recipes/crud-api-set.md),
  [page-callgateway-map.md](recipes/page-callgateway-map.md), and
  [response-shapes.md](recipes/response-shapes.md).
- **SQL query/write:** read [sql-query-base.md](recipes/sql-query-base.md) plus
  [list](recipes/sql-query-list.md) or [detail](recipes/sql-query-detail.md);
  for writes, [sql-run-base.md](recipes/sql-run-base.md) plus
  [update](recipes/sql-run-update.md) or [batch](recipes/sql-run-batch.md).
- **Projection, derived/default fields, payload assembly or next-code:** read
  [data-shaping-define-assignment.md](recipes/data-shaping-define-assignment.md).
  Use `map` for a new projection of one main input, `append` to enrich an existing target,
  `define-data` to assemble multiple datasets, and `assignment` to change another existing
  target. Never use an assignment's own node id as its target or to initialize a new dataset.
- **Dictionary/user/unit/JSON/SQL references:** read
  [metadata-reference-fields.md](metadata-reference-fields.md) when those columns affect
  responses, save payloads or Swagger; labels are response-only, and dictionary codes need evidence.
- **Branch or business-specific validation gate:** read [branch-flow.md](recipes/branch-flow.md).
  For a `check` node, also read
  `api-patterns.md`'s check behavior: failed rows are data, not an execution-stopping error.
- **Explicit developer request to use or edit Script:** read
  [script-node.md](recipes/script-node.md) and its selected contract. Otherwise do not add Script;
  report an unexpressible native requirement as a concrete capability gap first. Preserve existing
  Script nodes when the requested edit does not change them.
- **Nested templates/dynamic keys/loops:** read
  [expression-templates.md](expression-templates.md). For unfamiliar functions, read
  [expression-functions.md](recipes/expression-functions.md); use the
  [full catalog](expression-function-catalog.md) only for missing coverage or edge behavior.
- **Excel or Word/file download:** read [excel-download.md](recipes/excel-download.md)
  or [word-report-download.md](recipes/word-report-download.md), then only its selected
  file-producing node contracts. These recipes own file-return and template details.
  Use [recipes/index.md](recipes/index.md) only when the operation above does not identify
  the needed recipe. Existing `references/examples/*.api.json` are optional final comparison anchors.

## Invariants and validation

- Apply the schema's complete node/edge and canonical metadata rules. Chinese business outputs
  use the business name plus operation suffix unless project/user naming differs. Use backend
  expressions, not PageSchema `{{...}}` or JS ternaries.
- Local real files: run `node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>`.
  Web/IndexedDB/virtual `/workspace`: never run local validators. Use available artifact validation;
  for manual review or unresolved diagnostics, read the relevant rules in
  [checklist.md](checklist.md) and [validation-rules.md](validation-rules.md).
  If the environment is uncertain, use Web mode. Validation does not replace independent readback.

After a draft commit and independent saved-content readback, use the shared publication sequence in
`skill://locode/references/live-mcp-progressive-workflow.md`: preview `artifact_publish` using the
native API ID, review `status.draftDigest`, then confirm only an authorized release with that exact
`expectedDraftDigest`. Never search for a separate Swagger publish tool or recommit drafts to release
them. Publication status and authorized runtime requests are separate evidence. The backend derives
Swagger from canonical API metadata; do not create a static documentation copy.

Use `locode-ontology` only when the task explicitly adopts a model or edits existing ontology
bindings. An ontology elsewhere in the application does not select it for ordinary API work.
Follow the selected draft or published-context evidence path in
`skill://locode-ontology/references/context-generation.md`. Keep the selected model, existing
bindings, source revisions and visibility constraints through recovery; do not replace a selected
draft with published discovery. Definition discovery does not authorize business execution.
