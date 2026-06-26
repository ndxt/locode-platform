---
name: locode-db
description: Create, review, synchronize, save, and publish Locode database ER metadata. Use when Codex needs Locode DB resources, ER table structures, table-structure drafts, metadata-backed CRUD tables, physical_only metadata sync, draft table SQL preview/publish, or offline .db JSON fallback output.
---

# Locode DB

Use this skill for Locode database metadata and ER table-structure work. In a live Locode shell, the ER "全部" view and hidden DB AI context are the source of truth; do not create local directories or `.db.json` files unless the user explicitly asks for file export or no live Locode DB context/tools are available.

Keep cross-file coordination in `locode`, page JSON in `locode-page`, and Gateway node flow in `locode-api`.

## Live ER Workflow

1. Resolve database resources with `mcp__locode_db__list_resources` before doing DB work. If no
   bound/referenceable DB resource exists, stop DB metadata work for this turn.
2. Read DB metadata with `mcp__locode_db__read_context`; pass `resourceId` when multiple database
   resources exist, and pass `tableId` / `tableName` / `tableKey` when a target table is known.
3. Read `references/metadata-patterns.md`, then use the returned `database-er-ai-context` index and
   only the target `database-er-ai-table-context` content.
   For Page/Gateway/API generation, use runtime `columns`; for ER table-structure design, use `draftColumns` with `metadataColumns` / `physicalColumns` as comparison sources.
4. Use `mcp__locode_db__read_table_data` only when a small page of sample rows is necessary for
   validation or field-shape confirmation; do not use it as a substitute for metadata.
5. For a new business table in live Locode, call `mcp__locode_db__create_draft_table` instead of creating `.db.json`.
6. For changing an existing table structure, call `mcp__locode_db__save_draft_table_columns`; this saves `/res/table` draft only.
7. Treat `defaultValue` as a SQL default expression. Use `0` for numeric defaults, `CURRENT_TIMESTAMP` for SQL expressions, and quoted SQL string literals such as `'abc'` for string defaults.
8. Before creating a real table or applying real DDL, call `mcp__locode_db__preview_publish_table_sql`, show/consider the SQL, then call `mcp__locode_db__publish_table` only after confirmation.
9. For an existing `physical_only` table that needs metadata nodes, call `mcp__locode_db__sync_metadata`; do not create a local metadata file.
10. After any create/save/sync/publish tool call, re-read `database-er-ai-context` and the target `database-er-ai-table-context` before continuing.

## Offline `.db.json` Fallback

Use local `.db.json` generation only when the user explicitly requests export/file output, or when there is no live Locode DB context/tool path. In that mode:

1. Read `references/db-document-schema.md`.
2. Read `references/metadata-patterns.md`.
3. Generate DB document/table node ids with `skill_locode-db_generate_locode_id`.
4. Read `references/examples/attendance-approval.db.json` when a compact shape example is useful.
5. Check `references/checklist.md` and validate according to the Environment Rule.

## Environment Rule

Before validating offline files, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline with `references/checklist.md` and `references/validation-rules.md`; report `Validation: manual Web check completed`.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-db-json.mjs <output-root>`. If it passes, report `Validation: script passed`.

## ID Generation

For offline `.db.json` only, use the declarative tool `skill_locode-db_generate_locode_id` with `count` set to the number of DB document ids and table node ids. Do not use generated short ids for live backend-synced metadata or Gateway table ids when `metadataTableId` exists.

## Hard Rules

- In live Locode, create/modify metadata by table-structure draft tools, not by local folder or `.db.json` creation.
- A bound database resource is required before metadata table creation, metadata lookup, table sync, draft save, publish, or Gateway metadata query/update generation.
- Existing metadata state must come from `database-er-ai-context` plus the target `database-er-ai-table-context`. Do not classify tables from ER raw graph JSON, module `table-design`, old sidecars, screenshots, or missing file-search results.
- Prefer `mcp__locode_db__read_context` over local file search for metadata lookup; file search can
  miss hidden DB AI context and is not authoritative for live metadata.
- `classification: "metadata_backed"` plus `metadataTableId` means Gateway metadata `query` / `update` may use that id.
- `classification: "physical_only"` means the real table exists but metadata nodes require `mcp__locode_db__sync_metadata` first, or the API must use SQL nodes.
- In target table context, `columns` / `columnsSource` describe runtime fields usable by Page/Gateway/API work and intentionally prefer metadata, then physical, then draft.
- For ER table-structure design or draft saving, use `draftColumns` as the complete draft baseline when present; compare it with `metadataColumns` and `physicalColumns`.
- If `hasDraft: true` but the target table context has no `draftColumns`, refresh/re-read DB context before saving. Do not overwrite a draft from runtime `columns`.
- `draftTableId`, `physicalTableId`, `table:<NAME>`, graph ids, generated short ids, Gateway node ids, and API ids are never valid Gateway metadata `tableId` values.
- Do not recreate built-in users/personnel, organizations/units, roles, permissions, or approval/workflow runtime metadata.
- When adding live draft columns, use Locode table-structure fields: `columnName`, `fieldLabelName`, `fieldType`, `maxLength`, `scale`, `primaryKey`, `mandatory`, `defaultValue`, `columnComment`, and `index`.
- `defaultValue` is not a display value; it is published into DDL as a SQL default expression. Quote string literals yourself, for example `'待处理'`.
- Saving a draft is not publishing. Publish only through SQL preview plus confirmed publish.
- For ordinary single-table CRUD APIs, use metadata `query` and `update` nodes after a real `metadataTableId` is available.
- For create/update without special requirements, prefer one save API with `update.updateType: "merge"`.

## Reference Index

- `references/metadata-patterns.md`: live DB resource discovery, hidden AI context, draft tools, sync/publish flow, and Gateway metadata node rules.
- `references/db-document-schema.md`: offline `.db.json` document shape and live context field meanings.
- `references/checklist.md`: live and offline DB metadata review checklist.
- `references/validation-rules.md`: manual/script validation rules for offline `.db.json`.
- `references/examples/attendance-approval.db.json`: compact offline metadata example.
- `tools/generate_locode_id.tool.json`: declarative id tool for offline `.db.json` ids.

## Validation

Live Locode changes are validated by tool results plus refreshed hidden DB AI context. Offline `.db.json` output uses the bundled validator when local filesystem validation is available:

```bash
node <skill-dir>/scripts/validate-db-json.mjs <output-root>
```
