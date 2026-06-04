# Mobile Infinite Scroll Recipe

Use this when a mobile list loads more records in the same page.

## Rules

- Initial query uses `pageNo: 1` and replaces `state.listData`.
- Load-more query uses `state.pagination.pageNo + 1` and appends returned rows.
- Refresh resets `pageNo` to `1`, clears transient errors, replaces data, and recomputes `hasMore`.
- Compute `hasMore` from backend `pageDesc.totalRows` when available; otherwise use returned row count
  compared with `pageSize`.
- Keep loading cleanup in `onFinally`.

## Component Wiring

- `PullToRefresh.events.onRefresh` calls the refresh method.
- `InfiniteScroll.props.hasMore` binds `{{ state.hasMore }}`.
- `InfiniteScroll.props.loadMore` is represented by `events.loadMore` or the contract-supported
  event key; read the component contract before wiring.
