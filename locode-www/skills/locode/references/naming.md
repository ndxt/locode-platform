# Locode Naming Rules

Use this reference before choosing folders, file names, document ids, method names, or API paths.

## Folders

- Use one folder per business capability.
- Name folders with the user-facing Chinese business name when generating deliverables for Chinese users.
- Do not split one business capability into separate `pages/` and `apis/` folders unless the user asks for that layout.

## File Names

Prefer readable business names with a type suffix:

- `<业务>列表.page.json`
- `<业务>表单.page.json`
- `<业务>详情.page.json`
- `<业务>待办.page.json`
- `<业务>审批处理.page.json`
- `<业务>流程.flow.json`
- `<业务>元数据.db.json`
- `<业务>菜单.menu.json`
- `<业务>查询.api.json`
- `<业务>详情.api.json`
- `<业务>保存.api.json`
- `<业务>删除.api.json`

If the surrounding project already uses English slugs, keep the same business grouping and use:

- `<business>-list.page.json`
- `<business>-form.page.json`
- `<business>-detail.page.json`
- `<business>-todo.page.json`
- `<business>-approve.page.json`
- `<business>-flow.flow.json`
- `<business>-metadata.db.json`
- `<business>-menu.menu.json`
- `<business>-query.api.json`
- `<business>-get.api.json`
- `<business>-save.api.json`
- `<business>-delete.api.json`

## Document IDs

- Use an 8-character lowercase hex short UUID: `/^[0-9a-f]{8}$/`.
- Generate ids with the active skill's declarative `generate_locode_id` tool; after the skill loads, the runtime tool name follows `skill_<skill-name>_generate_locode_id`.
- Call the declarative id tool once with `count` set to the number of required ids. The tool returns an id array; record a key-to-id map in the same order, such as `db`, `table`, `menu`, `list`, `form`, `detail`, `todo`, `approve`, `flow`, `query`, `get`, `save`, and `delete`.
- Check manually supplied ids against the same 8-character lowercase hex pattern before using them.
- Do not put business slugs, role suffixes, uppercase letters, or hyphens in JSON document ids.
- Keep ids unique within the generated output root and stable after creation because pages reference APIs and nested pages by id.
- Business meaning belongs in folder names, file names, API paths, and `name`.
- This rule applies to page/API/DB/menu/flow document ids, DB table node ids, `query.config.tableId`, `update.config.tableId`, and their references. Component ids, menu item ids, method names, Gateway node ids, workflow graph node ids, and edge ids follow their own contract/readability rules.

Examples:

- `82e4a1c9`
- `5b7d2f10`
- `c3a9e460`
- `9f1b6a72`
- `7a3e9b24`

## Page Methods

Use these method names unless the user gives existing names:

- List page: `query`, `handleSearch`, `handleReset`, `handleTableChange`, `handleOpenForm`, `handleEditRow`, `handleViewDetail`, `handleDeleteRow`.
- Form page: `loadDetail`, `handleSubmit`, `handleReset`, `handleCancel`.
- Detail page: `fetchDetail`.
- Todo page: `queryTodo`, `handleOpenApproval`, `handleViewBusiness`.
- Approval handling page: `loadTask`, `handleApprove`, `handleReject`, `handleSubmitApproval`.

## API Paths

Use noun-oriented paths under the business slug:

- Query: `GET /<business>/list`
- Detail: `GET /<business>/detail`
- Save: `POST /<business>/save`
- Delete: `POST /<business>/delete`

Keep `httpMethod` uppercase in Gateway start node config.
