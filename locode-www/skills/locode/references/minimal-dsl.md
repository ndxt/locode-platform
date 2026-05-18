# Minimal Locode DSL

Use this as the first reference for ordinary Locode generation. It defines the smallest cross-file rules needed before reading one task-matched example.

## Business Set

A Locode business set is a group of JSON definition files in one business folder.

- `.db.json`: business metadata tables and table node ids.
- `.menu.json`: visible navigation entries and permission keys.
- `.page.json`: list, form, detail, todo, or approval handling pages.
- `.api.json`: Gateway APIs called by pages.
- `.flow.json`: workflow topology, only for explicit approval processes.

Use one folder per business capability. Do not split a normal capability into separate `pages/` and `apis/` folders unless the user asks for that layout.

For a full business system, first identify the business capabilities, then create one folder for each capability. Example capability folders for an attendance system are `员工/`, `考勤申请/`, `考勤审批/`, `考勤记录/`, and `考勤设置/`.

Do not create root technical-layer folders such as `api/`, `pages/`, `flow/`, `menu/`, or `db/` for generated deliverables. Those names describe file types, not business ownership. Put a capability's pages, APIs, metadata, menu, and flow files together under the same business folder.

## Ids

- DB/menu/page/API/flow document ids and DB table node ids are 8-character lowercase hex ids.
- Generate ids with `skill_locode_generate_locode_id` and `count`.
- Keep a key-to-id map such as `db`, `table`, `menu`, `list`, `form`, `detail`, `query`, `get`, `save`, and `delete`.
- Component ids, menu item ids, method names, Gateway node ids, workflow node ids, and edge ids are readable local ids, not 8-character document ids.

## Ordinary CRUD Shape

For a normal stored business entity, generate these files unless the user narrows the scope:

```text
<业务能力>/
  <业务能力>元数据.db.json
  <业务能力>菜单.menu.json
  <业务能力>列表.page.json
  <业务能力>表单.page.json
  <业务能力>详情.page.json
  <业务能力>查询.api.json
  <业务能力>详情.api.json
  <业务能力>保存.api.json
  <业务能力>删除.api.json
```

Only add `<业务能力>流程.flow.json`, `<业务能力>待办.page.json`, and `<业务能力>审批处理.page.json` when the user explicitly asks for approval.

For multi-capability systems, repeat this shape per business folder instead of collecting all `.api.json` files under one `api/` folder and all `.page.json` files under one `pages/` folder.

## Cross-File References

- Page to API: `callGateway.gatewayFileId` equals the target API document `id`.
- Page to page: `Model.props.fileId` equals the target page document `id`.
- API to DB metadata: Gateway `query`/`update` node `config.tableId` equals the DB table node `id`.
- Menu to page: menu `component` points to the visible page id when no file path convention is supplied.
- Flow to approval page: workflow interaction node `commonly.properties.optCode` points to the approval handling page id or workspace file option value.

## Page Roles

- List page owns query state, filters, table data, pagination, row actions, and dialog open/close.
- Form page owns edit loading, form submit, validation state, and save API calls.
- Detail page owns read-only loading and display.
- Form/detail module pages should be opened by a list page through `Modal` or `Drawer` with a nested `Model`.

## Read More Only When Needed

- Multi-file ownership or built-in capability boundaries: `references/file-relationships.md`.
- File names, method names, API path names, or manual id checks: `references/naming.md`.
- Final review and validation: `references/checklist.md` and `references/validation-rules.md`.
