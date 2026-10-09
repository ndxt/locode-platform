# @shenbi/im

Shared human messaging capability for the editor and application runtime. This package owns
the IM API adapter, STOMP connection, message/read state, chat workspace, directory,
conversation panel, attachment UI and runtime chat window. It has no editor plugin dependency.
Hosts supply authenticated requests, the WebSocket endpoint and current user/tenant identity.
Shared capability imports come directly from `@shenbi/im`; the editor plugin exposes only
its IDE contribution and project-member adapter. IDE window and directory-management styles
and form/dialog types belong to that plugin rather than this shared runtime package.

`@shenbi/im/workspace` exports `ChatWorkspace` and `ChatDirectory`. Both hosts use the same
five-section rail (history, contacts or project members, group chats, work groups and
organizations) and conversation panel. `ChatWorkspace` receives a controlled directory view,
a directory content slot and `PanelProps`; it performs no project management requests.
`ChatDirectory` receives ordered rows, search/refresh callbacks and optional action slots.
It does not trim history or choose another conversation while loading. Hosts provide directory
data and their permitted actions; target identity includes both conversation type and id.

`@shenbi/im/runtime-chat` exports `Chat`. It owns the runtime chat window, directory loading,
conversation selection, notifications and connection lifecycle. The default framework's
`ApplicationIm` is an adapter for the authenticated request, token, file URL and header slot;
it does not implement a separate chat page. The IDE plugin supplies project-member and group
management adapters to the shared workspace rather than exposing editor commands to runtime users.

The legacy standalone `apps/im` portal (port 5180) has been removed. The supported hosts
are the applications runtime and the editor IM plugin; neither requires that portal.

`ConnectionProvider` lives outside page content and stays mounted when a chat closes.
`mergeMessages` hydrates history without generating unread counts or notifications.
Incoming socket messages are deduplicated before updating unread state. A mounted panel
only marks its conversation read while it is visible and the browser document is visible.
Hosts must unmount or change `resetKey` when the login identity or tenant changes.

IM connections are enabled by default for authenticated hosts with a backend request.
Set `VITE_IM_CONNECTION_ENABLED=false` before starting Vite (or building for deployment)
to explicitly disable connections, background inbox refreshes and notifications.
An absent value or `true` leaves connections enabled. This flag does not delete conversations
or change the application's saved IM setting. Host `enabled={false}` disables the connection
regardless of the deployment flag.
`ConnectionStatus` displays the disabled state when this switch is off. It displays reconnecting
only for an enabled connection that is not connected, and connected only for an active connection.
Restart the frontend and reload open pages after changing the environment variable.

PowerShell example (from `locode-www`):

```powershell
$env:VITE_IM_CONNECTION_ENABLED = 'false' # Omit this override for normal chat operation.
pnpm preview:web -t 4
```

Application settings use `appSetUp.im.enabled`; only boolean `true` enables IM. Applications
use `appSetUp.im.placement` to choose one entry: `right-bottom` (legacy/default),
`left-bottom`, or `header`. `readApplicationImConfig` normalizes missing/invalid placement
to `right-bottom`, including serialized backend settings. Placement does not change
connection identity, account-wide history or the deployment connection switch.

Applications share the account's existing conversations and unread totals. Tenant filtering applies to
the contact/group directory, not to the backend inbox. No per-application message scope
or schema migration is introduced.

`Chat` loads the current-tenant `/sys/user` contacts and the user's joined `W/U/G` groups.
It uses `allowGroupManagement={false}` and `autoSelectProjectGroup={false}` for its panel.
Ordinary runtime users do not invoke IDE project-member or administration commands.
The editor plugin retains project developer management and its existing group permissions.

Desktop runtime entries and windows preserve independent dragging, viewport bounds and
the selected placement. At <=720px the runtime shows a full-screen directory or conversation,
with a back button, safe-area handling and visual-viewport updates for the keyboard.
The shared workspace exposes `im-workspace__left` and `im-workspace__right` for this host-controlled
visibility; navigation does not create a second connection provider. Placement changes preserve
the conversation, while account/tenant changes reset the session and pending requests.
