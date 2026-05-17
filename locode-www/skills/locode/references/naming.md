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
- `<业务>查询.api.json`
- `<业务>详情.api.json`
- `<业务>保存.api.json`
- `<业务>删除.api.json`

If the surrounding project already uses English slugs, keep the same business grouping and use:

- `<business>-list.page.json`
- `<business>-form.page.json`
- `<business>-detail.page.json`
- `<business>-query.api.json`
- `<business>-get.api.json`
- `<business>-save.api.json`
- `<business>-delete.api.json`

## Document IDs

- Use lowercase letters, digits, and hyphens.
- Put the business slug first.
- Use role suffixes: `-list`, `-form`, `-detail`, `-query`, `-get`, `-save`, `-delete`.
- Keep ids stable because pages reference APIs and nested pages by id.

Examples:

- `user-list`
- `user-form`
- `user-detail`
- `user-query`
- `user-get`
- `user-save`
- `user-delete`

## Page Methods

Use these method names unless the user gives existing names:

- List page: `query`, `handleSearch`, `handleReset`, `handleTableChange`, `handleOpenForm`, `handleEditRow`, `handleViewDetail`, `handleDeleteRow`.
- Form page: `loadDetail`, `handleSubmit`, `handleReset`, `handleCancel`.
- Detail page: `fetchDetail`.

## API Paths

Use noun-oriented paths under the business slug:

- Query: `GET /<business>/list`
- Detail: `GET /<business>/detail`
- Save: `POST /<business>/save`
- Delete: `POST /<business>/delete`

Keep `httpMethod` uppercase in Gateway start node config.
