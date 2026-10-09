# @shenbi/editor-plugin-im

IDE integration for the shared `@shenbi/im` human messaging capability. The plugin contributes
the project communication activity entry and adapts project-member management commands.
It does not own another message transport or conversation renderer.

`MembersModal` uses `ChatWorkspace` and `ChatDirectory` from `@shenbi/im/workspace` for the
common navigation rail, history directory and conversation panel. Its directory data comes from
the current project members and the user's joined groups. Project-member additions/removals,
group administration forms and their permission checks remain IDE adapters around this workspace.
The `members` rail label is supplied by this host; the runtime labels the same section as contacts.

Hosts import `Panel`, API, STOMP, connection and shared types directly from `@shenbi/im`.
This plugin exports only its IDE integration: `createImPlugin`, `MembersModal`, their props,
and `MEMBER_COMMAND_IDS`. It contains no forwarding modules for the shared capability.
Its project-member form/dialog types and floating-window/directory styles stay in this package;
the shared IM package contains no IDE window types or styles. The surrounding
editor keeps its connection provider mounted when the communication window closes, and the
panel only marks an active conversation read while visible. The host owns authenticated requests,
current identity and the floating window; the shared package owns message/read state,
attachments, conversation rendering and connection status.

The applications default framework calls `@shenbi/im/runtime-chat` instead of this plugin's
`MembersModal`. Runtime contacts remain current-tenant users, and runtime groups remain the
user's joined groups. It does not invoke project-member or administration commands, enables no
group-management controls and does not automatically select a project group. Both hosts retain
account-wide history and unread totals.

IM connections are enabled by default for authenticated hosts. Set `VITE_IM_CONNECTION_ENABLED=false`
before starting Vite or building to explicitly disable them; a host can also pass `enabled={false}`.
The shared connection status distinguishes disabled, reconnecting and connected states without
changing that switch or stored conversations. See the
[shared IM README](../../im/README.md) for lifecycle, runtime placement and mobile behavior.
