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

The legacy standalone `apps/im` portal and its port 5180 entry have been removed.
This host uses `@shenbi/im` and the existing backend IM APIs; stored conversations remain available.
