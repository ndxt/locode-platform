# Locode Mobile Checklist

Use this checklist before finalizing `.mobile.json`.

- File uses `.mobile.json` suffix or Web file type `mobile`.
- Page has stable actual `id` and user-facing `name`.
- New pages set `surface: "mobile"` and a phone content `viewport`, normally
  `{ "mode": "content", "widthMode": "fixed", "width": 375 }`.
- Page root and all component nodes have unique stable ids.
- Page uses mobile contracts from `references/components/index.md`; every used component contract was
  read progressively.
- No new mobile page uses PC-only `Table`, `Descriptions`, `Drawer`, `Popconfirm`, `Pagination`,
  desktop `Layout`, `Row`, or `Col`.
- PC `Modal`/`Drawer`/`Popconfirm`/`Popover`/dropdown conversions were checked against
  `references/conversion/pc-overlays-to-mobile.md`.
- Component ActionChains are under `events` for contract-declared events. Contract-declared function
  props, such as `PullToRefresh.props.onRefresh` and `InfiniteScroll.props.loadMore`, are bound to
  page method expressions and the methods are Promise-safe.
- Expressions follow `locode-page`: `{{ ... }}`, `state.*`, `params.*`, `response`, `error`, and
  component `event`.
- Repeated record UI uses node-level `loop`, not `children: "{{ state.listData.map(...) }}"`.
- `children` expressions return only scalar/text content; they do not return component objects with
  `component`, `props`, `events`, or nested `children`.
- Render-time expressions in `props`, `children`, `if`, `show`, and `loop` do not read `event.*`;
  event values are read inside `events.*` ActionChains and passed through params.
- Gateway calls use real ids and explicit `method` for POST/PUT/DELETE/PATCH.
- List pages use `List` with repeated `List.Item` summaries, mobile search/filter, optional
  `PullToRefresh`, optional `InfiniteScroll`, and mobile empty/loading/error states.
- Card-like list rows use `List.props.mode = "card"`; standalone `Card` is reserved for non-row
  summary/result/stat blocks or explicitly requested rich record layouts.
- Mobile pages do not use unsupported desktop text components such as `Typography`,
  `Typography.Text`, `Typography.Title`, or `Typography.Paragraph`; row text lives in `List.Item`
  content/props or `Ellipsis` when truncation is required.
- Management list record bodies navigate to route detail pages and show a chevron/disclosure cue.
- Create and edit actions navigate to route form pages. Edit/detail route jumps pass the real
  business primary key in both `to.query` and `to.params`.
- Detail pages use `state.detail.<primaryKey> || params.<primaryKey>` for edit/toggle/delete actions,
  not `state.detail.<primaryKey>` alone.
- List page `NavBar` (or `*-header` row) and search/filter entry remain reachable after the records
  scroll; the record list is the scrollable region, not the whole phone page losing its header.
- Top `SafeArea(position="top")` (id `*-safe-top`) and a single top header (`NavBar` or `*-header`
  row `Container`) are placed as the first direct children of the root shell so standalone H5 shows
  the header while `mobile-shell` automatically strips them and uses its native navigation bar.
- Header back actions (`NavBar.events.onBack` or header back `Button.events.onClick`) use
  `{ "type": "navigate", "back": true }` (with `result` when returning after a mutation), never a
  hardcoded forward `navigate` to a parent `pageId`.
- List/detail/workbench/form root shells use viewport height (`100dvh`/`100vh`) and
  `overflow: hidden`; they do not rely on root `height: "100%"` alone.
- Scroll zone has `flex: "1 1 auto"`, `minHeight: 0`, and `overflowY: "auto"` or `overflow: "auto"`.
- `SafeArea(position="bottom")` (id `*-safe-bottom`) is included as the last flex-none child of
  every full-viewport root shell (or inside the fixed bottom action bar) outside the record scroll,
  and sheet containers / action bars above it keep `12px–16px` bottom margin or padding so content
  does not sit tight against the system gesture bar. `SafeArea` is not used as a substitute for
  fixing root height.
- Search conditions are mobile-first: frequent keyword search may stay visible, but multi-field or
  advanced filters are collapsed into `Popup`/`Dropdown`/compact filter entry by default.
- Search/history/filter shortcuts do not permanently crowd the browsing header. When search is not
  the primary workflow, a `NavBar.right` search entry opens search mode or a fixed search surface.
- Pages with more than two top-level commands use `Popover` or `ActionSheet` to collect secondary
  commands instead of stacking buttons in `NavBar.right`.
- Lists with batch operations include explicit `selectionMode`, `selectedKeys`, selected-count
  display, current-window select-all behavior, and a fixed bottom batch action bar with
  `SafeArea(bottom)` when actions are available.
- In selection mode, `List.Item.props.prefix` includes a `Checkbox`, and row body clicks toggle
  selection instead of navigating to detail. Detail navigation resumes after exiting selection mode.
- Batch destructive actions use `confirm` or a state-controlled `Dialog` before mutation gateways.
- Per-record secondary actions use `SwipeAction`, `ActionSheet`, `Popup`, or detail page instead of a
  desktop operation column.
- `Popup` is not used for default CRUD detail/create/edit. It is limited to filters, short snippets,
  and one/two-field transient edits.
- Repeated record cards do not show three or more persistent text actions; destructive actions use
  `SwipeAction`/`ActionSheet` plus explicit confirmation.
- `PullToRefresh` and `InfiniteScroll` function props are not wired as nonexistent events.
- `InfiniteScroll` list does not start with unguarded `hasMore: true`; enable `hasMore` after the
  first page loads, or make `loadMore` check `initialLoaded`/`listReady`.
- `loadMore` has a dedicated load-more guard such as `loadingMore` and append writes de-duplicate
  rows by stable business key before updating `state.listData`.
- Forms are single-column; every value control inside `Form.Item` has `props.name`.
- Named `Form.Item` nodes wrap exactly one direct value control such as `Input`, `Radio.Group`, or
  `Selector`; they do not wrap the control through `Container`/`Card` and do not contain multiple
  sibling controls.
- Form pages keep submit reachable with a fixed bottom action bar plus `SafeArea(bottom)` or a
  deliberate `NavBar.right` action; long forms do not place submit at the bottom of natural content
  flow.
- Form submit payload is captured from `Form.events.onFinish` values or validation results, not from
  display-only text or child input props.
- Fixed bottom submit buttons outside the Form run `validate(formRef)` before calling submit; they
  do not rely on `htmlType: "submit"` alone.
- Small enum fields use `Selector`/`Radio.Group`; `Picker` does not contain scalar `children`.
- ActionChains use supported shared action types only; do not generate `toast`, `dialog`, or
  `setFieldsValue`.
- Detail pages use grouped `Card`/`List.Item`/`Collapse` information hierarchy and do not stack many
  inline actions between fields.
- Search/reset/query flows pass explicit filters and reset `pagination.pageNo` instead of relying on
  immediate `setState` reads.
- Styles fit a 375px phone width and avoid horizontal overflow.
- Official Ant Design Mobile docs were opened only for components whose API/demo detail was needed.
