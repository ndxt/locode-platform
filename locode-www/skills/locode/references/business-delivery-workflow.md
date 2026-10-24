# Business development delivery

Use when the requested task spans development stages or builds a Locode business capability.
ShenBi is the application developer's assistant. For a small artifact edit, follow only the
affected domain's route; this reference does not expand it into a full application project.
Agent Bubble uses current-user/current-application business capabilities, not these design tools.

## From evidence to dependent work

1. For new or disputed requirements, use `locode-requirements`. Preserve the confirmed source
   version, relevant clauses, pending decisions and acceptance conditions; numbering is optional. Existing reviewed
   requirements can be consumed directly; reformatting them is not a prerequisite.
2. If the developer chooses ontology, use `locode-ontology` to iteratively review the needed
   objects, relations, actions, states and roles. Retain decisions and source/element mappings.
   An undecided clause blocks dependent generation only. Without ontology, use requirements
   directly; never invent a model or require its approval to proceed.
3. Use `skill://locode/references/sop-plan-guidance.md` to tailor helpful steps to the developer's
   intent, scale, industry, familiarity, concrete risk and requirement certainty. Guidance is
   optional and can be changed; confirmed deliverables and unperformed checks remain explicit.
   Resolve the named plan through ordinary file search/read and read its relevant complete source.
   If a requested new plan is absent, embedded ShenBi uses `mcp__locode_plan_host__create_plan`
   with project-relative `path`, complete `source` and `expectedAbsent:true`; read back the actual
   saved ID/type. Ordinary Write does not create a typed plan, and pending sync must not recreate it.
   An overall plan supplies context; a selected local plan owns the current module's detailed work.
   For explicitly delegated continuous work, follow
   `skill://locode/references/durable-task-workflow.md`: retain the original session and existing
   execution records, then continue dependency-ready development, review and tests while the IDE
   is open. Ordinary progress recording does not stop the run. There is no binding or task-ID
   mapping prerequisite, and historical ledger entries do not control unrelated new work. Use
   `skill://locode/references/cross-domain-acceptance.md` for requirement coverage and current
   evidence. Update progress in ordinary Markdown at the agreed milestones when assigned, using
   normal document save/readback. Failed plan saving does not repeat successful artifact writes
   or prevent independent work. Plan notes refer
   to earlier observations; runtime acceptance still needs current source/target evidence.
4. Resolve the actual owning business module before creating dependent tables, pages, APIs or
   workflows. Reuse a suitable confirmed module; when a new module is in scope, follow
   `skill://locode/references/live-mcp-progressive-workflow.md` for module preview/create/readback.
   A folder is not a module, and an ordinary module is not a visible menu or role grant. Module-
   scoped ontology persistence also requires a real module; conceptual modelling need not wait
   for unrelated implementation decisions.
5. Execute only dependency-ready work with the existing DB/API/Page/Flow Skills. A useful vertical
   slice can reveal missing contracts early; it never replaces the complete requirement denominator.
   Preserve actual module ownership through each domain's current schema and transport.

For workflow business APIs or data integration/governance, use the matching scene in
`skill://locode-api/references/api-authoring-workflow.md` rather than rediscovering an operator
combination. Workflow projection is optional; if needed, distinguish complete reconciliation
from windowed updates. Organization assignment still requires actual module roles, unit/post
codes and appointments. Missing context remains an explicit dependent gap, not a reason to
invent users, system roles or a substitute dictionary.

## Select page surfaces

For each new page, reuse an explicit developer choice from the session, reviewed requirements or
selected plan. Without an explicit surface requirement, default to PC using `.page.json`,
`fileType:"page"` and `surface:"page"`, with `locode-page` and the applicable
`locode-page-theme` rules. Do not ask merely to confirm the PC default. A request for only mobile
pages uses `.mobile.json`, `fileType:"mobile"`, `surface:"mobile"` and `locode-mobile`.
When PC and mobile are both explicitly requested, generate separate documents with independent
document IDs, keep navigation and references bound to the intended surface's actual IDs, and
validate and accept each surface separately. Reuse the agreed API/business contracts where
appropriate; a working PC page does not establish mobile acceptance or vice versa.

Editing an existing target preserves its surface, identity and unrelated behavior unless the
developer explicitly requests a conversion or an additional surface. Repairing an existing mobile
page does not authorize mobile-only output for unrelated new pages. Do not infer mobile scope from
employee/approval use cases, an open mobile tab, sample files or project name.
If explicit sources conflict, clarify the affected output before generation while continuing
independent work. Record an explicit surface decision with its source; label an unrequested PC
choice as the platform default, never as a developer-confirmed requirement. Retain these choices
in the existing plan/handoff and verify the actual saved fileType and PageSchema surface on readback.
This rule does not convert or regenerate existing pages merely because their surface differs
from the default.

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

Use only the changed domains' runtime recipes routed by cross-domain acceptance. Existing
authorization can support direct API probes, manual page checks or structural validation. Verify
the agreed role's navigation, published API access and denied cases where required; record the method and actual
evidence. Structural validation, saved draft, publication/physical structure and user-task completion
remain distinct layers.
Preserve explicitly agreed or registered checks and failed/unknown results; missing evidence stays
unverified. Do not remove obligations, claim acceptance or rerun business writes merely to clear tests.

Update the original plan with actual source/target versions, readbacks and checks. A tool success,
generated document or successful sample does not complete unrelated requirements. Respect existing
test-data/publication authorization and uncertain-write recovery. Retain unresolved layers and
the next actionable batch; do not add a second progress document or drop pending requirements.
