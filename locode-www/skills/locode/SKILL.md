---
name: locode
description: Plan Locode application/module work (研发框架、研发方案、研发计划) and route requested artifacts to their domain Skills.
---

# Locode

Work on the user's actual scope. A single API, page, table, flow or document can be edited on its
own; do not add a plan, ontology, DB, menu, folder or permission project merely to complete a process.
Use current project conventions and existing authorization. Preserve unrelated work and native IDs.

## Use public domain knowledge in project artifacts

Use project materials by default. While drafting requirements, ontology or logical tables, you may
ask whether to consult the Specialty Center for this task. Search only when the developer requests
or accepts it; proceed with project sources on refusal or no response. Search by business question
and read each adopted entry by ID. Record its versioned `ref`, `contentHash`, summary, source
anchor, applicable conditions, exceptions and adoption reason in the native project artifact.
Surface missing parameters or contradictions with project evidence.

## Route the requested work

| Work                                                | Guidance              |
| --------------------------------------------------- | --------------------- |
| Extract, revise or curate Specialty Center knowledge | `locode-domain-knowledge-curation` |
| Requirements, source analysis or clarification      | `locode-requirements` |
| Database metadata or table structure                | `locode-db`           |
| PageSchema JSON                                     | `locode-page`         |
| Explicit mobile page or existing mobile target edit | `locode-mobile`       |
| React/TSX page supported by the current host        | `locode-react-page`   |
| Gateway API                                         | `locode-api`          |
| Page actions or approval workflow                   | `locode-flow`         |
| Menu/navigation changes                             | `locode-menu`         |
| Ontology explicitly used by this task               | `locode-ontology`     |
| Visual refinement or a needed page-theme convention | `locode-page-theme`   |

PageSchema is a useful default for ordinary pages. Honor the requested surface and preserve an
existing page's surface. For new pages without an explicit surface requirement, default to PC;
an open mobile example does not select mobile scope. React/TSX is available when it fits the task and the host supports it; it needs
no reason token or separate permission. Theme guidance is useful for visible pages, not a mandatory
extra Skill call for every behavior fix.

Use a template, recipe, canonical contract or example when it resolves a real gap. Reuse current
material; linked references are a resource catalog, not required reading or a runtime gate. A task
can use one recipe without separately loading every node example and checklist. Delegation is
optional unless requested, and does not replace the parent's integration responsibility.

## Business scope and dependencies

Reuse built-in users, organizations, roles, permissions and workflow capabilities rather than
rebuilding them for ordinary business work. Add DB, approval, batch operations, menus or role/API
grants when the requested behavior needs them. A capability can use existing data or navigation.
Folders and Chinese descriptive names are helpful conventions; reuse the project's layout and the
user's chosen names instead of forcing a new directory tree or renaming existing targets.

Resolve an adopted model or requirement file to its actual source and revision. Map only the
relevant fields/actions to artifacts using their actual `implementation.kind`, reusing native
workflow capabilities first. An ontology elsewhere does not
select it, and drafting a model or plan does not authorize implementation or publication. Use
`references/sop-plan-guidance.md` for requested planning and `business-delivery-workflow.md` for
cross-domain decisions when needed. Neither imposes a universal requirements→ontology→plan pipeline.

Follow real dependencies. Independent artifacts can be prepared or saved together within tool
limits; there is no universal API/form/list/menu order and no extra batch authorization ceremony.
A failed dependency blocks its consumers, not independent authorized work.

## Live context and saving

Use tools for missing facts: `context_get` for application/module context, `file_search` for unknown
targets and `file_read` for a known target. Read only relevant requirements/dependencies; enumerate
all pages when complete scope discovery is actually required. Reuse current context instead of
calling the same index for each artifact. Keep module ownership separate from folder location.

Preserve storage identity and schema-defined semantic IDs; see `references/artifact-identity.md`
when allocation or cross-file identity is unclear. Use metadata `propertyName` and actual keys in
business artifacts, physical names in DB metadata/SQL. Do not write read-only display properties.

Ordinary embedded Write/Edit already synchronizes drafts. Check its actual result; a saved version
needs no extra artifact transaction. External artifact proposals use stage/commit through their
advertised transport. Validation and diff are useful diagnostics, not mandatory calls before every
save. Use `references/live-mcp-progressive-workflow.md` for transport or recovery details when
needed. Reuse observed native receipts; obtain independent native readback when requested or needed
to establish identity/content, not as a repeated per-file ritual.

A new typed plan uses `mcp__locode_plan_host__create_plan`; ordinary Markdown defaults to a requirement
document. Existing plans/notes retain their type and use ordinary document edits. Read the current
workspace file when Edit's read/CAS guard requires it. Unknown writes retain their original target,
operation and generation; recover that outcome rather than allocating another ID or replaying it.

Use the owning tool's preview/confirm contract for release or DDL within the authorized scope.
A protocol confirmation field does not require another user question when the user already
approved the operation. A draft is not a published release or a successful business execution.

For requested Git checkpoints or file versions, distinguish a saved draft from a Git commit and an
application Git release. Use the advertised project/file version tools; file restoration stages a
selected version and still needs `artifact_commit` to save it. Read the version section in
`references/live-mcp-progressive-workflow.md` for the relevant sequence and outcome recovery.

## Useful references

- Identity, allocation and cross-file targets: `references/artifact-identity.md`.
- Business/module and DB/design-document choices: `references/business-delivery-workflow.md`.
- Built-in boundaries and dependencies: `references/file-relationships.md`.
- Naming detail when useful: `references/naming.md`.
- Requested planning: `references/sop-plan-guidance.md`; `assets/plan-template.md` is optional.
- Long-task handoff/recovery: `references/durable-task-workflow.md`.
- Dictionary writes: `references/dictionary-writes.md` and the actual dictionary tool schemas.
- Multi-domain acceptance: `references/cross-domain-acceptance.md`.

Report the requested result and checks actually performed. Tool success, completed todos and
zero structural issues do not prove business acceptance. Preserve explicit verification obligations
and unknown/failed results, but do not invent a mandatory report, progress file or machine checklist
for an explanation or small edit. Continue the complete authorized task without per-file pauses.
