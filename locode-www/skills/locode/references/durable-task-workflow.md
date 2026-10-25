# Long-task handoff and recovery

Use an ordinary plan or progress note when requested or useful for a long task; neither one nor a
TodoWrite checklist is required before ordinary development, review or testing. The user's task
and decisions define the scope. Creating, reading or editing a plan does not authorize executing it.

## Keep useful state

Retain the goal, relevant source identities/versions, actual targets, dependencies, confirmed
results, unresolved effects and next work. Preserve human edits and the useful format of an
existing document. Do not invent native IDs, scan the whole project or register machine predicates
just to fill a plan. Todos can organize work; their status does not certify business completion.

Read only the inputs and current target needed for the next operation. Reuse current context and
previously observed receipts when their targets and versions still match. Do not reread every
artifact, plan, ledger entry or referenced contract before continuing.

When progress updates are assigned, record concise actual results at useful milestones. A plan's
save failure is a document issue, not a reason to regenerate saved business artifacts or stop
independent work. Update a note once for the useful change, not again to record its own receipt.

## Save through the actual document channel

- New typed plans use `mcp__locode_plan_host__create_plan`. New ordinary Markdown defaults to
  `docType:"requirement"`; an existing document retains its stored type and native ID.
- Before workspace `Edit`, establish the current read/CAS baseline required by that tool. A remote
  `file_read` does not populate the workspace guard. Preserve concurrent human changes.
- Ordinary embedded Write/Edit queues synchronization. Use the actual save result, and native
  readback when requested or needed to settle a content/identity uncertainty. A matching saved note
  needs no additional artifact stage/commit.
- External proposals use the advertised Markdown transport (`source`, not JSON `content`) and its
  stage/commit contract. For other artifacts use their owning Skill and actual tool schema.

See `live-mcp-progressive-workflow.md` for unfamiliar transport/recovery details. Do not require
validate/diff/stage/commit/tree/read in addition to a successful ordinary save merely because work
has several steps. Draft persistence, publication and actual business results are separate facts.

## Recover the affected work

After an interruption, inspect the original assignment and affected target/version/operation.
Respect a user stop and the host's resume behavior; no Skill starts a background worker. Do not
require a fresh full-project scan, recreate a plan or replay completed writes to restore context.

For an uncertain write retain its native ID, original operation/transaction receipt and generation.
Read that original outcome through the owning recovery tool. Unknown, denied or mismatched evidence
is not proof of absence and does not authorize a replacement POST or a new identity. A confirmed
version conflict needs current content and retained intent compared; do not refresh a token merely
to submit stale content. A successful write with a failed refresh needs a read retry, not another
write. Keep cancellation, write scope and same-target CAS protections.

Retain complete paths for references still needed after compaction; omit an irrelevant reference
rather than preserving a shortened or guessed path. If an old source is needed again, resolve it
from the actual document/listing. On ENOENT, use a bounded lookup instead of repeating a guessed
filename. Preserve genuine ambiguity and continue independent work.

Reuse decisions and authorization already given. Honor a user-selected review/confirmation boundary;
do not invent another confirmation for every file or batch. Continue dependency-ready work until
the authorized task is complete, blocked or canceled, subject to actual runtime limits.

## Report actual completion

Claim a deliverable from its real saved result and the requested acceptance evidence. Structural
checks, tool calls, ledger revisions and todo completion alone are not business acceptance. Missing
business checks remain unverified; record the specific gap without forcing checklist registration,
a full report scan or repeated unchanged diagnostics. Use `cross-domain-acceptance.md` when a
multi-domain handoff actually needs that detail. Preserve useful earlier evidence without copying
whole responses into every progress update.
