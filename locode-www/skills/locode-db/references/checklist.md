# Locode DB Checklist

Use this checklist before finalizing DB metadata JSON.

- Metadata was created unless the user explicitly rejected DB metadata.
- Output does not recreate built-in user, organization, role, permission, or approval runtime metadata.
- DB document id is an 8-character lowercase hex id.
- File uses a clear suffix such as `<业务>元数据.db.json`.
- Top-level object has `id`, `name`, `databaseType`, `nodes`, `edges`, and `groups`.
- Every table node has an 8-character lowercase hex `id`, `type: "table"`, `position`, `data.tableName`, and `data.columns`.
- Every table has a not-null primary key column.
- Every column has `name` and `type`.
- Column labels and comments explain business meaning.
- Physical column names are documented as the DB-only source; any generated page/API fields derived from them must use lowerCamelCase runtime keys.
- `data.groupId` values match existing `groups`.
- Relation edges reference existing table node ids and use a valid relation type.
- Single-table APIs can use the generated metadata through `query` and `update` nodes.
