---
name: locode
description: Plan Locode application/module work (研发框架、研发方案、研发计划), tailor optional SOP guidance, and coordinate artifacts or continuous work through the matching domain skills.
---

# Locode

Coordinate the requested artifacts, then load only their specialized skills and the references
whose conditions apply below. A small edit does not require a full application design or every
reference. Use actual workspace files and platform contracts, not remembered examples.

## Business Delivery Routing

For an application/module development framework, roadmap or plan, first read
`references/sop-plan-guidance.md`. Produce a tailored development plan even when the request also
chooses ontology to improve later generation; load `locode-ontology` for that model-specific work.
Offer applicable requirement-document, table-design and ontology-confirmation/publication steps
as optional plan work, following that guidance; reuse the developer's existing choices.
Planning alone does not authorize implementation, model approval or publication. Preserve an
explicitly selected ontology and its actual source/review state; publication is not a blanket
prerequisite for planning or supported generation from a reviewed draft.

For requirement drafting, clarification or domain research, use `locode-requirements`. For an
application or multi-stage business capability, read `references/business-delivery-workflow.md`:
reviewed requirements → optional interactive ontology → the selected Markdown plan → owning modules
→ dependency-ready DB/API/Page/Flow work → menus and requested role/API permissions → acceptance.
Resolve module ownership before dependent generation, and database resource and design-document
choices separately. Reuse confirmed decisions and authorization; unresolved choices block only
dependent work. These are developer workflows; Agent Bubble uses its application business tools.

Test Center is optional; do not create or execute saved cases by default. Use existing task
authorization for direct API probes, manual page checks and structural validation, recording
only the evidence layer actually checked. Read the saved-test route when the developer requests
saved-case work. Test Center unavailability does not block unrelated development. Preserve
explicitly agreed or registered verification obligations and failed/unknown results; missing
evidence remains unverified, and clearing test failures never justifies replaying business writes.

## Scope And Inputs

- Support requirements alone, a selected business model, or both. Resolve named inputs to real
  files and read their identity/content. When a model is selected, use `locode-ontology`: retain
  its source/revision and map properties to fields. Resolve actions through their actual
  `implementation.kind`, reusing native workflow capabilities first instead of mapping every
  action to a new Gateway API. Reviewed states/roles/transitions inform workflows. Unbound
  actions are not errors by themselves. Resolve conflicting requirements
  before dependent generation; assumptions are not confirmed business rules.
- A table, page, API or flow can be created or edited independently. Do not force other artifact
  types, model approval or new orchestration into that scope. Read existing targets and preserve
  unrelated content and manual changes. Model checks cover only model-dependent work.
- For planning or SOP guidance, read `references/sop-plan-guidance.md`. Tailor the plan to developer
  intent, project size, industry, familiarity, work risk and requirement certainty. Guidance can be
  reordered, deferred or skipped; ontology and a full process are optional.
- Ordinary Markdown stored as `docType:"requirement"` is a general document: requirements, designs,
  proposals, planning notes and explanations may all use it. A `docType:"plan"` document is the
  ordinary document for a development plan and its progress. Creating,
  viewing, attaching, discussing or editing either type does not authorize implementation. Chat
  mode does not determine a document's meaning or reclassify an existing document; assistant mode
  can create a typed plan through the same explicit tool below.
- For long, multi-stage or directory-wide work, read `references/durable-task-workflow.md`.
  Ordinary multi-step development or review may proceed within the user's scope without creating
  a separate plan. When the developer explicitly asks to execute a selected plan,
  use that `plan` document in its actual folder; optional local plans may link
  to an overall plan. Continue dependency-ready work through the complete authorized assignment
  in the same run. Develop, review and test within that assignment; update ordinary Markdown
  progress at the agreed milestones as a document task. No plan binding or automatic progress
  projection is required. Verify actual changed artifacts through their native tools. The internal
  execution ledger stays in browser storage independently of the plan.
  Keep requirement/model-to-artifact evidence. Todos, chat summaries and tool success alone do not
  prove delivery. Retained file references after compaction must preserve complete paths verbatim.

## Artifact Routing

Invoke only the skills for artifacts being changed:

For new pages without an explicit surface requirement, default to PC: `.page.json`,
`fileType:"page"`, `surface:"page"`. Do not ask merely to confirm this default. Honor explicit
mobile-only or PC-and-mobile scope; preserve an existing target's surface on edits. Apply the
page-surface selection rules in `references/business-delivery-workflow.md` when choosing or
planning page outputs; a mobile example or active mobile document is not a new-page requirement.

| Current task                                             | Skill / required route                                                      |
| -------------------------------------------------------- | --------------------------------------------------------------------------- |
| Requirement analysis, clarification or change            | `locode-requirements`                                                       |
| DB metadata or table structure                           | `locode-db`                                                                 |
| PageSchema JSON                                          | `locode-page`; visible backend/admin pages also require `locode-page-theme` |
| Explicit mobile page or existing mobile target edit      | `locode-mobile`; PC-and-mobile work follows each surface's own route        |
| React/TSX page explicitly requested, or JSON impractical | `locode-react-page`; JSON remains the default                               |
| Gateway API                                              | `locode-api`                                                                |
| Menu definition or backend menu sync                     | `locode-menu`                                                               |
| Page ActionChains or an explicit approval workflow       | `locode-flow`                                                               |

Standard CRUD pages follow `locode-page`'s template generator or available Web page writer route;
the parent validates, diffs, stages and commits the result. Delegation is optional for ordinary
small edits, subject to an explicit user request to use a writer. Standard CRUD APIs follow
`locode-api`'s metadata recipes. Read examples only for a pattern the selected recipe does not cover.

## Shared Invariants

- Group a capability's DB, pages, APIs and flows in one business folder, not root technical folders
  such as `api/` or `pages/`, unless requested. Chinese business output uses Chinese descriptive
  filenames plus type suffix; retain established English naming or a user-requested convention.
- Do not rebuild built-in users/personnel, organizations/units, roles, permissions or approval
  runtime capabilities unless explicitly requested. Ordinary CRUD has no implicit approval or
  batch/bulk operations.
- Resolve stable ids using `references/artifact-identity.md` before cross-file references. Preserve
  existing storage identities; only schemas that define a root `id` use it as the document ID.
  Ontology uses `ontologyId` plus a separate storage fileId. Static references use actual target
  ids, never paths, aliases or later substitutions.
- Use metadata `propertyName` and the actual primary key throughout pages/APIs. Physical names
  stay in DB metadata/raw SQL. Reference fields retain code values in forms, filters, sorting and
  writes; normalized display properties are read-only. Page bindings/pickers belong to `locode-page`.
- For a complete custom stored business capability, include DB metadata unless rejected. Visible
  navigation uses backend ModuleInfo in live mode (`menu_list` → `menu_validate` → `menu_stage` →
  authorized `menu_commit`); offline mode uses one root `菜单.menu.json` unless rejected.

## Live Backend Work

When `context_get`, `file_read` or artifact tools are available, call `context_get` before
generating page/API/flow files. Skills guide generation; tools provide backend context and draft IO.
Context is a compact module index and full artifact counts; use file_search pages (nextOffset
while hasMore) then file_read for target content. For a selected business module, pass its exact
native moduleId to file_search together with query/fileType; these filters intersect. Keep all
filters on later pages. A module-filtered count does not replace the complete application scope.
Request includeDescriptions:true, optionally
moduleId, for application/module requirements. A first page never defines the full task scope.
Before live artifact writes, read `references/live-mcp-progressive-workflow.md` for transport,
authorization, receipts and recovery. For multi-file creation, commit the capability folder, APIs,
form/detail pages, list page and menu in dependency order, independently reading back each saved file.

API, page and flow files follow `artifact_validate` → `artifact_diff` → `artifact_stage` →
`artifact_commit`. Use basic issue code/target (JSON Pointer relative to that artifact) and
artifactIndex to repair the exact fields. Schema errors show at most four issues; issueCount and
issuesTruncated identify remaining errors without revealing rejected values. Validate again after
repair; neither error diagnostics nor successful static checks prove runtime acceptance.
Existing ontology files in embedded ShenBi use complete workspace `Read` → small `Edit` →
automatic workspace synchronization → `mcp__locode_file__read` with the original storage fileId.
The artifact batch tools do not accept ontology; do not repeat validate/diff/stage/commit under
another fileType. Follow `skill://locode-ontology/references/objects-actions.md` for editing and
`skill://locode-ontology/references/validation-security.md` for native review/publication.
For a new plan in embedded ShenBi, use `mcp__locode_plan_host__create_plan` with project-relative
`path`, complete Markdown `source` and `expectedAbsent:true`; it explicitly creates `docType:"plan"`.
Ordinary `Write` defaults new Markdown to requirement. Do not infer plan type from its name or
reclassify an existing document. Retain the actual returned ID; pending synchronization is not saved.
Existing plans and other Markdown notes use ordinary file reading/editing/saving and native
`file_read` readback, following `durable-task-workflow.md`. External clients use the advertised
Markdown artifact transport. Plan updates protect human changes and use the same native save
guards as other documents; a matching saved note needs no additional artifact commit. Failure to
save plan progress does not invalidate saved business artifacts or block independent work.
Before editing an existing Markdown file, use workspace `Read` on its full current path in this
run. Remote `file_read` supplies backend evidence but does not satisfy the host `Edit` read guard.
For a new standalone workflow, first use `locode-flow` and `flow_layout` with explicit full
`rearrange` on its completed
topology; submit the returned complete document. Hand-written placeholder coordinates are not a
finished layout. Existing flows use protected optimization previews; inspect scope, changes and
protection reasons before applying an authorized candidate. Ordinary edits retain manual geometry
and fixed markers. A layout engine upgrade does not authorize batch rewriting existing flows.
Verify the completed receipt, revision, tree identity and authoritative `file_read` content.
A saved draft (`published: false`) is not a release or runtime acceptance. Scope-authorized new
creation has standing authorization; do not repeatedly ask for the same permission. Existing-target
replacement, deletion, scope expansion and DB publication require their applicable explicit
authorization. Failed dependencies block their consumers, not independent work or earlier successes.
Read uncertain outcomes before retrying; preserve original ids and never blindly replay creation.
Project reads establish the session's original generation; stages and confirmed writes retain it.
Never fetch a newer generation merely to resend older content. `PROJECT_GENERATION_CHANGED` requires
preserving that content and reviewing in a new project session. An uncertain workspace stage reads
only its original operation receipt; application, operation, transaction and original generation must
match. Unknown, denied or mismatched receipts remain unfinished and do not authorize another POST.
Use multi-artifact batches only for explicitly requested batch/migration work.

## Conditional References

Read the applicable file before the corresponding operation; do not preload the whole list.

| Condition                                                                                       | Reference and action                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Designing a new multi-artifact business set                                                     | `references/minimal-dsl.md`: default file set, roles and cross-file mapping                                                                                                                                                                                                                              |
| Development stages, module prerequisites, DB/document choice or role/API permission delivery    | `references/business-delivery-workflow.md`: business dependencies and review decisions                                                                                                                                                                                                                   |
| Planning, optional SOP steps, risk/uncertainty or a module's continuous development             | `references/sop-plan-guidance.md`; use `assets/plan-template.md` as a small editable starting point                                                                                                                                                                                                      |
| Ownership, built-in boundary or approval dependencies unclear                                   | `references/file-relationships.md`                                                                                                                                                                                                                                                                       |
| Naming, permissions or id conventions need detail                                               | `references/naming.md`                                                                                                                                                                                                                                                                                   |
| Live artifact writes, external stdio large-file transport, failed/uncertain commits             | `references/live-mcp-progressive-workflow.md`: use its environment-specific transport and recovery branch                                                                                                                                                                                                |
| Application dictionary creation or incremental update                                           | `references/dictionary-writes.md`: discover with `mcp__locode_dictionary__list` / `mcp__locode_dictionary__read`, then preview and confirm the reviewed write                                                                                                                                            |
| Requested creation, execution or repair of saved page/API tests                                | `references/saved-test-workflow.md`: coverage, versioned readback and bounded authorized repair/rerun                                                                                                                                                                                                    |
| Existing metadata field generation/reference behavior changes                                   | Use `locode-db` and `mcp__locode_db__update_metadata_columns` to preview/review diffs before authorized `confirmWrite: true`; both `locode` and `locode-db` must be ready. Re-read DB context, then route code/display expressions through `locode-api` and system-picker bindings through `locode-page` |
| Requirement spans artifacts, selected model drives generation, or semantic acceptance is needed | `references/cross-domain-acceptance.md`; reuse the existing plan and load only the next batch's evidence                                                                                                                                                                                                 |
| Final review of a business set                                                                  | `references/checklist.md`; it routes only to the changed domains                                                                                                                                                                                                                                         |
| Validation without a local filesystem, or validator diagnostics                                 | `references/validation-rules.md`                                                                                                                                                                                                                                                                         |

## Validation Environment

Web/browser-only/IndexedDB and virtual `/workspace` paths are not local files: use the available
host validators and applicable manual checks; never invoke local scripts there. With real local
files, run `node <skill-dir>/scripts/validate-locode-json.mjs <output-root>`. Report only checks
actually performed and retain unresolved semantic/runtime acceptance work. For skill maintenance,
run `node skills/locode/scripts/validate-skill-content.mjs skills`.

ID allocation and resolution follow `references/artifact-identity.md`. Local structural validation
does not establish backend metadata identity, publication or runtime acceptance; read actual targets.
Never truncate or regenerate a real id to fit an example.
