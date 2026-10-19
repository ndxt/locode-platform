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

## Establish the plan before exhaustive discovery

When the developer explicitly requests continuous execution according to a plan, read the named
inputs and a bounded application/file-tree summary, then select or create a
`docType:"plan"` Markdown document at the developer's chosen path. Read
`references/sop-plan-guidance.md` for SOP tailoring and `assets/plan-template.md` when starting a plan.
A project may have an overall plan and optional local plans; retain the selected plan's actual
folder and identity rather than moving every plan to the workspace root.
Record initial scope and unresolved discovery tasks immediately; do not read every existing
artifact before the first checkpoint. Resolve detailed evidence only for the next small batch.

The plan must contain:

- Objective, explicit scope/exclusions, input file IDs/paths and observed revisions or hashes.
- All known target documents, DB tables, APIs, pages and flows; stable identities, dependencies,
  owning stages, and acceptance checks. Unknown native IDs remain unfinished task/acceptance
  obligations. Register confirmed native targets with the original intended checks before their
  verification freezes intent; later append-only registration cannot replace earlier frozen items.
- Per-target status: pending, in progress, completed or blocked; track semantic concerns separately.
- Save/sync result, authoritative remote identity and revision/hash when available, validation and
  readback result, unresolved evidence, and the next executable batch.
- A compact stage history and recovery point. Keep detailed design evidence in linked documents
  when necessary, and synchronize those documents too.

Reconcile discovered targets with the agreed scope, append missing in-scope items, and preserve
existing IDs and successful checkpoints. Never silently shrink the denominator to report success.
An overall plan usually keeps milestones and links; a local plan owns detailed module work. Update
only the relevant plan and its task progress, preserving manual content and stable task/check IDs.

Register the complete supported artifact target set with TodoWrite `batch`, then use `in_progress`
and `verify` updates (at most three at a time) with JSON-pointer acceptance checks. The runtime
assigns completion from tool evidence. A later phase uses its own stable batch ID while preserving
all earlier targets and evidence; adding a phase never removes unfinished work from the denominator.
Checkpoint scope errors require inspecting the preserved record, never resetting it or replacing
unfinished targets with unchecked todos.

A selected execution plan and the browser runtime ledger have separate roles. The full ledger stores tool
operations, stable targets, current batch state, verification and pending plan synchronization in
IndexedDB; the shared plan stores human-readable scope, progress, risks and next steps. Before the
first business batch, discover `mcp__locode_plan_host__bind_plan` and use its `action:"bind"` with
the selected `planDocId`, actual parsed `selectedTaskIds` and the exact native baseline from
`mcp__locode_plan__read`. `action:"status"` inspects the binding/pending sync; `action:"detach"`
removes the binding without deleting the plan. The host must not reconstruct a full batch from
Markdown or mark targets completed just because plan prose says so. Register the complete execution
batch separately with TodoWrite. After recovery, inspect the preserved same-session ledger and
reconcile the latest plan before writing.
Count changed target content, independent readback or new acceptance evidence as progress, not
stage IDs, directory commits or workspace revision increments alone. Do not create/remove unrelated
directories to probe a save channel or force a presumed cache refresh. After two diagnostic attempts
without changed target evidence, checkpoint that blocker with the original identity and uncertain
receipt, then continue an independent declared target or stop with the remaining scope explicit.

For numbered requirements, keep the complete Markdown task/check inventory and bind its real
IDs to host-supported target predicates in the internal ledger; read
`references/cross-domain-acceptance.md`. Register the selected plan's saved workspace path as both
a target and `batch.requirementSource`; use `batch.requirementIds` for the selected scope's actual
acceptance IDs and `batch.requirementAllocations` for real target predicates kept locally. Source
and target `verify` establish evidence independently. Keep unallocated checks unresolved. Do not add JSON blocks
to the plan, guess fields or equate a readable checklist with verified machine coverage.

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
JSON and Markdown source readback; for Markdown use pointer `""` to check the complete source.
Live DB records without a verifier stay in the plan with their complete remote checks. Do not invent
`table:*` pseudo-paths. Legacy unsupported targets remain explicitly blocked/unverified and must not
be discarded; continue independent supported targets and retry verification when the host gains
support. Keep genuine business/access blockers until resolved. A settled registered phase does not
mean the entire agreed task is complete: reconcile the selected plan and register remaining phases.

For one live DB obligation mistakenly represented by an unsaved `.db.json` plus three same-resource
`locode-db://{draft,metadata,physical}/<resource>/pending` plans, use the root-only
`TodoWrite.allocateDatabase` contract in `skill://locode-db/references/validation-rules.md` after
genuine native creation/publication supplies both IDs. Host identity reads and a ledger fingerprint
CAS atomically replace only these pure planning representations with three canonical layer targets.
Same proven real targets can merge while preserving frozen intent and historical evidence. The
workspace aggregate covers all layers, scopes/checks/dependencies remain mandatory, and the audit
records both representations and actual count changes. Source criteria and their denominator stay
unchanged. Conflicting identity/intent/checks, ambiguous references, cycles or source checks still
pointing at old plans reject the operation. Fresh verification remains required; do not create an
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
retain their evidence. Explicit verification of a downstream target rereads its ancestors once;
the final sweep rereads the whole scope. Historical success is retained only as history. After
reviewing the changed contract and implementation, request `verify` again; do not merely repeat
a completion claim. Dependency binding proves revision consistency, not semantic correctness.

## Complete a small batch and continue

Choose 1–3 dependency-ready targets. Read their actual implementations and relevant requirements,
model elements, metadata and dictionaries; modify; validate; save; independently read back and
compare. Finish this cycle before expanding context to another batch. This working-set size does
not change the one-file live commit protocol in `live-mcp-progressive-workflow.md`.

Use the existing environment-specific persistence channel:

| Result                                             | Backend persistence and verification                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selected `plan` document                           | Use `mcp__locode_plan__read` and `mcp__locode_plan__stage` with exact native baselines; review/commit the returned artifact stage and independently read back its complete Markdown. The session binding also synchronizes short progress after real batch persistence. A local ledger alone does not save the platform plan.                             |
| Requirements/design notes and supporting documents | Use the Markdown note channel below, then independently read the backend document's `source`. A local Write/Read pair or IndexedDB record alone is insufficient. If remote document IO is unavailable, retain the local checkpoint and report synchronization as unresolved.                                                                              |
| APIs, pages and flows                              | Follow `artifact_validate` → `artifact_diff` → `artifact_stage` → `artifact_commit`, then verify commit identity/revision, file-tree membership and remote `file_read` content.                                                                                                                                                                           |
| Live table structures                              | Follow `locode-db`: `db_create_draft_table` or `db_save_draft_table_columns`, then refresh the selected table with `db_read_context`. Read complete `draftColumns` when metadata exists; for `columnsSource: "draft"`, read `columns`. Compare names, types, keys, required/default/reference information. Metadata columns cannot prove the saved draft. |

Inspect available tool schemas rather than inventing a generic document commit or DB verifier.

### Selected plan synchronization

For a genuinely new embedded plan, first use `mcp__locode_plan_host__create_plan` with its
project-relative `path`, complete `source` and `expectedAbsent:true`, as described in
`sop-plan-guidance.md`. Wait for confirmed backend saving; if only locally created/pending, retain
the same actual ID and recover synchronization without recreating it. Ordinary Write is not typed
plan creation, and a new plan does not by itself authorize its implementation.

Resolve the actual `planDocId` with `mcp__locode_plan__read` before a new binding or explicit edit.
Its complete `source`, native generation, node/content revisions and `digest` provide the baseline.
For an explicit edit, merge only the intended task/section changes into that source. Submit
`mcp__locode_plan__stage` with `planDocId`, `expectedGeneration`, `expectedNodeRevision`,
`expectedContentRevision`, `expectedDigest` and the merged complete `source`. Stage prepares a
reviewable artifact; it does not save. Review and use the normal artifact commit/readback protocol.
Never treat local prose, a completed stage or an IndexedDB record as proof of backend persistence.

With a selected session binding, the host records actual saved/readback batch evidence locally
before updating the plan's short system progress area. A failed plan save remains pending. Inspect
the binding status and report unsynchronized progress honestly; continue conversation, ledger updates
and independent work. Plan synchronization is advisory and is not a precondition for all tools.
Do not regenerate saved artifacts. Conflicting manual edits require a latest-source merge and a fresh baseline. An unknown
commit reads only its original operation receipt, preserving application/operation/generation.
Retain the original pending request and protect that target and actual dependent operations; unrelated
work may continue. No new POST to replay the original write is authorized merely because its earlier
result is unknown. Plan readback acknowledges
sync; avoid another rewrite solely to record that readback.

### Other Markdown document checkpoint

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
   note as a plan. Existing plans use plan read/stage with their actual native baseline.
   Do not allocate another ID or add a root ID to Markdown text.
3. After synchronization, independently read the complete backend `file_read.source`, compare it
   with the intended checkpoint, and confirm the actual ID/type and current file-tree revision.
   Local Write/Read success alone is insufficient. When the backend source matches, no additional
   `artifact_stage` / `artifact_commit` is required for this synchronized note. The runtime
   Markdown verifier compares workspace and backend source directly. Source readiness does not
   prove business checks passed; explicit target predicates and actual results still establish
   their respective layers.
4. If synchronization or a readback is uncertain, retain the same document and inspect that ID
   before retrying. Respect verification backoff; do not repeat unchanged Write/Edit or commit
   solely to force another revision. Retain unresolved synchronization in the checkpoint.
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

At every stage boundary:

1. Synchronize the stage's generated/changed documents and artifacts, preserving individual
   receipts. A bulk success summary does not establish success for every target.
2. Read each saved result from the backend and compare it against the intended content. Check
   IDs/references and semantic parsed content, including fields/settings that serializers can lose.
3. Update the selected plan with those results, completed targets, concerns and next steps; save the
   updated plan to the backend and read it back before declaring the stage complete.

Before editing a plan, read its complete current source with `mcp__locode_plan__read`; list pagination
never substitutes for reading one complete plan. If editing via workspace `Edit`, establish the
current run's workspace `Read` guard as described above, even when remote tools supplied source. When prior
stage history must be preserved, append the new stage without replacing earlier receipts with
"see above" or a rewritten summary. Keep the new entry short: identities, revisions/digests,
results, unresolved checks and the next batch; do not copy full tool responses into the plan.

This is a recoverable checkpoint, not a cross-resource transaction. If only some writes succeed,
keep their evidence, leave the stage incomplete and continue from the failed checkpoint. A failure
to save the updated plan must not cause successful artifacts to be generated again. Plan readback
is the final acknowledgment; do not repeatedly rewrite the plan merely to record its own receipt.
An ordinary checkpoint records progress without stopping the run. Continue the next executable
batch autonomously; use TodoWrite's explicit stopping checkpoint only for a user-selected boundary,
actual blocking condition or cancellation. Do not stop once per completed file or batch.

## Recover and continue

### Select references, preserve their identity

Context compaction may discard file bodies and file references that are no longer needed; input
files do not have to remain in every later summary. For any reference retained in the current
summary or checkpoint, copy its entire original path and filename exactly, including directory,
spaces, case and extension. Never shorten, paraphrase, translate or truncate it. If the whole
reference does not fit, omit it instead of retaining a partial path. This is conditional fidelity,
not a permanent inventory of every file mentioned in the conversation.

When a discarded reference becomes relevant again, resolve it from the saved plan, original input
or actual file listing. On ENOENT, compare the requested path with that evidence, then use a
bounded directory listing or broader filename search; repeating the same guessed filename is not
recovery. Do not silently substitute a plan summary for a required source document. If multiple
files remain plausible, record the ambiguity and continue independent work.

After compaction, cancellation, refresh or service interruption, load the latest selected plan and
the complete IndexedDB ledger from the same browser session before rediscovering the project.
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
HTTP 402), authentication/access failures and user cancellation require a saved checkpoint and
clear status; do not endlessly retry or claim completion.

For verification backoff, respect both the batch-wide and per-target retry timestamps. A deferred
read is not queued work and an old `checkedAt` is not fresh evidence. `deferredVerification` retains
the count/earliest retry; `nextBatch` omits cooling reads without removing them from the denominator.
Continue dependency-ready work; inspect a particular target when its full checkpoint is needed.
Do not shorten a cooldown by repeatedly calling verify or changing batch IDs.

If executable items remain, continue the next batch without waiting for the user to say “continue”.
A model stop, successful tool call, completed todo or passed structural validator is not task
completion. If the runtime pauses at a turn-limit authorization, preserve the checkpoint and wait
for the user to extend the segment or remove the limit for that run. Continuation reuses existing
results; never replay writes or claim completion merely because the limit was reached. Respect user stops and runtime limits; retain the remaining list if this run cannot
continue. A semantic ambiguity blocks only the dependent decision. For description-only work,
accurately describe the current implementation, record the ambiguity and continue other targets;
do not alter business logic to force consistency.

After a user decision or authoritative evidence resolves a recorded concern, inspect its current
checkpoint and use `updates.resolveConcern` with the exact `previous` concern and a concise
`resolution` citing that decision/evidence. This retains the history, preserves frozen content and
checks, and requires fresh review/`verify`. It does not clear an independent external blocker.
Never overwrite an unresolved concern or use resolution text as implementation acceptance.

## Final evidence

Reconcile planned and delivered counts by artifact type. Check names, types, required flags,
dictionary codes, references, and discovered constraints against saved results. Inspect SQL,
scripts and workflow branches for semantics that structural validation cannot establish.

Use `cross-domain-acceptance.md` for requirement coverage, optional model mappings, version-bound
semantic checks and compact handoff. This applies with or without ontology. Summarize verified
completed items, unresolved checks, decisions requiring a person and the exact recovery point
separately. Claim complete only when agreed deliverables and the plan are durably synchronized
and verified; otherwise retain the remaining scope.
