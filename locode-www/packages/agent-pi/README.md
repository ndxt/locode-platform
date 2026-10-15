# ShenBi Mini

Browser-safe, lightweight Pi-derived Agent runtime for Locode.

Max and Mini share the durable `AgentSession.enqueueUserInput` / `listUserInputQueue`
contract. A running user supplement is saved before acknowledgment, then joins the
next safe model request in the original root run. `user_input_status: applied` means
added to that actual request, with its run/request IDs; it grants no permission and
does not prove model adoption or business success. Pending entries and their stable
message IDs survive compaction, Stop, failure, checkpoint and reconstruction. Only a
new manual send resumes a stopped run; enqueue never starts another send. Attachment
preparation/save failures retain the caller's draft. See the shared runtime README
for the full queue receipt and two-stage persistence contract.

It reuses Locode's model proxy, VFS, permissions, attachments, LSP, WebFetch,
Skills, and RuntimeTools. External MCP adapters and ordinary multi-agent
orchestration are intentionally unavailable. Locode business tools registered
as browser RuntimeTools remain supported through `ToolSearch`.

The initial tool profile is deliberately small. Specialized tools are activated
for one user turn, with at most eight matches. Context compaction starts at 70%
of the configured input window, and Fork Skills run in isolated internal Pi
sessions linked to their parent.

Pi does not support the per-send policies `maxCompletedModelRequests`, `maxRunMs`,
`stopOnOutputTokenLimit`, or `maxConsecutiveUnchangedToolResults`. A defined value
is rejected with `unsupported_execution_policy` before any model request, Skill
preload, user-message append, or checkpoint reset. Undefined optional values keep
ordinary sends unchanged; an unsupported policy is never silently ignored.

`ToolSearch` is provided by the shared browser-safe core. Pi owns its tool selection
and activation lifetime; the core factory only ranks the supplied candidates and
reports selected names. Exact `names`, or exact registered identifiers in a query,
select only those tools; known visible tools are reported as already available.
Broad queries rank inactive candidates without filling an exact selection with
unrelated matches. Candidates obey the same per-task access and workspace policy
as execution. Discovery never replaces execution permissions.

Repeated `ReadSkillResource` calls always invoke the resource provider, including
after a previous failure or content update. The per-role limit counts distinct
resources; repeated calls still count as reads and remain subject to the existing
turn/stall limits. There is no execution-skipping deduplication switch or resource
cache-hit metric. Inline Skill calls, slash invocations and preloads share the
core retained-instruction identity (name, version, source, loaded path and args).
Repeated calls still load the provider and apply the current context patch; only
identical retained instructions are omitted. Compaction summaries never count as
full instructions, and fork Skills always execute in isolated children. Complete
string references use the shared request-only resource projection: repeated bodies
refer to an earlier full tool result in the same request. Stored results remain
intact, so compaction can promote a retained copy to the full source. Clipped text,
errors, objects, URI mismatches and incomplete tool groups cannot provide that proof.

Context estimates use the same provider-visible projection and source attribution as
the shared runtime. Pi preserves the configured adapter's projection and optional
token counter; local fallback is labeled explicitly. Tool arguments, replayed reasoning
and images are included, while UI metadata and stored duplicate bodies are excluded.
Inline Skill entries and successful exact Skill reference reads have separate source
buckets. Compacted summaries count as history, and automatic compaction remeasures
the outgoing request before emitting its request-linked context event. Source buckets
partition message/tool-result estimates; they are not additional tokens or billed usage.

Batch work uses the shared durable ledger independently of transcript compaction.
Register the complete scope with `TodoWrite.batch`, then request `verify` after
writing each small group. Host verifiers reread actual saved content; todo ticks do
not establish completion. Resumed runs restore the ledger before more mutations,
and uncertain save responses are reread without automatically replaying writes.
Premature answers continue while work remains; repeated stops without progress
retain an unfinished checkpoint. Unsupported verification and explicit blockers
stay visible, and structural checks do not prove full business acceptance.

For an agreed bounded run, `TodoWrite.checkpoint:{reason}` stops tool dispatch and returns
`batch_checkpoint`. It retains the full ledger, including unknown writes and unallocated
requirements, without marking the task settled. Remaining tools in the same response are
recorded as not executed. Reconstruction preserves the checkpoint; only a new user send resumes.
Text CHECKPOINT_READY does not replace this operation. Unrestricted work still continues.

`TodoWrite.updates.dependencies` appends registered upstream identities. The shared verifier
binds downstream evidence to their content fingerprints, reopens only affected dependents after
change or unreadable evidence, and rereads ancestors for explicit verification. Cycles and
dangling identities are rejected before replacing state. Dependency waits retain the full
denominator; an upstream decision stops both engines without false completion or repeated stalls.

`batch.requirementSource` binds the authoritative plan inventory through the same host readback.
Its explicit requirement IDs and checks survive compaction and omission, contribute to the shared
completion gate and are paged through `TodoWrite.list kind:requirements`. Unallocated requirements
and unknown targets remain unresolved; requirement changes invalidate only mapped target evidence.
The shared `equalsFrom` checks compare fresh upstream document or native identity fields. Declared
dependencies order the reads; missing values cannot pass and changed native identities reopen
review even with identical content. Only referenced values live within the verification pass.

Both engines expose the root-only `TodoWrite.allocateDatabase` planning correction. Host resource
verifiers confirm real draft/metadata identities and table name, and a full ledger fingerprint CAS
atomically replaces one unsaved `.db.json` plus three same-resource pending layer plans with three
canonical DB layer targets. Compatible existing native targets retain frozen intent and history;
checks, scopes, dependencies and source obligations remain mandatory and fully audited. Conflicting
or ambiguous mappings reject the whole operation. This creates no business resource and assigns no
completion; affected layers require ordinary fresh verification. See the active `locode-db`
validation-rules contract for input and rejection conditions.

See [UPSTREAM.md](./UPSTREAM.md) for the pinned Pi source provenance and local
adaptation boundary.
