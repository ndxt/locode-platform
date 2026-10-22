---
name: locode-db
description: Create, review, synchronize, save, and publish Locode database ER metadata. Use when an AI agent needs Locode DB resources, ER table structures, table-structure drafts, metadata-backed CRUD tables, physical_only metadata sync, draft table SQL preview/publish, or offline .db JSON fallback output.
---

# Locode DB

Use for database ER metadata and table structures. In live Locode, use bound DB resources and the hidden DB AI context; local `.db.json` is neither a live table nor a save receipt. Use file output only when explicitly requested or no live DB path exists.

Keep cross-artifact coordination in `locode`, pages in `locode-page`, and APIs in `locode-api`. Do not recreate built-in users, organizations, roles, permissions or workflow runtime metadata.

Generated physical table codes (`tableName`) and field codes (`columnName`, or offline `name`) must use uppercase letters; digits and underscores are allowed, starting with a letter. For example, use `ORDER_ITEM` and `PARENT_ID`. Keep labels, lowerCamelCase `propertyName`, comments, SQL defaults and expressions unchanged. Normalize codes before duplicate checks and submitted intent, including complete replacement column lists.

Use the common logical field types listed in `references/db-document-schema.md`. Use `identity` for auto-increment, `decimal` for the Java `NUMBER` constant, and `object` for JSON. Do not generate `list`, raw SQL type names, database-specific field attributes, or old-version aliases.

## Live workflow

Resource listing, context reads and read-only structure previews freeze the original generations of
all projects associated with each shared database. Keep that baseline through create/save/publish,
metadata sync, revert, column behavior and relation writes. A confirmed write without its resource
baseline is rejected before IO. Never fetch a new map only to resend old edits. A project replacement
or conflicting resource baselines requires retaining intent and reviewing in a new session.

1. Resolve the current application's bound resources with `db_list_resources`. Without a bound resource, block dependent DB work; continue independent tasks. Catalog discovery does not read tenant-wide resources or establish a write baseline. Read `references/metadata-patterns.md` and `db_read_context` for the selected resource before database writes, specifying resourceId when ambiguous and the known tableId/tableName/tableKey.
2. With a selector, `db_read_context` returns only the target and related references. Without one, follow catalog `tablePage.nextOffset` using offset/limit (default 50, max 100) for the complete scope; pages are live, so restart if the catalog changes. Raw ER graphs, screenshots and file-search absence are not authoritative metadata.
3. Use `columns` with `columnsSource` for Page/Gateway/API fields. In the public tool, metadata columns appear once as `columns`; when a distinct draft exists, edit its complete `draftColumns`. For a draft-only table, `columnsSource=draft` and `columns` is the editable draft. If hasDraft is true but its indicated view is missing, refresh rather than overwrite. Use `verificationLayer` for independent complete draft/metadata/physical evidence.
4. `metadata_backed` plus real `metadataTableId` permits metadata query/update. `physical_only` requires `db_sync_metadata` first or SQL nodes. Draft/physical/graph/node/API IDs, `table:<NAME>` and generated short IDs are not metadata table IDs. Samples via `db_read_table_data` are optional evidence, not metadata substitutes.
   Preserve exact integer values in queries, primary keys and rows. Long/identity values outside JavaScript's safe integer range use canonical decimal strings; never convert them through `Number` or `parseInt`. See `references/metadata-patterns.md` for typed bounds and readback rules.
5. Create a live draft with `db_create_draft_table`; change structure with `db_save_draft_table_columns`. Read the complete editable draft and its `draftFingerprint` before preparing changes, and submit that exact value as `expectedFingerprint`. A conflict requires rereading and reviewing both versions; never obtain a fresh fingerprint solely to resubmit an old replacement list. Use the current tool schema and table fields: columnName, fieldLabelName, fieldType, maxLength, scale, primaryKey, mandatory, defaultValue, columnComment and index. SQL defaults are expressions: `0`, `CURRENT_TIMESTAMP`, quoted strings such as `'abc'`; no default, `''` and a quoted expression name have different meanings.
6. Draft save is not DDL. Before creating or altering physical tables, save and independently
   reread their design/membership in the selected ER document. Apply the design-review policy
   below, then use `db_preview_publish_table_sql` before `db_publish_table` within confirmed
   publication authorization. Existing physical-only metadata sync uses `db_sync_metadata`.
7. After create/save/sync/publish, independently reread the index and target context. Compare all intended fields, types, keys, required/default/reference settings; distinguish draft, metadata and physical evidence. For native batch verification read `references/validation-rules.md`; `db_read_context` with `verificationLayer` returns a supported resource target and complete structural evidence. Check `references/checklist.md`. Multi-stage work records real identity/version/readback using `skill://locode/references/durable-task-workflow.md`; update ordinary plan progress at agreed points when assigned. Empty SELECT success is not structure acceptance.

Before native table IDs exist, keep each table's task and acceptance obligations in the plan;
once an ID is confirmed, register its returned canonical URI and original design checks before
that target's verification freezes its intent. A post-save ID read is not proof of the prior write's
acceptance. Later registration preserves earlier targets; it cannot replace a frozen or erroneous
planning item. If no lawful allocation applies, retain its blocked/concern state and report the
native evidence and ledger limitation. Do not invent pending URIs/files or reset the ledger.

If an existing full ledger mistakenly planned one unsaved `.db.json` and three same-resource
`locode-db://{draft,metadata,physical}/<resource>/pending` targets, use the narrow
`TodoWrite.allocateDatabase` contract in `references/validation-rules.md` after native creation and
publication supply the real draft and metadata IDs. Register and verify a real draft as soon as its
ID exists; allocation can merge that same proven target later without replacing its frozen intent.
The operation preserves all three layer obligations and their audit; it never creates a table,
publishes DDL, saves an offline substitute, or completes verification.

## ER Design Before Physical DDL

Persist the corresponding table design in the selected native ER document before physical
creation or structural alteration. Native draft creation/save may first supply real table IDs and
fingerprints; those drafts do not execute DDL and do not replace the saved ER design. Preserve
existing document members/layout and use its normal stage/commit/readback contract.

Follow the developer's explicit design-review requirements in the plan or current conversation,
and the ER document's relevant instructions. Clarify conflicting requirements before dependent
DDL; an absent extra stage policy is not a blanket SOP gate for already authorized work.
When review is required, present the saved ER design and its actual docId/version, wait for the
developer's review decision, and publish only the reviewed structure. When no additional human
review is required for the assigned scope, proceed through the normal SQL preview and publication
permission. A waiver does not waive write permissions or fingerprint/generation protection.

When a plan is in use, record the actual decision and reviewed ER identity/version there;
otherwise retain the explicit decision in the current conversation. A subsequent design
change requires applying the policy again; an earlier approval does not cover a changed
structure. Keep design save, review, native draft and physical publication evidence separate.
For already existing physical tables missing from the ER document, associate and review the
existing identities; do not drop/recreate tables or publish unchanged drafts merely to populate
the canvas. Uncertain writes still recover through their original receipt, without replay.

## Conditional paths

- Ordinary or unique indexes: read `references/index-publication.md`. Supply explicit index definitions with the draft tools; column `index` is display order, not an index constraint. Verify physical indexes and relevant rejection behavior after publication.
- Existing metadata column generation/validation/desensitization, required/lazy flags, labels or reference behavior: read `references/metadata-column-behavior.md`. Preview `mcp__locode_db__update_metadata_columns` without confirmWrite, review its diff, then apply confirmWrite only within the confirmed task scope and Skill readiness. It cannot alter table/column identity, physical type/length/scale or primary keys.
- Dictionary references: inspect `mcp__locode_dictionary__list` / `mcp__locode_dictionary__read`; create a missing catalog through the `locode` dictionary workflow, including application association and readback. Follow the column-behavior reference for simple catalogs, userCode/unitCode, compound/JSON mappings and read-only derived `*Desc`; do not write display fields as physical columns.
- Ordinary CRUD after resolving metadataTableId: use `locode-api` metadata query/update; prefer one merge save API when requirements do not need separate create/update.
- Offline file export/fallback: read `references/offline-workflow.md`. Never run local validators against Web/IndexedDB or virtual `/workspace`.
- Model-backed work: load `locode-ontology` and `skill://locode-ontology/references/context-generation.md`; preserve confirmed rule/source mappings. Otherwise continue without inventing ontology.

## Design identity and batch scope

Resolve the database and design document independently before creating tables. With zero bound
databases, ask the developer to bind one and continue independent work. With one resource, use it
unless an explicit prior choice is invalid or conflicting. With several, use the developer's
explicit session/plan choice or ask. A default flag, open ER tab or hidden snapshot is not that
choice. List all native table-design documents for this application: zero requires native creation
as below, one uses its real docId, several require an explicit choice. A single V2 document can
contain several resources, so never filter the document candidates by the chosen database.
An explicit missing, inaccessible or conflicting target never falls back to another candidate.

In embedded ShenBi, `mcp__locode_db_host__get_selection` reports the independent decisions and actual
candidates. Reuse a unique document directly; do not call the creation tool to update it. For several
documents, ask which one to use and record the explicit choice with `mcp__locode_db_host__select_targets`,
retaining the actual resourceId/docId. A plan may supply candidate IDs after a fresh
read, but its text is not target authorization. This normal permission confirms
the target only, not a table change, DDL or publication. Revalidate saved choices after restoration;
switching editor tabs must not override them.

If no native design document exists, discover `mcp__locode_db__stage_design_document` and stage one
empty V2 document in the actual module with expectedNoDesignDocuments:true. Keep its returned stage
and native ID, then use the original artifact commit permission and independent native readback.
A stage or local file alone is not a saved document. The native commit checks the zero-document
baseline atomically. A conflict requires relisting and reviewing the current 0/1/multiple candidates.
An unknown commit is recovered only through its original operation; never allocate another stage
or ID to bypass it. Creating the document does not create a shared table or publish a database.
Do not recreate physical tables merely to populate the canvas.

V2 `tableDesign` documents use `resources[]` and a `resourceId` on every table. A database may appear in several documents: the single shared `F_TABLE_STRUCT` holds pending structure; membership, groups, layout and relation design belong to each `docId`. Live draft tools persist `F_TABLE_STRUCT`; saving a design file or returning generated JSON does not save a live shared draft. Read back its real draft ID and fingerprint. Keep canvas node ID, draftTableId and metadataTableId separate even when they happen to match. Same-name tables in different databases are different targets. Never choose an arbitrary document by database ID.

DB business tools share the canonical application/resource, preview/confirmation and fingerprint
contract across hosts. Editor-only `mcp__locode_db_host__get_selection` and
`mcp__locode_db_host__list_design_documents` are read-only context, not DB write alternatives.
Attach created tables to an explicitly selected design document through its versioned artifact
stage/commit separately; preserve existing members and layout, then independently reread the doc.
For an existing design, discover `mcp__locode_artifact__validate`, `mcp__locode_artifact__diff`,
`mcp__locode_artifact__stage` and `mcp__locode_artifact__commit`. Load both `locode` and `locode-db`
with the Skill tool before staging. `mcp__locode_db__stage_design_document` creates the first empty
document only after discovery reports zero candidates. It cannot update an existing document;
`expectedNoDesignDocuments:false` is invalid. Read/Edit the existing selected file, then use the
artifact validate/diff/stage/commit tools above with its real docId.
Embedded artifact tools use `{paths:[{path:"/workspace/module/design.db.json",fileId:"<explicit selected native docId>",docType:"tableDesign"}]}`.
Read the complete current V2 document first. The host must match that docId to the native workspace
path and retain its CAS versions; graph.id and resourceId never fill a missing document choice.
Current native ownership is resolved and checked by the canonical artifact service; do not infer
module ownership from a directory or add it to the design body. Dirty targets remain blocked by
the normal selected-draft synchronization gate; never flush unrelated or conflicted drafts.
External stdio uses its advertised artifacts envelope with fileType=db, docType=tableDesign and complete current V2 content. Updates retain the explicit stable fileId; creating a separate new design document may omit fileId and must identify its intended native application/module scope. New/changed sources require independent native shared-table identity, resource access, complete canonical columns and the current draft fingerprint. Exact unchanged old sources are preserved baselines, not fresh proof. Never place live draft tool columnName/fieldType input under tables[*].columns or graph layout data; source snapshots use canonical name/type. Do not send the external inline envelope to embedded tools.
No canonical service means DB writes are unavailable; do not bypass that boundary with host commands.

The ER page refreshes shared structure on opening and explicit Diff without executing DDL or discarding unsaved input. Reverse engineering updates formal metadata from physical structure and preserves draft intent; missing physical tables are marked for rebuild, not deleted from metadata. Revert restores formal structure into the draft. A never-published draft may change its code or bound database; once formal metadata exists, both identities stay read-only, including missing-table rebuilds. Same-database relation publication is separate from table publication; cross-database lines remain document-only. Use only operations exposed by the current tools; page-only group or relation actions do not imply an available Agent tool.

Freeze the selected targets before a batch operation. “Current view” means database/group/search filters, not viewport bounds. Protected dirty/saving/generating targets are skipped. Table/column property patches update only submitted metadata fields; add/delete fields affect drafts only. Adding an existing field does not overwrite it. Cross-database lines are display information, not physical foreign keys.

A successful write followed by failed refresh remains successful with a warning; retry the read/refresh, not the write. Saving or deleting a design file never publishes or deletes its shared tables/database connection.
