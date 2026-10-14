# Markdown plans and optional SOP guidance

Use for creating/revising a development plan, recommending a next step, or continuous work on a
selected business module. The file-tree `plan` document is the shared human-readable authority.
Present help and reminders in ShenBi conversation; no separate progress workbench is required.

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
