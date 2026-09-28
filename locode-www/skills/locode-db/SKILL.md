---
name: locode-db
description: Create, review, synchronize, save, and publish Locode database ER metadata. Use when an AI agent needs Locode DB resources, ER table structures, table-structure drafts, metadata-backed CRUD tables, physical_only metadata sync, draft table SQL preview/publish, or offline .db JSON fallback output.
---

# Locode DB

Use for database ER metadata and table structures. In live Locode, use bound DB resources and the hidden DB AI context; local `.db.json` is neither a live table nor a save receipt. Use file output only when explicitly requested or no live DB path exists.

Keep cross-artifact coordination in `locode`, pages in `locode-page`, and APIs in `locode-api`. Do not recreate built-in users, organizations, roles, permissions or workflow runtime metadata.

## Live workflow

1. Resolve resources with `mcp__locode_db__list_resources`. Without a bound/referenceable resource, block dependent DB work; continue independent tasks. Read `references/metadata-patterns.md` and `mcp__locode_db__read_context`, specifying resourceId explicitly for writes and multi-database documents and the known tableId/tableName/tableKey.
2. Read the returned `database-er-ai-context` index and only target `database-er-ai-table-context`. Raw ER graphs, table-design modules, screenshots and file-search absence are not authoritative metadata.
3. For Page/Gateway/API fields use runtime `columns` / `columnsSource` (metadata, then physical, then draft). For structure editing use complete `draftColumns`, comparing `metadataColumns` and `physicalColumns`. If hasDraft is true but draftColumns is missing, refresh instead of overwriting from runtime columns.
4. `metadata_backed` plus real `metadataTableId` permits metadata query/update. `physical_only` requires `mcp__locode_db__sync_metadata` first or SQL nodes. Draft/physical/graph/node/API IDs, `table:<NAME>` and generated short IDs are not metadata table IDs. Samples via `mcp__locode_db__read_table_data` are optional evidence, not metadata substitutes.
5. Create a live draft with `mcp__locode_db__create_draft_table`; change structure with `mcp__locode_db__save_draft_table_columns`. Use the current tool schema and table fields: columnName, fieldLabelName, fieldType, maxLength, scale, primaryKey, mandatory, defaultValue, columnComment and index. SQL defaults are expressions: `0`, `CURRENT_TIMESTAMP`, quoted strings such as `'abc'`.
6. Design-file save stores only table references, layout and groups. Draft save changes the shared table draft without DDL. Reverse engineering (`mcp__locode_db__sync_metadata`) updates metadata/formal baseline from the physical database and never creates or overwrites drafts. To discard saved draft changes, use `mcp__locode_db__revert_table`: preview first, then confirm the returned fingerprint within write authorization. Missing/incomplete baselines require reverse engineering; new draft-only tables are retained and skipped.
7. Publication requires independent authorization: use `mcp__locode_db__preview_publish_table_sql`, review both SQL and metadata changes, then send that exact `fingerprint` to `mcp__locode_db__publish_table`. An expired preview requires a new review. Only `status: published` is verified success; failed/unknown/partially executed DDL must be inspected, never automatically replayed. Index-only, view-only and ORM-only differences are meaningful changes.
8. After create/save/sync/revert/publish, independently reread the index and target context. Compare all intended fields, types, keys, required/default/reference settings; distinguish draft, metadata and physical evidence. Check `references/checklist.md`. Multi-stage work records real identity/version/readback in `skill://locode/references/durable-task-workflow.md` and synchronizes the plan. Empty SELECT success is not structure acceptance.

## Conditional paths

- Existing metadata column generation/validation/desensitization, required/lazy flags, labels or reference behavior: read `references/metadata-column-behavior.md`. Preview `mcp__locode_db__update_metadata_columns` without confirmWrite, review its diff, then apply confirmWrite only within the confirmed task scope and Skill readiness. It cannot alter table/column identity, physical type/length/scale or primary keys.
- Dictionary references: inspect `mcp__locode_dictionary__list` / `mcp__locode_dictionary__read`; create a missing catalog through the `locode` dictionary workflow, including application association and readback. Follow the column-behavior reference for simple catalogs, userCode/unitCode, compound/JSON mappings and read-only derived `*Desc`; do not write display fields as physical columns.
- Ordinary CRUD after resolving metadataTableId: use `locode-api` metadata query/update; prefer one merge save API when requirements do not need separate create/update.
- Offline file export/fallback: read `references/offline-workflow.md`. Never run local validators against Web/IndexedDB or virtual `/workspace`.
- Model-backed work: load `locode-ontology` and `skill://locode-ontology/references/context-generation.md`; preserve confirmed rule/source mappings. Otherwise continue without inventing ontology.

## Design identity and batch scope

V2 `tableDesign` documents use `resources[]` and a `resourceId` on every table. A database may appear in several documents: drafts are shared, membership/layout belongs to each `docId`. Keep canvas node ID, draftTableId and metadataTableId separate even when they happen to match. Same-name tables in different databases are different targets. Never choose an arbitrary document by database ID.

Freeze the selected targets before a batch operation. “Current view” means database/group/search filters, not viewport bounds. Protected dirty/saving/generating targets are skipped. Table/column property patches update only submitted metadata fields; add/delete fields affect drafts only. Adding an existing field does not overwrite it. Cross-database lines are display information, not physical foreign keys.

A successful write followed by failed refresh remains successful with a warning; retry the read/refresh, not the write. Saving or deleting a design file never publishes or deletes its shared tables/database connection.
