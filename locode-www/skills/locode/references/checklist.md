# Locode Checklist

Use this checklist before finalizing Locode JSON definition output.

- For long tasks, the root plan covers the full agreed scope, stable IDs, stage results, remaining
  items and separate semantic concerns; planned and delivered counts reconcile.
- Each completed stage's documents and artifacts, including live table drafts, have authoritative
  backend readback evidence; the updated plan itself was synchronized and read back.
- For model-backed work, saved evidence maps requirements/model elements to concrete artifact
  fields/nodes and checks; structural validation is not reported as full semantic acceptance.

- Files are grouped by custom business capability folders such as `考勤申请/`, `考勤审批/`, `考勤记录/`, or `考勤设置/`.
- Output does not use root technical-layer folders like `api/`, `pages/`, `flow/`, `menu/`, or `db/` unless the user explicitly requested that layout.
- Each generated page/API/DB/flow file is located under the business capability folder that owns it.
- DB metadata is present for non-built-in business entities unless the user rejected metadata.
- In live backend mode, visible business entry pages were synced through `menu_list` and `menu_validate`, `menu_stage`, and confirmed `menu_commit`; in offline mode, exactly one application-level `菜单.menu.json` is present unless the user rejected menus.
- Document IDs are stable and match their actual backend targets; graph node IDs remain local. See `artifact-identity.md`.
- Output does not recreate built-in employees/personnel/users, organizations/units, roles, permissions, built-in menus, built-in metadata, or approval/workflow runtime capabilities.
- Workflow-related business files are created only when the user requested approval.
- Approval workflow output includes a todo list page, an approval handling page, and a `.flow.json` workflow document.
- Approval `.flow` interaction nodes reference the approval handling page through `properties.optCode`.
- The business folder contains the list page, form page, detail page, and related APIs needed by the requested workflow.
- The business folder contains DB metadata when that default applies; menu entries are centralized in backend ModuleInfo for live mode or root `菜单.menu.json` for offline mode.
- Menu entries target visible list/todo/dashboard pages, not modal form/detail pages.
- Offline menu output is a single application-level document, not per-business files such as `员工菜单.menu.json` or `考勤申请菜单.menu.json`.
- Single-table APIs use metadata `query` and `update` nodes unless special logic requires SQL.
- Metadata `query`/`update` nodes use the independently read target context `metadataTableId`, never an ER graph node or draft table ID.
- Page/API runtime field keys use metadata column `propertyName`, while raw physical column names stay in `.db.json` metadata, table creation, or SQL-only contexts.
- Existing metadata behavior edits were previewed through
  `mcp__locode_db__update_metadata_columns`, dictionary catalogs were read through the exact
  dictionary tools, and confirmed writes were followed by a DB context refresh/re-read.
- Dictionary/user/unit references retain code values in forms/search/save/sort. List/detail and API
  responses use the normalized read-only display property; system pickers replace local option
  APIs, and `UnitUserPicker` appears only for explicit organization-person selection.
- List page owns query, filters, pagination, table data, and row action methods.
- List page `state.pagination` uses `pageNo`, `pageSize`, and `totalRows`; `current` and `total` are only AntD Table/Pagination prop names.
- List page `state.sorter` uses `sort` and `order`; sortable columns map AntD
  `(sorter.columnKey || sorter.field)/order` into Gateway query params `sort/order`, so a displayed
  `*Desc` column still sorts by its code key.
- List page Table props do not bind `pagination` directly to `"{{ state.pagination }}"`; map `pageNo` to AntD `current` and `totalRows` to AntD `total`.
- List search fields are named `Form.Item` nodes, the search button submits the Form, and `Form.events.onFinish` passes `event` values into `handleSearch`.
- Page component ActionChains are stored only in `events`; nested callbacks use dotted event keys such as `rowSelection.onChange`, not `props.rowSelection.onChange`.
- Standard backend list/form/detail pages use the page template generator shape or manually match it when scripts cannot run.
- List page layout is vertical: full-width search Card, full-width table Card, toolbar inside table Card, and Table as the visual priority.
- List page height chain is complete: root fills the available page height, search Card is fixed-height content, table Card and its `props.styles.body` are flex columns, table region flexes to the remaining height, and Table sets both `props.style.height: "100%"` and `props.scroll.y`.
- List page opens add/edit through `Modal` and detail through `Drawer` or read-only `Modal`, unless the user explicitly requested page route jumps; route-jump lists use `navigate` and pass the real primary key in `to.query`.
- Ordinary CRUD does not include batch delete. `rowSelection`, `selectedRowKeys`, `selectedRows`, `handleBatchDelete`, and `批量删除` appear only for explicit batch/bulk/multi-select requests.
- List page row operations live in `Table.props.columns[].render`; a visible column titled `操作` without `render`, `fixed: "right"`, and a stable width is invalid.
- Each Modal/Drawer child uses `component: "Model"` with `props.fileId`.
- `Model.props.fileId` references an existing generated page id.
- Form page owns `loadDetail` and `handleSubmit`.
- Metadata-backed form/detail pages use the real primary key param, for example `params.userCode`; `params.id` is correct only when the metadata primary key is actually `id`.
- Edit form detail success updates `state.formValues` and writes visible form fields with `setFormField` or an equivalent supported action.
- Hidden required/not-null metadata fields have safe submit defaults, or the generation reports that the field must be rendered/provided.
- Form page submit calls the save API through `callGateway`.
- Every editable form field has `Form.Item.props.name` matching `initialValues`, submitted `values`, and the save API payload.
- Forms embedded through Modal/Drawer do not include visible save/cancel buttons in the form body by default. The parent Modal footer owns save/cancel, calls the child form with awaited `callModuleMethod`, then refreshes and closes. Child submit failures must `throw`; child `emit("save")` is notification-style and not awaited.
- Model custom events use `onXxx` keys: child `emit("openStockOut")` is handled by
  `Model.events.onOpenStockOut`, and child `emit("saved")` is handled by `Model.events.onSaved`.
  Do not generate `Model.events.openStockOut` or `Model.events.saved`.
- Every `callModuleMethod.moduleNodeId` points to a same-page Model that is mounted when the action runs; no child event calls hidden sibling Models in inactive Tabs, conditional regions, or unopened dialogs.
- Detail page loads by the real primary key param and calls the detail API through `callGateway`.
- Page `watchers` are arrays and do not use object-shaped single watcher shortcuts.
- Dashboard/detail pages that show latest activity, operation logs, update records, progress records, or approval opinions use `Timeline` / `Timeline.Item`.
- Visible backend/admin pages apply `locode-page-theme` layout quality: themed page shell, Card/panel grouping, consistent spacing, dense tables/forms, and clear visual hierarchy.
- Card panels use `props.variant` instead of deprecated `props.bordered`.
- Space groups use `props.orientation` instead of deprecated `props.direction`.
- AntD 6 deprecated props are absent: no `Skeleton.Button/Input.size: "default"`, no `Spin.tip`, no `Modal/Drawer.destroyOnClose`, and no `Drawer.width` / `Drawer.height`.
- `style` and `props.style` are JSON objects, not stringified object literals.
- Every `callGateway.gatewayFileId` references an existing generated API id.
- API documents use `type: "api-gateway"` and include `start` and `end` nodes.
- Gateway `edges` reference existing node ids.
- Flow documents use `type: "workflow-flow"` and include valid `nodes` and `edges`.
- Flow `edges` reference existing workflow node ids.
- Query APIs return list data and pagination metadata with `pageDesc.pageNo`, `pageDesc.pageSize`, and `pageDesc.totalRows`.
- Save/delete mutations use request body data.
- Output contains only Locode JSON definition files unless the user asked for other artifacts.
