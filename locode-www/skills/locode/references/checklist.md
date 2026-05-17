# Locode Checklist

Use this checklist before finalizing Locode JSON definition output.

- Files are grouped by business logic.
- DB metadata is present for non-built-in business entities unless the user rejected metadata.
- Menu JSON is present for visible business entry pages unless the user rejected menus.
- Every page/API/DB/menu document id is an 8-character lowercase hex short UUID.
- Output does not recreate built-in users, organizations, roles, permissions, menus, metadata, or approval/workflow capabilities.
- Workflow-related business files are created only when the user requested approval.
- Approval workflow output includes a todo list page and an approval handling page.
- The business folder contains the list page, form page, detail page, and related APIs needed by the requested workflow.
- The business folder contains DB metadata and menu JSON when those defaults apply.
- Menu entries target visible list/todo/dashboard pages, not modal form/detail pages.
- Single-table APIs use metadata `query` and `update` nodes unless special logic requires SQL.
- List page owns query, filters, pagination, table data, and row action methods.
- List page opens add/edit through `Modal` and detail through `Drawer` or read-only `Modal`.
- Each Modal/Drawer child uses `component: "Model"` with `props.fileId`.
- `Model.props.fileId` references an existing generated page id.
- Form page owns `loadDetail` and `handleSubmit`.
- Form page submit calls the save API through `callGateway`.
- Detail page loads by `params.id` and calls the detail API through `callGateway`.
- Every `callGateway.gatewayFileId` references an existing generated API id.
- API documents use `type: "api-gateway"` and include `start` and `end` nodes.
- Gateway `edges` reference existing node ids.
- Query APIs return list data and pagination metadata.
- Save/delete mutations use request body data.
- Output contains only Locode JSON definition files unless the user asked for other artifacts.
