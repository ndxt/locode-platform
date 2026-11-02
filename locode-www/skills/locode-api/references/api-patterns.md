# Locode API Patterns

Use this reference when choosing query, detail, save, or delete behavior.

## Node Choice Rule

For ordinary business CRUD, prefer metadata nodes before script or raw SQL:

- Single-table list query: use `query` with `queryType: "list"`.
- Single-table detail query: use `query` with `queryType: "get"`.
- Single-table create, update, delete: use `update`.
- Create and update without special requirements: use `update` with `updateType: "merge"` to support both new and existing records in one save API.
- Cross-table query, join, aggregation, or custom projection: use `sql-query`.

Before writing node `config`, read the matching node contract:

- `references/nodes/gateway-database/query.md`
- `references/nodes/gateway-database/update.md`
- `references/nodes/gateway-database/sql-query.md`

The `query` node contract defines list/detail selection, pagination, and cascade depth fields. The `update` node contract defines `new`, `update`, `delete`, `merge`, `softDelete`, and `updateWithVersion`. The `sql-query` node contract defines SQL text, parameters, paging, and page info return.

For `check` nodes, use backend `CheckRuleOperation` field names exactly: `targetData` is a
leftValue reference, and `checkRules[]` rows use `checkField`, `ruleId`, and `params`. Do not use
the UI label-like aliases `fieldName` or `ruleParams`.

`check` rule ids are data records loaded from `F_DATA_CHECK_RULE`. The default built-ins available
from platform initialization are `between`, `email`, `idCard`, `isInDictionary`, `length`, `match`,
`max`, `min`, `mobile`, `regexMatch`, and `telephone`; custom ids are valid only when the current
application/rule resources actually contain them. Do not invent `ge`, `required`, `notBlank`, or
similar ids. Parameter names must match the rule formula: for example `min` uses `param1`.

`check` is not a gate. Backend `CheckRuleOperation` writes failed rows into the check node dataset
and still returns a success response. For business blocking before mutation, branch on that failed
row dataset and return an error response before write nodes, or use guarded SQL plus a later
error-producing step. `meta.exitWhenError: true` is still required for mutating APIs, but it only
stops on actual error responses/exceptions.

For metadata `query` nodes, also read `references/recipes/metadata-query-base.md`, then choose the
smallest matching scenario recipe. For `sql-query` nodes, read
`references/recipes/sql-query-base.md`, then choose the smallest matching SQL scenario recipe. Do
not generate a large catch-all query config and expect the model to infer which fields apply.

## Metadata First

For ordinary single-table CRUD, create or reuse `locode-db` metadata before writing the API. This requires a bound database resource. If the current application has no bound database resource, ask the user to choose from referenceable resources first. If there are no referenceable resources either, do not generate metadata-backed `query` or `update` nodes in that turn.

Before asking the user for table structure or saying no metadata exists, inspect the derived DB AI
context:

1. Find the hidden local DB file `__db_resource__<serviceId>__context`.
2. Confirm its JSON has `type: "database-er-ai-context"`.
3. Match the requested table by `tableName`, label/comment, and the user's wording.
4. Read only that row's `tableContextFileId` / `tableContextFileName`, whose JSON must have
   `type: "database-er-ai-table-context"`.
5. Use only the index row and target table context `classification`, `hasMetadata`, `hasPhysical`,
   `metadataTableId`, source ids, and column fields for DB metadata decisions.

Do not use ER raw graph JSON, module `table-design`, hidden old `__db` / `__meta` sidecars,
screenshots, visible `.db.json` search misses, generic workspace search, or all table context files
in bulk to infer whether metadata exists. If the derived index or target table context is
unavailable, say the DB AI context is unavailable and ask the user to open/refresh/sync the DB
resource so the shell regenerates it.

If a real physical table exists but no metadata table exists yet, ask the user whether to synchronize metadata or use SQL:

- Sync metadata: call the `locode-db` metadata sync path first, then re-read metadata table options and use the resulting metadata `tableId` in `query` / `update`.
- Use SQL: generate `sql-query` / SQL-oriented nodes and use physical table/column names in SQL. Do not use metadata `query` / `update` for that table.

Only ask this question after the derived context explicitly says
`classification: "physical_only"`. If the target table is `classification: "metadata_backed"`, use
metadata `query` / `update` directly. If it also has `hasPhysical: true`, that is consistency/drift
context, not a reason to call the table physical-only.

The `query` and `update` node `tableId` must be the real `metadataTableId` independently read
from the target `database-er-ai-table-context` with `classification: "metadata_backed"`.
After metadata sync, refresh the index and target context before using the returned identity.
An unsynced offline ER table node ID is not a backend metadata ID: keep that dependency unresolved
until authorized synchronization and readback, or use the agreed SQL design. Use SQL nodes for
physical-only tables, cross-table joins, aggregation or logic metadata nodes cannot express.

Grey ER tables require the derived context before node generation:

- `physical_only` grey table: a real table exists in the database. It can be used in `sql-query`
  with physical table and column names. It cannot be used in metadata `query` / `update` until
  metadata sync creates a real metadata id.
- `metadata_backed` with `hasPhysical: false`: metadata exists, but the physical table may be
  missing. A metadata id exists, but runtime execution may fail until the database table is created
  or synchronized.
- Unified/layout ids such as `table:USERS`, `graph.tableIds[]`, `draftTableId`, `physicalTableId`,
  or physical table ids are never valid metadata node `tableId` values.
- Do not decide based on `propertyName`. The source layer and real metadata id decide whether
  metadata nodes are valid.
- If metadata evidence and physical evidence both exist, metadata evidence wins. Do not present SQL
  vs sync choices for that table.
- Do not override index or table-context `classification` by re-reading raw ER/module display data.

For a physical-only table, ask the user exactly which path to take: synchronize metadata and then
use metadata nodes, or use SQL query directly. If the user chooses synchronization, call
the canonical `mcp__locode_db__sync_metadata` preview and confirmed request with the selected
resourceId and tableNames. Refresh the derived context and only then use its returned
`metadataTableId`. An unavailable canonical tool is a dependency to report; do not bypass its
application/version/confirmation contract with raw host commands or backend POST requests.

Before saying a table is missing, inspect the derived `database-er-ai-context` from `locode-db`.
Then inspect only the target `database-er-ai-table-context`. Match physical table names
case-insensitively and consider labels/comments. A `users` / `用户表` table with
`classification: "metadata_backed"` should be reused, not regenerated.

DB metadata column `name` values are physical names. Gateway API request params, request body fields, response object fields, detail primary key params, and `update.data` fields use raw metadata `propertyName` values. Only list query filters add backend suffixes to `propertyName`. Example: `{ "name": "USER_NAME", "propertyName": "userName" }`; detail/update/delete use `userName`, and a list like filter is `(like)userName_lk`, not `USER_NAME_lk`.

## SQL Query API

Use `sql-query` for physical-only tables, joins, aggregation, or projections metadata nodes cannot
express.

- Read `references/recipes/sql-query-base.md` before writing SQL config.
- `querySql` is parameter-driven SQL. It uses physical table/column names and only references SQL
  parameter map names, such as `userName` and `:userName`.
- Gateway context roots belong in `queryParams` values, not SQL text. For example map
  `queryParams.userName` to `${__request_params.userName}`, then write
  `[userName:(like)userNameLike| ... :userNameLike]` for raw LIKE input or `:userName` for an unchanged
  binding. Keep the source key used by conditions and fragments; configuring only the SQL alias does
  not supply that source. Default `isAppendRequestParams: false` leaves raw request keys unavailable.
  Pretreatment aliases must differ from configured source names because final parameter merge rejects
  same-name changed values. Bind upstream-normalized LIKE patterns without another `(like)`.
- For simple GET/DELETE SQL lookups where named SQL params exactly match URL params, set
  `isAppendRequestParams: true` and omit duplicate same-name `queryParams`; this lets URL params
  feed the SQL binding map directly. Use explicit `queryParams` with `isAppendRequestParams: false`
  when params need renaming, defaults, derived expressions, or POST/PUT body extraction.
- For paged SQL list APIs, set `isPaging: true`, `isReturnPageInfo: true`, and use one paging
  source: top-level `pageNo/pageSize` or `queryParams`. See [SQL query base](recipes/sql-query-base.md)
  for precedence and defaults; do not configure both merely to satisfy a checklist.
- Default SQL query output is an array. Branch conditions should use `node_sql.size > 0`,
  `${node_sql[0].fieldName}`, or `node_sql.objList.size > 0` for page-info results; direct
  `node_sql.fieldName` is valid only when `firstRowAsObject: true`.
- SQL result fields are consumed as camelCase after backend conversion. Downstream branch
  expressions, `script` nodes, and `sql-run.runParams` should use `stockNum` / `stockId`, not
  physical names such as `stock_num` / `stock_id`. For computed one-row results returned directly
  to pages, quoted Oracle aliases such as `AS "nextCertNumber"` are acceptable to keep the response
  shape stable without a script node.
- Use fixed `order by` unless dynamic sorting is backed by an explicit whitelist/mapping before it
  reaches SQL. Do not bind raw request text through `inplace`.
- `extraFilters` replaces literal `{condition}` with generated filter SQL. Data-scope permission
  anchors use `{table alias}` or `{required table alias}` inside `querySql`; do not mix the two
  mechanisms.

## Branch Flow

Use `branch` when one API must choose between multiple downstream paths.

- Read `references/recipes/branch-flow.md` before generating a branch node.
- Author branch rules on `branch.config.conditions[]`. Each item has stable `id`, user-facing
  `name`, non-empty backend expression, and numeric `order`.
- Branch expressions must evaluate to boolean true/false. Use explicit comparisons and functions
  from `skill://locode-api/references/recipes/expression-functions.md`, such as `isempty`,
  `isnotempty`, `count`, `nvl`, and `if`.
- Connect each branch edge with `sourceHandle` equal to the condition `id`. Use `sourceHandle:
"else"` only for the fallback path.
- Do not write `expression` directly on editor JSON edges. The editor writes backend edge
  `expression` and `stepOrder` when saving.

## Query API

Use for list pages.

- Method: `GET`.
- Path: `/<business>/list`.
- For a single table, use `query` with `queryType: "list"`.
- Bind pagination only in the `query` node `pageNo/pageSize` config. Use `template` values such
  as `${__request_params.pageNo}` and `${__request_params.pageSize}`; when blank, backend defaults
  apply.
- Bind filters explicitly with `queryParams`; bind sorting in the node's independent `sort/order`
  config; default `isAppendRequestParams` to `false`.
- For sorting, use metadata `propertyName` in `sort` and `asc`/`desc` in `order`. Unless the user
  explicitly asks for fixed sorting, generate template defaults that use request values first and
  fall back only when blank:
  `=if(__request_params.sort == null || __request_params.sort == '', 'addTime', __request_params.sort)`
  and
  `=if(__request_params.order == null || __request_params.order == '', 'desc', __request_params.order)`.
  Replace `addTime` / `desc` with the target table's intended default field and direction.
- Filter keys in `queryParams` use metadata `propertyName` plus backend suffixes and pretreat
  labels, such as `(like)loginName_lk` and `status_eq`. Use `_lk`, not `_like`.
- Keep public request params semantic, such as `loginName`, `status`, `pageNo`, and `pageSize`;
  do not expose filter keys like `(like)loginName_lk` as API params.
- Connect the `query` node `result` output to `end.result`, and set `end.config.returnData` variable value to the query node `id` only, such as `node_query`.
- Metadata list pagination returns `pageDesc.pageNo`, `pageDesc.pageSize`, and `pageDesc.totalRows`; do not document or generate `pageDesc.current` or `pageDesc.total`.
- Return:

```json
{
  "objList": [],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 0
  }
}
```

## Detail API

Use for form edit mode and detail pages.

- Method: `GET`.
- Path: `/<business>/detail`.
- For a single table, use `query` with `queryType: "get"`.
- Use the real metadata primary key `propertyName` as the public request param, for example
  `userCode`, not `id` unless the metadata primary key is really named `id`.
- Do not configure `queryParams` for generated metadata detail queries. Set
  `isAppendRequestParams: true` so backend `get` receives the incoming `__request_params` as the
  primary key map.
- Detail lookup params must be raw primary key `propertyName` values, not list filter keys; do not
  use `id_eq` / `userCode_eq`.
- Use `withChildrenDeep` when the detail needs cascade children.
- Connect the `query` node `result` output to `end.result`, and set `end.config.returnData` variable value to the query node `id` only, such as `node_query`.
- Return one object.

## Save API

Use for add/edit form submit.

- Method: `POST`.
- Path: `/<business>/save`.
- For a single table, use `update`.
- If there is no special create/update split, use `updateType: "merge"` and pass `__request_body` as `data`.
- Use `withChildrenDeep` when saving cascade children.
- Connect the `update` node `result` output to `end.result`, and set `end.config.returnData` variable value to the update node `id` only, such as `node_update`.
- Return saved object or `{ success: true, data: saved }`.

## Delete API

Use for single-row delete by default. Generate a batch delete API only when the user explicitly asks
for batch, bulk, or multi-select deletion.

- Method: `DELETE`.
- Path: `/<business>/delete`.
- For a single table, use `update`.
- Use `updateType: "delete"` for physical delete or `softDelete` when business rules require logical delete.
- Read raw primary key fields from `__request_params`, such as `userCode`. Use the actual metadata
  primary key field name consistently in API params and update data; do not rename it to `id`
  unless the primary key is really `id`, and do not use filter suffix keys such as `id_eq` /
  `userCode_eq`.
- Metadata `update.data` is object data for `new` / `update` / `merge` / `updateWithVersion` and
  a primary key map for `delete` / `softDelete`; it always uses raw metadata `propertyName` fields,
  not filter suffixes.
- For explicit batch delete, accept primary-key object rows such as `[{ userCode }]` unless the API
  contract explicitly says it accepts `{ ids }`. Do not make `{ ids }` the default for metadata
  delete.
- Connect the `update` node `result` output to `end.result`, and set `end.config.returnData` variable value to the update node `id` only, such as `node_update`.
- Return delete metadata such as `{ success: true, deletedCount, deletedIds }`.

## Anti-Patterns

- Do not use `GET` for save or delete mutations.
- Do not omit the `end` node.
- Do not leave an edge pointing to a missing node.
- Do not use unstable random ids for API document ids because pages reference them.
- When editing an existing API, preserve the existing real `fileId` / document `id`; when creating a new API, the generated document `id` must be the real file id used by page references.
