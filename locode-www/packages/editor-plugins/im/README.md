# @shenbi/editor-plugin-im

IDE integration for the shared `@shenbi/im` human messaging capability. The plugin contributes
the `组员交流` activity entry and its account-wide unread badge. The IDE host renders
`ChatWindow` from `@shenbi/im/runtime-chat`, the same `IM 即时通讯` window as the application runtime.

Each open from `组员交流` enables Work groups and selects the project's exact group ID.
The IDE passes the target application's tenant and `appSetUp.im.unitAsImGroup` to the shared
window. Contacts, organization units and the Work groups directory use that tenant. Messages
lists the account's conversations across tenants. Both hosts use `useChatNotifications` to
open the conversation selected from a notification.

The editor keeps its connection provider mounted when the window closes. The same provider
feeds the activity badge, window and message notifications. The template application’s contact
action selects the reviewer in Messages in the same window. Project development membership
is maintained in Project Settings.
[Project Settings](../app-settings/README.md)

IM connections are enabled by default for authenticated hosts. Set `VITE_IM_CONNECTION_ENABLED=false`
before starting Vite or building to explicitly disable them; a host can also pass `enabled={false}`.
The shared connection status distinguishes disabled, reconnecting and connected states without
changing that switch or stored conversations. See the
[shared IM README](../../im/README.md) for lifecycle, runtime placement and mobile behavior.
