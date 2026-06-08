# Runtime Context Recipe

Use this when writing expressions inside mobile props, events, methods, dialogs, watchers, or gateway
callbacks. This intentionally matches `locode-page`.

## Component Event Context

- Single-argument events expose that value as `event`.
- Multi-argument events expose an array as `event`.
- Common mobile value events such as `onChange`, `onSearch`, `onConfirm`, and `onSelect` read from
  `event` unless the component contract says otherwise.
- `event` exists only while an event ActionChain is executing. Do not read `event.*` from render-time
  `props`, `children`, `if`, `show`, `loop.data`, or `loop.key` expressions. Read event values in
  `events.*[].params`, then pass them into page methods as `params.*`.

## Method And Gateway Context

- `callMethod.params` are merged into method context and read as `params.<name>`.
- `callGateway.onSuccess` can read `response`.
- `callGateway.onError` can read `error`.
- `callGateway.onFinally` runs after success or error.

## Dialog Context

Inside top-level `dialogs`, runtime injects:

- `dialogPayload`: payload passed by `modal` or `drawer` actions.
- `dialogId`: the current dialog node id.

## Watcher Context

Watcher handlers can read:

- `watch.newValue`
- `watch.oldValue`
- `watchPath`
- `watchId`
