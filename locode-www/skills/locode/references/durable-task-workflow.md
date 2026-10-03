# Durable task workflow

Use for long, multi-stage or directory-wide generation/review. A small isolated edit does not
require a separate plan. Use existing workspace, todo, artifact and database tools; a skill
alone does not implement automatic resume. In Web mode, read this resource at
`skill://locode/references/durable-task-workflow.md`.

## Establish the plan before exhaustive discovery

After reading the named inputs and a bounded application/file-tree summary, create or update a
Markdown plan in the workspace root (reuse the user's path, otherwise e.g. `/workspace/任务计划.md`).
Record initial scope and unresolved discovery tasks immediately; do not read every existing
artifact before the first checkpoint. Resolve detailed evidence only for the next small batch.

The plan must contain:

- Objective, explicit scope/exclusions, input file IDs/paths and observed revisions or hashes.
- All known target documents, DB tables, APIs, pages and flows; stable identities, dependencies,
  owning stages, and acceptance checks. Unknown identities stay pending until allocated/read.
- Per-target status: pending, in progress, completed or blocked; track semantic concerns separately.
- Save/sync result, authoritative remote identity and revision/hash when available, validation and
  readback result, unresolved evidence, and the next executable batch.
- A compact stage history and recovery point. Keep detailed design evidence in linked documents
  when necessary, and synchronize those documents too.

Reconcile discovered targets with the agreed scope, append missing in-scope items, and preserve
existing IDs and successful checkpoints. Never silently shrink the denominator to report success.
Root plan/supporting documents are an exception to business-folder placement of generated artifacts.

Register the complete supported artifact target set with TodoWrite `batch`, then use `in_progress`
and `verify` updates (at most three at a time) with JSON-pointer acceptance checks. The runtime
assigns completion from tool evidence. A later phase uses its own stable batch ID while preserving
all earlier targets and evidence; adding a phase never removes unfinished work from the denominator.
Checkpoint scope errors require inspecting the preserved record, never resetting it or replacing
unfinished targets with unchecked todos.

A Markdown plan is not a replacement for this runtime ledger. Register it before the first
business batch; after recovery, inspect the preserved ledger and reconcile the plan before writing.
Count changed target content, independent readback or new acceptance evidence as progress, not
stage IDs, directory commits or workspace revision increments alone. Do not create/remove unrelated
directories to probe a save channel or force a presumed cache refresh. After two diagnostic attempts
without changed target evidence, checkpoint that blocker with the original identity and uncertain
receipt, then continue an independent declared target or stop with the remaining scope explicit.

For numbered requirements, bind the authoritative machine denominator before claiming coverage:
read `references/cross-domain-acceptance.md` for the `task-requirements` block contract. Keep
unallocated checks empty; do not guess field names or equate a readable table with machine coverage.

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
mean the entire agreed task is complete: reconcile the root plan and register remaining phases.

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

## Complete a small batch, then checkpoint

Choose 1–3 dependency-ready targets. Read their actual implementations and relevant requirements,
model elements, metadata and dictionaries; modify; validate; save; independently read back and
compare. Finish this cycle before expanding context to another batch. This working-set size does
not change the one-file live commit protocol in `live-mcp-progressive-workflow.md`.

Use the existing environment-specific persistence channel:

| Result                                                   | Backend persistence and verification                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan, requirements/design notes and supporting documents | Use the Markdown artifact checkpoint below, then independently read the backend document's `source`. A local Write/Read pair or IndexedDB record alone is insufficient. If remote document IO is unavailable, retain the local checkpoint and report synchronization as unresolved.                                                                       |
| APIs, pages and flows                                    | Follow `artifact_validate` → `artifact_diff` → `artifact_stage` → `artifact_commit`, then verify commit identity/revision, file-tree membership and remote `file_read` content.                                                                                                                                                                           |
| Live table structures                                    | Follow `locode-db`: `db_create_draft_table` or `db_save_draft_table_columns`, then refresh the selected table with `db_read_context`. Read complete `draftColumns` when metadata exists; for `columnsSource: "draft"`, read `columns`. Compare names, types, keys, required/default/reference information. Metadata columns cannot prove the saved draft. |

Inspect available tool schemas rather than inventing a generic document commit or DB verifier.

### Markdown plan/document checkpoint

1. Use `file_search` / remote `file_read` to resolve the existing document's actual `fileId`, path
   and `docType`. Read its complete current source and preserve that identity/type when resuming.
   Do not duplicate an existing plan or use an earlier allocated ID instead of the saved identity.
2. Before embedded `Edit`, use workspace `Read` with the existing file's exact path in the current
   run, without `offset` or `limit`, and confirm the complete view is not partial or truncated.
   Remote `file_read` supplies backend identity/source evidence; it does not populate the host
   `Edit` read guard. A resumed run must establish that workspace Read again. If the file changed
   since Read, reread it before editing; preserve the guard rather than bypassing it.
   In the embedded editor, Write/Edit queues automatic workspace synchronization. A new Markdown
   file receives a host-allocated UUID32 and defaults to `docType:"requirement"`; being a task plan
   does not change that stored type. Resolve the actual first-save identity before dependent writes.
   Do not allocate another ID, force `docType:"plan"` after Write, or add a root ID to Markdown text.
3. After synchronization, independently read the complete backend `file_read.source`, compare it
   with the intended checkpoint, and confirm the actual ID/type and current file-tree revision.
   Local Write/Read success alone is insufficient. When the backend source matches, no additional
   `artifact_stage` / `artifact_commit` is required for this Markdown checkpoint. The runtime
   Markdown verifier compares workspace and backend source directly. Bind `requirementSource`
   to the saved plan path (also registered as a target), request source `verify`, then inspect the
   requirements ledger and checkpoint. Source readiness does not prove business checks passed.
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
3. Update the root plan with those results, completed targets, concerns and next steps; save the
   updated plan to the backend and read it back before declaring the stage complete.

Before editing a plan, read its complete current source without `offset` or `limit`. In the
embedded editor, establish the current run's workspace `Read` guard as described above, even when
remote `file_read` has already supplied the complete backend source. When prior
stage history must be preserved, append the new stage without replacing earlier receipts with
"see above" or a rewritten summary. Keep the new entry short: identities, revisions/digests,
results, unresolved checks and the next batch; do not copy full tool responses into the plan.

This is a recoverable checkpoint, not a cross-resource transaction. If only some writes succeed,
keep their evidence, leave the stage incomplete and continue from the failed checkpoint. A failure
to save the updated plan must not cause successful artifacts to be generated again. Plan readback
is the final acknowledgment; do not repeatedly rewrite the plan merely to record its own receipt.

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

After compaction, cancellation or service interruption, load the plan and available runtime ledger
before rediscovering the project. Verify application/session identity, input revisions and affected
remote targets. Skip completed items only while their saved content and relevant inputs remain
unchanged. Reopen affected items when inputs or remote contents changed, preserving unrelated work.

If a save result is unknown, read the remote object using its existing stable ID before retrying.
Reconcile an already successful write; do not allocate a new ID, duplicate a table or replay
publication blindly. Retry transient failures with a bounded policy. Quota exhaustion (including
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
