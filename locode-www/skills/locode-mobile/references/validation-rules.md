# Locode Mobile Validation Rules

Use these rules to interpret validation output or to manually validate files when script execution is
unavailable.

## Manual Rules

- JSON parses and is an object.
- Page includes string `id`, string `name`, and `body`.
- New mobile page ids are 8-character lowercase hex strings.
- New `.mobile.json` pages set top-level `surface` to `"mobile"`.
- Top-level viewport is a phone-sized content viewport; default recommendation is
  `{ "mode": "content", "widthMode": "fixed", "width": 375 }`, with content height measured
  automatically.
- Component ids are present and unique across body, dialogs, slots, prop-node content, and nested
  render nodes.
- `watchers`, when present, is an array.
- `dialogs`, when present, is an array of SchemaNodes, not an object dictionary.
- `methods.*.body` values are arrays.
- `callGateway.gatewayFileId` and static `Model.props.fileId` values are 8-character lowercase hex
  ids unless they are explicit dynamic expressions.
- Component ActionChain arrays are not placed under event-like `props` keys unless the component
  contract explicitly declares that prop as a `function` prop and the runtime supports ActionChain
  function props. Prefer page method expressions for mobile function props such as
  `PullToRefresh.props.onRefresh` and `InfiniteScroll.props.loadMore`.
- Styles are JSON objects or expressions, not stringified object literals.
- Form fields collected by `Form` have `Form.Item.props.name`.
- Long mobile forms keep submit outside natural content flow, normally in a fixed bottom action bar
  with `SafeArea(bottom)` or a deliberate `NavBar.right` action.
- List pagination state keeps backend shape `pageNo/pageSize/totalRows`.
- List pages keep navigation and search/filter entry reachable after scrolling. Prefer one
  scrollable record region under a fixed/sticky header.
- Advanced filters are not expanded as a PC-like form by default; use `Popup`, `Dropdown`, or a
  compact filter entry.
- `PullToRefresh` and `InfiniteScroll` use their contract-declared function props, not nonexistent
  `events.onRefresh` or `events.loadMore`.
- Mobile list records avoid desktop operation columns; repeated rows should not render multiple
  always-visible text actions when `SwipeAction` or `ActionSheet` would fit better.
- Detail pages group primary, secondary, and long information; repeated inline action stacks should
  use `ActionSheet`, `Popup`, or a bottom action bar.
- Mobile visual components come from `references/components/index.md`.
- PC-only components are absent from new mobile pages unless the user explicitly requested a
  transitional migration artifact and the limitation is documented.

## Known Limits

The current mobile skill validates structure and common mobile composition rules. It does not prove
runtime API availability, design polish, or every official Ant Design Mobile prop nuance. Read the
specific component contract and official document when a component API matters.
