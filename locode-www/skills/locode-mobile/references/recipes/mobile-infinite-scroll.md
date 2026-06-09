# Mobile Infinite Scroll Recipe

Use this when a mobile list loads more records in the same page.

## Rules

- Initial query uses `pageNo: 1` and replaces `state.listData`.
- Start `state.hasMore` as `false` until the first query succeeds, or gate `loadMore` with an
  explicit `initialLoaded`/`listReady` flag. Ant Design Mobile may probe `InfiniteScroll` while the
  first page is still under-filled; defaulting `hasMore` to `true` can append page data before the
  initial replace has settled.
- Load-more query uses `state.pagination.pageNo + 1` and appends returned rows only after an
  explicit load-more guard is set.
- Refresh resets `pageNo` to `1`, clears transient errors, replaces data, and recomputes `hasMore`.
- Gateway `onSuccess.response` is already the API `data` payload. For the standard Locode page-list
  shape, use `response.objList` and `response.pageDesc`.
- Compute `hasMore` from backend `pageDesc.totalRows` when available; otherwise use returned row count
  compared with `pageSize`.
- Append must be idempotent. De-duplicate appended rows by a stable business key such as `userCode`,
  `id`, or the PC table row key before writing `state.listData`; do not hide duplicate data by adding
  `index` to the React/render key.
- Keep loading cleanup in `onFinally`.

## Component Wiring

- `PullToRefresh.props.onRefresh` is a function prop. Bind it to a page method expression such as
  `"{{ handleRefresh }}"`; the method must return/resolve a Promise through the runtime and reset
  `refreshing`/`loading` in `onFinally`.
- `InfiniteScroll.props.hasMore` binds `{{ state.hasMore }}`.
- `InfiniteScroll.props.loadMore` is a required function prop. Bind it to a page method expression
  such as `"{{ loadMore }}"`; do not wire it as `events.loadMore`, because the contract has no
  `loadMore` event.
- `loadMore` should no-op when `!state.initialLoaded`, `!state.hasMore`, `state.loading`, or
  `state.loadingMore`; otherwise set `loadingMore: true` before calling the query method with
  explicit `filters`, `pagination: { pageNo: state.pagination.pageNo + 1 }`, and `append: true`.
- `onMount` may load page 1 while `InfiniteScroll` also probes for more records when the viewport is
  under-filled. Keep a dedicated load-more guard and append/replace logic correct so repeated early
  calls do not duplicate `listData` or corrupt pagination.
