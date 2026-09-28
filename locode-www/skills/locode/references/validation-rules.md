# Locode Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Structural Rules

- Page documents must be JSON objects with `id`, `name`, and `body`.
- New standard page documents should include `viewport`: list/table pages fixed at `1200 × 800`; form/detail pages content-mode fill width so the editor displays `100% × auto`. Legacy pages may omit it.
- API documents must be JSON objects with `id`, `name`, `type: "api-gateway"`, `nodes`, and `edges`.
- DB metadata documents should be JSON objects with `id`, `name`, `nodes`, `edges`, and `groups`.
- Menu documents should be JSON objects with `id`, `name`, `type: "permission-menu"`, and `menus`.
- Flow documents must be JSON objects with `id`, `name`, `type: "workflow-flow"`, `attrs`, `nodes`, and `edges`.
- Document IDs must be unique and stable; static references use their actual target IDs. DB graph node IDs are unique within their graph, independent of backend metadata IDs. See `artifact-identity.md`.
- In a real workspace, each document top-level `id` should match that file's actual `fileId`; do not silently rewrite mismatches during review.
- API nodes must include one `start` node and one `end` node.
- API edges must reference existing node ids.
- `start.config.httpMethod` must be a valid HTTP method.
- `start.config.path` must start with `/`.
- Page `callGateway` actions must include `gatewayFileId`.
- Page `Model` components must include `props.fileId`.
- Page `Model.events` custom child-event handlers must use `onXxx` keys. Child `emit("saved")`
  maps to `events.onSaved`; child `emit("openStockOut")` maps to `events.onOpenStockOut`. Bare
  keys such as `events.saved` or `events.openStockOut` are invalid.
- Page `callModuleMethod.moduleNodeId` must match a `Model.id` in the same page JSON. The target Model must be mounted at runtime before the action runs; static validation catches missing ids, and review must catch inactive Tab / conditional / unopened-dialog targets.
- Page `PageEmbed` components are invalid; embedded child pages must use `Model.props.fileId` and optional `Model.props.params`.
- Page generic `Chart` components are invalid; use registered chart components such as
  `Chart.Line`, `Chart.Column`, `Chart.Bar`, `Chart.Area`, `Chart.Pie`, or `Chart.Gauge`.
- Page `Tabs.TabPane` uses `props.label`, not deprecated `props.tab`; nested page tabs should place `Model` under `Tabs.TabPane`, not under `Tabs.props.items[].children`.
- Page `watchers`, when present, must be an array; each enabled watcher needs a valid watch path and either `methodName` or a non-empty `handler` array.
- Page `dialogs`, when present, must be an array of dialog SchemaNodes and must not be an object dictionary keyed by dialog id.
- Page component ActionChain arrays must not live under event-like `props` keys such as `props.onClick` or `props.rowSelection.onChange`; put them in `events`, using dotted event keys such as `events["rowSelection.onChange"]`.
- Page `Card` nodes must use `props.variant` instead of deprecated `props.bordered`.
- Page `Space` and `Space.Compact` nodes must use `props.orientation` instead of deprecated `props.direction`.
- Page `Skeleton.Button` / `Skeleton.Input` nodes must not use deprecated `props.size: "default"`; use `"medium"`.
- Page `Spin` nodes must use `props.description`, not deprecated `props.tip`.
- Page `Modal` / `Drawer` nodes must use `props.destroyOnHidden`, not deprecated `props.destroyOnClose`.
- Page `Drawer` nodes must use `props.size`, not deprecated `props.width` / `props.height`.
- DB table nodes must include a non-empty graph-local `id`, `type: "table"`, `data.tableName`, and `data.columns`.
- Menu items must include route, component, permission, status, visible, and open mode fields.
- Flow documents must include exactly one start node, at least one end node, and edges that reference existing workflow node ids.
- Flow interaction nodes for approval should include `optCode`, `optType`, and role assignment fields.

## Cross-File Rules

- Generated files should be grouped under business capability folders. Root technical-layer folders such as `api/`, `pages/`, `flow/`, `menu/`, or `db/` are invalid unless the user explicitly requested that layout.
- A generated page and the APIs, metadata, or flow documents that belong to the same capability should be in the same business folder.
- In live backend mode, application menus should be synced through `menu_list` and `menu_validate`, `menu_stage`, and confirmed `menu_commit`. In offline mode, the application menu should be a single root `菜单.menu.json` document. Per-business menu files are invalid unless the user explicitly requested them.
- Do not generate metadata, pages, or APIs for built-in employees/personnel/users, organizations/units, roles, permissions, approval metadata, or approval APIs.
- Do not generate menu entries for built-in employees/personnel/users, organizations/units, roles, or permissions.
- Create DB metadata by default for custom stored business data. For menus, sync backend ModuleInfo by default in live backend mode; create one root menu document only in offline mode unless the user explicitly rejects menus.
- Workflow-related business files should appear only for explicit approval requirements.
- If approval workflow files are generated, the same business output should include a todo list page, an approval handling page, and a `.flow.json` workflow document.
- Approval `.flow` `commonly.properties.optCode` should resolve to the actual approval handling page runtime ID; `NO` explicitly means no page operation.
- Each `callGateway.gatewayFileId` should resolve to an API document id in the same generated output root.
- Each `Model.props.fileId` should resolve to a page document id in the same generated output root.
- Each visible menu leaf `component` should resolve to a generated page id in live backend mode; live backend sync persists it as ModuleInfo `pageCode`.
- A business list page should reference its form/detail pages through dialogs by default, or through `navigate` when the user explicitly requested page route jumps. It should not inline duplicate form/detail structures.
- Ordinary CRUD should not include batch delete, `rowSelection`, `selectedRowKeys`, `selectedRows`, or `handleBatchDelete` unless the user explicitly requested batch/bulk/multi-select operations.
- Business list page search Forms with named fields must submit through `Form.events.onFinish`; the search button must use `htmlType: "submit"`, and filter controls must not use child `props.value` / `events.onChange` as the primary value path.
- Business list pages with sortable columns must store sorter state as `{ sort, order }`, map AntD `sorter.field/order` in `handleTableChange`, and send Gateway query params as `sort/order`, not `field/order`.
- Business list pages should use the template generator shape: vertical root, full-width search panel, full-width table panel, toolbar inside the table panel, and Table as the primary content.
- Business list pages should preserve the full-height flex chain: root `height: "100%"` with hidden outer overflow, fixed search Card, flex-column table Card plus flex-column `props.styles.body`, flexing table region, and `Table.props.style.height: "100%"` plus `Table.props.scroll.y` for internal table scrolling.
- Operation columns titled `操作` should include `render`, `fixed: "right"`, and a stable width so row actions stay visible.
- A form page should reference save and detail APIs from its own methods.
- Metadata-backed form/detail pages should use the real primary key param, for example
  `params.userCode`; `params.id` is correct only when the metadata primary key is actually `id`.
- Edit form detail success should update actual Form fields with `setFormField` or an equivalent
  supported action so values appear after async loading.
- Any page `Form.Item` wrapping a value control (`Input`, `InputNumber`, `Select`, `DatePicker`, `Checkbox`, `Radio`, `Switch`, `Upload`, `Cascader`, `TreeSelect`, etc.) must set `props.name` so AntD Form can collect, validate, reset, and submit the value.

## Known Limits

The validator checks common structural, reference, and core admin layout mistakes. It does not prove every visual detail, business completeness, real backend persistence, or SQL correctness. Metadata node IDs require independent backend context readback; matching an ER node ID is not evidence of metadata readiness.
