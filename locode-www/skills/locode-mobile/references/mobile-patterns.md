# Mobile Page Patterns

Choose the mobile page role before choosing components.

## List Page

Use `NavBar` for page title/actions, `SearchBar` for keyword search, `Dropdown`/`Popup`/`Selector`
for filters, `List` or `Card` for records, `SwipeAction` for per-row actions, `InfiniteScroll` for
same-page paging, and `PullToRefresh` for refresh.

Prefer a compact record card/list item with primary text, secondary text, status `Tag`/`Badge`, and
one visible primary action. Move secondary actions into `SwipeAction`, `ActionSheet`, or detail page.

## Form Page

Use `Form`, `Form.Header`, `Form.Item`, and mobile input controls. Keep fields single-column. Use
`Picker`, `DatePicker`, `Cascader`, `Selector`, `Switch`, `Stepper`, and `ImageUploader` instead of
desktop select/upload controls.

Submit actions should be obvious and reachable. Prefer full-width primary `Button` near the bottom
or a `NavBar.right` action for short forms.

## Detail Page

Use `List`, `Card`, `Collapse`, `Steps`, `Tag`, `Image`, `Footer`, and `Result` to show details.
Desktop key-value `Descriptions` should become grouped `List.Item` rows or cards.

## Dashboard Or Workbench

Use `Grid` for shortcut entrances, `Card` for summary blocks, `Tabs`/`CapsuleTabs` for categories,
`NoticeBar` for alerts, and `List` for latest records. Keep visual density lower than PC pages.

## Feedback And Overlay

- `Toast`: short non-blocking feedback.
- `Dialog`: blocking confirmation or important prompt.
- `Modal`: focused content or short form that must interrupt the current flow.
- `Popup`: bottom/top/side panel for filters, editors, or detail snippets.
- `ActionSheet`: choose one action from a small action set.
- `ErrorBlock` and `Empty`: page/module state.
