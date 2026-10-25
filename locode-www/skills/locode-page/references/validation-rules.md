# Locode Page Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report completion only after the command exits, and include every issue from its report.

## Shared machine checks

The only executable definition checks are schema validateDocument, distributed in the locode Skill's
`scripts/document-validation.mjs`. Run `node <locode-skill-dir>/scripts/validate-locode-json.mjs <path>`.
All issues are reported; no result is hidden and no issue prevents saving or publication. Exit 0 means
the inspection completed, not that the report is empty. IO/JSON failures return a nonzero exit.
No separate domain validator, rule switch or cross-file type-inference checker is maintained.

## Manual authoring and runtime review

The following guidance informs authored behavior and actual runtime review. It is not an additional
list of machine-enforced rules. Follow the selected current component/node/action contract.

- Page JSON must parse.
- Page must be an object.
- Page must not use `type: "api-gateway"`.
- PageSchema `id` and `name` are optional. File identity and display name belong to the workspace file shell.
- New standard list/table pages should include top-level `viewport` fixed at `1200 × 800`; new form/detail pages should include content viewport with `widthMode: "fill"` so editor height is `auto`. Legacy pages may omit `viewport` and rely on runtime defaults.
- When authoring `Model.props.fileId`, `callGateway.gatewayFileId`, and
  `downloadGateway.gatewayFileId`, read the actual referenced resource and use its real identity.
  The shared report checks the current document; cross-file behavior requires separate review.
- When supplied, the page top-level `id` should match that file's actual `fileId`; preserve the saved identity instead of silently rewriting it.
- Page must include `body`.
- `methods.*.body` must be an array.
- `watchers`, when present, must be an array; each enabled watcher needs a valid watch path (`watch` or `sourcePath`) and either `methodName` or a non-empty `handler` array.
- `dialogs`, when present, must be an array.
- `dialogs` must not be an object dictionary keyed by dialog id; each dialog id belongs in the dialog SchemaNode's `id` field.
- Give a component a stable `id` when it is referenced by actions or selection, including nested nodes in `Table.columns[].render` and `Table.columns[].editRender`. Component ids are optional in the schema contract.
- Component `id` values must be unique within the whole page document, including dialogs, slots, prop-node content, and table column renderers.
- `callGateway` actions must include a string `gatewayFileId`.
  - `callGateway` defaults to GET. Actions with `data` must set `method` explicitly to `"POST"` or
    `"PUT"`; `GET`/`DELETE` request bodies are not sent by the runtime.
- Review `callGateway.method` against the actual API method derived from `meta.taskType` (`G/P/U/D` = `GET/POST/PUT/DELETE`). Non-GET API calls declare the method; GET calls may omit it. Verify the request against the real API during runtime acceptance.
- `downloadGateway` actions include a string `gatewayFileId`; review its `method` against the
  actual target Gateway API method. Use this action for file APIs.
  Use `params` for query strings and `data` only with `method: "POST"` or `"PUT"`.
- Excel export must not be generated with browser-only data-uri/HTML-table downloads when a Gateway
  file API exists or is requested.
- `Model` components must include string `props.fileId`.
- `Model.events` custom child-event handlers must use `onXxx` keys. Child `emit("saved")` maps to
  `events.onSaved`; child `emit("openStockOut")` maps to `events.onOpenStockOut`. Bare keys such as
  `events.saved` or `events.openStockOut` are invalid.
- Review `callModuleMethod.moduleNodeId` against the intended `Model.id`. Verify at runtime that the target Model is mounted before the action runs, including inactive Tab, conditional, and unopened-dialog cases.
- `PageEmbed` is invalid. Embedded child pages must use `Model.props.fileId` and optional `Model.props.params`.
- Generic `Chart` is invalid. Use a registered chart component such as `Chart.Line`,
  `Chart.Column`, `Chart.Bar`, `Chart.Area`, `Chart.Pie`, or `Chart.Gauge`.
- `Tabs.TabPane` must use `props.label`; deprecated `props.tab` is invalid in generated pages.
- `Tabs.props.items[].children` must not contain PageSchema nodes such as `Model`; use `Tabs.TabPane` children so nested pages are compiled correctly.
- `Tabs.props.tabPosition` and `destroyInactiveTabPane` are deprecated; use `tabPlacement` and `destroyOnHidden`.
- List pages should have `query`, a table data state, and either dialogs for embedded form/detail pages or `navigate` actions for explicit route-jump pages.
- List pages should store pagination state as `{ pageNo, pageSize, totalRows }`. Do not generate `state.pagination.current` or `state.pagination.total`; those are AntD UI prop names only.
- Standard list pages with sortable Table columns must store sorter state as `{ sort, order }`, using backend-facing `asc` / `desc` values for `order`. Do not generate `state.sorter.field` or send query params as `{ field, order }`.
- When `state.sorter.default` contains a default sort field/order, exactly one matching Table column should expose the initial UI state with `sorter: true` and `defaultSortOrder: "ascend" | "descend"`.
- List page Table props should map AntD `pagination.current` from `state.pagination.pageNo` and AntD `pagination.total` from `state.pagination.totalRows`.
- List page Table props must not bind `pagination` directly to `"{{ state.pagination }}"`, because backend-shaped `pageNo/totalRows` is not AntD's `current/total` contract.
- List page search Forms with named fields must submit through `Form.events.onFinish`; the search button must use `htmlType: "submit"`, and filter controls must not use child `props.value` / `events.onChange` as the primary value path.
- List page sortable Tables must pass `event[2]` as `sorter`, `handleTableChange` must write `(params.sorter.columnKey || params.sorter.field)/order` into `state.sorter.sort/order` while converting `ascend/descend` to `asc/desc`, and `query` must send `sort/order`. Reference columns keep the code property in `column.key` even when `dataIndex` displays `*Desc`.
- List page root layout must be vertical when search, toolbar, and table sections are present.
- List page search Card must be full-width; table Card/panel must be full-width or flex to fill the main area.
- List page toolbar must be inside the table Card/panel above the Table, not a standalone top-level section.
- List page root must set `style.height` to `"100%"` or `"100vh"` and hide outer overflow so the page fills the available canvas height.
- List page search Card must use `flex: "0 0 auto"` so it does not consume the table region's remaining height.
- List page table Card/panel must be a flex column with `minHeight: 0` and `overflow: "hidden"`.
- List page table Card must also set `props.styles.body` to a full-height flex column, because AntD Card wraps children in `ant-card-body`.
- List page table region must use `flex: "1 1 0%"`, set `minHeight: 0`, and hide overflow so it fills remaining height without content-basis shrink issues.
- List page Table must set `props.style.height: "100%"`, `props.style.flex: "1 1 0%"`, `props.style.overflow: "hidden"`, and `props.scroll.y` for internal body scrolling.
- Action columns can use a stable width and `fixed:"right"` when useful; the title `操作` alone
  does not require a renderer or a fixed layout.
- Any `Table.props.columns[].render` that is present must be a SchemaNode object. Stringified
  render functions are invalid because the engine ignores non-node renders.
- Table column renderers with editable value controls must wrap each control in a named `Form.Item`.
- Form pages should have `handleSubmit`.
- Any `Form.Item` wrapping a value control (`Input`, `InputNumber`, `Select`, `DatePicker`, `Checkbox`, `Radio`, `Switch`, `FileUpload`, `UserPicker`, `UnitPicker`, `Upload`, `Cascader`, `TreeSelect`, etc.) must set `props.name` so AntD Form can collect, validate, reset, and submit the value.
- Platform person fields use `UserPicker` and persist `userCode`/`userCode[]`; platform organization fields use `UnitPicker` and persist `unitCode`/`unitCode[]`. Do not replace them with free-text inputs or locally maintained identity tables.
- Desktop business file, attachment, avatar, image, certificate, or evidence upload fields should
  use `FileUpload` by default. It saves `fileId`/`fileId[]` and automatically uses Locode `/file`
  upload/info/preview APIs, so no Gateway API or AntD `action` configuration is needed. Use native
  `Upload` / `Upload.Dragger` only for explicit custom backend, third-party upload, directory
  upload, or raw AntD upload behavior.
- Desktop page text areas must use `component: "Input.TextArea"`; standalone
  `component: "TextArea"` is invalid outside mobile pages.
- `Button.props.icon` must be an `Icon` SchemaNode with its own `id`, for example
  `{ "id": "icon-add", "component": "Icon", "props": { "name": "PlusOutlined" } }`.
  String icon names such as `"PlusOutlined"` are invalid because they render as text.
- DatePicker default values and edit echoes must use `utils.dayjs(...)` in expressions. Bare
  `dayjs(...)` is invalid because the runtime exposes date helpers under `utils`.
- DatePicker values submitted to Gateway APIs must be formatted to strings that match the backend
  contract, for example `YYYY-MM-DD`; do not send raw Dayjs values to SQL date parameters.
- Simple required fields may use `Form.Item.props.required: true`; runtime converts it to AntD required validation. Explicit `rules` are only needed for complex validation.
- A `Form.Item.rules` custom validator must not reject the same empty value already handled by a
  required rule unless `validateFirst: true` is intentionally set.
- When a page is generated from DB metadata, `Form.Item.props.name`, `Table.dataIndex` / `rowKey`, detail expressions, primary key route/query params, and Gateway payload fields must use column `propertyName`, not raw physical column names.
- Metadata-backed form/detail pages should accept the real primary key param, for example `params.userCode`; `params.id` is correct only when the metadata primary key is actually `id`.
- Route-jump CRUD row actions must pass the real primary key through both `navigate.to.query` and `navigate.to.params`, and target form/detail pages must use that same key in top-level `params` and their detail `callGateway.params`.
- List search and reset flows must call `query` with explicit `params.filters` and reset pagination; a no-param `query` immediately after `setState` is invalid because it reads stale state on the first click.
- Edit form detail success should update actual Form fields with `setFormField` or an equivalent supported action, not only update local state.
- Ordinary CRUD should not include batch delete, `rowSelection`, `selectedRowKeys`, `selectedRows`, or `handleBatchDelete` unless the user explicitly requested batch/bulk/multi-select operations.
- Detail pages should have a primary key param and a detail loading method.
- Page input defaults should live in `params`; type metadata such as `{ "kind": "string" }` should live in `paramsSchema`.
- Detail `Descriptions` should bind `props.dataSource` once and use `Descriptions.Item.props.name` for simple fields.
- `Table.props.pagination.showTotal` must not be boolean. Omit it, or define it as `{ "type": "JSFunction", "params": ["total"], "body": "return '共 ' + total + ' 条';" }`.
- Select `onChange` ActionChains must read `event[0]` for the selected value; `event.value` is invalid.
- Select static `options[].value` values must be primitive strings, numbers, or booleans unless
  `labelInValue` is intentionally enabled and handled everywhere.
- `Card.props.bordered` is deprecated; generated Card nodes must use `props.variant: "outlined"` or `"borderless"` instead.
- `Space.props.direction` and `Space.Compact.props.direction` are deprecated; generated nodes must use `props.orientation` instead.
- `Skeleton.Button.props.size` and `Skeleton.Input.props.size` must not be `"default"`; use `"medium"`.
- `Spin.props.tip` is deprecated; generated nodes must use `props.description`.
- `Modal.props.destroyOnClose` and `Drawer.props.destroyOnClose` are deprecated; generated nodes must use `props.destroyOnHidden`.
- `Drawer.props.width` and `Drawer.props.height` are deprecated; generated nodes must use `props.size`.
- Component ActionChain arrays must not be placed in event-like `props` keys such as `props.onClick` or `props.rowSelection.onChange`. Put them in `events`, using dotted event names such as `events["rowSelection.onChange"]` for nested callbacks.
- Unsupported ActionChain types such as `{ "type": "return" }` are invalid; use `condition`
  branches or `throw` for failure paths.

## Known Limits

The shared validator reports definite local configuration problems. Review layout, component behavior, cross-file references, and API availability in the actual application.
