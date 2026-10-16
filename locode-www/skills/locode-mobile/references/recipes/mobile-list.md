# Mobile List Recipe

Use this for mobile list pages and PC Table conversions.

## Structure

- `SafeArea(position="top")` + `NavBar` (or `*-header` row): placed as the first direct children of
  the root shell for page title, `{ "type": "navigate", "back": true }`, and primary page action.
  Standalone H5 shows this header; `mobile-shell` automatically strips it and uses the native
  navigation bar.
- Root shell: full viewport flex column with `height: "100dvh"` or `height: "100vh"`,
  `overflow: "hidden"`, `display: "flex"`, and `flexDirection: "column"`. Do not rely on
  `height: "100%"` alone.
- Fixed or sticky header zone: keep `NavBar` and the search/filter entry outside the scrollable list.
- `SafeArea`: place `SafeArea(position="top")` (id `*-safe-top`) before the fixed header, and always
  place `SafeArea(position="bottom")` (id `*-safe-bottom`) as the last flex-none child after the
  scroll zone or inside a fixed bottom action bar so list sheets and batch bars have comfortable
  clearance above the system gesture bar. Do not put header controls inside the record scroll because
  SafeArea cannot pin them.
- `SearchBar`: keyword search only when search is frequent; otherwise expose search/filter through a
  compact button, `Popup`, or `Dropdown`.
- Search entry: for non-primary search, put a search icon/button in `NavBar.right` and render the
  actual `SearchBar` only in a search mode panel/surface. The browsing list should not permanently
  reserve vertical space for search history or advanced filter controls.
- More entry: when the page has more than two top-level commands, put secondary commands in a
  `Popover` from `NavBar.right`; reserve `ActionSheet` for heavier command lists or mobile-native
  destructive choices.
- `Dropdown`/`Popup`/`Selector`: filters, status switches, sort options. Advanced filters are hidden
  by default and include reset/apply actions.
- `PullToRefresh`: wraps the scrolling list when refresh is expected.
- Scroll zone: the record area owns vertical scroll with `flex: "1 1 auto"`, `minHeight: 0`, and
  `overflowY: "auto"` or `overflow: "auto"`. Do not let the browser page/body be the scroll
  container.
- `List` with repeated `List.Item`: records. Use `List.props.mode = "card"` for a card-like grouped
  list; do not default to standalone `Card` per row.
- `SwipeAction`: secondary or destructive per-record actions, wrapping the repeated `List.Item`.
- `InfiniteScroll`: load more data at the bottom.
- `Empty`/`ErrorBlock`/`Skeleton`: empty, error, and loading states.
- `SafeArea(position="bottom")`: always include at the bottom of the full-viewport root shell (or
  inside the fixed bottom action bar) and keep `12px–16px` bottom margin on rounded sheet containers
  above it.
- Selection mode: when batch operations exist, switch the header to cancel/selected-count/select-all,
  add `Checkbox` as the row `prefix`, and add a fixed bottom action bar for batch commands.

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
          "actionKey": "{{ event[0].key }}",
          "record": "{{ record }}"
        }
      }
    ]
  },
  "children": [
    {
      "id": "record-item",
      "component": "List.Item",
      "props": {
        "clickable": true,
        "arrowIcon": "{{ !state.selectionMode }}",
        "prefix": {
          "id": "record-checkbox",
          "component": "Checkbox",
          "show": "{{ state.selectionMode }}",
          "props": {
            "checked": "{{ (state.selectedKeys || []).includes(record.userCode) }}"
          },
          "events": {
            "onChange": [
              {
                "type": "callMethod",
                "name": "toggleRecordSelection",
                "params": {
                  "checked": "{{ event }}",
                  "record": "{{ record }}"
                }
              }
            ]
          }
        },
        "description": "{{ '登录名：' + (record.loginName || '-') }}",
        "extra": {
          "id": "record-status",
          "component": "Tag",
          "props": {
            "color": "{{ record.status === 'T' ? 'success' : 'danger' }}",
            "fill": "outline",
            "round": true
          },
          "children": "{{ record.status === 'T' ? '正常' : '禁用' }}"
        }
      },
      "events": {
        "onClick": [
          {
            "type": "callMethod",
            "name": "handleRecordClick",
            "params": {
              "record": "{{ record }}"
            }
          }
        ]
      },
      "children": "{{ record.userName || record.loginName || '-' }}"
    }
  ]
}
```

Never generate `children: "{{ state.listData.map(...) }}"` that returns `{ component, props, events,
children }` objects. That bypasses normal schema compilation and can lose nested events, loop/if
handling, ids, editor selection, and `Model` behavior. `event` is valid in `events.onAction` params,
not in render-time props or children. `SwipeAction.onAction` is a multi-argument mobile event, so
Locode exposes it as an array: `event[0]` is the action object and `event[0].key` is the clicked
action key. Do not use `event.action.key`.

`handleRecordClick` must branch by mode: if `state.selectionMode` is true, call
`toggleRecordSelection`; otherwise navigate to the detail route with the real primary key in both
`to.query` and `to.params`. Do not put a direct `navigate` action on the row when the page supports
selection mode.

## Record Layout

- Prefer a compact `List.Item` anatomy: primary text in `children` or `title`, one secondary line in
  `description`, status `Tag`/`Badge` in `extra`, optional avatar/selection in `prefix`, and at most
  one visible primary action.
- Management records should read as drill-down rows: the whole record body navigates to the detail
  route and shows a trailing chevron/disclosure indicator.
- Use `SwipeAction` for secondary and destructive operations such as edit, enable/disable, delete, or
  more. If there are three or more contextual operations, open an `ActionSheet` instead of showing
  all actions in the card.
- If the page has batch actions, generate explicit selection state and methods:
  `selectionMode`, `selectedKeys`, `allVisibleSelected`, `enterSelectionMode`, `exitSelectionMode`,
  `toggleRecordSelection`, `toggleSelectAllVisible`, and batch action methods.
- In selection mode, `Select all` only selects the currently loaded `state.listData` under the
  current search/filter window. Do not imply cross-page backend-wide selection unless the API
  explicitly supports that workflow.
- In selection mode, record body clicks toggle selection and row `SwipeAction` should be disabled,
  hidden, or no-op. Detail navigation resumes only after exiting selection mode.
- Keep list item padding tight enough for repeated records. Avoid desktop-like horizontal dividers and
  operation columns when a record only has two or three visible fields.
- Put rarely used table columns into a detail page, `Popup`, or `Collapse`; do not copy every PC
  table column into the mobile record summary.
- Management lists should support tap-to-detail on the record body. Keep row actions separate from
  the body tap target so accidental destructive clicks are unlikely.
- Bind detail navigation to the record's primary tap target (`List.Item.onClick`, or a wrapping
  `Container.onClick` only when a custom item shell is unavoidable) instead of relying on a narrow
  nested area.
  Selection controls and nested operation buttons must handle their own events separately so they do
  not become the detail tap target.
- New and edit actions navigate to the route form page. Create sends no primary key; edit sends the
  real primary key through both `to.query` and `to.params`. Do not default these flows to Popup.

## State

Use backend pagination shape in state, same as `locode-page`:

```json
{
  "listData": { "type": "array", "default": [] },
  "loading": { "type": "boolean", "default": false },
  "loadingMore": { "type": "boolean", "default": false },
  "refreshing": { "type": "boolean", "default": false },
  "initialLoaded": { "type": "boolean", "default": false },
  "hasMore": { "type": "boolean", "default": false },
  "selectionMode": { "type": "boolean", "default": false },
  "selectedKeys": { "type": "array", "default": [] },
  "allVisibleSelected": { "type": "boolean", "default": false },
  "filterValues": { "type": "object", "default": {} },
  "pagination": { "type": "object", "default": { "pageNo": 1, "pageSize": 20, "totalRows": 0 } }
}
```

Only include selection state when batch operations are present. Basic lists without batch operations
should stay lightweight.

## Rules

- Append results for `InfiniteScroll`; replace results for refresh/search/reset.
- `InfiniteScroll` pages start with `hasMore: false` and set `initialLoaded: true` after the first
  successful replace query. `loadMore` must check `initialLoaded`, `hasMore`, `loading`, and
  `loadingMore`, then set `loadingMore: true` before requesting the next page.
- Append paths must de-duplicate by the record's stable business key before writing `listData`.
  Duplicate API pages should not become duplicate rendered rows, and loop keys should not add
  `index` merely to hide duplicate business records.
- Repeated rows use node-level `loop`; children expressions may show text but must not create
  component trees.
- Default row rendering uses `List`/`List.Item`. Use `List.mode = "card"` for card-like visual
  grouping. Do not use `Card + Container + Typography.Text` as a generated management-list row.
- Use `state.hasMore` for `InfiniteScroll.props.hasMore`.
- Keep per-record primary information visible; hide secondary metadata behind detail or collapse.
- Avoid desktop table columns. Mobile records are vertical summaries, not compressed tables.
- Use the page skeleton from `golden-list.md`: full viewport root shell, fixed header/search entry,
  and one scrollable list area.
- If a generated page loses the title after scrolling, the root shell is wrong. Replace
  `height: "100%"` with `height: "100dvh"` or `height: "100vh"`, add `overflow: "hidden"`, and keep
  `NavBar` outside the scroll container.
- Keep `SafeArea` as a fixed-shell sibling. It can reserve top/bottom inset space, but it does not
  create the scroll boundary.
- Use route pages for CRUD detail/create/edit by default. `Popup` is reserved for filters, short
  contextual summaries, or one/two-field transient edits.
- Use search and more modes progressively. Do not generate permanent header clutter for search
  history, advanced filters, sort, batch actions, and page commands; keep the browsing header compact
  and reveal those controls through search mode, `Popover`, `Popup`, or `ActionSheet`.
- If top-level commands exceed two visible actions, move secondary actions into `Popover` or
  `ActionSheet`; keep `NavBar.right` readable.
- Batch destructive actions must run `confirm` or show a state-controlled `Dialog` before calling the
  mutation gateway.
- If `InfiniteScroll` is used with `PullToRefresh`, make `loadMore` and refresh methods idempotent:
  both must guard `state.loading`, pass explicit filters/page params to `query`, and clean loading
  state in `onFinally`.
