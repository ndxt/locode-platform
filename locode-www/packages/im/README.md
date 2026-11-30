# @shenbi/im

Shared human messaging for the editor, application runtime, template center and specialty center. This package owns
the IM API adapter, STOMP connection, message/read state, chat workspace, directory,
conversation panel, attachment UI and shared chat window.
Hosts supply authenticated requests, the WebSocket endpoint and the current user. Application hosts
also supply the target application and its tenant.

Web hosts use `ChatWindow` from `@shenbi/im/runtime-chat`. A host opening chat over a
template dialog passes `modal` so keyboard input goes to the chat and the template stays open.
Template contact actions select the named person in Messages and add the conversation when first
opened. Messages shows the account's paginated private and group conversations. The Organizations
directory shows the target application's organization tree and loads direct members when a unit expands.
Selecting someone in the tree opens their chat beside the tree. The first sent message
adds the conversation to Messages, while the explicit New conversation action adds it immediately.
The runtime's `Chat` composes the window and its configurable launcher. The editor opens
the same window from its activity bar. Both use `useChatNotifications` to open an incoming
conversation directly.

The editor enables Work groups with `showWorkGroups` and opens the current project's exact
group ID. The runtime opens existing work group conversations from Messages or notifications.
Its launcher keeps the selected conversation when reopened. Target identity includes the
conversation type and ID.

The native mobile shell uses the same IM APIs and transport as the web hosts.

Native hosts import `@shenbi/im/api`, `@shenbi/im/types`, `@shenbi/im/message-utils` and
`@shenbi/im/stomp-client` without importing the web UI. API translations use the UI-free
`@shenbi/i18n/core` entry. `StompClientOptions.webSocketFactory(token)` injects a native
transport and bypasses SockJS; browser hosts keep their existing SockJS transport.
The mobile shell uses authenticated native handshake headers with `/ws/websocket` and
enables `forceBinaryWSFrames` / `appendMissingNULLonIncoming` for Android frame handling.
These flags default to false for existing web hosts. `removeGroupMember` exposes the existing
member-delete API. The native group picker uses the same atomic group creation API as the
web window. Mobile screens and native file pickers live in `apps/mobile-shell`.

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

The runtime shows its entry when `appSetUp.im.enabled` is boolean `true`.
`appSetUp.im.placement` chooses `right-bottom` (default), `left-bottom` or `header`.
`readApplicationImConfig` reads object or serialized settings. Both hosts read
`appSetUp.im.unitAsImGroup` as a boolean. When enabled, the organization tree presents
a group button for units in which the signed-in user is a direct member. The server
checks the application setting and direct membership before opening or creating a unit group.

Applications share the account's conversations and unread totals. The current application's
tenant scopes contact candidates and organization queries. Work groups always lists projects the
signed-in account belongs to across tenants. The specialty center and the template center's Contact
applicant action show Messages and Work groups. In an application, select a person in the tree or
use New conversation in Messages to start a private chat.
Messages also supports group creation. The private chat header can start an ordinary group with
the other participant already selected when they belong to the current tenant.

The group pane shows notices and members for all group types. Within the current tenant, any
ordinary group member can invite eligible users. Owners and administrators can promote
ordinary members and remove other members, including administrators. The owner can
cancel an administrator role, edit the notice or delete the group. Other members can leave.
Work groups (`W`) and organizations (`U`) use project and organization membership.
[Project Settings](../editor-plugins/app-settings/README.md)

Desktop runtime entries and windows preserve independent dragging, viewport bounds and
the selected placement. At <=720px the runtime shows a full-screen directory or conversation,
with a back button, safe-area handling and visual-viewport updates for the keyboard.
The shared workspace exposes `im-workspace__left` and `im-workspace__right` for this host-controlled
visibility; navigation does not create a second connection provider. Placement changes preserve
the conversation, while account/tenant changes reset the session and pending requests.
