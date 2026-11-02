# Minimal Locode DSL

Use this reference when cross-file roles or field naming are unclear; it is not required before
every generation task.

## Choose the needed artifacts

This is a catalog, not a mandatory file set. Reuse existing artifacts and choose only what the
requested behavior needs: database metadata, API, page/mobile/React page, workflow or menu. A single
API edit does not require a page, DB design, ontology, directory or menu. PageSchema is a useful
page default; supported TSX needs no reason token. Add approval/batch/navigation only when needed.

Use the project's existing folders and descriptive naming. Grouping a capability together can help,
but technical folders, English names and a flat small project are valid choices. Do not create or
rename folders merely to enforce a template. Live menus use native ModuleInfo tools; offline menu
files are needed only for requested file-based navigation.

Use `artifact-identity.md` for document-specific identity rules. Preserve real file IDs and only
write a root `id` when the schema defines it. Allocate identities before referencing the new
artifacts, not an entire future application's ID map before work can begin. Local node/component
IDs remain local to their document.

## Cross-File References

- Page to API: `callGateway.gatewayFileId` equals the target API document `id`.
- Page to page: `Model.props.fileId` equals the target page document `id`.
- Visible page route navigation: `navigate.to.pageId` or `navigate.to.fileId` equals the target
  page document `id`; pass URL params through `navigate.to.query` / `navigate.to.params`.
- The target document `id` must be the target file's actual `fileId`; do not use file names, paths, or temporary aliases in static references.
- API to DB metadata: Gateway `query`/`update` node `config.tableId` equals the DB table node `id`.
- Menu to page: menu `component` points to the visible page id when no file path convention is supplied; live backend sync persists this as ModuleInfo `pageCode`.
- Flow to approval page: workflow interaction node `commonly.properties.optCode` points to the approval handling page id or workspace file option value.

## Metadata Field Names

- DB metadata columns keep physical names in `.db.json` column `name`, usually uppercase snake case or the existing database style.
- DB metadata column `propertyName` is the runtime field key used by pages and Gateway APIs.
- Use `propertyName` for `Form.Item.props.name`, table `dataIndex` / `rowKey`, detail
  expressions, page params/state, API params/body fields, response fields, metadata list
  `queryParams` keys with backend suffixes such as `(like)userName_lk`, and `update.data`.
- Do not re-derive a camelCase key from physical `name` when `propertyName` exists.

## Page Roles

- List page owns query state, filters, table data, pagination, row actions, and dialog open/close.
- Form page owns edit loading, form submit, validation state, and save API calls.
- Query and submit forms collect values through named `Form.Item` fields. Search Forms pass `Form.events.onFinish` `event` values into `handleSearch`; submit Forms pass them into `handleSubmit`.
- Detail page owns read-only loading and display.
- Choose a useful viewport for the actual page. Fixed `1200 × 800` is one list/table example;
  content/fill dimensions can suit form/detail pages. Do not override project layout to satisfy a template.
- Form/detail module pages are opened by a list page through `Modal` or `Drawer` with a nested
  `Model` by default. When the user asks for page route jumps, list actions use `navigate` instead
  and the list page does not need `dialogs`.
- Page `dialogs`, when used, must be an array of `Modal` / `Drawer` SchemaNodes, not an object keyed by dialog id.
- Ordinary CRUD means add, edit, view, list, and single-row delete. Do not add batch delete,
  `rowSelection`, `selectedRowKeys`, `selectedRows`, or `handleBatchDelete` unless the user
  explicitly asks for batch/bulk/multi-select operations.
- Metadata-backed CRUD uses the real primary key `propertyName` end to end. If the primary key is
  `userCode`, list row actions pass `userCode`, form/detail pages accept `params.userCode`, detail
  calls send `{ userCode: params.userCode }`, delete sends `{ userCode: params.record.userCode }`,
  and save includes `userCode` on edit. Use `id` only when the metadata primary key is actually
  named `id`.
- If required/not-null metadata fields are hidden from the form, pass safe submit defaults:
  metadata `defaultValue` first; current timestamp for hidden audit datetime fields such as
  `addTime` / `createTime` on create and `updateTime` / `modifyTime` on save; no guessed values for
  other hidden required fields.

## Read More Only When Needed

- Multi-file ownership or built-in capability boundaries: `references/file-relationships.md`.
- File names, method names, API path names, or manual id checks: `references/naming.md`.
- Standard backend CRUD pages: `locode-page/scripts/generate-page-template.mjs` is an optional starting point.
- API query/save/delete behavior: use `locode-api` recipes, not full historical examples.
- Final review and validation: `references/checklist.md` and `references/validation-rules.md`.
