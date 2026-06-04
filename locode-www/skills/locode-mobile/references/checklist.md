# Locode Mobile Checklist

Use this checklist before finalizing `.mobile.json`.

- File uses `.mobile.json` suffix or Web file type `mobile`.
- Page has stable 8-character lowercase hex `id` and user-facing `name`.
- New pages set `surface: "mobile"` and a phone content `viewport`, normally
  `{ "mode": "content", "widthMode": "fixed", "width": 375 }`.
- Page root and all component nodes have unique stable ids.
- Page uses mobile contracts from `references/components/index.md`; every used component contract was
  read progressively.
- No new mobile page uses PC-only `Table`, `Descriptions`, `Drawer`, `Popconfirm`, `Pagination`,
  desktop `Layout`, `Row`, or `Col`.
- PC `Modal`/`Drawer`/`Popconfirm`/`Popover`/dropdown conversions were checked against
  `references/conversion/pc-overlays-to-mobile.md`.
- Component ActionChains are only under `events`; no ActionChain arrays live in `props.onXxx`.
- Expressions follow `locode-page`: `{{ ... }}`, `state.*`, `params.*`, `response`, `error`, and
  component `event`.
- Gateway calls use real 8-character ids and explicit `method` for POST/PUT/DELETE/PATCH.
- List pages use `List`/`Card` summaries, mobile search/filter, optional `PullToRefresh`, optional
  `InfiniteScroll`, and mobile empty/loading/error states.
- Per-record secondary actions use `SwipeAction`, `ActionSheet`, `Popup`, or detail page instead of a
  desktop operation column.
- Forms are single-column; every value control inside `Form.Item` has `props.name`.
- Search/reset/query flows pass explicit filters and reset `pagination.pageNo` instead of relying on
  immediate `setState` reads.
- Styles fit a 375px phone width and avoid horizontal overflow.
- Official Ant Design Mobile docs were opened only for components whose API/demo detail was needed.
