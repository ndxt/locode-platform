# Locode File Relationships

Use this reference when a task creates or reviews multiple Locode JSON files.

## Built-In Capability Boundary

Do not generate business metadata, pages, menus, or APIs for these system capabilities:

- Users and user management.
- Organizations and units.
- Roles.
- Permissions.
- Approval/workflow runtime metadata and approval APIs.

These capabilities are already integrated by Locode. Use them directly when a business definition needs user, organization, role, permission, or approval data. Only create files for a custom business extension when the user explicitly asks for that extension.

## Approval Workflow Boundary

Create workflow-related business files only when the requested business process explicitly needs approval. Do not add workflow files for ordinary CRUD, list, form, or detail pages.

When approval is required, the business folder must include:

- A todo list page for pending approval tasks.
- An approval handling page for approve/reject or submit approval actions.
- Any business list/form/detail pages needed by the same capability.
- Gateway API files only when custom business approval operations are required; otherwise use the integrated approval/workflow capabilities.

## Default DB And Menu Files

For ordinary business capabilities, create DB metadata and menu JSON unless the user explicitly rejects them.

- DB metadata owns business table definitions used by single-table Gateway `query` and `update` nodes.
- Menu JSON owns visible entry points for list, todo, or dashboard pages.
- Do not create visible menus for form/detail module pages that are opened through Modal/Drawer.
- Do not create metadata or menus for built-in user, organization, role, permission, or approval runtime capabilities.

## Business Folder Shape

Group files by business logic. A folder is a business capability such as `用户`, `考勤审批`, or `合同管理`.

Recommended folder contents:

- List page: the entry page for search, table display, and row actions.
- Form page: nested by the list page for add/edit.
- Detail page: nested by the list page for read-only detail.
- DB metadata: business tables used by ordinary CRUD APIs.
- Menu JSON: visible entry page menu for the business capability.
- Query API: called by the list page.
- Detail API: called by form/detail pages when loading an existing record.
- Save API: called by the form page.
- Delete API: called by the list page after confirmation.

Example:

```text
考勤/
  考勤元数据.db.json
  考勤菜单.menu.json
  考勤列表.page.json
  考勤表单.page.json
  考勤详情.page.json
  考勤查询.api.json
  考勤详情.api.json
  考勤保存.api.json
  考勤删除.api.json
```

## Ownership Rules

- The list page owns table data, pagination, filters, selected rows, and row action methods.
- The list page owns dialog open/close state through Modal/Drawer actions.
- The form page owns form state, loading detail for edit mode, validation submit, and save API calls.
- The detail page owns detail loading and read-only presentation.
- API documents own request parsing, gateway node flow, and returned data shape.
- DB metadata owns table/column definitions and relations.
- Menu JSON owns visible navigation entries and menu permission keys.

## Reference Rules

- Page to API: use `callGateway.gatewayFileId` with the target API document `id`.
- Page to page: use a `Model` component with `props.fileId` equal to the target page document `id`.
- API to metadata: use Gateway `query`/`update` node `config.tableId` equal to the intended metadata table id.
- Menu to page: use menu `component` equal to the page file option value; in generated JSON, prefer the page document id when no filePath convention is provided.
- List to form: open a `Modal`, store the selected row or empty payload, and render the form page through `Model`.
- List to detail: open a `Drawer` or read-only `Modal`, store the selected row, and render the detail page through `Model`.
- Form to list refresh: the form should expose success through its own method behavior. The containing list may refresh after dialog close if the runtime supports parent callbacks.

## Common Flow

1. DB metadata defines the business table and its primary key.
2. Gateway query/detail/save/delete APIs use metadata `query` and `update` nodes for ordinary single-table CRUD.
3. Menu JSON points to the visible list page.
4. List page `query` calls the query API and writes `tableData` and `pagination`.
5. Add button calls `handleOpenForm`, opening the form dialog with empty params.
6. Edit button calls `handleEditRow(record)`, opening the form dialog with `{ id: record.id }`.
7. View button calls `handleViewDetail(record)`, opening a detail drawer with `{ id: record.id }`.
8. Form page `loadDetail` calls the detail API when `params.id` exists.
9. Form page `handleSubmit(values)` calls the save API.
10. Delete action confirms first, then calls the delete API and refreshes the list.
