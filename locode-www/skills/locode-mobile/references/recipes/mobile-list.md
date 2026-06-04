# Mobile List Recipe

Use this for mobile list pages and PC Table conversions.

## Structure

- `NavBar`: page title, back, and primary page action.
- `SearchBar`: keyword search when search is frequent.
- `Dropdown`/`Popup`/`Selector`: filters, status switches, sort options.
- `PullToRefresh`: wraps the scrolling list when refresh is expected.
- `List` with `List.Item` or repeated `Card`: records.
- `SwipeAction`: secondary or destructive per-record actions.
- `InfiniteScroll`: load more data at the bottom.
- `Empty`/`ErrorBlock`/`Skeleton`: empty, error, and loading states.

## State

Use backend pagination shape in state, same as `locode-page`:

```json
{
  "listData": { "type": "array", "default": [] },
  "loading": { "type": "boolean", "default": false },
  "refreshing": { "type": "boolean", "default": false },
  "hasMore": { "type": "boolean", "default": true },
  "filterValues": { "type": "object", "default": {} },
  "pagination": { "type": "object", "default": { "pageNo": 1, "pageSize": 20, "totalRows": 0 } }
}
```

## Rules

- Append results for `InfiniteScroll`; replace results for refresh/search/reset.
- Use `state.hasMore` for `InfiniteScroll.props.hasMore`.
- Keep per-record primary information visible; hide secondary metadata behind detail or collapse.
- Avoid desktop table columns. Mobile records are vertical summaries, not compressed tables.
