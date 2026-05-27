# Locode Metadata Patterns

Use this reference before deciding whether to create metadata and how it connects to Gateway APIs.

## Default Creation Rule

When the user asks for a Locode business capability, create metadata by default unless the user explicitly says not to create metadata or DB files.

Skip metadata for built-in capabilities:

- Employees, personnel, users, and user management.
- Organizations, units, and departments.
- Roles and role management.
- Permissions and permission management.
- Approval/workflow runtime metadata.

Approval business tables are created only for custom business data. Do not recreate the integrated approval runtime tables or approval APIs. When a business table needs applicant, approver, employee, organization, role, or permission data, store only reference fields such as code/id/name snapshots; do not create master-data tables for those built-ins.

## Single-Table CRUD

For one business table, generate metadata first, then use Gateway metadata nodes:

- List query: `query` node with `queryType: "list"`, `tableId` equal to the 8-character metadata table node id, pagination enabled.
- Detail query: `query` node with `queryType: "get"` and `queryParams` mapped from request id.
- Save: `update` node with `updateType: "merge"` unless separate create/update behavior is required.
- Delete: `update` node with `updateType: "delete"` or `softDelete` when the business requires logical delete.

The `tableId` used by Gateway nodes comes from metadata table options. For generated files, make the table node `id` a stable 8-character lowercase hex id and reuse that value as the intended metadata table id.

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
