# Markdown plans and optional SOP guidance

Use for creating/revising a development plan, recommending a next step, or continuous work on a
selected business module. The file-tree `plan` document is the shared human-readable authority.
Present help and reminders in ShenBi conversation; no separate progress workbench is required.
An application/module framework, roadmap or planning request follows this route even when the
developer also chooses ontology. Retain that choice while tailoring the other steps; planning alone
does not authorize implementation, model confirmation or publication.

## Select a plan and its scope

Resolve the developer's selected plan first, then a valid session binding. Discover other plans
with `mcp__locode_plan__read`; use an explicitly identified overall plan as background when relevant.
Ask only if several candidates leave the working scope genuinely ambiguous. A project can have
an overall plan and optional module/person plans in any business folder. Directory location alone
does not establish parentage: a local plan may use an ordinary `总体计划：实际文档 ID 或文档链接`
line in its body. Resolve that actual reference; no typed parent field or forced single project plan
is required. The overall plan is shared context; a session's selected plan belongs to that session.

Read the complete current Markdown and native identity/version baseline. Keep `docType:"plan"`,
stable storage identity and task IDs through moves, renames, reordering and wording changes. A local
plan references its overall plan by the real document ID; task IDs are unique within that plan.
Read the parent plan's relevant goals/constraints, then details only for the next working batch.
Do not automatically copy every local task into the overall plan or overwrite another person's plan.

For planned page work, record the applicable surface scope and its source: PC by platform default
when no surface was requested, explicit mobile-only, or explicit PC and mobile. Do not present the
default as developer confirmation or ask merely to confirm it. Follow the page-surface selection
rules in `skill://locode/references/business-delivery-workflow.md`: preserve existing targets on
edits, resolve conflicting explicit choices, and plan independent document IDs, navigation and
acceptance for both surfaces when both were requested. Existing mobile pages alone do not choose
the surface for new pages. Reuse the agreed scope when resuming; do not silently convert targets.

For planned database work, retain two independent actual targets: the application-bound resourceId
and the native design docId. Read explicit choices from the session or complete selected plan,
then resolve them through locode-db. One candidate may be selected automatically; multiple
candidates without a clear choice require clarification. Zero databases requires binding; zero
design documents uses the native empty-document stage/commit/readback contract. A document can
include several databases, so do not infer or filter its identity from a resource. Confirmed
choices persist with the original session and are revalidated on continuation. An open tab, stale
ID or default flag cannot silently replace them. Record actual saved identities and evidence in
progress without treating selection or an empty document as table creation, publication or acceptance.

For planned physical table creation or structural changes, explicitly record whether ER design
review is required and the applicable scope. Plan the sequence as native draft identities when
needed → ER design saved/read back → required review of that saved version, or an explicit review
waiver → SQL preview and authorized DDL → independent physical readback. If the selected plan
does not state the review policy, or its policy conflicts with ER instructions, ask the developer
before DDL; never default to a waiver. Retain the decision in the existing plan. A design change
requires applying that policy again; no separate approval ledger or invented review metadata is
needed. See `skill://locode-db/SKILL.md`.

## Create a new plan with its actual type

For a new plan in embedded ShenBi, discover the browser-only `mcp__locode_plan_host__create_plan`.
Pass the project-relative `.md` `path`, complete plain Markdown `source` and `expectedAbsent:true`.
For example, use `path:"docs/请假审批-研发框架.md"`; preserve a developer-selected location. This
root-session capability creates `docType:"plan"` explicitly. Ordinary `Write` creates a requirement
document by default; a plan title, filename or Markdown body cannot change that stored type.

The create tool refuses an existing path, including an existing requirement document. Resolve and
read an existing plan, then use plan read/stage; do not overwrite or silently reclassify another
document. The IDE plan entry is also available; external MCP uses its advertised Markdown artifact
transport with explicit `docType:"plan"`, rather than a browser-only host tool.

Retain the returned `documentId`/path/type. Only `saved:true` establishes that the create tool has
confirmed backend persistence/readback. If `created:true` but synchronization/readback is pending,
keep that same ID and inspect its actual native `file_read` source/type or original workspace Outbox;
do not call create again or allocate another ID. After confirmed saving, use `mcp__locode_plan__read`
on the actual plan ID for its complete source and native baseline. Creating a plan neither binds
its tasks nor starts implementation; follow the developer's requested next action.

## Tailor guidance to the actual work

Use existing context before asking questions. Only missing facts that change scope or the next
decision need clarification. Describe concrete risks and uncertain rules rather than guessing
industry obligations or attaching a generic risk score.

| Factor                | Effect on the plan                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent      | Distinguish exploration, new capability, familiar change, repair and delivery; keep the requested scope.                       |
| Project size          | Small work can use one short plan; larger work uses milestones and optional local plans, detailing only the current iteration. |
| Industry/context      | Reuse known business rules and existing evidence; verify a relevant unknown rather than prescribing every industry practice.   |
| Familiarity           | Reuse confirmed project facts; unfamiliar behavior may justify a scenario walkthrough, small prototype or targeted discovery.  |
| Work risk             | Data migration, permission changes, external writes or broad dependencies add relevant review, rollback and validation work.   |
| Requirement certainty | Uncertain dependent rules go into questions/experiments; continue work whose behavior is sufficiently known.                   |

Recommend only useful steps, normally the current 1–3 decisions. Give the reason, expected outcome
and a suitable check. Respect "help on request", "key-node reminders" and guidance disabled.
Developers may merge, reorder, defer, cancel or skip suggested process steps without a formal
exception. Retain a short decision when it explains remaining work; do not repeat a rejected
suggestion while its conditions are unchanged. Skipping guidance does not turn unexecuted checks
into passed acceptance. Actual writes still follow their scope and publication authorization.

## Agree stages and human checkpoints while tailoring the plan

During plan generation, discuss the applicable stages and transition review policy with the
developer. Reuse explicit answers already given; ask only unresolved choices that affect the
plan. The default stage outline is:

| Stage | Typical scope, when requested/applicable |
| --- | --- |
| Requirements analysis | Requirements, business decisions, scope and acceptance criteria. |
| Design | Ontology modelling when selected, ER/table design and relevant design decisions. |
| Development | Pages, APIs, workflows and their requested navigation/authorization integration. |
| Acceptance | Tests, independent verification, unresolved findings and delivery evidence. |

Treat this as SOP tailoring, not a fixed artifact checklist or a new Agent mode. Small projects
may explicitly choose no additional human confirmation between stages; more complex work normally
requires review and confirmation before each next stage. Project size alone is not permission to
skip a checkpoint. Agree the actual policy during planning and write each applicable transition as
`human confirmation required` or `no additional human confirmation`, together with the results to
review and, when required, the reviewer and confirmation evidence/version.

During execution, finish and verify the current stage's agreed outputs before entering the next.
A required checkpoint waits for the developer's actual confirmation of the current results;
Agent-written completion text is not that confirmation. Missing or conflicting transition policy
requires clarification rather than silent advancement. Reuse an applicable confirmed decision
instead of asking again. Changes to the reviewed scope/results require checking that decision's
coverage. Phase confirmation, ER design review and native write/publication permission have
different purposes; one human review can cover several only when its explicit scope and versions
do so. Retain those decisions in the existing Markdown plan, without adding a process engine,
typed stage schema or separate approval ledger. Unrelated standalone work does not require a plan.

## Plain Markdown contract

Use `assets/plan-template.md` as a starting point, then shorten or extend it. Stable sections help
humans and ShenBi, but missing headings never make an otherwise useful plan invalid. Capture goals,
scope, project understanding, current arrangement, stable task IDs, completion conditions, actual
progress, concrete risk/questions, result references and next work. Keep work status distinct from
saved/static/runtime/acceptance evidence. "Draft saved; static checks passed; runtime not checked"
is a valid progress record. Executable tasks use ordinary `### T01 任务标题` headings inside the
work section, with completion conditions, optional dependencies and progress in ordinary prose.
Give acceptance clauses stable IDs, for example `- 核对：T01-A01 审批人由金额分支正确选择`.
Binding selects the actual parsed IDs from plan read, never inferred titles or guessed IDs. A free
Markdown plan still supports reading/editing; detail its execution tasks/checks before continuous
work requiring those IDs.
Reference bulky tool/test output with identity, time, version/environment
and the observed check; do not paste it into the plan.

For short human progress observations use `## 进度记录`, the template's `## 成果与验证记录`, or
`## Progress log`. This section ends at the next Markdown heading and is excluded from the shared
plan context digest; it never supplies machine evidence. Keep scope changes, constraints and
decisions in their own sections, where changes still require review. Task IDs, completion clauses
and acceptance changes remain protected. An existing conflicted binding still needs a fresh native
read and explicit user-approved rebinding; do not silently accept a changed digest.

Keep the plan ordinary Markdown. Do not introduce `locode-progress` or `task-requirements` JSON
blocks as its format or as prerequisites for continuous work. Machine predicates and operation
receipts belong to the runtime ledger or their owning result service. Task completion remains
grounded in actual results, not the number of checked process steps.

Before an update, reread the current source and protect manual changes. Use `mcp__locode_plan__stage`
with the exact baseline returned by read and the complete `source` after merging only the intended
task/section changes; review and commit the
returned artifact stage. A conflict requires a fresh read and merge, not a blind full replacement.
After commit, independently read back. Existing dirty human edits must be resolved before remote
replacement. Unknown save outcomes are read through the original operation receipt only.

For uninterrupted work and recovery, use `durable-task-workflow.md`: bind the selected plan and
task IDs to the browser session, maintain the complete execution ledger locally, save/read back
artifacts, then sync short Markdown progress. A successful artifact with pending plan sync is not
generated again. Continue while IDE is open; after refresh/interruption recover the same session
when the developer asks to continue. Closing the page ends execution; no background worker is used.

### Keep SOP advisory during execution

Plan formatting, progress synchronization and a failed individual step must not prevent continued
conversation, durable progress recording or independent work. Explain the local issue briefly and
continue what is ready under the user's current instruction. Retain unknown original requests and
protect only their native targets and actual dependencies; never clear a receipt or replay a write
to make a plan look synchronized. User pause and native authorization/save semantics still apply.
