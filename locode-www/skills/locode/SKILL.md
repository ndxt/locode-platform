---
name: locode
description: Creates, reviews, and validates Locode JSON definition workspaces when an AI agent needs overall file relationships, business-folder organization, metadata/menu defaults, page-to-api references, page workflow coordination, or coordination between Locode db, menu, page, flow, and api-gateway files.
---

# Locode

Use this as the light entry point for Locode JSON definition work. Keep context small: read the
minimal DSL, route to only the artifact skills being written, use deterministic generators for
standard CRUD, and load detailed references only when the current task needs them.

## Shenbi Agent generation inputs

Shenbi Agent is the platform's existing assistant. Support the same artifact workflow for:

- requirements only;
- a user-selected business ontology/model file;
- a model together with selected requirement documents.

Resolve named files through the current workspace and read their actual identities and contents.
Use `locode-ontology` when a model is selected, then hand its relevant business semantics and
source/revision evidence to the existing DB, page, API and flow generation capabilities below.
Do not create a separate ontology application generator or require a model for requirements-only
work. For joint input, identify conflicts between the model and requirements before dependent
generation; do not silently overwrite either source or convert assumptions into confirmed rules.
Use model properties for storage/form/API fields, action contracts for APIs, and reviewed states,
roles and transitions for workflows. Existing artifacts and actual platform contracts remain part
of the input. An unbound model action guides later API generation and is not an error by itself.

Keep the user's requested scope: each table, page, API or workflow can be generated independently
or modified locally. Do not require all four artifact types, an ontology, model approval or a new
orchestration step for ordinary work. For edits, read the existing target and preserve unrelated
content and manual changes. Use the existing artifact-specific editing tools; page delegation is
available for suitable page tasks, not a prerequisite for every small edit. Model-backed checks
apply to the selected model-dependent work, not to unrelated existing capabilities.

## Fast Path

For a long, multi-stage or directory-wide task, first read
`references/durable-task-workflow.md`. Save a resumable plan in the workspace root before
exhaustive discovery, process 1–3 targets at a time, and synchronize each stage's documents and
artifacts to the backend with readback evidence before recording that stage complete.
Keep this plan alongside any runtime batch ledger; neither a chat summary nor completed todos
prove delivery. For model-backed work, retain requirement/model-to-artifact mappings in the plan.
Compaction may discard obsolete file references. Any reference it retains must keep the complete
original path and filename verbatim; never shorten names or guess a missing path from memory.

1. Read `references/minimal-dsl.md`.
2. Decide business capability folders before writing files. Use business folders, not root
   technical folders such as `api/`, `pages/`, `flow/`, `menu/`, or `db/`.
3. Generate every DB/page/API/flow/menu document id and DB table node id with
   `id_generate` in one batch by passing `count`.
4. Use specialized skills only for artifacts actually being written:
   - DB metadata: `locode-db`.
   - Page JSON: `locode-page`; visible backend/admin pages also use `locode-page-theme`.
   - React Page TSX: `locode-react-page`, only when the user explicitly asks for React/TSX/code
     pages or when PageSchema JSON is impractical for the requested UI.
   - Gateway API JSON: `locode-api`.
   - Menu definitions/backend sync: `locode-menu`.
   - Page ActionChains or approval flow files: `locode-flow`.
5. For standard backend list/form/detail CRUD pages, create compact page template specs and use
   `locode-page/scripts/generate-page-template.mjs` as the local default. In Shenbi Web mode,
   use the existing `mcp__locode_page__delegate` / `locode-page-writer` when available, carrying
   optional reviewed `modelBasis` and field mappings in its work order. Follow `locode-page`;
   the parent coordinates existing artifact validation/diff/stage/commit, not a separate model pipeline.
6. For standard CRUD APIs, use `locode-api/references/recipes/crud-api-set.md` and the smallest
   metadata query/update recipes needed by the operation.
7. Read examples only as final comparison anchors or for special patterns not covered by the
   template/recipe path.
8. At final review only, read `references/checklist.md` and `references/validation-rules.md`, then
   validate according to the environment.

For an existing metadata table whose fields need generation/reference behavior, route in this
order: `locode-db` previews and confirms the allowlisted metadata-column update; `locode-api`
verifies code/Desc response and expression mapping; `locode-page` binds code fields to the four
system pickers and displays the normalized label property. Do not solve this as three unrelated
custom implementations.

## Live MCP Mode

Use this mode when MCP tools named `context_get`, `file_read`, `artifact_diff`,
`artifact_validate`, `artifact_stage`, or `artifact_commit` are available. Before creating a
multi-file business capability, read `references/live-mcp-progressive-workflow.md` and follow its
progressive delivery and authorization rules.

1. Call `context_get` before generating page/API/flow files so application, module,
   current drafts, default module ids, and available Locode skills are grounded in live backend
   state.
2. Preallocate stable ids for the complete confirmed scope before the first write. Keep the id map
   unchanged while files are delivered one at a time.
3. Use this skill and the specialized `locode-page`, `locode-api`, and `locode-flow` skills to
   generate JSON. Use `locode-react-page` only for explicit or justified TSX code pages. The MCP
   server supplies context and draft IO; it does not replace skill-guided generation.
4. For each capability, commit its new business folder independently, then deliver APIs, form and
   detail pages, the list page, and finally its menu entry. Deliver every file through its own
   `artifact_validate` -> `artifact_diff` -> `artifact_stage` -> `artifact_commit` cycle; advance
   only after its completed commit, revision, file-tree node, and remote `file_read` are verified.
   In an external stdio MCP session with `LOCODE_MCP_LOCAL_ARTIFACT_ROOT` explicitly configured,
   prefer one `localFiles: [{ path }]` entry for a large artifact already written below that root.
   This avoids retransmitting the complete JSON as a tool argument. Never provide `artifacts` and
   `localFiles` together, never point outside the configured project root, and do not use a system
   temporary directory. Keep using structured `artifacts` when no safe local root is configured.
5. Treat the user's explicit authorization for the current creation scope as standing
   authorization only for the enumerated new folders, files and their supported publication, and
   new menu entries. Ask again before deletion, overwriting an existing target, expanding the
   scope, publishing a database object not explicitly included in scope, or another high-risk
   write.
6. On failure, block dependent artifacts and preserve successful commits. Do not roll back or
   delete successful earlier work automatically. Use a multi-artifact batch only for an explicitly
   requested batch or migration workflow. Follow the Failure And Resume section of
   `references/live-mcp-progressive-workflow.md` to distinguish uncertain receipts, confirmed
   version conflicts and invalid module ownership before retrying.
7. Dictionary discovery uses `mcp__locode_dictionary__list` and
   `mcp__locode_dictionary__read`. For application dictionary creation or incremental updates,
   read `references/dictionary-writes.md`, preview with
   `mcp__locode_dictionary__create` / `mcp__locode_dictionary__update`, and confirm only the
   reviewed write. Existing metadata behavior writes use
   `mcp__locode_db__update_metadata_columns`: preview by default, review every diff, then repeat
   with `confirmWrite: true` only after both `locode` and `locode-db` Skills are ready. Re-read DB
   context before generating dependent APIs/pages.

## Reference Router

- Long tasks, persistent plans, stage synchronization and interruption recovery:
  `references/durable-task-workflow.md`.
- Cross-file ownership, built-in capability boundaries, and page/API/menu relationships:
  `references/file-relationships.md`.
- Progressive live MCP directory/file delivery, dependency checkpoints, and authorization:
  `references/live-mcp-progressive-workflow.md`.
- Application data-dictionary create/update previews, association, and partial recovery:
  `references/dictionary-writes.md`.
- Naming, ids, method names, API paths, and permission keys: `references/naming.md`.
- Final review: `references/checklist.md` and `references/validation-rules.md`.
- Small anchors only when needed:
  - API CRUD shape: `references/examples/api-crud.md`.
  - Menu shape: `references/examples/menu.json`.
  - Special page embedding: `references/examples/modal-module.json`.

## Hard Constraints

- Generate Locode JSON definition files by default. Generate `.page.tsx` React Page code only when
  the user explicitly asks for React/TSX/code-page output or when JSON PageSchema is impractical;
  in that case use `locode-react-page`.
- For new Locode files, the generated document id is the real workspace/backend `fileId`; write it
  as the top-level `id`. When editing, preserve the existing real `id`.
- In live Locode backend mode, sync visible business menu entries through `menu_list` and `menu_validate`, `menu_stage`, and confirmed `menu_commit`; in offline/file-only mode, create one root `菜单.menu.json` unless the user rejects menus.
- Do not generate custom metadata, pages, APIs, menus, or workflows for built-in users/personnel,
  organizations/units, roles, permissions, or approval runtime capabilities unless explicitly asked.
- Keep each business capability's pages, APIs, metadata, and flow files together in the same
  business folder.
- For Chinese business output, page/API/DB/flow file names should use the user-facing Chinese
  business description plus type suffix, such as `用户列表.page.json` and `用户查询.api.json`. Do
  not default to English slugs like `user-list.page.json` just because the table or route is
  English; use English file names only when the surrounding project already does or the user asks.
- Static references must use the target file's actual id, never file names, paths, aliases, or
  later substitutions.
- Use metadata `propertyName` as the runtime field key in pages and APIs. Keep physical names only
  in `.db.json` metadata and raw SQL.
- Reference fields keep code values end to end. Metadata/API responses may add normalized read-only
  display properties (normally `${propertyName}Desc`); pages display that property but forms,
  search filters, sorting, and save/update payloads continue to use the code property.
- Use `DictionaryPicker`, `UserPicker`, and `UnitPicker` for ordinary reference fields. Use
  `UnitUserPicker` only for an explicit organization-person interaction; it still stores
  `userCode`. Never recreate the system dictionary/user/unit APIs as business artifacts.
- Standard backend list/form/detail pages use the page template generator shape unless the user
  requests a custom layout.
- Ordinary CRUD means list, add, edit, view, and single-row delete. Do not add batch delete,
  row-selection state, or multi-select actions unless the user explicitly requests batch/bulk
  operations.
- Metadata-backed CRUD uses the real primary key `propertyName` end to end. Use `id` only when the
  metadata primary key itself is named `id`.
- Route-jump CRUD uses `navigate.to.pageId` with the real primary key in both `to.query` and
  `to.params`; the target form/detail page reads the same `params.<primaryKey>`.
- Hidden required metadata fields must be rendered or supplied with safe submit defaults. Use
  metadata `defaultValue` first; use current timestamps only for hidden audit datetime fields such
  as `addTime` / `createTime` on create and `updateTime` / `modifyTime` on save.
- Pages call APIs through `callGateway`; embedded pages use `Model.props.fileId`; never use
  `PageEmbed`.
- Component ActionChains belong in `events`, including dotted nested event keys such as
  `events["rowSelection.onChange"]`; do not put callback chains under `props`.
- In live MCP mode, do not bypass skills by asking MCP to generate the page/API/flow/react-page.
  Generate with skills, then use MCP only for backend context, read, validate, stage, and confirmed
  draft commit.
- External stdio `localFiles` mode is only a transport for files the agent has already generated
  under the explicitly configured root. Validate and diff the same one-file path before staging it;
  a stage snapshots the bytes, so later local edits require a new validate/diff/stage cycle.

## Validation

Before validating, decide whether the output root is a real local filesystem path.

- Web/browser-only/IndexedDB or virtual `/workspace`: do not run local scripts; validate manually
  with checklist and validation rules.
- Local cwd with real files: run
  `node <skill-dir>/scripts/validate-locode-json.mjs <output-root>`.
- For skill maintenance, also run
  `node skills/locode/scripts/validate-skill-content.mjs skills`.
