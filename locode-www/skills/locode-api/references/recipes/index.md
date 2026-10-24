# API Recipes

Use this index when `api-authoring-workflow.md` does not identify the operation recipe. Read only the
matching recipes. Use `api-patterns.md` for unresolved node/metadata choices, not as a prerequisite
for every recipe; graph authoring still follows `api-gateway-schema.md` and selected node contracts.

- [workflow-business-integration.md](workflow-business-integration.md): whether to synchronize
  business todos, full versus incremental synchronization, shared submodule and operation logs.
- [metadata-governance.md](metadata-governance.md): bounded metadata scan, complete-scan gates,
  immutable snapshots and retirement differences.
- [sql-lineage.md](sql-lineage.md): provable SQL table-level lineage and bounded graph queries.
- [quality-job.md](quality-job.md): paged quality evaluation, issue/report separation and strong-rule failure.
- [data-integration.md](data-integration.md): full and watermark batches plus reviewed DDL synchronization.
- `page-callgateway-map.md`: map page methods to query, detail, save, and delete API ids.
- `crud-api-set.md`: generate or review a consistent CRUD API set for list/form/detail pages.
- `response-shapes.md`: expected list, detail, save, and delete API response shapes for page consumers.
- `script-node.md`: only for an explicit developer request to use or edit Script; backend field
  names and `runOpt(bizModel)` shape. Native capability gaps do not automatically select Script.
- `metadata-query-base.md`: metadata query filter key suffixes, pretreat labels, grouping, and sorting.
- `metadata-query-list.md`: shared list query pagination and node-level required fields.
- `metadata-query-list-basic.md`: no-filter or exact-filter list query.
- `metadata-query-list-like.md`: fuzzy list query with `(like)propertyName_lk`.
- `metadata-query-list-range.md`: date or number range list query.
- `metadata-query-list-group.md`: grouped `or` filters inside list query.
- `metadata-query-list-sort.md`: list query sorting with independent `sort/order`; default to
  request-with-fallback templates unless fixed sorting is explicitly requested.
- `metadata-query-detail.md`: detail query scenario index.
- `metadata-query-detail-basic.md`: detail query by id or business key.
- `metadata-query-detail-cascade.md`: detail query with child objects.
- `sql-query-base.md`: SQL query parameter map and parameter-driven SQL boundaries.
- `sql-query-conditional-fragment.md`: full `[(condition)(params)| sql]` fragments.
- `sql-query-compact-fragment.md`: compact non-empty parameter fragments.
- `sql-query-permission-anchor.md`: `{required table alias}` data permission anchors and
  `extraFilters` distinction.
- `sql-query-list.md`: paged SQL list query with explicit `queryParams.pageNo/pageSize`.
- `sql-query-detail.md`: SQL detail query with `firstRowAsObject`.
- `sql-run-base.md`: SQL execution parameter map and parameter-driven SQL boundaries.
- `sql-run-update.md`: custom UPDATE/INSERT/DELETE execution with explicit `runParams`.
- `sql-run-batch.md`: row-by-row SQL execution where `runParams` resolves to an array of objects.
- `data-shaping-define-assignment.md`: build or mutate business payloads with `define-data` and
  `assignment`; use for defaults, derived fields, max-number/next-code generation with
  `nextValue`, merge, append, delete, and save payload assembly without a Script fallback.
- `excel-download.md`: Excel download APIs using `sql-query -> excel-out -> end(file)` or
  `sql-query.offlineFile=true`.
- `word-report-download.md`: Word/formatted document downloads using a `.docx` Freemarker template,
  `report -> end(file)`, and `end.returnData` pointing at the report node id.
- `branch-flow.md`: branch conditions authored on the node and connected through edge handles.
- `expression-functions.md`: common Gateway expression helpers such as `isempty`, `isnotempty`,
  `count`, `nextValue`, and `size`; read `../expression-function-catalog.md` only when a task
  needs the full function catalog or edge behavior.

For complex Gateway nodes, prefer this pattern: one base recipe for shared rules, then small
scenario recipes for each operation shape. Apply it next to `update`, `sql-query`, `http`, workflow,
Excel, and file nodes before adding large mixed examples.

The existing `references/examples/query.api.json`, `get.api.json`, `save.api.json`,
`delete.api.json`, `script.api.json`, `sql-query-list.api.json`, `sql-query-detail.api.json`,
`sql-run-update.api.json`, `sql-run-batch.api.json`, and `next-code-assignment.api.json` files are
already small enough to read directly when writing that API type.
