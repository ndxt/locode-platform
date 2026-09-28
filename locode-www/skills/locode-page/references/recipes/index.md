# Page Recipes

Use this index to choose recipes when the applicable path is not already known. New page
structures first use `page-schema.md`; new/restructured list/form/detail roles also use
`page-patterns.md`. A local repair can read its matching recipe directly without loading every
role or recipe. For standard backend list/form/detail pages, prefer
`scripts/generate-page-template.mjs` and use recipes
only to extend or customize the generated output. Recipes are small PageSchema fragments
for common page capabilities. Load only the recipes needed for the page being generated,
then assemble one complete PageSchema JSON file.

## List page fragments

- `list-shell.md`: list state, lifecycle, root layout, and Table region skeleton.
- `list-query-method.md`: `query` method with `callGateway`, loading, table data, and pagination.
- `list-search-form.md`: search Form, `handleSearch`, `handleReset`, and filter state.
- `table-pagination.md`: Table `onChange` and `handleTableChange`.
- `table-row-actions.md`: standard Table action column with detail, edit, and delete buttons.
- `dialog-model-form.md`: add/edit Modal containing a nested `Model` form page.
- `drawer-model-detail.md`: detail Drawer containing a nested `Model` detail page.
- `delete-confirm.md`: single-row delete flow; includes batch delete only for explicit batch requests.
- `batch-selection.md`: opt-in row selection state and batch request wiring.

## Reusable module fragments

- `form-submit.md`: reusable form page with real primary key params, detail loading, and submit.
- `detail-load.md`: reusable detail page with real primary key watcher or lifecycle loading.
- `editable-detail-table.md`: form-owned editable Table detail rows, add/remove rows, disabled
  selected options, quantity validation, and submit value merging.

## Rich component fragments

- `agent-bubble.md`: add an application business assistant using the built-in `default` Profile,
  without creating or searching for a Profile file; floating and inline examples.
- `calendar-cell-template.md`: full-size Calendar date-cell templates, runtime context, selection
  handling, and attendance month-view guidance.

## Context and schema helpers

- `runtime-context.md`: runtime variables available in events, Table renders, dialogs, methods, Gateway callbacks, and watchers; JSON versus file-download actions.
- `context-schema.md`: existing-page input audits/prefill repair, minimum `paramsSchema`, `state.*.schema`, method `paramSchema`, and `returnSchema` guidance.

## Selection guide

- Standard list/form/detail: create a template spec and use `scripts/generate-page-template.mjs` first.
- Custom list: read `list-shell.md`, `list-query-method.md`, and `table-pagination.md`.
- Searchable list: add `list-search-form.md`.
- Row operations: add `table-row-actions.md`; add dialog recipes for each operation.
- Add/edit through an embedded child page: add `dialog-model-form.md` and `form-submit.md`.
- Add/edit/detail through visible page route jumps: pass the same real primary key in both `navigate.to.query` and `navigate.to.params`, and read `form-submit.md` / `detail-load.md`.
- Detail through an embedded child page: add `drawer-model-detail.md` and `detail-load.md`.
- Form pages with editable detail rows, line items, child-table rows, or "新增明细/申请详情":
  add `editable-detail-table.md`.
- Attendance, scheduling, duty roster, or booking month views: add
  `calendar-cell-template.md`.
- Delete: add `delete-confirm.md`.
- Batch operations: add `batch-selection.md` and the relevant request recipe only when explicitly requested.
- Expressions or callbacks: add `runtime-context.md`.
- Typed params/state/methods: add `context-schema.md`.

The complete examples in `references/examples/` are end-to-end anchors. Use them as
final comparison material, not as the default first reference.
