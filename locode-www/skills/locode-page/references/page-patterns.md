# Locode Page Patterns

Use this reference when deciding the page role and interaction pattern.

## List Page

Use a list page as the business entry.

Required behavior:

- Set top-level `viewport` to `{ "mode": "fixed", "width": 1200, "height": 800 }` so the table shell has a fixed simulation area and internal table scrolling.
- Maintain `loading`, `tableData`, `pagination`, `sorter`, and `filterValues`.
- Store `pagination` as `{ pageNo, pageSize, totalRows }`. Do not use `current` or `total` in page state.
- Store `sorter` as `{ sort, order }`, with backend-facing `order` values `asc` or `desc`. AntD `sorter.field` must be mapped to backend param `sort`, and AntD `sorter.order` must be converted from `ascend/descend` to `asc/desc`.
- When the list API has default sorting, initialize `state.sorter.default` with that same field/order, add `sorter: true` to the matching table column, and set `defaultSortOrder` to `ascend` or `descend` so the header arrow matches the initial request.
- Method `query` calls the query API, sends `pageNo/pageSize` plus backend `sort/order` when present, and writes `tableData` plus `pagination` from `response.pageDesc.pageNo/pageSize/totalRows`.
- Method `handleSearch(values)` writes filters, resets page number, then calls `query`.
- Search filters use `Form.Item.props.name` and `Form.events.onFinish` values; do not wire filter Inputs through child `value/onChange` when Form should collect values.
- Metadata-backed page field keys are the metadata column `propertyName`. Use `propertyName` directly in `Form.Item.props.name`, `Table.dataIndex`, detail expressions, params/state, or Gateway payloads; do not use the physical column `name`.
- Method `handleReset` clears filters and calls `query`.
- Method `handleTableChange` writes pagination, maps AntD `sorter.field` to state/query `sort`, converts AntD `sorter.order` to backend `asc/desc`, then calls `query`.
- Add button calls `handleOpenForm`.
- Edit row button calls `handleEditRow(record)`.
- View row button calls `handleViewDetail(record)`.
- Delete row button confirms, then calls the delete API. If the delete/enable/disable API is POST and uses a request body, the page action must set `method: "POST"`.
- Table components should set `props.bordered: true` by default.

Generation order:

1. Define state and root layout from `recipes/list-shell.md`.
2. Add `query` from `recipes/list-query-method.md`.
3. Add search methods and form from `recipes/list-search-form.md` when filters exist.
4. Add Table pagination events from `recipes/table-pagination.md`.
5. Add business columns; only fields explicitly marked `sortable: true`, `sorter: true`, `defaultSort: true`, or the page-level `defaultSorter` get `column.sorter: true`. If a column is the initial default sort, also set `column.defaultSortOrder`.
6. Add `dialogs` with `Model` from `recipes/dialog-model-form.md` and/or `recipes/drawer-model-detail.md`.
7. Add delete and batch behavior from `recipes/delete-confirm.md` and `recipes/batch-selection.md` when needed.
8. Add `lifecycle.onMount` last so startup calls the final `query` method.

Recipe fragments are reference material only. The generated artifact must still be one
complete PageSchema JSON document with one top-level `id`, `name`, `state`, `methods`,
`body`, and optional `dialogs`.

Dialog composition:

- `dialogs` contains a `Modal` for form page composition.
- `dialogs` contains a `Drawer` or read-only `Modal` for detail page composition.
- `dialogs` is always an array. Do not generate `{ "dialog-id": { "component": "Modal" } }`.
- Each dialog renders `component: "Model"`.
- `Model.props.fileId` references the form/detail page's actual `fileId`, which must equal its page document `id` for newly generated files.
- `Model.props.params` passes the dialog payload, usually an id.
- Use the same `Model` pattern when a tab needs to embed another page: `Tabs` -> `Tabs.TabPane` -> `Model`. Do not use `PageEmbed` or `Tabs.props.items[].children` for embedded pages.
- In `page.dialogs`, prefer static `props.open: false` or omit explicit runtime state expressions. `ShenbiPage` injects the real open state. Do not invent modal visibility state names.

## Form Page

Use a form page as a reusable add/edit module.

Required behavior:

- Set top-level `viewport` to `{ "mode": "content", "widthMode": "fill" }` so the editor displays `100% × auto` and the form height is determined by content.
- Accept `params.id` for edit mode.
- Maintain `loading`, `submitting`, `isEdit`, `recordId`, and `formValues`.
- Method `loadDetail` calls the detail API when `recordId` exists.
- Method `handleSubmit(values)` calls the save API with `data` and explicit `method: "POST"` unless the API contract says another non-GET method.
- `Form.events.onFinish` calls `handleSubmit`.
- Every editable `Form.Item` has `props.name` matching the field key collected in `values`.
- Success feedback should be inside the form page.

## Detail Page

Use a detail page as a reusable read-only module.

Required behavior:

- Set top-level `viewport` to `{ "mode": "content", "widthMode": "fill" }` so the editor displays `100% × auto` and detail height is determined by content.
- Accept `params.id`.
- Maintain `loading` and `detail`.
- Method `fetchDetail` calls the detail API.
- A watcher on `params.id` or `lifecycle.onMount` loads detail.
- Use `Descriptions`, read-only `Form`, or display components.
- When using `Descriptions`, bind `props.dataSource` to the detail object and set each `Descriptions.Item.props.name` to a field path. Do not duplicate simple field expressions in item `children`.

## Anti-Patterns

- Do not duplicate full form fields directly inside the list page dialog when a reusable form page exists.
- Do not call save APIs directly from list page add/edit buttons.
- Do not put row-specific API calls in every table button when a page method can centralize the logic.
- Do not reference pages by file name, file path, or temporary alias when `Model.props.fileId` should use the target page's actual id.
