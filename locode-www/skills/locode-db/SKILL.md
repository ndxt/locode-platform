---
name: locode-db
description: Creates, reviews, and validates Locode database metadata JSON definitions when Codex needs .db ER documents, metadata table structures, columns, database resources, or single-table CRUD metadata used by Gateway query/update nodes.
---

# Locode DB

Use this skill for Locode database metadata JSON. Keep cross-file coordination in `locode`, page JSON in `locode-page`, and Gateway node flow in `locode-api`.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-db-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## ID Generation

After this skill loads, use the declarative tool `skill_locode-db_generate_locode_id` with `count` set to the number of required DB document ids and table node ids. `count > 1` returns `{ ids: [...] }`; a single id returns `{ id }`. Map the ids to task-local keys in order. Do not generate DB metadata ids with Node scripts or model-invented values.

## Workflow

1. Read `references/db-document-schema.md` before writing or reviewing a `.db` metadata document.
2. Read `references/metadata-patterns.md` before deciding whether metadata already exists, creating business tables, primary keys, relations, or Gateway metadata node usage.
3. Before creating or querying metadata, resolve the database resource prerequisite: first inspect already bound database resources; if none are bound, inspect referenceable resources and ask the user to choose one; if no bound or referenceable database resource exists, skip DB metadata work for now and continue with non-DB tasks where possible.
4. Before deciding a table can be used by metadata nodes, read the hidden derived local DB index file `__db_resource__<serviceId>__context` whose JSON has `type: "database-er-ai-context"`, then read only the target table file named by `tables[].tableContextFileId` / `tableContextFileName`. The target table file has `type: "database-er-ai-table-context"` and is the only source for column facts.
5. Do not read or reason from ER raw graph JSON, module `table-design`, old `__db` / `__meta` sidecars, all table context files in bulk, or missing workspace file search results to decide metadata state. If no `database-er-ai-context` index or target `database-er-ai-table-context` file is available, say the current DB AI context is unavailable and ask the user to open/refresh/sync the DB resource first.
6. Generate DB document and table node ids with the declarative id tool in one batch by passing `count`, then record the resulting key map.
7. Read `references/examples/attendance-approval.db.json` for compact JSON shape when needed.
8. Before finalizing, check `references/checklist.md`.
9. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode metadata JSON definitions only; do not generate SQL migrations, backend code, runtime code, README files, or extra documentation unless the user explicitly asks.
- Write each metadata file inside the owning business capability folder alongside the pages and APIs that use it. Do not write generated metadata under a root `db/` folder unless the user explicitly requested a technical-layer layout.
- A bound database resource is required before metadata table creation, metadata table lookup, table sync, or Gateway metadata query/update generation. If no bound resource exists, surface referenceable resources to the user and wait for selection instead of fabricating metadata. If no referenceable resource exists either, do not continue DB/metadata work in that turn; do other requested work that does not require DB metadata.
- Unless the user explicitly rejects metadata creation, create DB metadata for every new non-built-in business entity that needs storage or single-table CRUD. This creation rule does not apply to an existing `physical_only` table; for that case, use the physical-table metadata sync operation or SQL.
- For bound DB resources, existing metadata state must come from the derived index `database-er-ai-context` plus the target `database-er-ai-table-context`. If either is absent, do not say metadata is missing, do not classify a table as physical-only, and do not infer from ER canvas/raw JSON.
- In the index and target table context, `classification: "metadata_backed"` means metadata exists and `metadataTableId` is the metadata id to use. `classification: "physical_only"` means SQL can read the physical table, but metadata `query` / `update` must wait for the ER/host metadata sync operation and a refreshed `metadataTableId`.
- Treat grey ER tables carefully: `physical_only` means the real database table exists and can be read by SQL, but it has no usable metadata `tableId`. Metadata-backed tables remain `metadata_backed` even when `hasPhysical: false`; warn about the missing physical table separately instead of asking to sync metadata first.
- If the derived context explicitly says `classification: "physical_only"`, ask the user whether to run the physical-table metadata sync operation or use SQL nodes. Metadata sync means calling the Agent tool `mcp__locode_db__sync_metadata` when available, or the ER canvas "同步/同步元数据" action / host command `locode.database.syncSingleTableMetadata` / `locode.database.syncTables`, which calls `POST /res/meta/syncTables`; do not replace it by creating a local `.db.json` file. Only use metadata `query`/`update` after sync succeeds, the context is regenerated, and a real `metadataTableId` is available; if the user chooses SQL, leave metadata absent and let `locode-api` use SQL nodes.
- If `mcp__locode_db__sync_metadata` is available and the user chooses metadata sync, call it with the current DB resource/context `fileId` and `tableNames`. If the tool is unavailable, instruct the user to click the ER physical table's "同步/同步元数据" button, then refresh/re-read the hidden DB AI context before generating metadata nodes.
- Never use physical ids, unified layout ids, `graph.tableIds`, `draftTableId`, or ids like `table:USERS` as metadata `query.config.tableId` / `update.config.tableId`.
- Do not create metadata for employees/personnel/users, organizations/units, roles, permissions, or approval/workflow runtime; these are already integrated.
- Use a deliverable file suffix such as `<业务>元数据.db.json`; the runtime file type is `db`.
- The top-level document must follow `DatabaseERDocument`: `id`, `name`, `databaseType`, `nodes`, `edges`, `groups`, optional `templateVersion`, and optional `viewport`.
- Generated DB document `id` and generated table node `id` must be stable 8-character lowercase hex short UUIDs. Existing backend-synced metadata may use its real metadata `tableId`; preserve that id.
- Each table must be a node with `type: "table"`, `position`, and `data.tableName`.
- Each table must declare `data.columns`; each column must include `name`, `propertyName`, and `type` when generating new metadata.
- Every business table should have at least one primary key column with `isPrimaryKey: true` and `notNull: true`.
- Use `fieldLabelName` and `comment` for business-readable meaning; keep physical names stable and code-friendly.
- DB metadata owns the runtime field naming contract: `data.columns[].name` stores the physical column name used for table creation and SQL, and `data.columns[].propertyName` stores the runtime field key used by pages and Gateway APIs. Downstream artifacts must use `propertyName` directly; do not re-derive from `name` when `propertyName` exists.
- When presenting metadata columns or sync results to the user, show the camelCase `propertyName` as the primary field identifier. Do not label a metadata column table with physical `name` values as the main "column name"; include physical `name` only as a secondary column when it helps explain the DB mapping.
- Use relation edges only when a real table relationship is required; every edge endpoint must reference an existing table node.
- For ordinary single-table list/detail/create/update/delete APIs, pair this metadata with `locode-api` `query` and `update` nodes instead of hand-writing SQL. For an existing backend-synced table, pass the real metadata `tableId` from the target table context, not a display name or physical table name.
- For create/update without special requirements, prefer one save API with `update.updateType: "merge"`.

## Reference Index

- `references/db-document-schema.md`: DatabaseERDocument, table node, column, group, and relation edge contracts.
- `references/metadata-patterns.md`: database resource prerequisite, derived AI context, existing metadata discovery, default metadata generation rules, and Gateway metadata node relationship.
- `references/checklist.md`: DB metadata review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/attendance-approval.db.json`: compact metadata example.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 8-character lowercase hex DB document and table node ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-db-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
