# Locode Metadata Patterns

Use this reference before deciding whether to create metadata and how it connects to Gateway APIs.

## Database Resource Prerequisite

DB metadata work requires an application-bound database resource. Before creating metadata, querying
metadata tables, syncing tables, or generating Gateway `query` / `update` nodes, follow this order:

1. Check already bound database resources for the current application.
2. If at least one resource is bound, use that resource as the DB context, then inspect its metadata.
3. If no resource is bound, check referenceable database resources in the current `topUnit`.
4. If referenceable resources exist, present them to the user for selection. Include the resource
   name, `serviceId`, database type, host / instance, and description when available.
5. Only after the user selects a resource should it be bound and used for metadata work.
6. If no bound resource and no referenceable resource exists, stop DB metadata work for this turn.
   Do not create `.db.json`, do not invent metadata `tableId`, and do not generate metadata-backed
   Gateway `query` / `update` nodes. Continue with non-DB tasks if the request has any.

The current Locode shell code exposes this flow through commands and backend endpoints:

- Already bound resources: `locode.database.listResources`, backed by
  `GET /app/info/resources/services/{applicationId}?serviceType=D&pageNo=1&pageSize=500`.
- Referenceable resources: `locode.database.listReferenceableResources`, backed by
  `GET /res/service?topUnit={topUnit}&serviceType=D&pageNo=1&pageSize=500`, with already-bound
  resources filtered out.
- Bind selected resource: `locode.database.bindResource`, backed by `POST /app/info/resources`
  with `applicationId`, `resourceId`, `topUnit`, `resourceType: "1"`, `associationType: "W"`, and
  `asDefault` set by whether this is the first bound resource.
- Metadata tables for a bound resource: `GET /res/meta/tables/{resourceId}`.
- Module table-design snapshot for a bound resource:
  `GET /app/module/tableDesign/{applicationId}_{resourceId}`.

If you are operating through the Web agent and cannot call these commands directly, describe the
needed selection to the user using the same order: "当前应用还没有关联数据库；可关联资源有 ...，请先选择一个数据库资源。"

## Existing Metadata Discovery

Before creating DB metadata, inspect the current workspace/project DB context. Existing Locode DB
metadata can come from several storage shapes:

- A normal `.db.json` / file type `db` document with `nodes[]`.
- A hidden Locode resource draft with `locodeResource`.
- A module table-design snapshot with `type: "database-er-module-table-design"` and
  `tables[].sources.metadata`.
- A schema bundle with `metadata.tables`.

Treat a table as existing metadata when it appears in any of these places. Match by physical table
name case-insensitively (`users` equals `USERS`) and by business label/comment when available
(`用户表`). Do not conclude "no metadata exists" just because there is no visible hand-authored
business `.db.json` file.

For existing backend-synced metadata, preserve and reuse the real metadata table id. The id may come
from `sources.metadata.id`, `metadata.tables[].id`, or a metadata table option. Generated table ids
are 8-character lowercase hex values, but existing backend metadata ids are authoritative even when
they do not match the generated-id pattern.

The decisive question is "which source layer supplied this table?", not "does it have columns?".
Use this classification before creating Gateway nodes:

| Evidence                                                                                  | Meaning                                            | Allowed next step                                                              |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------ |
| `sources.metadata`, `metadata.tables[]`, metadata table option, or known metadata DB node | Published metadata exists                          | Metadata `query` / `update` may use its metadata `tableId`                     |
| `sources.physical` or `physical.tables[]`, with no metadata source                        | Real database table only                           | SQL may read it; metadata nodes require user choice and sync first             |
| compare status `physical_only` / grey physical projection                                 | Real database table only                           | Ask: sync metadata first, or use SQL query?                                    |
| compare status `metadata_only` / grey metadata projection                                 | Published metadata without matching physical table | Metadata id exists, but warn that the real table is missing before runtime use |
| `tables[].id`, `graph.tableIds[]`, `draftTableId`, `table:<NAME>`                         | Layout, unified, draft, or physical identifier     | Never use as metadata `tableId`                                                |

Do not use `propertyName` as the metadata existence test. Missing `propertyName` can be an older
metadata shape or a physical snapshot; present `propertyName` can also appear in non-metadata source
data. Source layer and real metadata id decide whether metadata exists.

## Physical Table Without Metadata

Sometimes a real database table exists but no published metadata table exists yet. You can detect
this when the table appears in physical data but not metadata, for example:

- `physical.tables[]` contains the table, but `metadata.tables[]` does not.
- A module table-design snapshot has `tables[].sources.physical` but no
  `tables[].sources.metadata`.
- The ER canvas shows the table as physical-only / unsynced.

When this happens, do not automatically create a local `.db.json` metadata document and do not
pretend the metadata `tableId` exists. Ask the user to choose one of these paths:

1. Sync metadata from the physical table, then use metadata `query` / `update` nodes.
2. Skip metadata sync and use `locode-api` SQL nodes such as `sql-query` for read-only/custom SQL.

If the user chooses metadata sync, call the existing synchronization command/API first, then refresh
or re-read metadata table options and use the returned/updated metadata `tableId`.

Relevant runtime commands and endpoints:

- Single table sync from the ER canvas: `locode.database.syncSingleTableMetadata` with `fileId`,
  `tableName`, and optional `position`.
- Batch sync: `locode.database.syncTables` with `fileId` or resource context plus `tableNames`.
- Backend endpoint: `POST /res/meta/syncTables` with body
  `{ "databaseId": "<resource.serviceId>", "tableNames": ["USERS"] }`.
- The sync result can include `tables[].metadataTableId` and `tables[].metadata`; otherwise re-read
  `GET /res/meta/tables/{resourceId}` and match by `tableName`.

Only after synchronization succeeds should metadata-backed Gateway nodes use that table. If the user
chooses SQL, use physical table and column names in SQL text, and do not use metadata `query` /
`update` node contracts for that table.

The metadata sync path is not optional for physical-only tables that will be used by metadata nodes.
Follow this exact sequence:

1. Tell the user the table is physical-only: it exists in the database and can be queried by SQL, but
   it has no published metadata id yet.
2. Ask the user to choose: "同步元数据后使用元数据节点" or "直接使用 SQL 查询".
3. If the user chooses SQL, generate `sql-query` and keep table/column names physical.
4. If the user chooses sync, call `locode.database.syncSingleTableMetadata` or
   `locode.database.syncTables` / `POST /res/meta/syncTables`.
5. Refresh metadata table options or schema bundle and use the returned `metadataTableId`,
   `sources.metadata.id`, or metadata table option `tableId`.
6. If sync fails or still returns no metadata id, do not fall back to `table:<NAME>`; ask for SQL or
   report the sync failure.

## Default Creation Rule

When the user asks for a Locode business capability, create metadata by default unless the user explicitly says not to create metadata or DB files.

Skip metadata for built-in capabilities:

- Employees, personnel, users, and user management.
- Organizations, units, and departments.
- Roles and role management.
- Permissions and permission management.
- Approval/workflow runtime metadata.

If built-in metadata is already visible in the current project, reuse it for read/query APIs instead
of creating a duplicate. For example, a visible `users` / `用户表` metadata table is an existing user
metadata table.

Approval business tables are created only for custom business data. Do not recreate the integrated approval runtime tables or approval APIs. When a business table needs applicant, approver, employee, organization, role, or permission data, store only reference fields such as code/id/name snapshots; do not create master-data tables for those built-ins.

## Single-Table CRUD

For one business table, generate metadata first, then use Gateway metadata nodes:

- List query: `query` node with `queryType: "list"`, `tableId` equal to the 8-character metadata table node id, pagination enabled.
- Detail query: `query` node with `queryType: "get"` and `queryParams` mapped from request id.
- Save: `update` node with `updateType: "merge"` unless separate create/update behavior is required.
- Delete: `update` node with `updateType: "delete"` or `softDelete` when the business requires logical delete.

The `tableId` used by Gateway nodes comes from metadata table options or the existing metadata snapshot. For generated files, make the table node `id` a stable 8-character lowercase hex id and reuse that value as the intended metadata table id. For existing backend-synced metadata, use the real metadata table id from the current DB context.

## Cross-Table Behavior

Use metadata relations and `query.withChildrenDeep` / `update.withChildrenDeep` for simple parent-child cascade. When the query joins multiple unrelated tables or needs custom aggregation, use `locode-api` with `sql-query`.

## Naming

- Use one `.db.json` document per business capability unless the user asks for a shared DB resource layout.
- Use uppercase snake case for physical table and column names when no existing project style is provided.
- Use Chinese `fieldLabelName` and `comment` for generated Chinese business output.
- Keep table business meaning in `data.tableName`, `fieldLabelName`, comments, and file names. Generated table node ids and document ids are both 8-character lowercase hex.

## Runtime Field Names

The DB skill owns the contract for page/API field keys:

- `data.columns[].name` is the physical column name used by metadata table creation and SQL-specific contexts.
- `data.columns[].propertyName` is the runtime field key. Generate it explicitly for every column when creating metadata.
- Page and API artifacts use `propertyName` directly. Do not re-compute camelCase from `name` when `propertyName` exists.
- Example: `{ "name": "USER_CODE_ABC", "propertyName": "userCodeAbc" }`; use `userCodeAbc` in page `Form.Item.props.name`, table `dataIndex` / `rowKey`, page params/state, API `params`, `request.query`, `request.body`, response objects, metadata `queryParams` suffix keys, and `update.data`.
- Only for legacy metadata that lacks `propertyName`, fall back to the runtime context schema key if available; otherwise derive a lowerCamelCase compatibility key from `name`.
- Keep physical names in `.db.json` column definitions and raw SQL text only.

## Page/API Relationship

Metadata supports the API layer; pages do not directly read `.db` documents. Pages call Gateway APIs with `callGateway.gatewayFileId`; those APIs use `query`/`update` metadata nodes that target the generated metadata table.
