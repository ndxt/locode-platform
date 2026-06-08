# Mobile Infinite Scroll Recipe

Use this when a mobile list loads more records in the same page.

## Rules

- Initial query uses `pageNo: 1` and replaces `state.listData`.
- Load-more query uses `state.pagination.pageNo + 1` and appends returned rows.
- Refresh resets `pageNo` to `1`, clears transient errors, replaces data, and recomputes `hasMore`.
- Gateway `onSuccess.response` is already the API `data` payload. For the standard Locode page-list
  shape, use `response.objList` and `response.pageDesc`.
- Compute `hasMore` from backend `pageDesc.totalRows` when available; otherwise use returned row count
  compared with `pageSize`.
- Keep loading cleanup in `onFinally`.

## Component Wiring

- `PullToRefresh.props.onRefresh` is a function prop. Bind it to a page method expression such as
  `"{{ handleRefresh }}"`; the method must return/resolve a Promise through the runtime and reset
  `refreshing`/`loading` in `onFinally`.
- `InfiniteScroll.props.hasMore` binds `{{ state.hasMore }}`.
- `InfiniteScroll.props.loadMore` is a required function prop. Bind it to a page method expression
  such as `"{{ loadMore }}"`; do not wire it as `events.loadMore`, because the contract has no
  `loadMore` event.
- `loadMore` should no-op when `!state.hasMore || state.loading`; otherwise call the query method
  with explicit `filters`, `pagination: { pageNo: state.pagination.pageNo + 1 }`, and
  `append: true`.
- `onMount` may load page 1 while `InfiniteScroll` also probes for more records when the viewport is
  under-filled. Keep the loading guard and append/replace logic correct so repeated early calls do
  not corrupt `listData` or pagination.
