# @shenbi/im

Shared human messaging client for the editor and application runtime. This package owns
the IM API adapter, STOMP connection, message/read state, chat panel and attachment UI.
It has no editor plugin dependency. Hosts supply authenticated requests, the WebSocket
endpoint, current user/tenant identity, contacts and groups.

The legacy standalone `apps/im` portal (port 5180) has been removed. The supported hosts
are the applications runtime and the editor IM plugin; neither requires that portal.

`ConnectionProvider` lives outside page content and stays mounted when a chat closes.
`mergeMessages` hydrates history without generating unread counts or notifications.
Incoming socket messages are deduplicated before updating unread state. A mounted panel
only marks its conversation read while it is visible and the browser document is visible.
Hosts must unmount or change `resetKey` when the login identity or tenant changes.

IM background connections are temporarily **disabled by default** in both hosts.
Set `VITE_IM_CONNECTION_ENABLED=true` before starting Vite (or building for deployment)
to opt in again. The flag also gates background inbox refreshes and notifications;
it does not delete conversations or change the application's saved IM setting.
Host `enabled={false}` still disables the connection even with this flag on.
Restart the frontend and reload open pages after changing the environment variable.

PowerShell example (from `locode-www`):

```powershell
$env:VITE_IM_CONNECTION_ENABLED = 'true' # Use 'false' to disable again.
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

The editor plugin retains its commands and project developer management. Runtime hosts
should pass `allowGroupManagement={false}` and `autoSelectProjectGroup={false}` to `Panel`.
