# Markdown plans and optional SOP guidance

Use for a development framework, roadmap, plan or advice about the next useful step. The ordinary
Markdown document and the developer's instructions describe the work; SOP adds no machine execution gate,
binding, task parser, progress state or Agent mode. Planning alone never authorizes implementation.

## Understand and tailor the work

Reuse known facts before asking. Clarify only missing information that changes the requested work
or its next decision. Tailor the plan to developer intent, project size, industry/context,
familiarity, concrete risk and requirement certainty. Small familiar work may need only a short
checklist; unfamiliar rules can justify a bounded investigation or prototype. Do not prescribe
unrelated artifacts or industry rules. Ontology is optional unless the developer chose it.

Recommend normally 1–3 relevant steps with a reason, intended result and suitable check. The
developer may merge, reorder, defer, skip or disable suggestions. Do not repeat a rejected
suggestion while its conditions are unchanged. Skipping advice does not grant a write/publication
permission or turn an unperformed check into passed acceptance.

Use `assets/plan-template.md` only as an editable starting point. Keep useful goals, boundaries,
work, completion conditions, review decisions, progress, questions and evidence. Sections and
numbering are optional; neither a heading nor a task ID is an execution prerequisite. Detail the
current work and keep later work coarse. Link bulky designs and test results rather than copying
them into the plan. Separate saved draft, structural checks, publication, runtime and business
acceptance in the progress text.

## Offer optional user-confirmation steps

When the planned work includes the following deliverables, ask together which applicable
confirmation steps the developer wants to add. Reuse explicit choices already made; do not ask
about absent work, add all steps by default or treat silence as agreement.

| Planned work                                                      | Optional step to offer                                                                                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Requirement analysis producing or revising a requirement document | Developer checks, edits and confirms the requirement document before dependent design/development                               |
| Table-structure design or change                                  | Developer checks, edits and confirms the saved table design before dependent implementation or physical DDL                     |
| Ontology design                                                   | Developer checks, edits and confirms the model, then publishes it through the existing native ontology review/publication route |

Write selected steps as ordinary work items after their deliverables and before the dependent
work. State what the developer will inspect and which subsequent work waits. Remove declined or
inapplicable suggestions; do not impose a new review requirement on already confirmed unchanged
work. An ontology publication step uses `locode-ontology`'s actual native route; currently the
developer completes review/publication in the ontology editor. Saving a draft is not publication.
Without a selected publication requirement, supported reviewed-draft generation remains available.

For delegated execution, the selected confirmation step is a user-agreed boundary for the current
work: prepare, save and normally verify the actual deliverables before it. Keep later work in the
plan instead of registering the whole plan or a confirmation flag as current ledger targets.
Do not delete existing targets, alter checks or hide uncertain operations to create a boundary.

At that boundary, show the actual file/link and relevant changes in an ordinary response and
finish the current turn, asking the developer to inspect, edit and reply in chat when confirmed.
Do not leave an unanswered question card open while expecting an ordinary chat reply. Planning
choices can still use the existing user-question tool. If changes are requested, apply them within
scope or let the developer edit, read the current result, and present the revised result for
confirmation. A general instruction to execute the plan, permission to use tools or approval of
the plan itself does not approve future deliverables.
Reuse confirmation for unchanged results; no special confirmation phrase is required.

When the developer confirms the shown result (for example, "已确认，请继续"), mark that work item
confirmed in the ordinary Markdown plan and continue the remaining assigned work without asking
again whether to continue. This plan note is sufficient; do not also maintain an approval flag in
the engine or execution ledger. If saving the note fails, report that document issue without
turning it into another confirmation or repeating the completed work.

Use no SOP checkpoint, approval state, plan parser or automatic ledger binding. Declining an optional confirmation step
does not waive existing DDL/publication permissions. Only work that actually depends on the
unconfirmed result waits; do not turn it into a policy for unrelated work.

## Resolve and save an ordinary document

Resolve the developer's named document through the available file tree/search and read its full
current content. Preserve its actual storage ID, path and `docType`. Several plans may coexist in
any business folder. An optional `总体计划：实际文档 ID 或链接` is ordinary context, not a parent
record or a forced default plan. Read linked material only when relevant to the assigned work.

For a genuinely new plan in embedded ShenBi, use `mcp__locode_plan_host__create_plan` with a
project-relative `.md` `path`, complete `source` and `expectedAbsent:true`. This creates
`docType:"plan"` explicitly; ordinary new Markdown Write defaults to requirement. The IDE plan
entry is also available. Do not infer type from the title or silently reclassify another document.
If the path already exists, resolve and read that document rather than overwrite or duplicate it.

Retain the actual returned ID. Only confirmed native saving/readback establishes `saved:true`.
If creation is pending, inspect that same document or original workspace operation; do not create
again. Existing plans use ordinary file reading/editing/saving and native `file_read` readback,
as described in `durable-task-workflow.md`. External MCP clients use the advertised Markdown
artifact transport with explicit `docType:"plan"` for new plans. Creating or saving a plan does
not start implementation.

Before workspace Edit, use a complete Read of the exact path in the current run. Merge only the
intended changes, preserving human edits and the current native baseline. A conflict requires a
fresh read and merge. Unknown writes follow the original receipt; no retry may duplicate an
artifact merely to make the plan look current.

## Put development, review and tests in the plan

Choose only applicable work: requirement clarification, design, development, review, testing and
progress updates. Write who will do it: the developer, ShenBi when explicitly delegated, or an
identified reviewer. No default four-stage approval chain is required. If the developer requires
human review before a particular action, record the scope and wait for the actual decision;
ShenBi can actively prepare the design, review findings or tests within its assigned scope.
An unmentioned stage policy is not itself a blocker for already authorized work. Clarify genuine
ambiguity affecting an operation; reuse confirmed decisions instead of asking again.

Native writes, publication, DDL and permission changes still use their existing authorization.
An AI review does not replace a human decision explicitly required by the developer. Keep actual
review outcomes and unresolved findings in ordinary Markdown; add no approval ledger or workflow.

For planned page work, record PC by platform default
when no surface was requested, explicit mobile-only, or explicit PC and mobile. Do not present the
default as developer confirmation. Follow `business-delivery-workflow.md` and preserve existing
targets on edits. For both requested surfaces, plan independent document IDs, navigation and
acceptance. Existing mobile pages alone do not choose
the surface for new pages.
For DB work, resolve resourceId and design docId independently through locode-db. A plan can state
the intended targets, but a document or open tab is not write permission. Use the existing target
confirmation for actual IDs; multiple unresolved candidates require clarification. A design
document may contain several databases. Keep ER review and DDL authorization within their actual
scope; do not turn them into a gate for unrelated work.

## Execute only when delegated, then continue

The developer may execute the plan themselves, ask ShenBi for advice, or explicitly delegate all
or part of the work. When delegated, read the relevant plan and follow that instruction in the
original session. Continue dependency-ready development, review and tests without asking once per
file or batch. Use `durable-task-workflow.md` for the existing execution and recovery capabilities.
There is no plan binding, mandatory task-ID mapping or automatic plan-progress projection.

Update the ordinary Markdown when progress reporting was assigned: at the agreed milestone, a
meaningful result/change, handoff or delivery. It is a normal document task, not a second save
required after every tool. Read back a claimed saved plan update, but do not repeatedly rewrite it
to record its own receipt. An unavailable plan save is reported locally; it does not undo saved
artifacts or stop independent authorized work.

After interruption, restore the original session and wait for the developer's continue instruction.
Consult the current plan, existing execution records and affected native targets as needed for the
next task; do not scan every plan, ledger entry or application artifact before continuing. Preserve
unknown operations and verify their original receipts before dependent writes. Closing the page
ends client execution; no background worker is needed.
