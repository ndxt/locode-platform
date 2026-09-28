# Locode Naming Rules

Use this reference before choosing folders, file names, document ids, method names, or API paths.

## Folders

- Use one folder per custom business capability.
- Name folders with the user-facing Chinese business name when generating deliverables for Chinese users.
- For full systems, split by custom business capability before writing files. Example: `考勤申请/`, `考勤审批/`, `考勤记录/`, `考勤设置/`.
- Do not create folders or files for built-in employees/personnel/users, organizations/units, roles, or permissions unless the user explicitly asks for a custom extension.
- Do not split one business capability into separate technical-layer folders such as `pages/`, `api/`, `flow/`, `menu/`, or `db/` unless the user asks for that layout.
- Do not put all pages into a root `pages/` folder or all APIs into a root `api/` folder. A page and the APIs it calls should live in the same business capability folder.

## File Names

Prefer readable user-facing Chinese business names with a type suffix for generated deliverables:

- `<业务>列表.page.json`
- `<业务>表单.page.json`
- `<业务>详情.page.json`
- `<业务>待办.page.json`
- `<业务>审批处理.page.json`
- `<业务>流程.flow.json`
- `<业务>元数据.db.json`
- `<业务>查询.api.json`
- `<业务>详情.api.json`
- `<业务>保存.api.json`
- `<业务>删除.api.json`
- In live backend mode, no menu file is created; menus sync through `menu_list` and `menu_validate`, `menu_stage`, and confirmed `menu_commit`.
- In offline mode, `菜单.menu.json` is the single application-level menu document at the workspace root.

Do not default to English slugs such as `user-list.page.json`, `user-form.page.json`,
`user-query.api.json`, or `user-save.api.json` just because the physical table name, route path, or
metadata `propertyName` values are English. File names are for humans in the Locode file tree; JSON
document ids and static references still use generated ids.

Use English slugs only if the surrounding project already uses English file names or the user
explicitly asks for English. In that case, keep the same business grouping and use:

- `<business>-list.page.json`
- `<business>-form.page.json`
- `<business>-detail.page.json`
- `<business>-todo.page.json`
- `<business>-approve.page.json`
- `<business>-flow.flow.json`
- `<business>-metadata.db.json`
- `<business>-query.api.json`
- `<business>-get.api.json`
- `<business>-save.api.json`
- `<business>-delete.api.json`
- In offline mode, `menu.menu.json` only if the surrounding English project already uses English root menu names; otherwise keep `菜单.menu.json`.

## Document IDs

Use [artifact identity](artifact-identity.md) for allocation, backend/graph identity boundaries and
reference checks. Business meaning belongs in folder/file names, API paths and labels; do not
change an existing ID to make it resemble a naming example.

## Page Methods

Use these method names unless the user gives existing names:

- List page: `query`, `handleSearch`, `handleReset`, `handleTableChange`, `handleOpenForm`, `handleEditRow`, `handleViewDetail`, `handleDeleteRow`.
- Form page: `loadDetail`, `handleSubmit`, `handleReset`, `handleCancel`.
- Detail page: `fetchDetail`.
- Todo page: `queryTodo`, `handleOpenApproval`, `handleViewBusiness`.
- Approval handling page: `loadTask`, `handleApprove`, `handleReject`, `handleSubmitApproval`.

## Metadata Field Keys

- Physical table and column names stay in DB metadata and SQL-specific text.
- DB column `propertyName` is the page/API runtime key. Use it directly instead of calculating a camelCase key from physical `name`.
- The same `propertyName` must be used end to end across page `Form.Item.props.name`, table
  `dataIndex`, API public params, `__request_params`, `__request_body`, response objects,
  metadata list `queryParams` suffix keys, and `update.data`.

## API Paths

Use noun-oriented paths under the business slug:

- Query: `GET /<business>/list`
- Detail: `GET /<business>/detail`
- Save: `POST /<business>/save`
- Delete: `POST /<business>/delete`

Keep `httpMethod` uppercase in Gateway start node config.

## Examples

Preferred multi-capability layout:

```text
考勤申请/
  考勤申请元数据.db.json
  考勤申请列表.page.json
  考勤申请表单.page.json
  考勤申请查询.api.json
  考勤申请保存.api.json
考勤审批/
  考勤审批待办.page.json
  考勤审批处理.page.json
  考勤审批流程.flow.json
考勤记录/
  考勤记录元数据.db.json
  考勤记录列表.page.json
  考勤记录详情.page.json
  考勤记录查询.api.json
  考勤记录详情.api.json
菜单.menu.json  # offline only; live backend mode syncs ModuleInfo instead
```

Avoid this technical-layer layout unless explicitly requested:

```text
api/
pages/
flow/
menu/
```
