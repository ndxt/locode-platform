# Mobile Page Patterns

Choose the mobile page role before choosing components.

## List Page

Use `SafeArea(top)` + `NavBar` (or `*-header` row) for page title/back/actions, `SearchBar` for
keyword search, `Dropdown`/`Popup`/`Selector` for filters, `List` or `Card` for records,
`SwipeAction` for per-row actions, `InfiniteScroll` for same-page paging, `PullToRefresh` for
refresh, and `SafeArea(bottom)` at the bottom of the root shell.

Use a fixed or sticky header zone plus a single scrollable record region and a trailing
`SafeArea(bottom)`. Back actions must use `{ "type": "navigate", "back": true }` so both standalone
H5 and `mobile-shell` pop history cleanly. Search/filter entry should remain available after
scrolling; advanced conditions are collapsed by default.

Prefer a compact record card/list item with primary text, secondary text, status `Tag`/`Badge`, and
one visible primary action. Move secondary actions into `SwipeAction`, `ActionSheet`, or detail page.
For management CRUD, the record body navigates to a route detail page and shows a trailing
chevron/disclosure indicator.

## Form Page

Use `Form`, `Form.Header`, `Form.Item`, and mobile input controls. Keep fields single-column. Use
`Picker`, `DatePicker`, `Cascader`, `Selector`, `Switch`, and `Stepper` for mobile input. Use
[`FileUpload`](components/data-entry/file-upload.md) for Locode attachments. `ImageUploader` supports custom image upload callbacks.

Submit actions should be obvious and reachable. Prefer a fixed bottom action bar with a full-width
primary `Button` and `SafeArea(bottom)`; use `NavBar.right` only for short forms, and still keep
`SafeArea(bottom)` at the end of the root shell. Form values must be captured through
`Form.Item.props.name` and `Form.events.onFinish` or validation results. Create/edit forms are route
pages by default. Use `Popup` only for one/two-field transient edits.

## Detail Page

Use `List`, `Card`, `Collapse`, `Steps`, `Tag`, `Image`, `Footer`, and `Result` to show details.
Desktop key-value `Descriptions` should become grouped `List.Item` rows or cards.

Use a leading `SafeArea(top)` + fixed `NavBar` (or `*-header` row with `{ "type": "navigate", "back": true }`),
scrollable grouped content (with `12px–16px` bottom margin on sheet cards), an optional bottom
action bar, and a trailing `SafeArea(bottom)` so content and buttons never collide with the system
gesture bar. Put secondary or destructive actions behind `ActionSheet`/`Dialog` instead of stacking
inline buttons. Long or directly enterable detail content is a route page; `Popup` is only for short
contextual snippets.

## Dashboard Or Workbench

Use `Grid` for shortcut entrances, `Card` for summary blocks, `Tabs`/`CapsuleTabs` for categories,
`NoticeBar` for alerts, and `List` for latest records. Keep visual density lower than PC pages.
Place `SafeArea(top)` + header as the first children of the root shell so `mobile-shell` can replace
the top header with its native bar, and include `SafeArea(bottom)` after the main sheet/scroll zone.

## Feedback And Overlay

- `Toast`: short non-blocking feedback.
- `Dialog`: blocking confirmation or important prompt.
- `Modal`: focused content or short form that must interrupt the current flow.
- `Popup`: bottom/top/side panel for filters, short editors, or short detail snippets.
- `ActionSheet`: choose one action from a small action set.
- `ErrorBlock` and `Empty`: page/module state.
