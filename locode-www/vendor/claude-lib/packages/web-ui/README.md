# Web UI context display

Tool history restores the runtime's `metadata.isError` and `errorCode`, using the same outcome
classification as live `tool_result` events. Read/retry backoff is shown as deferred, not executed;
a recorded call without a result stays unconfirmed. Failed results never synthesize successful
file-read/change cards from diagnostic metadata. A later permission event cannot replace a final
outcome. These presentation rules do not retry tools or infer execution from message prose.

`getLatestContextUsage(items, events, sessionId?)` selects the latest main-agent measurement
for the requested session by `measuredAt` (receive time for legacy events). Child-agent
measurements and `/context` snapshots never replace the current reading. Hosts should pass
the active session ID and forward all measurement fields through `ChatContextUsage`.

The timeline pins current context above the conversation and labels `/context` entries as
historical snapshots. Local estimate breakdown and actual provider input are displayed
separately; provider usage is never added to the local estimate.

Hosts can pass `showContextSummary={false}` and `showEventCount={false}` to `ChatPanel`
to hide the pinned summary and ready-state event count. These presentation options default
to true and do not alter measurement, compaction, `/context`, or host error messages.

`ChatPanel.headerActionSlot` places host actions before the session buttons.
`headerTrailingActionSlot` places host actions immediately before the Debug button.
Both slots accept host-owned React content without adding host-specific configuration to Web UI.

Compaction cards use `metadata.outcome`, falling back to legacy `metadata.compacted`.
Records without an explicit outcome remain neutral and do not imply successful compaction.

Permission resolutions update both the permission card and the matching tool card by tool-use ID.
While execution is pending, the tool shows the authorization scope (once, similar, or all) or denial;
the eventual tool result replaces the execution badge, while the permission card retains the decision.
Older timelines containing a resolved permission beside a waiting tool are reconciled at render time.

### Turn limit permission

`AgentTurnLimit` renders a dedicated continuation card with an additional-turn count (defaults to
the current segment), Reset counter, Unlimited, and Stop. Resolved cards display the selected count
or run-only unlimited grant. These choices use the existing permission event/decision channel with
`updatedInput: {mode:"reset", additionalTurns:N}` or `{mode:"unlimited"}` and never create tool grants.
