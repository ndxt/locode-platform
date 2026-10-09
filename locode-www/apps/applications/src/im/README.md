# Application IM

`ApplicationIm.tsx` is the default framework's adapter to `@shenbi/im/runtime-chat`.
It supplies authenticated HTTP requests with a session abort signal, the WebSocket
endpoint/token provider, file URLs, and application/user/tenant identity. It owns no
conversation directory, message UI, notifications or chat stylesheet. The identity
key unmounts the previous shared chat before another account or tenant is shown.

The shared IM module owns the floating entry/window, notifications and tenant directory.
Its `ChatWorkspace` and `ChatDirectory` are also used by the IDE's project-member host:
both use the same five-item navigation rail, conversation rows and `Panel` message UI.
The runtime contact rail is a tenant address book; it never loads IDE project membership,
developer administration or project commands. Group rails list only the current user's
joined `G` chat groups, `W` work groups and `U` organizations, grouped by kind.
`allowGroupManagement` and `autoSelectProjectGroup` remain `false` in the runtime.

The application shell mounts this host only for authenticated users when the current
application has `appSetUp.im.enabled === true` and a tenant/user identity. It is outside
page/cache content, so ordinary page navigation does not reconnect. Direct `/page`,
embedded and document routes do not mount it. Configuration is refreshed on entry/reload.

Conversations and unread counts are account-wide, shared with the editor IM plugin.
The directory loads current-tenant `/sys/user` contacts and joined `W/U/G` groups.
The runtime provides chat, not project developer management or group administration.
Session requests are aborted and notification state removed on unmount/account/tenant change.

The launcher stays connected while closed. The shared chat module is lazy-loaded by the shell; desktop uses a floating
window, <=720px uses a full-screen list/conversation view with visual-viewport and safe-area
handling. Notifications are in-page only.

`appSetUp.im.placement` selects a single entry: `right-bottom` (default), `left-bottom`,
or `header`. The shared config reader handles invalid and serialized settings.
The setting applies to desktop and mobile after re-entering/reloading the application.
Floating entries keep the 24px corner anchor and unread badge; header mode uses a 36px
theme-aware button in `ApplicationHeader`'s generic `actions` slot, before the user menu.
The host passes its slot element to `ApplicationIm.headerContainer`; the shared chat Portal renders
the entry from the existing connection subtree. It never mounts a second provider.

The desktop window opens on the same side as a floating entry. In header mode it opens
8px below the header and 24px from the right, with viewport-constrained height. The
header button is not draggable; the window remains draggable. Closing restores focus
to the current entry. Mobile still opens full-screen and hides the entry while open.
The host reserves the matching bottom AI launcher slot only for floating IM; header
mode releases both slots. Manual dragging does not change other launchers' positions.

On desktop, the launcher (including its unread badge) and window move independently
with the left mouse button. The window handle is its header, including empty padding;
controls and chat content do not start a window drag. Launcher movement below 4px
remains a click; a completed drag does not toggle the window, and keyboard activation
still works. Both surfaces remain at least 8px inside the viewport and re-constrain
after resizing. Only the moved window intercepts clicks, leaving its old location usable.

Offsets stay in host memory across business-page navigation and close/reopen. Reload,
remount, application/user/tenant or placement changes reset them; placement changes
preserve the open conversation and do not reset the connection. Entering the <=720px
full-screen layout clears offsets and disables dragging,
preserving the existing mobile list/back, safe-area and soft-keyboard behavior.
The shared `@shenbi/locode-runtime-components/floating-drag` hook handles pointer
capture, cancellation and bounds; Modal animation completes before measuring the
lazy-mounted window. No local position storage, page-schema fields or backend API changes.
Authenticated IM hosts connect and refresh the account inbox by default. Deployment
configuration can explicitly disable background connection, inbox refresh and notifications
with `VITE_IM_CONNECTION_ENABLED=false`; omitting the flag keeps IM enabled. This switch
does not mount chat in an application whose `appSetUp.im.enabled` is not `true`.
Placement does not change these settings. The window shows that the connection is disabled
when the deployment flag is explicitly off; it shows reconnecting only when enabled and
disconnected. Restart the frontend and reload after changing the deployment setting.

For the real-browser regression, start a dedicated preview test server with IM enabled
(the default) and run `application-im-drag.spec.ts`. The fixture
mounts the actual application layout/IM and intercepts REST and STOMP traffic; it sends
no real messages. The fixture does not change the deployment environment.

The legacy standalone `apps/im` portal and its port 5180 entry have been removed.
This host uses `@shenbi/im` and the existing backend IM APIs; stored conversations remain available.
