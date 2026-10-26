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

The agent directory and run receipts expose budgets resolved by the shared coordinator:
effective `maxTurns`/`maxRunMs`, defaults, and explicit override fields. `Agent.maxTurns`
overrides the selected role's turn default; it does not change the execution deadline.
The deadline excludes permission waiting and is not a wall-clock promise. Foreground
Agent, background notifications, AgentList and AgentWait use the same bounded result
projection, preserving original status, errors, file activity and blockers when provided.
`filesChanged` does not establish native saving or business acceptance. Omitted detail
fields are named explicitly; AgentWait `result_field` reads original fields as text or
JSON text using the same Unicode code-point offsets as summary paging. An absent field
is reported as not provided, while an explicit empty array remains `[]`. Retrieval is
limited to the existing live-root run; it neither starts another agent nor restores a
previous coordinator after refresh.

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

`TodoWrite` is optional progress recording. Simple todos do not load a batch ledger.
Explicit batch operations can restore, inspect, update or verify retained records; malformed
records fail only that operation. Session startup, tool execution and ordinary completion do
not require registration, check predicates, review status or a ledger terminal state. File
mutations rely on their actual permission, cancellation, scope and atomic CAS contracts.

An explicit `updates` verification request reads host evidence for the selected targets.
Dependency references order those reads; cycles and dangling identities are rejected because
the requested comparison cannot be evaluated. Neither record status nor structural checks
establishes business acceptance. Ordinary writes and save tools do not checkpoint intended
content or automatically launch ledger verification. Existing stored records remain unchanged
until an explicit batch operation updates them.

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
