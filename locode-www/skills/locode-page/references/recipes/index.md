# Page Recipes

Read this index after `page-schema.md` and `page-patterns.md`. For standard backend
list/form/detail pages, prefer `scripts/generate-page-template.mjs` and use recipes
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
- `delete-confirm.md`: single-row delete and batch delete flows.
- `batch-selection.md`: row selection state and batch request wiring.

## Reusable module fragments

- `form-submit.md`: reusable form page with `params.id`, detail loading, and submit.
- `detail-load.md`: reusable detail page with `params.id` watcher or lifecycle loading.

## Context and schema helpers

- `runtime-context.md`: runtime variables available in events, Table renders, dialogs, methods, Gateway callbacks, and watchers.
- `context-schema.md`: minimum `paramsSchema`, `state.*.schema`, method `paramSchema`, and `returnSchema` guidance.

## Selection guide

- Standard list/form/detail: create a template spec and use `scripts/generate-page-template.mjs` first.
- Custom list: read `list-shell.md`, `list-query-method.md`, and `table-pagination.md`.
- Searchable list: add `list-search-form.md`.
- Row operations: add `table-row-actions.md`; add dialog recipes for each operation.
- Add/edit through a child page: add `dialog-model-form.md` and `form-submit.md`.
- Detail through a child page: add `drawer-model-detail.md` and `detail-load.md`.
- Delete: add `delete-confirm.md`.
- Batch operations: add `batch-selection.md` and the relevant request recipe.
- Expressions or callbacks: add `runtime-context.md`.
- Typed params/state/methods: add `context-schema.md`.

The complete examples in `references/examples/` are end-to-end anchors. Use them as
final comparison material, not as the default first reference.
