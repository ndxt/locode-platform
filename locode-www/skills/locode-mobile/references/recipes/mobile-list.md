# Mobile List Recipe

Use this for mobile list pages and PC Table conversions.

## Structure

- `NavBar`: page title, back, and primary page action.
- Fixed or sticky header zone: keep `NavBar` and the search/filter entry outside the scrollable list.
- `SearchBar`: keyword search only when search is frequent; otherwise expose search/filter through a
  compact button, `Popup`, or `Dropdown`.
- `Dropdown`/`Popup`/`Selector`: filters, status switches, sort options. Advanced filters are hidden
  by default and include reset/apply actions.
- `PullToRefresh`: wraps the scrolling list when refresh is expected.
- `List` with `List.Item` or repeated `Card`: records.
- `SwipeAction`: secondary or destructive per-record actions.
- `InfiniteScroll`: load more data at the bottom.
- `Empty`/`ErrorBlock`/`Skeleton`: empty, error, and loading states.
- `SafeArea`: add bottom safe-area only when the page has a fixed bottom action bar.

## Repeated Record Schema

Use static PageSchema plus `loop` for every repeated record. The list container keeps literal
`children`; the repeated child owns `loop`.

```json
{
  "id": "record-swipe",
  "component": "SwipeAction",
  "loop": {
    "data": "{{ state.listData }}",
    "itemKey": "record",
    "indexKey": "index",
    "key": "{{ record.userCode || index }}"
  },
  "props": {
    "rightActions": "{{ [{ key: 'edit', text: '编辑', color: 'primary' }, { key: 'delete', text: '删除', color: 'danger' }] }}"
  },
  "events": {
    "onAction": [
      {
        "type": "callMethod",
        "name": "handleSwipeAction",
        "params": {
          "actionKey": "{{ event.action.key }}",
          "record": "{{ record }}"
        }
      }
    ]
  },
  "children": [
    {
      "id": "record-card",
      "component": "Card",
      "children": [
        {
          "id": "record-title",
          "component": "Ellipsis",
          "props": {
            "content": "{{ record.userName }}",
            "rows": 1
          }
        }
      ]
    }
  ]
}
```

Never generate `children: "{{ state.listData.map(...) }}"` that returns `{ component, props, events,
children }` objects. That bypasses normal schema compilation and can lose nested events, loop/if
handling, ids, editor selection, and `Model` behavior. `event` is valid in `events.onAction` params,
not in render-time props or children.

## Record Layout

- Prefer a compact item anatomy: primary text, one secondary line, status `Tag`/`Badge`, and at most
  one visible primary action.
- Use `SwipeAction` for secondary and destructive operations such as edit, enable/disable, delete, or
  more. If there are three or more contextual operations, open an `ActionSheet` instead of showing
  all actions in the card.
- Keep card/list item padding tight enough for repeated records. Avoid desktop-like horizontal
  dividers and operation columns when a record only has two or three visible fields.
- Put rarely used table columns into a detail page, `Popup`, or `Collapse`; do not copy every PC
  table column into the mobile record summary.
- Management lists should support tap-to-detail on the record body. Keep row actions separate from
  the body tap target so accidental destructive clicks are unlikely.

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
- Repeated rows use node-level `loop`; children expressions may show text but must not create
  component trees.
- Use `state.hasMore` for `InfiniteScroll.props.hasMore`.
- Keep per-record primary information visible; hide secondary metadata behind detail or collapse.
- Avoid desktop table columns. Mobile records are vertical summaries, not compressed tables.
- Use the page skeleton from `golden-list.md`: fixed header/search entry + one scrollable list area.
- If `InfiniteScroll` is used with `PullToRefresh`, make `loadMore` and refresh methods idempotent:
  both must guard `state.loading`, pass explicit filters/page params to `query`, and clean loading
  state in `onFinally`.
