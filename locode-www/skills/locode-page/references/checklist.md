# Locode Page Checklist

For required runtime/semantic acceptance, also use `semantic-acceptance.md`.

Use this checklist before finalizing page JSON.

- Page has stable actual `id` and user-facing `name`.
- New standard pages set top-level `viewport`: list/table pages use fixed `1200 × 800`; form/detail content pages use `mode: "content"` with `widthMode: "fill"` so the editor shows `100% × auto`.
- Static `Model.props.fileId`, `callGateway.gatewayFileId`, and `downloadGateway.gatewayFileId`
  references use actual target ids.
- No page uses `component: "PageEmbed"`; embedded child pages use `Model`.
- Page has `body` as an object or array.
- Page root layout has appropriate padding: standard backend templates usually use `24`, compact embedded pages may use `0`, and minimal custom pages may use `8`.
- Every component node has a stable page-local `id`, including nodes inside table column renderers, and no two component nodes share the same `id` in the page.
- Component choices match registered contracts. Use `references/components/index.md` when the
  exact contract path is not already known from the catalog or bound context; never guess it.
- Detailed component contracts were read only for the components actually used.
- Standard backend list/form/detail pages were generated from, or manually matched to, `scripts/generate-page-template.mjs`.
- Page field keys from DB metadata use column `propertyName`; raw physical names such as `USER_NAME` or `user_name` do not appear in `Form.Item.props.name`, `Table` `dataIndex` / `rowKey`, detail expressions, or `callGateway` payload fields.
- State fields have useful defaults.
- Page input defaults live in `params`; page input types and descriptions live in `paramsSchema`.
- Page purpose is in `description`, optional aliases come from actual requirements, and external
  input names/types/requiredness match page/API usage. Detail keys are required; create/edit keys
  remain optional. No duplicate extProps contract or actual business IDs in defaults.
- Methods use action chains and avoid duplicated inline logic.
- Component ActionChains are stored only in `events`. Nested callbacks use dotted event keys such as `rowSelection.onChange`; do not put ActionChain arrays under `props.onXxx` or `props.rowSelection.onChange`.
- ActionChains do not use unsupported `{ "type": "return" }`; use `condition` branches or `throw` for failure paths.
- Watchers are arrays, and each watcher uses a valid `watch`/`sourcePath` plus `methodName` or a non-empty `handler` array.
- `callGateway` actions include `gatewayFileId`.
- `callGateway` actions targeting POST/PUT/DELETE/PATCH APIs include the matching `method`; any action using `data` has an explicit `"POST"` or `"PUT"` method. Use `params` instead of `data` for GET/DELETE.
- File exports such as Excel download use `downloadGateway` against a Gateway file API; no page
  generates browser-only data-uri/HTML-table Excel files.
- `downloadGateway` sends query string filters in `params`; export filters that must be request body use `method: "POST"` or `"PUT"` plus `data`.
- List page has `query` and table data state.
- List page `state.pagination` uses `pageNo`, `pageSize`, and `totalRows`; it does not use `current` or `total`.
- List page `state.sorter` uses `sort` and `order`; it does not use `field` as the persisted/query parameter name.
- List page Table props map `state.pagination.pageNo` to AntD `pagination.current`, and `state.pagination.totalRows` to AntD `pagination.total`.
- List page Table props do not bind `pagination` directly to `"{{ state.pagination }}"`; backend pagination fields stay as `pageNo/pageSize/totalRows` and are translated only for AntD props.
- List page search Form has a stable id such as `search-form`; every search field has `Form.Item.props.name`; `onFinish` passes AntD values from `event` into `handleSearch`.
- Search filter inputs do not use child `props.value` / `events.onChange` as the primary collection path; named `Form.Item` fields are collected by Form.
- List page `handleSearch` writes `state.filterValues`, resets `pagination.pageNo` to `1`, and calls `query` with explicit `params.filters` from submitted values plus reset pagination; `query` sends filters plus `pageNo/pageSize` and current `sort/order` before `callGateway`.
- List page `handleTableChange` maps AntD `(params.sorter.columnKey || params.sorter.field)/order` into `state.sorter.sort/order` and passes the same sorter to `query`; reference columns display `*Desc` but keep their code field in `column.key`.
- Sortable table columns are generated only for fields explicitly marked `sortable: true` or `sorter: true`; when any column has `sorter`, the query request must send `sort/order`.
- List page reset calls `resetForm`, clears `state.filterValues`, resets pagination, and calls `query` with explicit `params.filters = {}` plus reset pagination; do not rely only on `htmlType: "reset"` or a no-param `query` after `setState`.
- List page root layout is vertical; search, toolbar, and table sections are not horizontal siblings.
- List page search Card is full-width, and the table Card/panel is full-width or flexes to fill the main area.
- List page toolbar is inside the table Card/panel above the Table, not a standalone narrow card.
- List page height chain is complete: root has `height: "100%"` and `overflow: "hidden"`, search Card uses `flex: "0 0 auto"`, table Card is `display: "flex"` / `flexDirection: "column"` with `overflow: "hidden"`, `table-card.props.styles.body` is also a full-height flex column, table region uses `flex: "1 1 0%"` and `minHeight: 0`, and Table sets `props.style.height: "100%"`, `props.style.flex: "1 1 0%"`, `props.style.overflow: "hidden"`, plus `props.scroll.y`.
- List page Table uses dense management settings such as `size: "small"`, `tableLayout: "fixed"`, and internal horizontal scroll when needed.
- List page Tables that expose row operations have an operation column in `Table.props.columns[]` with a `render` node, `fixed: "right"`, and a stable `width`. Do not leave an empty column titled `操作`.
- Every `Table.props.columns[].render` is a SchemaNode object, not a stringified function expression.
- Editable controls inside Table column renderers are wrapped by named `Form.Item` fields; direct table-cell `Input`, `InputNumber`, `Select`, `DatePicker`, etc. controls are not generated.
- Row operation buttons appear inside the operation column render node, usually ordered `详情` / `编辑` / `删除`, with destructive actions last.
- Visible row delete controls use `Popconfirm.events.onConfirm` by default; delete methods execute the request after confirmation and do not include a second nested `confirm`.
- Ordinary CRUD does not include batch delete. `rowSelection`, `selectedRowKeys`, `selectedRows`, `handleBatchDelete`, and `批量删除` appear only when the user explicitly asked for batch/bulk/multi-select operations.
- Table `pagination.showTotal` is omitted or a `JSFunction`, never `true` or `false`.
- Select `onChange` handlers use `event[0]` for the selected value and never `event.value`.
- Select option values are primitive strings, numbers, or booleans unless `labelInValue` is explicitly intended and all render/submit paths handle object values.
- List page opens form/detail through `dialogs`, or uses `navigate` when the user explicitly requested page route jumps. Route jumps must put the real primary key in both `navigate.to.query` and `navigate.to.params`, using the same key the target page declares in `params`.
- Dialog children use `component: "Model"`.
- `Model.props.fileId` references the child page id.
- Tabs use `Tabs.TabPane` children with `props.label`, not deprecated `props.tab`; embedded tab pages are `Model` nodes under the pane.
- Form page accepts the real primary key param, for example `params.userCode`, and has `handleSubmit`.
- Form `onFinish` calls `handleSubmit`.
- Every editable form field has `Form.Item.props.name` matching `initialValues`, submitted `values`, and the save API payload.
- Dictionary/user/unit reference forms and searches bind the code property. `DictionaryPicker` has
  `catalogCode`; normal personnel use `UserPicker`, organizations use `UnitPicker`, and only an
  explicit organization-person interaction uses `UnitUserPicker`. List/detail reads the normalized
  `reference.displayPropertyName` when present.
- Form-owned editable detail tables submit editable cell values from `params.values`, for example `params.values.details`, and merge them with row metadata from state.
- `Form.Item.rules` does not reject the same empty value twice. If a required rule handles empty values, custom validators return `Promise.resolve()` for empty values and only check extra constraints such as quantity not exceeding remaining count.
- Edit form detail success updates `state.formValues` and writes visible fields with `setFormField` or an equivalent supported form action so values appear after async loading.
- Hidden metadata required/not-null fields have submit defaults when safe: metadata `defaultValue` first, current timestamp for hidden create/update audit datetime fields, and no guessed values for other hidden required fields.
- Simple required fields use `Form.Item.props.required: true`; runtime converts it to AntD required validation unless explicit `rules` are present.
- DatePicker default values and edit echoes use `utils.dayjs(...)`; no page expression contains bare
  `dayjs(...)`.
- DatePicker values sent to Gateway APIs are formatted strings such as `YYYY-MM-DD` or
  `YYYY-MM-DD HH:mm:ss`; raw Dayjs values are not passed to SQL date parameters.
- Desktop text areas use `Input.TextArea`; no desktop page contains standalone
  `component: "TextArea"`.
- Button icons use `props.icon` as an `Icon` SchemaNode with its own `id`; no button uses a string
  icon value such as `"PlusOutlined"`.
- Form pages embedded by a parent Modal expose `submitFromDialog`, throw on validation/save failure, and do not include visible save/cancel buttons in the form body unless the user explicitly asks for them.
- Parent Modal footers own save/cancel by default; Modal `onOk` calls the nested Model with `callModuleMethod`, then refreshes the list, then closes the Modal without a delay.
- Use `Model.events.onXxx` only for notification-style child `emit("xxx")` events; emitted events are not awaited.
- Model custom event keys use the `onXxx` form exactly: child `emit("openStockOut")` is handled by
  `events.onOpenStockOut`, and child `emit("saved")` is handled by `events.onSaved`. No
  `events.openStockOut` / `events.saved` keys remain.
- Every `callModuleMethod.moduleNodeId` points to a same-page Model that is mounted when the action runs; no child event calls hidden sibling Models in inactive Tabs, conditional regions, or unopened dialogs.
- Detail page accepts the real primary key param, for example `params.userCode`, and loads detail with the same key.
- Detail, dashboard, and activity pages that show latest activity, logs, update records, progress records, or approval opinions use `Timeline` / `Timeline.Item` rather than empty Cards or plain text placeholders.
- Visible backend/admin pages have a themed page shell, panels/cards, density, spacing, and visual hierarchy from `locode-page-theme`.
- Card panels use `props.variant` instead of deprecated `props.bordered`.
- Space groups use `props.orientation` instead of deprecated `props.direction`.
- AntD 6 deprecated props are absent: no `Skeleton.Button/Input.size: "default"`, no `Spin.tip`, no `Modal/Drawer.destroyOnClose`, and no `Drawer.width` / `Drawer.height`.
- `style` and `props.style` values are JSON objects, not stringified object literals such as `"{ marginBottom: 16 }"`.
- Non-visual destructive flows may still use the `confirm` action, but visible list delete buttons should use `Popconfirm`.
- Output is JSON only unless the user asked for other artifacts.
