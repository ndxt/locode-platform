# Locode Page Patterns

Use this reference when deciding the page role and interaction pattern.

## List Page

Use a list page as the business entry.

Required behavior:

- Set top-level `viewport` to `{ "mode": "fixed", "width": 1200, "height": 800 }` so the table shell has a fixed simulation area and internal table scrolling.
- Maintain `loading`, `tableData`, `pagination`, `sorter`, and `filterValues`.
- Store `pagination` as `{ pageNo, pageSize, totalRows }`. Do not use `current` or `total` in page state.
- Store `sorter` as `{ sort, order }`, with backend-facing `order` values `asc` or `desc`. Map `sorter.columnKey || sorter.field` to backend param `sort` so a reference column may display `*Desc` while still sorting by its code field; convert AntD `sorter.order` from `ascend/descend` to `asc/desc`.
- When the list API has default sorting, initialize `state.sorter.default` with that same field/order, add `sorter: true` to the matching table column, and set `defaultSortOrder` to `ascend` or `descend` so the header arrow matches the initial request.
- Method `query` calls the query API, sends `pageNo/pageSize` plus backend `sort/order` when present, and writes `tableData` plus `pagination` from `response.pageDesc.pageNo/pageSize/totalRows`.
- Method `handleSearch(values)` writes filters, resets page number, then calls `query` with explicit `filters: values` and reset pagination. Do not rely on the just-written `state.filterValues` for the same click.
- Search filters use `Form.Item.props.name` and `Form.events.onFinish` values; do not wire filter Inputs through child `value/onChange` when Form should collect values.
- Search layout uses a vertical Form with `Container.props.variant: "query"` around its filter/action items. Shared query defaults own field width, spacing and label padding; follow `recipes/list-search-form.md` without repeating those defaults in page styles.
- Metadata-backed page field keys are the metadata column `propertyName`. Use `propertyName` directly in `Form.Item.props.name`, `Table.dataIndex`, detail expressions, params/state, or Gateway payloads; do not use the physical column `name`.
- Method `handleReset` calls `resetForm`, clears filters, resets page number, then calls `query` with explicit empty filters and reset pagination.
- Method `handleTableChange` writes pagination, maps AntD `sorter.columnKey || sorter.field` to state/query `sort`, converts AntD `sorter.order` to backend `asc/desc`, then calls `query`.
- Add button calls `handleOpenForm`.
- Edit row button calls `handleEditRow(record)`.
- View row button calls `handleViewDetail(record)`.
- Ordinary CRUD includes single-row delete only. Add batch delete, row selection, selected row state, or batch request wiring only when the user explicitly asks for batch/bulk/multi-select operations.
- For metadata-backed CRUD, `Table.props.rowKey`, edit/view navigation params, delete payloads, form params, detail params, and save payload keys use the real metadata primary key `propertyName`, for example `userCode`. Do not normalize this key to `id` unless the primary key is actually named `id`.
- Delete row button confirms, then calls the delete API. If the delete/enable/disable API is POST and uses a request body, the page action must set `method: "POST"`.
- Table components should set `props.bordered: true` by default.

Generation order:

1. Define state and root layout from `recipes/list-shell.md`.
2. Add `query` from `recipes/list-query-method.md`.
3. Add search methods and form from `recipes/list-search-form.md` when filters exist.
4. Add Table pagination events from `recipes/table-pagination.md`.
5. Add business columns; only fields explicitly marked `sortable: true`, `sorter: true`, `defaultSort: true`, or the page-level `defaultSorter` get `column.sorter: true`. If a column is the initial default sort, also set `column.defaultSortOrder`.
6. If the workflow is embedded, add `dialogs` with `Model` from `recipes/dialog-model-form.md` and/or `recipes/drawer-model-detail.md`; if the user requested page route jumps, use `navigate` to the form/detail page instead and do not require dialogs.
7. Add single-row delete behavior from `recipes/delete-confirm.md`; add `recipes/batch-selection.md` only for explicit batch operations.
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
- Accept the real metadata primary key param for edit mode, for example `params.userCode`; use `params.id` only when the primary key is actually `id`. When opened by route jump, the list page must pass that same key in both `navigate.to.query` and `navigate.to.params`.
- Maintain `loading`, `submitting`, `isEdit`, `recordId`, and `formValues`.
- Method `loadDetail` calls the detail API when `recordId` exists.
- After async detail success, update `state.formValues` and also set the Form fields through `setFormField` or an equivalent supported form action so edit values are visible immediately.
- Method `handleSubmit(values)` calls the save API with `data` and explicit `method: "POST"` unless the API contract says another non-GET method.
- If metadata has required/not-null fields hidden from the form, include submit defaults: metadata `defaultValue` first, current timestamp for hidden create/update audit datetime fields, and no guessed value for other hidden required fields.
- `Form.events.onFinish` calls `handleSubmit`.
- Every editable `Form.Item` has `props.name` matching the field key collected in `values`.
- Success feedback should be inside the form page.

## Detail Page

Use a detail page as a reusable read-only module.

Required behavior:

- Set top-level `viewport` to `{ "mode": "content", "widthMode": "fill" }` so the editor displays `100% × auto` and detail height is determined by content.
- Accept the real metadata primary key param, for example `params.userCode`; use `params.id` only when the primary key is actually `id`. When opened by route jump, the list page must pass that same key in both `navigate.to.query` and `navigate.to.params`.
- Maintain `loading` and `detail`.
- Method `fetchDetail` calls the detail API.
- A watcher on that primary key param, for example `params.userCode`, or `lifecycle.onMount` loads detail.
- Use `Descriptions`, read-only `Form`, or display components.
- When using `Descriptions`, bind `props.dataSource` to the detail object and set each `Descriptions.Item.props.name` to a field path. Do not duplicate simple field expressions in item `children`.

## Anti-Patterns

- Do not duplicate full form fields directly inside the list page dialog when a reusable form page exists.
- Do not call save APIs directly from list page add/edit buttons.
- Do not put row-specific API calls in every table button when a page method can centralize the logic.
- Do not reference pages by file name, file path, or temporary alias when `Model.props.fileId` should use the target page's actual id.

## Template and writer handoff

For standard backend list/form/detail generation, an optional compact spec can use
`scripts/generate-page-template.mjs`. Select actual fields, APIs, operations, primary key and
route/dialog mode; let the script own the canonical shell and common behavior. Extend it with
only the recipes needed for the requested page. Complete examples are final comparison anchors.

Use the compact spec's native `paramsSchema` field map to select entry inputs. Use a searchable
field's runtime name for a list filter and an editable field's name for a create-form prefill.
The input description and type should match the API value. For example, a list spec can include
these fields alongside its page and API IDs:

```json
{
  "fields": [
    { "name": "enabled", "label": "Enabled", "type": "boolean", "searchable": true },
    { "name": "mode", "label": "View", "type": "select", "searchable": true,
      "options": [{ "value": "summary", "label": "Summary", "aliases": ["Brief"] }] }
  ],
  "paramsSchema": {
    "enabled": { "kind": "boolean", "description": "Include items with this enabled flag" },
    "mode": { "kind": "string", "description": "View mode code", "enumFromState": "modeOptions" }
  }
}
```

Only named inputs are exposed. The list displays the supplied filters and passes those same
values to its first query. A combined form uses entry prefill on creation and loads the
authoritative record on edit. An explicit parameter description takes precedence over the field's
description. If both are missing, the generator describes the field using its label and its
purpose on the list or create form. A detail page requires the real key; the key is optional on a
combined form. The generator derives a numeric key from a `type: "number"` primary-key field;
use the key's native declaration for a different representation. Supply `params` only for
genuine defaults on declared filters or prefill fields. Supply a record key at opening.

For `enumFromState`, give the chosen field static Select `options` and a distinct state name.
The generator reuses this list in the control and the published entry contract. Keep dynamic
lookups in the application. For date controls use the string (or range of strings) accepted by
the API and verify the picker's output format. Controls requiring a custom value mapping need
that mapping in the generated page. See [page input contracts](page-schema.md).

In Web mode, the existing `mcp__locode_page__delegate` / `locode-page-writer` is an optional route. The parent supplies one typed work order from real requirements, APIs and the
selected model if any. The writer consumes its bound context, submits its page; the parent checks the needed evidence and uses the actual save channel.
Validation/diff are optional diagnostics, not success tokens. Ordinary non-delegated work does not
become incomplete merely because a writer was unavailable.

Standalone creation and local editing remain supported without delegation or a model. When using
the writer for an edit, use edit mode with the current target as baseline and preserve unrelated
manual changes. An explicit writer request applies to local edits too: after failure or timeout,
do not substitute parent Write/Edit, and respect the user's retry limit.

### Auxiliary model basis

For a task using an ontology, the parent reads the current source and may supply `modelBasis`
with its native module, content hash and draft revisions. Element IDs and `modelElementRef`
(`objectId.propertyId`) are optional hints; field `name` remains the form/API data path.
The runtime preserves the complete source JSON and checks native scope and freshness.
Review status, missing elements and business completeness do not block page generation or
constrain field type, required status or available actions. Keep unknowns visible and preserve
unrelated manual edits. Reread a source that changed; never invent its revision or permission.
No model is required for ordinary page work. Model notes do not publish the generated page or
authorize API execution; the page writer and actual platform permissions remain authoritative.
