# Gateway authoring and draft verification

Read for concrete graph creation or editing. For metadata-only enrichment, use
[api-contract-workflow.md](api-contract-workflow.md) instead. Inspect existing targets before edits.

## Author from the relevant facts

Use existing current context. Discover missing application/module facts with `context_get`, unknown
targets with `file_search`, and existing content with `file_read`; a known target does not need
another full index scan. Preserve its ID, ownership, permissions and unrelated metadata. New default
APIs use the actual native common moduleType C record, not an ID derived from applicationId. Missing
or ambiguous ownership blocks that binding only.

Create or edit the canonical Gateway document through the existing workspace/artifact tools and
selected node contracts. Optional managed HTTP API delegation supplies its own internal scaffold
from the reviewed work order; see [typed-api-delegation.md](typed-api-delegation.md). Non-HTTP shared
submodules use native `meta.taskType: "S"` and their actual component contract, not a fabricated
HTTP method or route merely to obtain a template.

For metadata CRUD, resolve the actual resource/table and public `propertyName` keys with the DB
context tools when those facts are missing. Reuse current verified metadata, not screenshots or
inferred keys. A recipe can supply the ordinary graph pattern; do not read the schema, every node
contract and every example in addition when the needed contract is already covered. Consult
`api-gateway-schema.md`, canonical metadata or a node reference for the actual remaining gap.

Use the fewest suitable native nodes and keep confirmed business rules. The platform/operators
already handle their authentication, generic input checks, state and transaction behavior; do not
add duplicate infrastructure. Stable synchronization keys, scan completeness and requested quality
rules remain business behavior. Supported Script is available when native composition is a poor
fit; verify its actual runtime contract instead of inventing an API or requiring another approval.

## Save and check what changed

Ordinary embedded Write/Edit already queues draft synchronization. Use its actual native saved
result; do not require validate, diff, a workspace reread and a second stage/commit just to save the
same body. External proposals use the advertised stage/commit transport. Consult the shared
[live workflow](../../locode/references/live-mcp-progressive-workflow.md) for an unfamiliar transport
or uncertain operation; references are not a reading/readiness gate.

Use structural validation/diff when it helps find a changed-graph issue or review an uncertain
replacement. Diagnostics are advisory, not an extra save gate. Reuse results for unchanged content.
Group independent reads/checks using the existing tool arrays or multiple calls in one model turn;
keep each target's identity/version and actual dependencies distinct. Independent native readback
is needed when requested or when the current receipt does not establish the saved content/owner;
do not duplicate an already observed readback. Unknown writes recover their original operation,
not another save or new identity.

Draft saving does not publish. Authorized `gateway_run` tests default to the saved draft and derive
the HTTP method from that selected native definition when omitted. Select `mode:"published"` only
to test the published version; failures never switch versions or replay execution. An explicit
method keeps the requested native call without adding a development-definition read. The ShenBi
run tool's optional `body` is a JSON object, for example
`{"body":{"value":1,"rows":[]}}`; nested arrays are supported. Omit `body` when unused; top-level
arrays, strings, numbers, booleans and null are not supported by this tool. Do not stringify the object
or automatically parse strings. Let native components handle parameter formats and field validation;
do not add another preflight gate or require a negative-test escape flag. GET/DELETE use query rather
than body. Check executionAttempted and real HTTP/business results. Read
`semantic-acceptance.md` for unfamiliar business/runtime checks, not a mandatory separate report.
Release only when the task needs a published endpoint, through the existing preview/confirm tool.

## Choose one route

Common node contracts are [start](nodes/gateway-endpoints/start.md),
[end](nodes/gateway-endpoints/end.md), [query](nodes/gateway-database/query.md),
[update](nodes/gateway-database/update.md),
[sql-query](nodes/gateway-database/sql-query.md), and
[sql-run](nodes/gateway-database/sql-run.md). Consult a used node when its contract is not already covered by the chosen recipe or current context. For another node kind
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
  Batch deletion is only for a requested batch operation. For a CRUD set, [crud-api-set.md](recipes/crud-api-set.md) summarizes the pattern. Consult
  [page-callgateway-map.md](recipes/page-callgateway-map.md) only for page wiring and
  [response-shapes.md](recipes/response-shapes.md) for an unresolved response-shape question.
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
- **Business logic poorly suited to native composition:** use supported Script when appropriate;
  consult [script-node.md](recipes/script-node.md) for its actual Graal/dataset contract.
  Preserve existing Script nodes when the requested edit does not change them.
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
- Local real files: the available `node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>` can check changed structures when useful.
  Web/IndexedDB/virtual `/workspace`: never run local validators. Use available artifact validation;
  for manual review or unresolved diagnostics, read the relevant rules in
  [checklist.md](checklist.md) and [validation-rules.md](validation-rules.md).
  If the environment is uncertain, use Web mode. Validation does not replace independent readback.

For a requested release, use the shared publication contract in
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
