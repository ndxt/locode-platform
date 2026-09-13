# Minimal Locode DSL

Use this as the first reference for ordinary Locode generation. It defines the smallest cross-file
rules needed before routing to specialized skills and small recipes.

## Business Set

A Locode business set is a group of JSON definition files for custom business capabilities.

- `.db.json`: business metadata tables and table node ids.
- Menu entries: in live Locode backend mode, sync through `menu_list` and `menu_validate`, `menu_stage`, and confirmed `menu_commit`; in offline/file-only mode, use one application-level `菜单.menu.json` document for visible navigation entries and permission keys.
- `.page.json`: list, form, detail, todo, or approval handling pages.
- `.page.tsx`: optional React Page code drafts, only when the user explicitly asks for TSX/code
  pages or the requested UI is impractical to express as PageSchema JSON.
- `.api.json`: Gateway APIs called by pages.
- `.flow.json`: workflow topology, only for explicit approval processes.

Use one folder per custom business capability. Do not split a normal capability into separate `pages/` and `apis/` folders unless the user asks for that layout.

For a full business system, first identify the custom business capabilities, then create one folder for each capability. Example capability folders for an attendance system are `考勤申请/`, `考勤审批/`, `考勤记录/`, and `考勤设置/`.

Do not create default folders or files for built-in employees/personnel/users, organizations/units, roles, or permissions. Use reference fields such as applicant, approver, user code, employee name, organization code, or role code when business data needs them.

Do not create root technical-layer folders such as `api/`, `pages/`, `flow/`, `menu/`, or `db/` for generated deliverables. Those names describe file types, not business ownership. Put a capability's pages, APIs, metadata, and flow files together under the same business folder. In live backend mode, sync menus to backend ModuleInfo; in offline mode, put the single application menu document at the workspace root as `菜单.menu.json`.

## Ids

- Ordinary workspace documents (requirements, DB designs, ontology and other JSON documents) use UUID32 remote document ids. Page/API/flow identifiers follow their existing backend contracts; use `id_generate` for new identifiers and preserve imported or existing ids, which need not be short hexadecimal strings.
- Generate ids with `id_generate` and `count`.
- Keep a key-to-id map such as `menu`, `db`, `table`, `list`, `form`, `detail`, `query`, `get`, `save`, and `delete`.
- For new files, the generated document id is the real workspace/backend `fileId`; write it as the JSON top-level `id` before creating the file.
- For existing files, preserve the existing real `fileId` / top-level `id` and do not regenerate document ids.
- Component ids, menu item ids, method names, Gateway node ids, workflow node ids, and edge ids are readable local ids, not 12-character document ids.

## Ordinary CRUD Shape

For a normal stored business entity, generate these files unless the user narrows the scope:

```text
  <业务能力>/
  <业务能力>元数据.db.json
  <业务能力>列表.page.json
  <业务能力>表单.page.json
  <业务能力>详情.page.json
  <业务能力>查询.api.json
  <业务能力>详情.api.json
  <业务能力>保存.api.json
  <业务能力>删除.api.json
菜单.menu.json  # offline only; live backend mode syncs ModuleInfo instead
```

Only add `<业务能力>流程.flow.json`, `<业务能力>待办.page.json`, and `<业务能力>审批处理.page.json` when the user explicitly asks for approval.

For multi-capability systems, repeat this shape per business folder instead of collecting all `.api.json` files under one `api/` folder and all `.page.json` files under one `pages/` folder.

For menus, do not repeat the shape per business folder. In live backend mode, sync all visible business entries to backend ModuleInfo. In offline mode, maintain one root `菜单.menu.json` that contains all visible business entries.

For Chinese business output, use these Chinese business-description file names by default. Do not
default to English slugs such as `user-list.page.json` or `user-query.api.json` just because the
physical table, route path, or runtime field keys are English.

React Page code drafts use the same Chinese business-description naming with `.page.tsx`, such as
`报销单.page.tsx`, but they remain opt-in exceptions to the default JSON page flow.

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
- New page JSON must include `viewport`: list/table pages use fixed `1200 × 800`; form/detail pages use content mode with fill width so editor chrome displays `100% × auto`.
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
- Standard backend CRUD pages: use `locode-page/scripts/generate-page-template.mjs` first.
- API query/save/delete behavior: use `locode-api` recipes, not full historical examples.
- Final review and validation: `references/checklist.md` and `references/validation-rules.md`.
