# Web UI context display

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

Compaction cards use `metadata.outcome`, falling back to legacy `metadata.compacted`.
Records without an explicit outcome remain neutral and do not imply successful compaction.
