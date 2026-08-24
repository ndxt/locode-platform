# Locode File Relationships

Use this reference when a task creates or reviews multiple Locode JSON files.

## Built-In Capability Boundary

Do not generate folders, business metadata, pages, menus, APIs, or workflow files for these system capabilities:

- Employees, personnel, users, and user management.
- Organizations, units, and departments.
- Roles and role management.
- Permissions and permission management.
- Approval/workflow runtime metadata and built-in approval APIs.

These capabilities are already integrated by Locode. Use reference fields when a business definition needs applicant, approver, employee, organization, role, permission, or approval data. Only create files for a custom business extension when the user explicitly asks for that extension.

Use platform components for those references: `DictionaryPicker`, `UserPicker`, `UnitPicker`, and,
only when explicitly required, `UnitUserPicker`. Do not generate local option APIs or tables for
dictionary entries, users, units, or organization-person combinations.

## Approval Workflow Boundary

Create workflow-related business files only when the requested business process explicitly needs approval. Do not add workflow files for ordinary CRUD, list, form, or detail pages.

When approval is required, the business folder must include:

- A todo list page for pending approval tasks.
- An approval handling page for approve/reject or submit approval actions.
- A standalone `<业务>流程.flow.json` workflow definition.
- Any business list/form/detail pages needed by the same capability.
- Gateway API files only when custom business approval operations are required; otherwise use the integrated approval/workflow capabilities.

## Default DB And Menu Files

For ordinary custom business capabilities, create DB metadata unless the user explicitly rejects it. For visible navigation, sync backend ModuleInfo in live Locode backend mode; create or update one application-level menu document named `菜单.menu.json` only in offline/file-only mode.

- DB metadata owns business table definitions used by single-table Gateway `query` and `update` nodes.
- Live backend ModuleInfo owns visible entry points for all generated list, todo, or dashboard pages in the application; offline `菜单.menu.json` is the fallback file representation.
- Do not create visible menus for form/detail module pages that are opened through Modal/Drawer.
- Do not create metadata or menus for built-in employee/user, organization/unit, role, permission, or approval runtime capabilities.
- Do not create separate per-capability menu files such as `考勤申请菜单.menu.json`, `考勤审批菜单.menu.json`, or `员工菜单.menu.json`.

## Business Folder Shape

Group files by business logic. A folder is a custom business capability such as `考勤申请`, `考勤审批`, `考勤记录`, `考勤设置`, or `合同管理`.

For a multi-capability system, create multiple business folders rather than technical-layer folders. Example: `考勤申请/`, `考勤审批/`, `考勤记录/`, and `考勤设置/`. Do not place all APIs in `api/`, all pages in `pages/`, all flows in `flow/`, or all menus in `menu/` unless the user explicitly asks for that technical layout.

Recommended folder contents:

- List page: the entry page for search, table display, and row actions.
- Form page: nested by the list page for add/edit.
- Detail page: nested by the list page for read-only detail.
- DB metadata: business tables used by ordinary CRUD APIs.
- Query API: called by the list page.
- Detail API: called by form/detail pages when loading an existing record.
- Save API: called by the form page.
- Delete API: called by the list page after confirmation.
- Approval workflow file: required only for approval processes.
- Todo page: visible entry for pending approval tasks.
- Approval handling page: opened from todo/list and referenced by `.flow` interaction nodes.

Example:

```text
考勤申请/
  考勤申请元数据.db.json
  考勤申请列表.page.json
  考勤申请表单.page.json
  考勤申请详情.page.json
  考勤申请查询.api.json
  考勤申请详情.api.json
  考勤申请保存.api.json
  考勤申请删除.api.json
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

## Ownership Rules

- The list page owns table data, pagination, filters, selected rows, and row action methods.
- The list page owns dialog open/close state through Modal/Drawer actions.
- The form page owns form state, loading detail for edit mode, validation submit, and save API calls.
- The detail page owns detail loading and read-only presentation.
- API documents own request parsing, gateway node flow, and returned data shape.
- DB metadata owns table/column definitions and relations.
- Live backend ModuleInfo owns visible navigation entries; offline root `菜单.menu.json` owns visible navigation entries and menu permission keys.
- Workflow `.flow.json` owns approval process topology, node assignment, and transitions.
- Todo page owns pending approval task query and opens the approval handling page.
- Approval handling page owns approval detail display and approve/reject user interaction.

## Reference Rules

- Page to API: use `callGateway.gatewayFileId` with the target API document `id`.
- Page to page: use a `Model` component with `props.fileId` equal to the target page document `id`.
- Page route jump: use a `navigate` action with `to.pageId` or `to.fileId` equal to the target page
  document `id` only when the user should move to another visible application page. Use
  `to.query` / `to.params` for URL parameters.
- For new generated files, the target document `id` is also the real workspace/backend `fileId`; references must use that actual id, not a file name, file path, or temporary alias.
- For existing files, preserve and reference the existing real `fileId` / document `id`; do not regenerate ids during edits.
- API to metadata: use Gateway `query`/`update` node `config.tableId` equal to the intended metadata table node `id`; generated table node ids must be 12-character lowercase hex ids.
- Menu to page: use menu item `component` equal to the page document id in live backend mode; this becomes ModuleInfo `pageCode`. In generated offline JSON, prefer the visible page document id unless an existing offline menu file already uses a different legacy convention.
- Flow to approval page: use `.flow` `commonly.properties.optCode` equal to the approval handling page id or workspace file option value.
- List to form: by default open a `Modal`, store the selected row or empty payload, and render the
  form page through `Model`. If the user asks for page route jumps, use `navigate` to the form page
  instead.
- List to detail: by default open a `Drawer` or read-only `Modal`, store the selected row, and
  render the detail page through `Model`. If the user asks for page route jumps, use `navigate` to
  the detail page instead.
- Todo to approval handling: open a `Modal` or `Drawer`, pass task/business ids, and render the approval handling page through `Model`.
- Form to list refresh: the form should expose success through its own method behavior. The containing list may refresh after dialog close if the runtime supports parent callbacks.

## Common Flow

1. DB metadata defines the business table, primary key, generation rules, and reference behavior.
   For existing published metadata, inspect catalogs and preview/confirm only allowlisted field
   behavior through the exact dictionary/metadata MCP tools.
2. Gateway query/detail APIs keep reference codes and expose normalized read-only display
   properties; save/delete APIs submit codes only. A manual mapping/append derivation uses at least
   `dict(catalogCode, value)`.
3. Live backend ModuleInfo, or offline root `菜单.menu.json`, points to visible list, todo, or dashboard pages.
4. List page `query` calls the query API and writes `tableData` plus `pagination` using backend fields `pageNo/pageSize/totalRows`. Reference columns display `reference.displayPropertyName` but keep the code property as `column.key` for backend sorting. Keep these names in page state; do not ask the backend to return AntD `current/total`.
5. Add button calls `handleOpenForm`, opening the form dialog with empty params or navigating to the form page with empty query in route-jump mode.
6. Edit button calls `handleEditRow(record)`, passing the real metadata primary key, for example `{ userCode: record.userCode }`, through the dialog payload or `navigate.to.query`.
7. View button calls `handleViewDetail(record)`, passing the same real metadata primary key to the detail page.
8. Form page `loadDetail` calls the detail API when that primary key param exists, for example `params.userCode`.
9. Form page `handleSubmit(values)` calls the save API.
10. Delete action confirms first, then calls the delete API with the real primary key field and refreshes the list. Batch delete is generated only for explicit batch/bulk/multi-select requests.
11. Approval-only: `.flow` defines `start -> commonly -> end` or the requested process topology.
12. Approval-only: todo page lists pending tasks and opens the approval handling page.
13. Approval-only: `.flow` `commonly.properties.optCode` references the approval handling page.
