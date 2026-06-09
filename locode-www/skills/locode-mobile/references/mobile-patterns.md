# Mobile Page Patterns

Choose the mobile page role before choosing components.

## List Page

Use `NavBar` for page title/actions, `SearchBar` for keyword search, `Dropdown`/`Popup`/`Selector`
for filters, `List` or `Card` for records, `SwipeAction` for per-row actions, `InfiniteScroll` for
same-page paging, and `PullToRefresh` for refresh.

Use a fixed or sticky header zone plus a single scrollable record region. Search/filter entry should
remain available after scrolling; advanced conditions are collapsed by default.

Prefer a compact record card/list item with primary text, secondary text, status `Tag`/`Badge`, and
one visible primary action. Move secondary actions into `SwipeAction`, `ActionSheet`, or detail page.
For management CRUD, the record body navigates to a route detail page and shows a trailing
chevron/disclosure indicator.

## Form Page

Use `Form`, `Form.Header`, `Form.Item`, and mobile input controls. Keep fields single-column. Use
`Picker`, `DatePicker`, `Cascader`, `Selector`, `Switch`, `Stepper`, and `ImageUploader` instead of
desktop select/upload controls.

Submit actions should be obvious and reachable. Prefer a fixed bottom action bar with a full-width
primary `Button` and `SafeArea(bottom)`; use `NavBar.right` only for short forms. Form values must be
captured through `Form.Item.props.name` and `Form.events.onFinish` or validation results.
Create/edit forms are route pages by default. Use `Popup` only for one/two-field transient edits.

## Detail Page

Use `List`, `Card`, `Collapse`, `Steps`, `Tag`, `Image`, `Footer`, and `Result` to show details.
Desktop key-value `Descriptions` should become grouped `List.Item` rows or cards.

Use a fixed `NavBar`, scrollable grouped content, and an optional bottom action bar. Put secondary or
destructive actions behind `ActionSheet`/`Dialog` instead of stacking inline buttons.
Long or directly enterable detail content is a route page; `Popup` is only for short contextual
snippets.

## Dashboard Or Workbench

Use `Grid` for shortcut entrances, `Card` for summary blocks, `Tabs`/`CapsuleTabs` for categories,
`NoticeBar` for alerts, and `List` for latest records. Keep visual density lower than PC pages.

## Feedback And Overlay

- `Toast`: short non-blocking feedback.
- `Dialog`: blocking confirmation or important prompt.
- `Modal`: focused content or short form that must interrupt the current flow.
- `Popup`: bottom/top/side panel for filters, short editors, or short detail snippets.
- `ActionSheet`: choose one action from a small action set.
- `ErrorBlock` and `Empty`: page/module state.
