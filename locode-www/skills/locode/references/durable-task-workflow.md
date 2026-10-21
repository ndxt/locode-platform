# Durable task workflow

Use for long, multi-stage or directory-wide generation/review. A small isolated edit does not
require a separate plan. Use existing workspace, todo, artifact and database tools; a skill
alone does not implement automatic resume. In Web mode, read this resource at
`skill://locode/references/durable-task-workflow.md`.

Ordinary multi-step development and review remain autonomous within the user's authorized scope;
they do not require a separate typed plan. `docType:"requirement"` is a general Markdown document
type for requirements, design, proposals, planning notes and explanations. `docType:"plan"` marks
a durable execution-plan carrier, not permission to execute it. Creating, reading, attaching,
reviewing or editing a plan never starts implementation. Assistant mode supports explicit plan
creation too; design mode restricts implementation and does not make every planning document an
execution plan. Retain existing document types regardless of chat mode.

## Start with the assigned work

When the developer explicitly requests continuous execution according to a plan, resolve and read
that document and the inputs relevant to the next work. Create a plan only when requested. Read
`references/sop-plan-guidance.md` for SOP tailoring and `assets/plan-template.md` when starting a plan.
A project may have an overall plan and optional local plans; retain the selected plan's actual
folder and identity rather than moving every plan to the workspace root.
Retain the explicit assignment in the original conversation and ordinary plan when applicable.
Do not read every existing artifact, plan or ledger entry before beginning or continuing. Resolve
detailed evidence only for the next work and actual dependencies.

Keep only useful plan information:

- Objective, explicit scope/exclusions, input file IDs/paths and observed revisions or hashes.
- Requested deliverables, known identities, dependencies and completion conditions. Unknown native
  IDs remain unresolved; do not invent targets or scan the entire application to fill the plan.
- Per-target status: pending, in progress, completed or blocked; track semantic concerns separately.
- Save/sync result, authoritative remote identity and revision/hash when available, validation and
  readback result, unresolved evidence, and the next executable batch.
- A compact progress/history entry and next work. Link detailed designs or results when useful.

Reconcile discovered targets with the agreed scope, append missing in-scope items, and preserve
existing IDs and confirmed results. Never silently omit unfinished assigned work to report success.
An overall plan usually keeps milestones and links; a local plan owns detailed module work. Update
only the relevant document when an update is assigned, preserving manual content and useful references.

Use the existing TodoWrite ledger for actual supported artifact work when useful, with
`in_progress` and `verify` updates and checks grounded in the real artifacts. The runtime assigns
verified completion from tool evidence. A plan does not have to become a ledger target or a parsed
task/check inventory. Preserve earlier targets and evidence when continuing registered work;
adding a phase never removes unfinished work from the agreed scope.
For an affected target's scope error, inspect its preserved record rather than resetting it or
replacing it with an unchecked todo. An old ledger does not control unrelated new work.

A plan and the existing runtime records have separate roles. The runtime durably retains actual
tool operations, targets, verification and uncertain receipts. The ordinary plan describes scope,
review/testing tasks, progress, risks and next steps. Continuous work follows the developer's
explicit assignment in the original session, without plan binding or automatic Markdown projection.
Honor user-confirmation steps explicitly selected in the current plan: finish the actual work
before that agreed boundary, show the saved result in an ordinary response and wait for the
developer's chat reply before dependent work. Follow
`references/sop-plan-guidance.md`; continuous-development delegation does not pre-approve those
future results. After confirmation, mark the ordinary plan item confirmed and continue; do not
maintain a second confirmation flag in the engine or ledger or add a stop/checkpoint tool.
The host must not reconstruct a batch or mark targets verified from plan prose. Consult preserved
execution records for the next actual operation after recovery; do not replay completed writes.
Count changed target content, independent readback or new acceptance evidence as progress, not
stage IDs, directory commits or workspace revision increments alone. Do not create/remove unrelated
directories to probe a save channel or force a presumed cache refresh. If repeated diagnostics add
no evidence, record the specific target's issue and original uncertain receipt, then continue
independent authorized work. Stop only for an actual blocking condition, a developer request or
runtime limit; do not turn a diagnostic count into an automatic pause.

For requirement coverage, use ordinary source references, expected results and actual evidence as
described in `references/cross-domain-acceptance.md`. Numbering may help discussion but is not a
machine mapping prerequisite. Keep missing evidence explicit; a readable checklist is not verified
coverage, and the plan need not be a saved-content predicate target.

Runtime context contains a summary, not the full ledger. Use TodoWrite `list` with `kind:"targets"`
or `kind:"scopes"`, `offset` and `limit` to page registered identities; use `nextOffset` and keep the
same filters. Targets can filter by `scopeId` or `status` (including `needs_decision`). Counts always
retain the complete denominator. Before relying on a summarized predicate, decision or diagnostic,
use `inspect:<exact target path>` to read its full checks, frozen intent and evidence. Do not infer
completion from omitted bodies or preview text. List/inspect are separate calls from updates.

Acceptance predicates must come from the actual saved structure and requirements. `checks`
appends constraints; a new batch ID does not reset a target's checks or frozen content. If a
predicate has a wrong pointer, type or literal, first `inspect` that target and read its actual
implementation. When the tool schema supports it, use `updates.reviseChecks` with the exact
`previous` check, its nonempty `replacement` check, and an evidence-based `reason`, then request
`status: "verify"`. This records the correction history and re-runs normal saved-content checks.
Correct only mistaken predicates, preserve unrelated constraints and do not weaken a requirement
to make it pass. `contains` requires a string at the pointer; use field pointers with `equals` for
JSON objects instead of applying text search to the root object. For a content mismatch, read the
existing remote ID and inspect frozen intent before any retry; predicate revision does not reset
that intent or authorize another business write. Report an unavailable correction capability
instead of cycling through new batch IDs or claiming that a successful TodoWrite verified work.

Use actual workspace paths supported by the host verifier. Locode supports API/page/mobile/flow
JSON and Markdown source readback. Only register a whole Markdown document when the current
assignment explicitly requires complete saved-source verification; then use pointer `""`. Reading a
plan, editing a local passage or maintaining progress does not automatically make its entire source
a ledger target or machine requirement denominator. Live DB records without a verifier stay in the
plan with their complete remote checks. Do not invent `table:*` pseudo-paths. Preserve unsupported
targets and genuine business/access blockers, continue independent authorized work, and retry
verification when the host gains support. After a registered phase, continue remaining work in the
current explicit assignment; an old plan or ledger does not automatically add further phases.

For one live DB obligation mistakenly represented by an unsaved `.db.json` plus three same-resource
`locode-db://{draft,metadata,physical}/<resource>/pending` plans, use the root-only
`TodoWrite.allocateDatabase` contract in `skill://locode-db/references/validation-rules.md` after
genuine native creation/publication supplies both IDs. Host identity reads and a ledger fingerprint
CAS atomically replace only these pure planning representations with three canonical layer targets.
Same proven real targets can merge while preserving frozen intent and historical evidence. The
workspace aggregate covers all layers, scopes/checks/dependencies remain mandatory, and the audit
records both representations and actual count changes. Conflicting identity/intent/checks,
ambiguous references or cycles reject the operation. Fresh verification remains required; do not create an
offline file or edit native storage to escape a blocked planning target.

This is a single-table correction, not an allocator for invented per-table URI shapes. Its
`workspaceTarget` must be the existing unsaved aggregate path. Shared pending layers with multiple
aggregate owners are ambiguous and reject; preserve every table's unfinished obligations and read
the DB reference before retrying an invalid allocation input. A later phase preserves old targets,
checks and frozen intent. If no lawful correction applies, keep the old item blocked/concerned and
report native identity/readback evidence plus the ledger limitation; appending real targets does
not repair the old item or authorize resetting the task ledger.

## Bind dependent evidence

Use `updates.dependencies` to append actual registered upstream target paths, including native
database verification URIs when supported. Register both ends first; cycles, unknown identities
and self references are rejected. Omission never removes an existing dependency. Do not use
display names or graph-local IDs as native targets.

Verification records upstream content fingerprints and runs in dependency order. A changed,
unavailable or unresolved upstream reopens its dependent closure for review; unrelated targets
retain their evidence. Check the affected work and actual dependencies; do not add a full-project
scan before every continuation. Historical success is retained only as history. After
reviewing the changed contract and implementation, request `verify` again; do not merely repeat
a completion claim. Dependency binding proves revision consistency, not semantic correctness.

## Develop, verify and continue

Work on dependency-ready targets within the complete current assignment. Read the relevant
implementations, requirements, model elements, metadata and dictionaries; modify; validate; save;
independently read back and compare, then continue. Group related work only when useful; no fixed
batch size creates a stopping boundary. Keep the one-file live commit protocol in
`live-mcp-progressive-workflow.md` for each artifact.

Use the existing environment-specific persistence channel:

| Result                                             | Backend persistence and verification                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan and progress document                         | Use the ordinary Markdown channel below when an update is assigned. Read current source, preserve human edits, save and independently read back a claimed saved update. No automatic execution-ledger projection is required.                                                                                                                             |
| Requirements/design notes and supporting documents | Use the Markdown note channel below, then independently read the backend document's `source`. A local Write/Read pair or IndexedDB record alone is insufficient. If remote document IO is unavailable, retain the local result and report synchronization as unresolved.                                                                                  |
| APIs, pages and flows                              | Follow `artifact_validate` → `artifact_diff` → `artifact_stage` → `artifact_commit`, then verify commit identity/revision, file-tree membership and remote `file_read` content.                                                                                                                                                                           |
| Live table structures                              | Follow `locode-db`: `db_create_draft_table` or `db_save_draft_table_columns`, then refresh the selected table with `db_read_context`. Read complete `draftColumns` when metadata exists; for `columnsSource: "draft"`, read `columns`. Compare names, types, keys, required/default/reference information. Metadata columns cannot prove the saved draft. |

Inspect available tool schemas rather than inventing a generic document commit or DB verifier.

### New plan creation

For a genuinely new embedded plan, first use `mcp__locode_plan_host__create_plan` with its
project-relative `path`, complete `source` and `expectedAbsent:true`, as described in
`sop-plan-guidance.md`. Wait for confirmed backend saving; if only locally created/pending, retain
the same actual ID and recover synchronization without recreating it. Ordinary Write is not typed
plan creation, and a new plan does not by itself authorize its implementation.

### Ordinary Markdown saving

1. Use `file_search` / remote `file_read` to resolve the existing document's actual `fileId`, path
   and `docType`. Read its complete current source and preserve that identity/type when resuming.
   Do not duplicate an existing plan or use an earlier allocated ID instead of the saved identity.
2. Before embedded `Edit`, use workspace `Read` with the existing file's exact path in the current
   run, without `offset` or `limit`, and confirm the complete view is not partial or truncated.
   Remote `file_read` supplies backend identity/source evidence; it does not populate the host
   `Edit` read guard. A resumed run must establish that workspace Read again. If the file changed
   since Read, reread it before editing; preserve the guard rather than bypassing it.
   In the embedded editor, Write/Edit queues automatic workspace synchronization. A new Markdown
   file receives a host-allocated UUID32 and defaults to `docType:"requirement"`. Resolve the actual
   first-save identity before dependent writes. Create new embedded plans through
   `mcp__locode_plan_host__create_plan` or the IDE's plan entry; do not silently relabel an existing
   note as a plan. Existing plans use this same ordinary read/edit/save channel.
   Do not allocate another ID or add a root ID to Markdown text.
3. After synchronization, independently read the complete backend `file_read.source`, compare it
   with the intended source, and confirm the actual ID/type and current file-tree revision.
   Local Write/Read success alone is insufficient. When the backend source matches, no additional
   `artifact_stage` / `artifact_commit` is required for this synchronized note. The runtime
   Markdown verifier compares workspace and backend source directly. Source readiness does not
   prove business checks passed; explicit target predicates and actual results still establish
   their respective layers.
4. If synchronization or a readback is uncertain, retain the same document and inspect that ID
   before retrying. Respect verification backoff; do not repeat unchanged Write/Edit or commit
   solely to force another revision. Retain unresolved synchronization in the progress record.
5. External MCP clients use their advertised `artifacts` transport: `fileType:"md"`, complete
   `source`, stable storage `fileId`, and `path`. Allocate once only for a genuinely new external
   document; new plans may set `docType:"plan"`, and new notes use `requirement`. Existing documents
   retain their stored type. Follow `artifact_validate` → `artifact_diff` → `artifact_stage` →
   `artifact_commit`, then independently compare remote source and record the returned identity,
   receipt/revision and tree membership. Markdown is text, not JSON `content`; external `localFiles`
   does not support Markdown. If an embedded artifact operation is otherwise needed, use only the
   advertised `paths` transport with the actual saved ID and omit `docType` to preserve its type.

### Persistence boundaries

Keep backend draft persistence, metadata readiness and runtime publication as separate states.
Saving a table draft does not execute DDL; saving an API draft does not prove that it can run.
Honor the user's existing authorization for the requested scope, and the existing publication
rules for actual release/DDL. Continue independent branches when a dependency is unavailable.

When the assigned work reaches an agreed review, test, reporting or delivery point:

1. Synchronize the stage's generated/changed documents and artifacts, preserving individual
   receipts. A bulk success summary does not establish success for every target.
2. Read each saved result from the backend and compare it against the intended content. Check
   IDs/references and semantic parsed content, including fields/settings that serializers can lose.
3. If progress updating was assigned, merge those results, concerns and next steps into the ordinary
   plan; save and read it back before claiming that document update is saved. Development/review/test
   outcomes and an unavailable plan save remain distinct; independent authorized work continues.

Before editing a plan, read its complete current source; list pagination
never substitutes for reading one complete file. If editing via workspace `Edit`, establish the
current run's workspace `Read` guard as described above, even when remote tools supplied source. When prior
stage history must be preserved, append the new stage without replacing earlier receipts with
"see above" or a rewritten summary. Keep the new entry short: identities, revisions/digests,
results, unresolved checks and the next batch; do not copy full tool responses into the plan.

These saves are not a cross-resource transaction. If only some writes succeed, retain their
evidence and recover only the unresolved operation. A plan-save failure must not regenerate saved
artifacts. Readback acknowledges the plan update; do not rewrite it to record its own receipt.
Ordinary progress recording and internal session persistence do not stop the run. Continue the
next executable work autonomously, without a per-file/batch pause.

## Recover and continue

### Select references, preserve their identity

Context compaction may discard file bodies and file references that are no longer needed; input
files do not have to remain in every later summary. For any reference retained in the current
summary or progress record, copy its entire original path and filename exactly, including directory,
spaces, case and extension. Never shorten, paraphrase, translate or truncate it. If the whole
reference does not fit, omit it instead of retaining a partial path. This is conditional fidelity,
not a permanent inventory of every file mentioned in the conversation.

When a discarded reference becomes relevant again, resolve it from the saved plan, original input
or actual file listing. On ENOENT, compare the requested path with that evidence, then use a
bounded directory listing or broader filename search; repeating the same guessed filename is not
recovery. Do not silently substitute a plan summary for a required source document. If multiple
files remain plausible, record the ambiguity and continue independent work.

After compaction, cancellation, refresh or service interruption, restore the original session and
consult its existing records, current assignment and relevant plan sections for the next task.
Do not require a full ledger scan, a reread of every plan or fresh discovery of the whole project.
Refresh/interruption requires the developer's "continue" to resume; page closure ends execution
and never starts a background worker. Verify application/tenant/user/session identity, input revisions and affected
remote targets. Skip completed items only while their saved content and relevant inputs remain
unchanged. Reopen affected items when inputs or remote contents changed, preserving unrelated work.

If a stage/commit result is unknown, read only the original operation receipt. Application,
operation/transaction and original generation must match; unknown or denied receipts remain
unfinished and never authorize a replacement POST. Once the receipt proves success, independently
read the existing remote identity and reconcile it. For other uncertain writes, follow the owning
tool's readback/recovery contract; do not allocate a new ID, duplicate a table or replay publication
blindly. Retry known transient failures with a bounded policy. Quota exhaustion (including
HTTP 402), authentication/access failures and user cancellation require retained progress and
clear status; do not endlessly retry or claim completion.

For an uncertain new API or a single existing Markdown plan update, use
`artifact_resolve_uncertain` with the retained stage ID to inspect its original outcome.
Within explicit repair authorization, `confirmResolve:true` asks the existing native resolver
to prove non-commit and fence that original request; it never resends the saved content.
Only an exact native proof closes the stage. A lost resolver response permits receipt reads
only. Missing history, changed targets or denied access stay unresolved; preserve the record,
defer that file's write and continue independent work. Do not clear storage, change IDs or
edit pending flags to bypass the protection.

For verification backoff, respect both the batch-wide and per-target retry timestamps. A deferred
read is not queued work and an old `checkedAt` is not fresh evidence. `deferredVerification` retains
the count/earliest retry; `nextBatch` omits cooling reads without removing them from the denominator.
Continue dependency-ready work; inspect a particular target when its full record is needed.
Do not shorten a cooldown by repeatedly calling verify or changing batch IDs.

If executable items remain, continue the next batch without waiting for the user to say “continue”.
A model stop, successful tool call, completed todo or passed structural validator is not task
completion. If the runtime pauses at a turn-limit authorization, preserve current progress and wait
for the user to extend the segment or remove the limit for that run. Continuation reuses existing
results; never replay writes or claim completion merely because the limit was reached. Respect user stops and runtime limits; retain the remaining list if this run cannot
continue. A semantic ambiguity blocks only the dependent decision. For description-only work,
accurately describe the current implementation, record the ambiguity and continue other targets;
do not alter business logic to force consistency.

After a user decision or authoritative evidence resolves a recorded concern, inspect its current
record and use `updates.resolveConcern` with the exact `previous` concern and a concise
`resolution` citing that decision/evidence. This retains the history, preserves frozen content and
checks, and requires fresh review/`verify`. It does not clear an independent external blocker.
Never overwrite an unresolved concern or use resolution text as implementation acceptance.

## Final evidence

Reconcile planned and delivered counts by artifact type. Check names, types, required flags,
dictionary codes, references, and discovered constraints against saved results. Inspect SQL,
scripts and workflow branches for semantics that structural validation cannot establish.

Use `cross-domain-acceptance.md` for human-readable requirement coverage, optional model references, version-bound
semantic checks and compact handoff. This applies with or without ontology. Summarize verified
completed items, unresolved checks, decisions requiring a person and the exact recovery point
separately. Claim completed deliverables only from their actual checks. If a plan update was part
of the assignment, report its saving separately; missing plan saving does not undo saved artifacts.
Retain remaining work and unverified layers honestly.
