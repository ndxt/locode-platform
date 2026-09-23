# Application IM

The application shell mounts this host only for authenticated users when the current
application has `appSetUp.im.enabled === true` and a tenant/user identity. It is outside
page/cache content, so ordinary page navigation does not reconnect. Direct `/page`,
embedded and document routes do not mount it. Configuration is refreshed on entry/reload.

Conversations and unread counts are account-wide, shared with the editor IM plugin.
The directory loads current-tenant `/sys/user` contacts and joined `W/U/G` groups.
The runtime provides chat, not project developer management or group administration.
Session requests are aborted and notification state removed on unmount/account/tenant change.

The launcher stays connected while closed. Chat UI is lazy-loaded; desktop uses a floating
window, <=720px uses a full-screen list/conversation view with visual-viewport and safe-area
handling. Notifications are in-page only. The host reserves the lower right launcher slot
so schema AI assistants move up by one slot.

On desktop, the launcher (including its unread badge) and window move independently
with the left mouse button. The window handle is its header, including empty padding;
controls and chat content do not start a window drag. Launcher movement below 4px
remains a click; a completed drag does not toggle the window, and keyboard activation
still works. Both surfaces remain at least 8px inside the viewport and re-constrain
after resizing. Only the moved window intercepts clicks, leaving its old location usable.

Offsets stay in host memory across business-page navigation and close/reopen. Reload,
remount, application/user/tenant changes reset them; this does not add connection
resets. Entering the <=720px full-screen layout clears offsets and disables dragging,
preserving the existing mobile list/back, safe-area and soft-keyboard behavior.
The shared `@shenbi/locode-runtime-components/floating-drag` hook handles pointer
capture, cancellation and bounds; Modal animation completes before measuring the
lazy-mounted window. No page configuration, storage key or backend contract changes.

The legacy standalone `apps/im` portal and its port 5180 entry have been removed.
This host uses `@shenbi/im` and the existing backend IM APIs; stored conversations remain available.
