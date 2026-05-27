# Locode Checklist

Use this checklist before finalizing Locode JSON definition output.

- Files are grouped by custom business capability folders such as `考勤申请/`, `考勤审批/`, `考勤记录/`, or `考勤设置/`.
- Output does not use root technical-layer folders like `api/`, `pages/`, `flow/`, `menu/`, or `db/` unless the user explicitly requested that layout.
- Each generated page/API/DB/flow file is located under the business capability folder that owns it.
- DB metadata is present for non-built-in business entities unless the user rejected metadata.
- Exactly one application-level `菜单.menu.json` is present for visible business entry pages unless the user rejected menus.
- Every page/API/DB/menu/flow document id and DB table node id is an 8-character lowercase hex short UUID.
- Output does not recreate built-in employees/personnel/users, organizations/units, roles, permissions, built-in menus, built-in metadata, or approval/workflow runtime capabilities.
- Workflow-related business files are created only when the user requested approval.
- Approval workflow output includes a todo list page, an approval handling page, and a `.flow.json` workflow document.
- Approval `.flow` interaction nodes reference the approval handling page through `properties.optCode`.
- The business folder contains the list page, form page, detail page, and related APIs needed by the requested workflow.
- The business folder contains DB metadata when that default applies; menu entries are centralized in root `菜单.menu.json`.
- Menu entries target visible list/todo/dashboard pages, not modal form/detail pages.
- Menu output is a single application-level document, not per-business files such as `员工菜单.menu.json` or `考勤申请菜单.menu.json`.
- Single-table APIs use metadata `query` and `update` nodes unless special logic requires SQL.
- Metadata `query`/`update` nodes use `config.tableId` equal to the generated 8-character DB table node id.
- List page owns query, filters, pagination, table data, and row action methods.
- List page opens add/edit through `Modal` and detail through `Drawer` or read-only `Modal`.
- List page row operations live in `Table.props.columns[].render`; a visible column titled `操作` without `render` is invalid.
- Each Modal/Drawer child uses `component: "Model"` with `props.fileId`.
- `Model.props.fileId` references an existing generated page id.
- Form page owns `loadDetail` and `handleSubmit`.
- Form page submit calls the save API through `callGateway`.
- Forms embedded through Modal/Drawer do not include visible save/cancel buttons in the form body by default. The parent Modal footer owns save/cancel, calls the child form with `callModuleMethod`, and reacts to the child `emit("save")`.
- Detail page loads by `params.id` and calls the detail API through `callGateway`.
- Dashboard/detail pages that show latest activity, operation logs, update records, progress records, or approval opinions use `Timeline` / `Timeline.Item`.
- Visible backend/admin pages apply `locode-page-theme` layout quality: themed page shell, Card/panel grouping, consistent spacing, dense tables/forms, and clear visual hierarchy.
- `style` and `props.style` are JSON objects, not stringified object literals.
- Every `callGateway.gatewayFileId` references an existing generated API id.
- API documents use `type: "api-gateway"` and include `start` and `end` nodes.
- Gateway `edges` reference existing node ids.
- Flow documents use `type: "workflow-flow"` and include valid `nodes` and `edges`.
- Flow `edges` reference existing workflow node ids.
- Query APIs return list data and pagination metadata.
- Save/delete mutations use request body data.
- Output contains only Locode JSON definition files unless the user asked for other artifacts.
