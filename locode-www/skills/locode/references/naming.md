# Locode naming guidance

Use project/user conventions. Business grouping and descriptive Chinese names can improve a new
project, but are not a requirement to create folders or rename existing work. Technical folders,
English names or a flat small project are valid. Do not add artifacts merely to fill a naming set.

Keep the file suffix that the selected host/schema uses, such as `.page.json`, `.mobile.json`,
`.api.json`, `.flow.json` or `.page.tsx`. Use distinct, readable names for the actual requested roles.
Live menus are native ModuleInfo records; an offline menu document is needed only for a requested
file-based navigation delivery. Do not recreate built-in user/organization/permission modules.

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
