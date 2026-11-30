# PC To Mobile Conversion

Use this before converting an existing PC Ant Design page into an Ant Design Mobile page.

## Sources

- Ant Design Mobile components: <https://mobile.ant.design/zh/components/>
- Ant Design data list guidance: <https://ant.design/docs/spec/data-list-cn/>
- Ant Design list page pattern: <https://ant.design/docs/spec/research-list/>
- Overlay conversion details: `pc-overlays-to-mobile.md`

## General Conversion Rules

- Preserve business state, params, methods, Gateway calls, primary keys, and expressions.
- Replace PC layout density with a 375px vertical flow.
- Choose the mobile golden pattern before mapping components:
  - PC Table/list page -> `references/recipes/golden-list.md`.
  - PC create/edit form -> `references/recipes/golden-form.md`.
  - PC detail/Descriptions page -> `references/recipes/golden-detail.md`.
- Keep `{{ ... }}` expressions, `state.*`, `params.*`, method params, and ActionChains unchanged unless
  the component event shape changes.
- Convert table rows to one static mobile record SchemaNode with node-level `loop`. Do not translate
  PC render logic into `children: "{{ state.listData.map(...) }}"` that returns component JSON.
- Convert normal CRUD navigation to route pages. Generate or link list/detail/form mobile pages and
  use `navigate` for record detail, create, and edit. `Popup` is not the default for CRUD.
- Replace desktop components with mobile contracts from `references/components/index.md`.
- Preserve backend pagination state as `pageNo/pageSize/totalRows`; only the visual component changes.

## Component Mapping

| PC pattern                  | Mobile pattern                                                                  | Notes                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `Table`                     | `List` + repeated `List.Item`; use `List.mode="card"` for card-like grouping    | Turn each row into a summary record. Show 2-4 important fields, move the rest to detail. Standalone `Card` is not the default row target. |
| Table operation column      | record tap route, `SwipeAction`, `ActionSheet`, or one primary `Button`         | Record body navigates to detail. Put edit/enable/disable/delete or other secondary actions behind swipe/action sheet.                     |
| Table pagination            | `InfiniteScroll` plus `PullToRefresh`                                           | Use same backend page state; append or replace data intentionally.                                                                        |
| Wide search Form            | `SearchBar` plus `Popup`/`Dropdown` filters                                     | Avoid multi-column search bars on 375px width.                                                                                            |
| Form page submit footer     | fixed bottom action bar + `SafeArea(bottom)`                                    | Keep submit reachable for long forms and keyboard scenarios.                                                                              |
| `Descriptions`              | grouped `List.Item` rows or `Card` sections                                     | Keep labels short and values readable.                                                                                                    |
| `Drawer`                    | route page for detail/edit, `Popup` for filters                                 | Use bottom popup for filters only by default. See `pc-overlays-to-mobile.md`.                                                             |
| `Popconfirm`                | `Dialog` or `ActionSheet` destructive action                                    | Mobile confirmation should be touch-friendly and explicit. See `pc-overlays-to-mobile.md`.                                                |
| `Modal`                     | route page for form/detail, `Dialog` for confirmation, `Popup` for short panels | Choose by interruption level. See `pc-overlays-to-mobile.md`.                                                                             |
| `Menu`/desktop sidebar      | `TabBar`, `SideBar`, `Tabs`, `CapsuleTabs`                                      | Use bottom navigation for primary app areas, tabs for same-page categories.                                                               |
| `Select`                    | `Picker`, `Selector`, `CheckList`, `Radio.Group`                                | Choose by option count and whether options need rich display.                                                                             |
| `DatePicker` / range picker | `DatePicker`, `CalendarPicker`, `CalendarPickerView`                            | Use calendar for date-range review; picker for compact datetime selection.                                                                |
| `Upload`                    | `ImageUploader`                                                                 | Mobile image upload should expose preview/delete states.                                                                                  |
| `FileUpload`                | `FileUpload`                                                                    | Preserve the form's file ID field and upload configuration.                                                                              |
| KPI/stat cards              | `Card`, `Grid`, `ProgressBar`, `ProgressCircle`, `Tag`                          | Keep cards compact and stack vertically.                                                                                                  |
| `Timeline`                  | `Steps`, `List`, or `Collapse`                                                  | Use `Steps` for process progress; `List` for logs.                                                                                        |
| Tooltip hover help          | inline text, `Popover`, `Toast`, or `Dialog`                                    | Mobile has no reliable hover; make help tap-based or visible.                                                                             |
| Fixed toolbar               | `NavBar.right`, bottom action area, or `FloatingBubble`                         | Keep primary action reachable by thumb.                                                                                                   |

## Overlay Conversion

For PC `Modal`, `Drawer`, `Popconfirm`, `Popover`, and dropdown action menus, read
`pc-overlays-to-mobile.md` before choosing the final mobile overlay. Convert by user intent:
confirmation uses `Dialog`, filter panels use bottom `Popup`, contextual action lists use
`ActionSheet`, and multi-field create/edit forms plus long details become full mobile route pages.

## List Conversion Checklist

- Decide record primary text, secondary text, status, and primary action.
- Keep row key and API primary key unchanged.
- Add a route detail target for the record body with a trailing chevron/disclosure indicator.
- Use `List` as the record group. Put `loop.data: "{{ state.listData }}"` on the repeated
  `SwipeAction` wrapping `List.Item`, or directly on `List.Item` when no swipe actions are needed.
  Keep component trees as literal `children` arrays; only scalar text/props use expressions.
- Map row fields to `List.Item.children/title/description/extra/prefix/arrowIcon`. Put status in a
  compact `Tag`/`Badge` under `extra`, and set `clickable` plus a disclosure arrow for drill-down
  rows.
- If a card look is desired, use `List.props.mode = "card"` instead of repeated standalone `Card`.
  Reserve `Card` for non-row summary blocks or explicitly requested rich content.
- Move rarely used columns into detail page, `Collapse`, or secondary text.
- Do not generate a desktop operation row with multiple persistent text buttons. Use one visible
  action plus `SwipeAction`/`ActionSheet`, and require `Dialog` confirmation for destructive actions.
- For status fields, use a compact `Tag`/`Badge`; place it near the primary text instead of giving it
  a separate row.
- Prefer a sticky search/filter area above the scroll container when the list is a management page.
- Search conditions are not all shown by default. Keep frequent keyword search visible; move
  multi-field filters to `Popup` or `Dropdown`.
- Use `Empty` when no records and `Skeleton` while loading.
- Use `ErrorBlock` for page-level request failures.
- Create and edit navigate to the route form page. Detail/edit route jumps pass the real primary key
  in both `to.query` and `to.params`.

## Form Conversion Checklist

- Convert fields to single-column `Form.Item` rows.
- Use the `golden-form.md` shell: fixed `NavBar`, scrollable form content, fixed bottom action bar
  with `SafeArea(bottom)`.
- Choose mobile controls by data type instead of copying PC control names.
- Prefer `Picker`/`Selector` for enums and `Switch` for boolean settings.
- Every value control must be wrapped by `Form.Item.props.name`; submit payload comes from
  `Form.events.onFinish` values or validation result.
- Do not place the submit button as the last visible child of a long form/card.
- Keep submit validation and `callGateway` logic from `locode-page`.

## Detail Conversion Checklist

- Use the `golden-detail.md` shell: fixed `NavBar`, scrollable grouped content, optional bottom
  action bar.
- Put title, primary identifier, and status in the first card.
- Convert dense PC key-value fields into grouped `List.Item` rows; move secondary fields to
  `Collapse`.
- Use `ActionSheet` for multiple actions instead of inline button stacks.

## Navigation Conversion Checklist

- PC route-jump list/detail can remain route-jump on mobile.
- PC dialog edit/detail often becomes a full mobile page or bottom `Popup`; see `pc-overlays-to-mobile.md`.
- Avoid split panes unless the target device is explicitly tablet; phone pages should be single focus.
