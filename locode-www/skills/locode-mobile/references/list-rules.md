# Mobile List Rules

- Mobile list pages use `List` with repeated `List.Item`, `SwipeAction`, `InfiniteScroll`, and
  `PullToRefresh` by default. Use `List.props.mode = "card"` for card-like row grouping; reserve
  standalone `Card` for non-row summary/result/stat blocks or explicitly requested rich content
  sections. Use `Grid` only for shortcut entrances, not dense tabular data. Convert table operation
  columns into one visible primary action plus `SwipeAction`/`ActionSheet` for secondary or
  destructive actions; do not render three or more persistent text actions in every record row.

- Mobile search should be compact: prefer `SearchBar`, `Dropdown`, `Selector`, `Popup`, `Picker`,
  `Cascader`, or `CalendarPicker` over a wide multi-column search Form.

- Mobile list pages must prevent page-level scrolling. The root shell should be a full viewport flex
  column such as `height: "100dvh"` or `height: "100vh"`, `overflow: "hidden"`, `display: "flex"`,
  `flexDirection: "column"`. Do not rely on root `height: "100%"` alone, because content-mode pages
  can then scroll the whole document and hide the `NavBar`.

- Put `NavBar` and the compact search/filter entry outside the scrolling list region. The only
  scrollable region should be the record area, normally `PullToRefresh` or an inner `Container` with
  `flex: "1 1 auto"`, `minHeight: 0`, and `overflowY: "auto"` or `overflow: "auto"`.

- `SafeArea` participates in the fixed shell, not the record scroll. Place `SafeArea(position="top")`
  (id `*-safe-top`) and a single header (`NavBar` or `*-header` row) as the first direct children of
  the root shell so standalone H5 shows the header while `mobile-shell` automatically strips it and
  uses the native navigation bar. Wire back buttons to `{ "type": "navigate", "back": true }`
  instead of forward navigation to a parent `pageId`. Always place `SafeArea(position="bottom")`
  (id `*-safe-bottom`) as the last flex-none child after the scroll zone or inside a fixed bottom
  action bar, and keep `12px–16px` bottom margin/padding on the card sheet or action bar above it so
  content does not sit tight against the bottom gesture indicator. Do not put the `NavBar` inside a
  scroll container and expect `SafeArea` to keep it visible.

- Mobile `InfiniteScroll` lists start with `hasMore: false` or an equivalent first-page-ready gate.
  `loadMore` must guard `initialLoaded`, `hasMore`, `loading`, and a dedicated `loadingMore` or
  page-request state before appending. Append results must be de-duplicated by stable business key;
  never add `index` to `loop.key` just to hide duplicate rows.
