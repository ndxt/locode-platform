# Business development delivery

Use when the requested task spans development stages or builds a Locode business capability.
ShenBi is the application developer's assistant. For a small artifact edit, follow only the
affected domain's route; this reference does not expand it into a full application project.
Agent Bubble uses current-user/current-application business capabilities, not these design tools.

## From evidence to dependent work

1. For new or disputed requirements, use `locode-requirements`. Preserve the confirmed source
   version, stable requirement IDs, pending decisions and acceptance clauses. Existing reviewed
   requirements can be consumed directly; reformatting them is not a prerequisite.
2. If the developer chooses ontology, use `locode-ontology` to iteratively review the needed
   objects, relations, actions, states and roles. Retain decisions and source/element mappings.
   An undecided clause blocks dependent generation only. Without ontology, use requirements
   directly; never invent a model or require its approval to proceed.
3. Use `skill://locode/references/durable-task-workflow.md` for the existing plan and ledger and
   `skill://locode/references/cross-domain-acceptance.md` for requirement coverage. Bind dependencies
   and required evidence layers; update the same plan from actual progress. A future SOP can
   supply a selected stage recipe, but does not replace either authoritative source or ledger.
   Discover `mcp__locode_progress__read` to list plan documents and select the actual `planDocId`.
   Use the selected document's native generation, node/content revisions and digest with
   `mcp__locode_progress__stage`; review and save its existing artifact stage. Additive phases,
   targets and checks retain the original denominator. Public planning updates cannot inject
   verification or claim completed; host readback records populate those layers. A persisted
   plan receipt remains a record of its earlier check, not a fresh acceptance run.
   For an initialized plan needing saved/static verification, discover
   `mcp__locode_progress__review` and select 1–3 registered target paths with those exact plan
   baselines. It reads the complete requirement/dependency/reference closure (maximum 100)
   and returns compact native identities, versions, digests and registered checks; inspect
   any needed complete bodies with `file_read`. After reviewing, pass the same target paths,
   plan baselines and exact `reviewedTargets` to `mcp__locode_progress__verify`. The host
   independently reads and validates the complete saved content and returns an artifact stage;
   review and commit it explicitly. Clients cannot supply proof or replacement checks/content.
   This records a checkedAt saved/static observation. Plan commit protects the plan only;
   later publication/runtime acceptance must freshly check source, targets and dependencies.
   Unallocated requirements and unsupported evidence layers remain unresolved.
4. Resolve the actual owning business module before creating dependent tables, pages, APIs or
   workflows. Reuse a suitable confirmed module; when a new module is in scope, follow
   `skill://locode/references/live-mcp-progressive-workflow.md` for module preview/create/readback.
   A folder is not a module, and an ordinary module is not a visible menu or role grant. Module-
   scoped ontology persistence also requires a real module; conceptual modelling need not wait
   for unrelated implementation decisions.
5. Execute only dependency-ready work with the existing DB/API/Page/Flow Skills. A useful vertical
   slice can reveal missing contracts early; it never replaces the complete requirement denominator.
   Preserve actual module ownership through each domain's current schema and transport.

## Select database resource and design document separately

Before table creation/design, use the current application resource and document listings. Keep
`resourceId` (database connection), `docId` (table-design document), and table identities distinct.
Honor an explicit selected resource/document and validate that each belongs to the current scope.
When several usable resources are available and none was selected, present the actual candidates
and ask the developer which database to use. For the chosen resource, independently resolve the
design document; if several documents can own the new table and none was selected, ask which
document to update. Do not silently choose the first resource or a default/last-opened document.

An active file or supplied ID counts as a choice only when it identifies the intended target.
A shared database can appear in several documents. Resolving the resource does not resolve
membership/layout ownership; draft creation is not proof that the table appears in the selected
design document. Use `locode-db` and its actual supported document and native-draft operations.
If membership persistence is unavailable, retain that obligation rather than saving an offline
substitute or reporting it complete. Reuse these choices throughout the dependent batch.

## Navigation and authorization

Complete requested module/menu entries with `locode-menu` after target pages have verified IDs.
For role configuration, record the requested role-to-menu and role-to-API access matrix using
actual existing roles, modules and API identities; include relevant data scope from requirements.
Reuse the developer's current scope authorization. Do not infer role grants from menu creation,
or treat a menu permission as API/data authorization.

Discover dedicated authorization capabilities and use their preview/version/confirm contracts.
`menu_commit` does not change role grants. If an authorization tool or required decision is
unavailable, keep that obligation pending with its concrete blocker and continue independent work;
do not mutate permission storage through another channel to bypass it. Configuration is separate
from rebuilding platform user/role/permission systems.

## Acceptance and progress

Read `skill://locode/references/saved-test-workflow.md` for saved tests and only the changed domains'
runtime recipes routed by cross-domain acceptance. Verify the agreed role's navigation, published
API access and denied cases separately. Structural validation, saved draft, publication/physical
structure and user-task completion remain distinct evidence layers.

Update the original plan with actual source/target versions, readbacks and checks. A tool success,
generated document or successful sample does not complete unrelated requirements. Respect existing
test-data/publication authorization and uncertain-write recovery. Retain unresolved layers and
the next actionable batch; do not add a second progress document or drop pending requirements.
