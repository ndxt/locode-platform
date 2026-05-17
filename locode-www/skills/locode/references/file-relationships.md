# Locode File Relationships

Use this reference when a task creates or reviews multiple Locode JSON files.

## Built-In Capability Boundary

Do not generate business metadata, pages, or APIs for these system capabilities:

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

## Business Folder Shape

Group files by business logic. A folder is a business capability such as `用户`, `考勤审批`, or `合同管理`.

Recommended folder contents:

- List page: the entry page for search, table display, and row actions.
- Form page: nested by the list page for add/edit.
- Detail page: nested by the list page for read-only detail.
- Query API: called by the list page.
- Detail API: called by form/detail pages when loading an existing record.
- Save API: called by the form page.
- Delete API: called by the list page after confirmation.

Example:

```text
用户/
  用户列表.page.json
  用户表单.page.json
  用户详情.page.json
  用户查询.api.json
  用户详情.api.json
  用户保存.api.json
  用户删除.api.json
```

## Ownership Rules

- The list page owns table data, pagination, filters, selected rows, and row action methods.
- The list page owns dialog open/close state through Modal/Drawer actions.
- The form page owns form state, loading detail for edit mode, validation submit, and save API calls.
- The detail page owns detail loading and read-only presentation.
- API documents own request parsing, gateway node flow, and returned data shape.

## Reference Rules

- Page to API: use `callGateway.gatewayFileId` with the target API document `id`.
- Page to page: use a `Model` component with `props.fileId` equal to the target page document `id`.
- List to form: open a `Modal`, store the selected row or empty payload, and render the form page through `Model`.
- List to detail: open a `Drawer` or read-only `Modal`, store the selected row, and render the detail page through `Model`.
- Form to list refresh: the form should expose success through its own method behavior. The containing list may refresh after dialog close if the runtime supports parent callbacks.

## Common Flow

1. List page `query` calls the query API and writes `tableData` and `pagination`.
2. Add button calls `handleOpenForm`, opening the form dialog with empty params.
3. Edit button calls `handleEditRow(record)`, opening the form dialog with `{ id: record.id }`.
4. View button calls `handleViewDetail(record)`, opening a detail drawer with `{ id: record.id }`.
5. Form page `loadDetail` calls the detail API when `params.id` exists.
6. Form page `handleSubmit(values)` calls the save API.
7. Delete action confirms first, then calls the delete API and refreshes the list.
