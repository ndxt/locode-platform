# Golden Mobile List Pattern

Use this as the default pattern for PC Table/list conversions and new mobile management lists.

## Page Skeleton

- Root `Container`: full viewport flex column, phone width, background `#f5f5f5`, no horizontal
  overflow, and no page-level vertical scroll. Use `height: "100dvh"` or `height: "100vh"` plus
  `overflow: "hidden"`; do not rely on `height: "100%"` alone.
- Fixed header zone: place `SafeArea(position="top")` (id `*-safe-top`) and a single `NavBar` (or
  `*-header` row `Container`) as the first direct children of the root `Container`, followed by any
  compact search/filter trigger row. Keep them outside the scrollable list so title, back, create,
  search, and filter entry remain reachable after scrolling. In standalone H5 the header renders
  normally; inside `mobile-shell`, the runtime automatically strips the leading `SafeArea(top)` +
  header node and uses the native navigation bar. Wire back buttons to
  `{ "type": "navigate", "back": true }` instead of forward navigation to a parent `pageId`.
- Safe areas: `SafeArea(position="top")` is a flex-none sibling before the fixed header;
  `SafeArea(position="bottom")` (id `*-safe-bottom`) is required as the last flex-none child after
  the scroll zone (or inside a fixed bottom action bar) so the bottom of the list or sheet card stays
  clear of the Android/iOS home indicator pill. Keep `12px–16px` bottom margin/padding on card sheets
  or action bars above `SafeArea(position="bottom")`. `SafeArea` does not replace the viewport-height
  shell.
- Scroll zone: `PullToRefresh` wraps only the list content; the scroll zone owns vertical scroll with
  `flex: "1 1 auto"`, `minHeight: 0`, and `overflowY: "auto"` or `overflow: "auto"`.
- Bottom: `InfiniteScroll` sits inside the scroll zone after records.

## Progressive List Modes

- Base browsing mode is the default: fixed `NavBar`, one compact search/filter entry if needed,
  one scrollable `List`/`List.Item` record area, and tap-to-detail on the record body.
- Enhanced management mode is opt-in by detected requirements. If the source page has keyword
  search, advanced filters, sorting, batch actions, recycle/archive actions, export, or many page
  commands, add the matching mode instead of making every list complex by default.
- Search mode keeps search controls out of the normal browsing layout. Put a search icon/action in
  `NavBar.right`; opening it shows a top search panel, `Popup`, or other fixed search surface with
  `SearchBar`, cancel, clear/history, and common filter shortcuts.
- More-actions mode keeps page commands compact. Use `Popover` from `NavBar.right` for lightweight
  commands such as multi-select, recycle bin, export, or sort; use `ActionSheet`/`Dialog` for
  complex or destructive flows.
- Selection mode replaces normal navigation semantics. The header becomes `Cancel / selected count /
Select all`; record `List.Item.props.prefix` shows a `Checkbox`; tapping the row toggles selection
  instead of navigating to detail.
- Batch-operation mode uses a fixed bottom action bar plus `SafeArea(position="bottom")` for batch
  delete/enable/disable/export. Destructive batch actions require `confirm` or a state-controlled
  `Dialog`.

## Search And Filters

- Frequent keyword search may use a compact `SearchBar` in the fixed header zone.
- Advanced filters are collapsed by default behind `Popup`, `Dropdown`, or a filter button in
  `NavBar.right`; do not show a PC-like multi-condition form above every list by default.
- When search is not the primary workflow, expose it as a search entry in `NavBar.right` and render
  the actual `SearchBar` only in search mode. Do not permanently stack search, filters, sort, and
  page commands above the list.
- Search history, clear-history, cancel, and quick filter chips belong inside search mode, not in the
  normal browsing header.
- Immediate filters must call `query` with explicit filters and reset `pagination.pageNo` to `1`.
- If filters are in `Popup`, provide visible close, reset, and apply actions.

## Records

- Default record anatomy: primary title, one secondary line, compact status `Tag`/`Badge`, and one
  obvious tap-to-detail behavior with a trailing chevron/disclosure indicator.
- Default record component: use `List` with repeated `List.Item`. If the design needs a card-like
  grouped surface, set `List.props.mode` to `"card"` instead of rendering one standalone `Card` per
  row.
- Repeat records with PageSchema `loop` on the `SwipeAction` that wraps `List.Item`, or directly on
  `List.Item` when there are no swipe actions:
  `loop.data: "{{ state.listData }}"`, `itemKey: "record"`, `indexKey: "index"`, and a stable
  `loop.key`. Do not use `children` expressions that call `state.listData.map(...)` and return
  component objects.
- Use `List.Item.children/title/description/extra/prefix/arrowIcon` for row title, secondary text,
  status, avatar/selection affordance, and disclosure. Use `Ellipsis` only when a field needs
  explicit truncation. Do not generate desktop text components such as `Typography.Text`.
- Reserve standalone `Card` for non-row summary blocks, statistics, result sections, or an explicitly
  requested rich content layout. It is not the default PC Table/list conversion target.
- The record body is the primary navigation target. Bind `Card.onClick`, `List.Item.onClick`, or a
  wrapping `Container.onClick` to `navigate` into the route detail page, and pass the real primary
  key through both `to.query` and `to.params`.
- `NavBar.right` create navigates to the route form page without a primary key. Edit actions from
  `SwipeAction` or `ActionSheet` navigate to the same form page with the real primary key.
- Put edit, enable/disable, delete, and more actions into `SwipeAction` or `ActionSheet`; avoid
  rendering three or more persistent text buttons in every record.
- Destructive actions must use danger styling plus a supported `confirm` action or a
  state-controlled `Dialog` component before `callGateway`.
- If batch operations exist, maintain `selectionMode`, `selectedKeys`, and `allVisibleSelected`
  state. `Select all` means all currently loaded records under the current search/filter window, not
  all backend rows across every page.
- In selection mode, keep `SwipeAction` disabled or inactive unless the user exits selection mode;
  row-level actions and row-detail navigation must not compete with selection toggles.

## Runtime

- `PullToRefresh.props.onRefresh` binds to `"{{ handleRefresh }}"`.
- `InfiniteScroll.props.loadMore` binds to `"{{ loadMore }}"`.
- `callGateway.onSuccess.response` is the unwrapped API `data` payload. Standard list pages write
  rows from `response.objList` and pagination from `response.pageDesc`; do not read
  `response.data.objList` unless the business payload itself has a nested `data`.
- `hasMore` starts as `false` until the first page has loaded. `loadMore` must no-op when
  `!state.initialLoaded`, `!state.hasMore`, `state.loading`, or `state.loadingMore`, then set a
  dedicated load-more guard before requesting the next page.
- Append paths de-duplicate by stable business key before writing `state.listData`. Do not add
  `index` to the loop key as a workaround for duplicate API rows; fix the append data instead.
- `onMount` loads page 1; repeated early `InfiniteScroll` calls must not duplicate or corrupt
  pagination.
- Route-jump targets use `navigate.to.pageId`/`fileId` with actual target page ids. Detail/edit
  actions send the business primary key in both `to.query` and `to.params`; form submit success uses
  the supported `message` action and navigates back with `result.changed`.
- Add `lifecycle.onShow` for cached-route mutation returns. It should inspect `event.result`; when
  the entity matches the list resource and `changed` is true, rerun `query` using the current
  search/filter state and a `pageSize` equal to the loaded window (`state.listData.length` when
  larger than the default page size). Preserve scroll position and do not reset filters unless the
  user explicitly changed search/filter controls.
