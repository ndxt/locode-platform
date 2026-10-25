# Web UI context display

Tool history restores the runtime's `metadata.isError` and `errorCode`, using the same outcome
classification as live `tool_result` events. Read/retry backoff is shown as deferred, not executed;
a recorded call without a result stays unconfirmed. Failed results never synthesize successful
file-read/change cards from diagnostic metadata. A later permission event cannot replace a final
outcome. These presentation rules do not retry tools or infer execution from message prose.

The Debug drawer labels the recorded diagnostic code separately from the run outcome.
The trace run summary retains an observed error code across events; the host can prefer a
model-request diagnostic. That code can precede a later successful tool or an unrelated
terminal and is not an authoritative stop reason. Read the current run result or the matching
structured engine terminal for the actual stop reason. Retain original diagnostics and the
legitimate run status; this caption neither clears errors nor changes execution or exports.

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

`ChatPanel.headerTrailingActionSlot` places host actions immediately before the Debug button.
The slot accepts host-owned React content without adding host-specific configuration to Web UI.

`ChatPanel.headerActionsContainer` lets a host place these existing actions in its title bar with
a React portal. New session, history, clear history, host actions, and Debug keep their original
handlers and state; without a host container they remain in the chat header. The hosted buttons
use a compact single row. Hover and keyboard-focus tooltips use the same translated labels as
their accessible names; disabled buttons still expose their hover hints. Session history stays
in the chat configuration area and closes on an outside click or Escape. Empty hosted sessions
omit the empty title row, while named sessions keep their title editor.

`ChatSnapshot.modelOptionsStatus` reports the host's catalog loading state. During `loading` or
`error`, the model selector displays that state and disables selection. `ChatPanel.onRetryModelOptions`
adds a retry action for the failed state; the host owns fetching and runtime initialization.
Hosts without an asynchronous catalog can omit the status and use the normal ready selector.

The chat header uses two configuration rows. The first contains engine and model selectors in a
1:2 width ratio followed by the context usage ring. The second contains the subagent switch,
in-progress/completed/error counts, and a labeled High/Medium/Low/Off thinking control. The count button
remains available during runs and opens or closes squad details; the first count includes queued
and waiting children, while interrupted or cancelled children remain terminal history. The counts
align at the bottom; completed and error counts share a font, with errors in red. The tooltip and
details use the same order and labels. Closing
details, including with Escape, never stops a run. The old standalone squad bar is removed;
avatars, summary counts, Stop all, role models, and individual runs now share the details panel,
with a close button in its upper right. Child network retry notices stay available when collapsed.
The subagent switch shares the engine selector's width across panel sizes. Controls stay in their
rows at narrow widths, model labels truncate, and the details body scrolls
between the header and composer. Catalog retry stays beside the model selector.

The composer footer keeps the mode selector, tool icons, and Send/Stop button in one row. Tool
icons and Send/Stop retain their size while the mode selector and shortcut hint yield space.
At very narrow widths, the tools scroll horizontally within their own space without overlapping
the Send/Stop button.
During an active run, the supplemental input button uses only its icon and shares the right-hand
action group with Stop. Its accessible label and tooltip retain queue, pending, and retry meaning.
The shortcut hint hides in narrow composers and remains available in the Send button tooltip;
the Send/Stop button stays at the bottom right.

The mode labels are localized as Auto/Plan; their existing `assistant`/`design` values and
handlers remain unchanged. The three subagent role model selectors share one equal-width row.
Debug event filters use two rows: search/source/level, then event/agent/tool/model. Search takes
half of the first row, while the remaining fields share their row evenly. Controls
shrink within the drawer so long options do not expand it horizontally.

Compaction cards use `metadata.outcome`, falling back to legacy `metadata.compacted`.
Records without an explicit outcome remain neutral and do not imply successful compaction.

Permission resolutions update both the permission card and the matching tool card by tool-use ID.
While execution is pending, the tool shows the authorization scope (once, similar, or all) or denial;
the eventual tool result replaces the execution badge, while the permission card retains the decision.
Older timelines containing a resolved permission beside a waiting tool are reconciled at render time.

Hosts can pass `workspaceRoot` to `ChatPanel`, `ChatPanelView`, or `ChatTimeline` to display
workspace file paths relative to that root in permissions, file operations, tool metadata and task
outputs. Locode supplies its Agent workspace root so `/workspace/docs/example.md` appears as
`docs/example.md`. This is presentation only, including restored history: tool inputs, events,
permission decisions and file-open callbacks retain their original paths. File contents, patches,
model prose and debug event records are not rewritten. A real project directory named `workspace`
is preserved.

### Turn limit permission

`AgentTurnLimit` renders a dedicated continuation card with an additional-turn count (defaults to
the current segment), Reset counter, Unlimited, and Stop. Resolved cards display the selected count
or run-only unlimited grant. These choices use the existing permission event/decision channel with
`updatedInput: {mode:"reset", additionalTurns:N}` or `{mode:"unlimited"}` and never create tool grants.
