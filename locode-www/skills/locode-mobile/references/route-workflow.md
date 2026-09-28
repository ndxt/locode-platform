# Mobile CRUD Route Workflow

- Mobile CRUD uses route-first navigation by default. Management lists generate or link to separate
  mobile detail and form pages; list records navigate to detail, `NavBar.right` create navigates to
  the form page, and edit actions navigate to the same form page with the real primary key.

- `Popup` is an exception for filters, short read-only snippets, or one/two-field transient edits.
  Do not put multi-field create/edit forms, keyboard-heavy workflows, or long/shareable details in
  a list-local Popup.

- Route-jump CRUD must use `navigate.to.pageId` or `navigate.to.fileId` with the target mobile page's
  real 12-character id. Detail/edit actions pass the real business primary key in both `to.query` and
  `to.params`; target pages declare and read the same `params.<primaryKey>`. When a detail page
  navigates to edit or calls mutation APIs, use `state.detail.<primaryKey> || params.<primaryKey>`
  so actions still work when the detail API response omits the primary key.

- Mobile mutation success that returns to a previous route must use `navigate` with `back: true` and
  a `result` payload such as `{ changed: true, entity, operation, primaryKey, patch }`. Use plain
  `{ "type": "navigate", "back": true }` only for cancel/back actions that did not change data.

- Cached parent pages handle mutation returns in `lifecycle.onShow`. Read `event.result` or
  `routeResult`; if `event.result.changed` matches the current entity/key, detail pages reload
  detail data and list pages refresh the currently loaded window while preserving filters, pagination
  window, and scroll position.
