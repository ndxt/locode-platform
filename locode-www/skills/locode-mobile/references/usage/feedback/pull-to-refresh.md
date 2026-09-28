# PullToRefresh — Usage

`onRefresh` is a contract-declared function prop, not an event. Bind it to a Promise-safe page
method expression such as `"{{ handleRefresh }}"`; do not generate `events.onRefresh`.
