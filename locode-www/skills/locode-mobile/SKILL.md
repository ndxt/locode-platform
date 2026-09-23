---
name: locode-mobile
description: Creates, reviews, converts, and validates Locode mobile PageSchema JSON files for .mobile.json pages using Ant Design Mobile contracts, mobile-first layouts, mobile list/form/detail workflows, and PC page to mobile page component conversion.
---

# Locode Mobile

Use this skill for concrete Locode mobile PageSchema JSON. Mobile pages share the normal PageSchema,
ActionChain, state, params, methods, watchers, lifecycle, dialogs, and expression model with
`locode-page`, but component choices come from `packages/schema/contracts/mobile` and runtime
components are Ant Design Mobile.

Keep the same page entry contract as JSON desktop pages: business `description`, optional
requirement-backed `aliases`, and `paramsSchema` using ContextValueSchema `kind/description/required`.
Preserve these on PC-to-mobile conversion. Detail keys are required; shared create/edit keys remain
optional. Do not create a mobile-only extProps parameter contract or treat menu visibility as API
permission.

For create/search prefills, initialize existing page state from declared host params once per
opening, then pass state through component props. Preserve the existing Form field/event path and
Flux-style actions. Do not let input components create a parallel business state or reapply defaults
on every render/dictionary response. The desktop batch `artifact_validate` contract audit also
accepts mobile artifacts; actual mobile control/submit behavior requires its runtime verification.

## Environment Rule

- Web/browser-only/IndexedDB or virtual `/workspace`: never run local validators; inspect available
  files with `references/checklist.md` and `references/validation-rules.md`.
- Local cwd with real files: run
  `node <skill-dir>/scripts/validate-mobile-json.mjs <output-root>` when the validator exists. If it
  is not present, use `locode-page` validation rules manually plus the mobile rules in this skill.
- If unsure, treat the output as Web mode.

## ID Generation

Use `id_generate` with `count` for mobile page document ids. Do not invent
mobile page document ids in model text.

## Progressive Workflow

1. Read `references/mobile-page-schema.md` for top-level mobile PageSchema structure.
2. Read `references/mobile-patterns.md` for page role selection and mobile layout rules.
3. Choose the page golden pattern before choosing components: `golden-list.md`, `golden-form.md`,
   or `golden-detail.md`.
4. If converting a PC page, read `references/conversion/pc-to-mobile.md` before choosing components. If the PC page uses `Modal`, `Drawer`, `Popconfirm`, `Popover`, or dropdown action menus, also read `references/conversion/pc-overlays-to-mobile.md` before choosing overlay components.
5. Read `references/recipes/index.md`, then only the matching recipe files.
6. Read `references/components/index.md`, then only contracts for components actually used.
7. If a selected component needs official demo behavior, read `references/examples/index.md`, then only that component example index.
8. Use `locode-flow` before writing non-trivial `methods`, `watchers`, lifecycle, or callback
   ActionChains. Expression context is intentionally the same as `locode-page`.
9. Open official Ant Design Mobile component docs or demo source only when a component's API detail or demo behavior
   is needed beyond the local contract and example indexes.
10. Validate according to the Environment Rule.

## Task Router

- New mobile list: `golden-list.md`, then `mobile-list.md`, `mobile-search-filter.md`, and
  `mobile-infinite-scroll.md`.
- PC Table/list conversion: `conversion/pc-to-mobile.md`, then `golden-list.md`,
  `mobile-list.md`, and `mobile-infinite-scroll.md`.
- Mobile form/edit page: `golden-form.md`, then `mobile-form.md` and `mobile-submit.md`.
- Mobile detail page: `golden-detail.md`, then `mobile-detail.md`.
- PC `Modal`/`Drawer`/`Popconfirm`/`Popover`/dropdown conversion: read
  `conversion/pc-overlays-to-mobile.md`, then choose `Dialog`, `Modal`, `Popup`, or `ActionSheet`.
- New mobile overlay interactions: prefer `Popup`, `Dialog`, `ActionSheet`, or `Modal` based on
  interruption level; read the matching component files.
- Runtime expressions or callback values: add `runtime-context.md`.
- Params/state/method typing: use `locode-page/references/recipes/context-schema.md` conventions.

## Hard Rules

- Generate JSON mobile page definitions only unless the user explicitly asks for skill or docs work.
- Local files use the `.mobile.json` suffix. Web/IndexedDB file creation must set `fileType: "mobile"`.
- New mobile files use their generated document id as top-level `id`; existing files preserve their
  real `id`.
- Mobile pages use the same PageSchema root shape as normal pages, with top-level
  `surface: "mobile"`, `body`, `state`, `params`, `paramsSchema`, `methods`, `watchers`,
  `lifecycle`, and `dialogs` as needed.
- New standard mobile pages set `viewport` to
  `{ "mode": "content", "widthMode": "fixed", "width": 375 }` unless the surrounding project already
  has a different phone width preset. The design window uses auto content height; do not design
  desktop-width layouts.
- Component choices must come only from `references/components/index.md` and the mobile contract
  files it links to. Do not use PC-only components such as `Table`, `Descriptions`, `Drawer`,
  `Popconfirm`, `Pagination`, desktop `Layout`, `Row`, `Col`, `Typography`, `Typography.Text`,
  `Typography.Title`, or `Typography.Paragraph` in new mobile pages.
- Mobile text display uses mobile components and scalar content only: list rows use
  `List.Item.children`, `List.Item.props.title`, `List.Item.props.description`, and
  `List.Item.props.extra`; long or width-constrained text uses `Ellipsis`; status text uses
  `Tag`/`Badge`; detail fields use `List.Item` rows or plain scalar `children`. Never generate
  `Typography.*` for mobile pages.
- Component ActionChains live in `events` for contract-declared events. If a mobile contract declares
  a callback as a `function` prop, bind the prop to a page method expression instead of inventing an
  event key; for example `PullToRefresh.props.onRefresh: "{{ handleRefresh }}"` and
  `InfiniteScroll.props.loadMore: "{{ loadMore }}"`. These methods must be Promise-safe and keep
  cleanup in `onFinally`.
- ActionChains may only use actions from the shared action contract/runtime. Use `message` for short
  feedback and `confirm` or a state-controlled `Dialog` component for destructive confirmations.
  Never generate unsupported action types such as `toast`, `dialog`, or `setFieldsValue`.
- Use `callGateway` for API calls. Set `method` for POST/PUT/DELETE/PATCH APIs.
- Use `Model` for embedded reusable pages if needed; never use `PageEmbed`.
- Use supported feedback actions/components according to interruption level: `message` action for
  short feedback, `confirm` action or state-controlled `Dialog` for confirmation, and `Modal`,
  `Popup`, `ActionSheet`, or `ErrorBlock` for visible mobile UI patterns.
- Mobile CRUD uses route-first navigation by default. Management lists generate or link to separate
  mobile detail and form pages; list records navigate to detail, `NavBar.right` create navigates to
  the form page, and edit actions navigate to the same form page with the real primary key.
- `Popup` is an exception for filters, short read-only snippets, or one/two-field transient edits.
  Do not put multi-field create/edit forms, keyboard-heavy workflows, or long/shareable details in
  a list-local Popup.
- Mobile list pages use `List` with repeated `List.Item`, `SwipeAction`, `InfiniteScroll`, and
  `PullToRefresh` by default. Use `List.props.mode = "card"` for card-like row grouping; reserve
  standalone `Card` for non-row summary/result/stat blocks or explicitly requested rich content
  sections. Use `Grid` only for shortcut entrances, not dense tabular data. Convert table operation
  columns into one visible primary action plus `SwipeAction`/`ActionSheet` for secondary or
  destructive actions; do not render three or more persistent text actions in every record row.
- Mobile search should be compact: prefer `SearchBar`, `Dropdown`, `Selector`, `Popup`, `Picker`,
  `Cascader`, or `CalendarPicker` over a wide multi-column search Form.
- Mobile pages must use a phone-native skeleton: fixed or sticky navigation, a single scrollable
  content area, and bottom action bars with `SafeArea(position="bottom")` when actions must remain
  reachable.
- Mobile list pages must prevent page-level scrolling. The root shell should be a full viewport flex
  column such as `height: "100dvh"` or `height: "100vh"`, `overflow: "hidden"`, `display: "flex"`,
  `flexDirection: "column"`. Do not rely on root `height: "100%"` alone, because content-mode pages
  can then scroll the whole document and hide the `NavBar`.
- Put `NavBar` and the compact search/filter entry outside the scrolling list region. The only
  scrollable region should be the record area, normally `PullToRefresh` or an inner `Container` with
  `flex: "1 1 auto"`, `minHeight: 0`, and `overflowY: "auto"` or `overflow: "auto"`.
- `SafeArea` participates in the fixed shell, not the record scroll. Use `SafeArea(position="top")`
  before or inside the fixed header when needed, and `SafeArea(position="bottom")` as a flex-none
  sibling after the scroll zone or inside a fixed bottom action bar. Do not put the `NavBar` inside a
  scroll container and expect `SafeArea` to keep it visible.
- Mobile `InfiniteScroll` lists start with `hasMore: false` or an equivalent first-page-ready gate.
  `loadMore` must guard `initialLoaded`, `hasMore`, `loading`, and a dedicated `loadingMore` or
  page-request state before appending. Append results must be de-duplicated by stable business key;
  never add `index` to `loop.key` just to hide duplicate rows.
- Route-jump CRUD must use `navigate.to.pageId` or `navigate.to.fileId` with the target mobile page's
  real 12-character id. Detail/edit actions pass the real business primary key in both `to.query` and
  `to.params`; target pages declare and read the same `params.<primaryKey>`. When a detail page
  navigates to edit or calls mutation APIs, use `state.detail.<primaryKey> || params.<primaryKey>`
  so actions still work when the detail API response omits the primary key.
- Mobile mutation success that returns to a previous route must use `navigate` with `back: true` and
  a `result` payload such as `{ changed: true, entity, operation, primaryKey, patch }`. Use plain
  `{ "type": "navigate", "back": true }` only for cancel/back actions that did not change data.
- Cached parent pages handle mutation returns in `lifecycle.onShow`. Read `event.result` or
  `routeResult`; if `event.result.changed` matches the current entity/key, detail pages reload
  detail data and list pages refresh the currently loaded window while preserving filters, pagination
  window, and scroll position.
- Use PageSchema node directives for structure: `if`, `show`, and `loop` belong on component nodes.
  Repeated records must be a static SchemaNode with `loop.data`, `loop.itemKey`, `loop.indexKey`,
  and `loop.key`; do not generate repeated components with `children: "{{ state.list.map(...) }}"`
  or any expression that returns `{ component, props, events, children }` objects.
- `children` expressions are only for scalar/text content such as `"{{ record.userName }}"`.
  Component subtrees must be literal `children` arrays so the compiler can bind `events`, `if`,
  `show`, `loop`, ids, selection, and Model references correctly.
- The `event` variable exists only while executing a component event ActionChain. Do not read
  `event.*` from render-time expressions such as `props`, `children`, `if`, `show`, `loop.data`, or
  `loop.key`; pass event values from `events.*[].params` into methods instead.
- Multi-argument component events expose `event` as an array. For mobile action events such as
  `SwipeAction.onAction`, `Dialog.onAction`, `Modal.onAction`, and `ActionSheet.onAction`, read the
  action object as `event[0]` and the key as `event[0].key`; never generate `event.action.key`.
- Do not put mobile `Popup`/`Dialog`/`Modal`/`ActionSheet` into top-level `dialogs` with
  `props.visible: false` or `props.visible: "{{ state.xxx }}"`. Top-level `dialogs` are mounted by
  `modal`/`drawer` action state, while Ant Design Mobile overlays render from `visible`. Prefer
  placing mobile overlays in `body` with `props.visible` bound to explicit state and opening/closing
  with `setState`; if a top-level dialog is deliberately used, set `props.visible` to `true` while it
  is mounted and open/close it only with `modal` actions.
- Long forms must not put the submit button at the bottom of natural content flow. Use a fixed
  bottom action bar or `NavBar.right`, and collect values through `Form.Item.props.name` plus
  `Form.events.onFinish`. If the submit button is outside the `Form`, bind `onClick` to
  `validate(formRef)` and call the submit method with validation values; `htmlType: "submit"` alone
  does not submit a Form from an external fixed action bar.
- A value-collecting `Form.Item` must have exactly one direct value-control child, matching the
  Ant Design Mobile JSX pattern `<Form.Item name="x"><Input /></Form.Item>`. Do not wrap the
  control in `Container`, `Card`, `Space`, `List.Item`, or put multiple controls under one named
  `Form.Item`; otherwise Form cannot inject `value`/`onChange`, so edit hydration and submit values
  will fail. Put helper text in `Form.Item.props.description`/`extra` or in a separate layout-only
  row.
- For small fixed enums such as status, yes/no, or 2-5 options, use `Selector` or `Radio.Group`
  instead of `Picker`. Ant Design Mobile `Picker.children` is a render function, so never put scalar
  display text or label expressions in `Picker.children`.
- Edit forms load detail by `params.<primaryKey>` and assign the fetched record to
  `state.formValues`; use `Form.props.initialValues: "{{ state.formValues }}"` for batch form
  hydration. Do not invent a batch `setFieldsValue` action. For rare single-field patches, use the
  supported `setFormField` action.
- Preserve `locode-page` expression rules: `{{ ... }}`, `state.*`, `params.*`, method `params.*`,
  gateway `response`/`error`, dialog `dialogPayload`, and component event `event`.
- Read component contracts progressively; do not load every component contract for a single page.

## Reference Index

- `references/mobile-page-schema.md`: mobile PageSchema shape and viewport rules.
- `references/mobile-patterns.md`: mobile page role and composition rules.
- `references/components/index.md`: generated Ant Design Mobile component contract selector; all
  entries are marked complete.
- `references/examples/index.md`: generated progressive official demo/source index for every mobile component/resource.
- `references/recipes/index.md`: recipe selector.
- `references/recipes/golden-list.md`, `golden-form.md`, and `golden-detail.md`: page-level golden
  patterns that must be chosen before component-level recipes.
- `references/conversion/pc-to-mobile.md`: PC Ant Design page to Ant Design Mobile conversion rules.
- `references/conversion/pc-overlays-to-mobile.md`: PC Modal/Drawer/Popconfirm/Popover/dropdown overlay conversion examples and best practices.
- `references/checklist.md` and `references/validation-rules.md`: final review.
- `scripts/generate-mobile-component-refs.mjs`: regenerates component references from current mobile
  contracts.
- `scripts/generate-mobile-example-refs.mjs`: regenerates progressive example indexes from Ant Design Mobile official source docs and demos.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 12-character lowercase hex
  mobile document ids.

## Validation

In local cwd mode, run the mobile validator when available. Otherwise, manually apply this skill's
checklist plus the shared PageSchema checks from `locode-page`.
