# ShenBi Mini

Browser-safe, lightweight Pi-derived Agent runtime for Locode.

Max and Mini share the durable `AgentSession.enqueueUserInput` / `listUserInputQueue`
contract. A running user supplement is saved before acknowledgment, then joins the
next safe model request in the original root run. `user_input_status: applied` means
added to that actual request, with its run/request IDs; it grants no permission and
does not prove model adoption or business success. Pending entries and their stable
message IDs survive compaction, Stop, failure, durable snapshot persistence and reconstruction. Only a
new manual send resumes a stopped run; enqueue never starts another send. Attachment
preparation/save failures retain the caller's draft. See the shared runtime README
for the full queue receipt and two-stage persistence contract.

It reuses Locode's model proxy, VFS, permissions, attachments, LSP, WebFetch,
Skills, and RuntimeTools. External MCP adapters are unavailable. General subagents
are supported with the shared coordinator, background completion barrier, depth
and write-scope checks. The editor host disables subagents by default; enabling
them uses the same host policy as Max. Locode business tools registered as browser
RuntimeTools remain supported through `ToolSearch`. The dedicated API writer's
pilot status does not determine general subagent support.

The built-in responsibility roles are `analyze`, `implement`, and `verify`.
Analysis and verification are read-only; implementation requires explicit write
scopes, while native external mutations still follow their own authorization.
All roles can consume permitted Skills and native read tools. Custom agent deny
lists take precedence over allow lists, including after tool activation or Skill
changes. A child completing does not establish business acceptance; verification
reports actual evidence and checks not executed separately.

The initial tool profile is deliberately small. Each ToolSearch selects at most
eight matches by default (configurable); repeated searches can accumulate more
active tools within the same user send. Context compaction starts at 70%
of the configured input window, and Fork Skills run in isolated internal Pi
sessions linked to their parent.

An active tool's well-formed call with invalid schema arguments returns an ordinary
tool error before permissions, writer acquisition or execution. The next model turn
can correct its arguments or choose a different tool. Existing loop protection bounds
repeated failures; malformed or untrusted calls retain their directed recovery boundary.

Pi does not support the per-send policies `maxCompletedModelRequests`, `maxRunMs`,
`stopOnOutputTokenLimit`, or `maxConsecutiveUnchangedToolResults`. A defined value
is rejected with `unsupported_execution_policy` before any model request, Skill
preload or user-message append. Undefined optional values keep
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

For a Locode planning send (`UserInput.metadata.chatMode === 'design'`), an approved
`ExitPlanMode` saves its result and ends normally before any later tool dispatch. Denial
continues planning; ordinary assistant sends can still plan and implement in one run.

Batch work uses the shared durable ledger independently of transcript compaction.
Register the complete scope with `TodoWrite.batch`, then request `verify` after
saving the relevant targets. Host verifiers reread actual saved content; todo ticks do
not establish completion. Resumed runs consult records relevant to the current assignment,
and uncertain save responses are reread without automatically replaying writes.
Premature answers continue while current assigned work remains; repeated stops without progress
report task_stalled while retaining the unfinished durable snapshot. Unsupported verification and explicit blockers
stay visible, and structural checks do not prove full business acceptance.

Ordinary progress recording and internal session persistence do not stop the run. A stored
snapshot is not a model-callable pause command and does not require another user continue. Continue the
complete current assignment without a fixed file/batch quota. Respect explicit user stops, real
permission decisions and runtime limits; preserve unfinished work and uncertain original receipts.
Historical ledger entries are evidence for affected targets, not a gate on unrelated user input.
An unchanged saved snapshot is deduplicated only while that storage's latest successful owner
is the same session and ledger object. Owner switches, failures, overlapping writes and restore
races cannot reuse an older snapshot; real
intent and verification evidence still persist at their original boundaries. Ordinary todos do not
clone the ledger. `updates` accepts at most ten entries per call, without a pause or work quota.
`completionScope` separates current-send counts from optional `ledger` history counts, which include
the current targets. Remaining excludes blocked; unfinished reporting includes blocked. Neither
counting scope proves that a whole Markdown plan is complete.

`TodoWrite.updates.dependencies` appends registered upstream identities. The shared verifier
binds downstream evidence to their content fingerprints, reopens only affected dependents after
change or unreadable evidence, and rereads ancestors for explicit verification. Cycles and
dangling identities are rejected before replacing state. Dependency waits retain the full
denominator; an upstream decision stops both engines without false completion or repeated stalls.

Requirements and plans remain ordinary documents; they are not parsed into machine requirement
rows or allocation tables. Reading a whole Markdown file to preserve manual content does not
automatically register whole-document acceptance; register that target only when the current
assignment requires complete saved-source verification. Actual target checks and dependencies remain available.
The shared `equalsFrom` checks compare fresh upstream document or native identity fields. Declared
dependencies order the reads; missing values cannot pass and changed native identities reopen
review even with identical content. Only referenced values live within the verification pass.

Both engines expose the root-only `TodoWrite.allocateDatabase` planning correction. Host resource
verifiers confirm real draft/metadata identities and table name, and a full ledger fingerprint CAS
atomically replaces one unsaved `.db.json` plus three same-resource pending layer plans with three
canonical DB layer targets. Compatible existing native targets retain frozen intent and history;
checks, scopes and dependencies remain fully audited. Conflicting
or ambiguous mappings reject the whole operation. This creates no business resource and assigns no
completion; affected layers require ordinary fresh verification. See the active `locode-db`
validation-rules contract for input and rejection conditions.

See [UPSTREAM.md](./UPSTREAM.md) for the pinned Pi source provenance and local
adaptation boundary.
