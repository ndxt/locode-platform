# Locode Checklist

Use this checklist before finalizing Locode JSON definition output.

- Files are grouped by business logic.
- Every page/API document id is an 8-character lowercase hex short UUID.
- Output does not recreate built-in users, organizations, roles, permissions, or approval/workflow capabilities.
- Workflow-related business files are created only when the user requested approval.
- Approval workflow output includes a todo list page and an approval handling page.
- The business folder contains the list page, form page, detail page, and related APIs needed by the requested workflow.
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
